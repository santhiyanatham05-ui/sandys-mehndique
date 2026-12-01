-- Server-verified public form submissions and atomic per-IP rate limiting.
-- Apply after the existing admin and customer-request migrations.
-- This does not change RLS policies or customer records.

BEGIN;

CREATE SCHEMA IF NOT EXISTS form_security_private;
REVOKE ALL ON SCHEMA form_security_private FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA form_security_private TO service_role;

CREATE TABLE IF NOT EXISTS form_security_private.form_submission_rate_limits (
  ip_hash text NOT NULL CHECK (ip_hash ~ '^[0-9a-f]{64}$'),
  form_kind text NOT NULL CHECK (form_kind IN ('booking', 'design_request', 'enquiry')),
  request_count integer NOT NULL CHECK (request_count > 0),
  window_started_at timestamptz NOT NULL,
  PRIMARY KEY (ip_hash, form_kind)
);

ALTER TABLE form_security_private.form_submission_rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE form_security_private.form_submission_rate_limits FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE form_security_private.form_submission_rate_limits TO service_role;

CREATE OR REPLACE FUNCTION public.consume_form_submission_rate_limit(
  p_ip_hash text,
  p_form_kind text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, form_security_private
AS $function$
DECLARE
  current_count integer;
  request_time timestamptz := statement_timestamp();
BEGIN
  IF p_ip_hash IS NULL OR p_ip_hash !~ '^[0-9a-f]{64}$'
     OR p_form_kind IS NULL
     OR p_form_kind NOT IN ('booking', 'design_request', 'enquiry') THEN
    RAISE EXCEPTION 'Invalid rate-limit key or form kind'
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO form_security_private.form_submission_rate_limits AS limits (
    ip_hash,
    form_kind,
    request_count,
    window_started_at
  )
  VALUES (p_ip_hash, p_form_kind, 1, request_time)
  ON CONFLICT (ip_hash, form_kind)
  DO UPDATE SET
    request_count = CASE
      WHEN limits.window_started_at <= request_time - interval '1 hour' THEN 1
      ELSE limits.request_count + 1
    END,
    window_started_at = CASE
      WHEN limits.window_started_at <= request_time - interval '1 hour' THEN request_time
      ELSE limits.window_started_at
    END
  RETURNING request_count INTO current_count;

  RETURN current_count <= 5;
END;
$function$;

REVOKE ALL ON FUNCTION public.consume_form_submission_rate_limit(text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_form_submission_rate_limit(text, text)
  TO service_role;

-- These inserts must pass through the verified Netlify Function, not a browser key.
REVOKE INSERT ON TABLE public.bookings FROM PUBLIC, anon, authenticated;
REVOKE INSERT (
  id,
  customer_name,
  phone,
  email,
  service,
  event_date,
  event_time,
  location,
  message,
  status,
  created_at
) ON TABLE public.bookings FROM PUBLIC, anon, authenticated;

REVOKE INSERT ON TABLE public.design_requests FROM PUBLIC, anon, authenticated;
REVOKE INSERT (
  id,
  customer_name,
  phone,
  couple_initials,
  event_date,
  favourite_motifs,
  preferred_style,
  design_notes,
  status,
  created_at
) ON TABLE public.design_requests FROM PUBLIC, anon, authenticated;

REVOKE INSERT ON TABLE public.enquiries FROM PUBLIC, anon, authenticated;
REVOKE INSERT (
  id,
  name,
  email,
  topic,
  message,
  status,
  created_at
) ON TABLE public.enquiries FROM PUBLIC, anon, authenticated;

GRANT INSERT ON TABLE public.bookings, public.design_requests, public.enquiries TO service_role;

COMMIT;
