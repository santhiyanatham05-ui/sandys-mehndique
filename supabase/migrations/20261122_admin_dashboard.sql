-- Admin-only booking access for the Sandy's Mehndique dashboard.
-- This does not alter the existing bookings INSERT grant or INSERT policy.
-- The restrictive policies also constrain any pre-existing permissive SELECT/UPDATE policies.

BEGIN;

CREATE TABLE IF NOT EXISTS public.admin_users (
  user_id uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.admin_users FROM anon, authenticated, PUBLIC;
GRANT SELECT ON TABLE public.admin_users TO authenticated;

REVOKE SELECT, UPDATE, DELETE ON TABLE public.bookings FROM anon, PUBLIC;
REVOKE UPDATE, DELETE ON TABLE public.bookings FROM authenticated;
REVOKE UPDATE (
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
) ON TABLE public.bookings FROM authenticated;
GRANT SELECT ON TABLE public.bookings TO authenticated;
GRANT UPDATE (status) ON TABLE public.bookings TO authenticated;

DROP POLICY IF EXISTS admin_users_select_self ON public.admin_users;
DROP POLICY IF EXISTS admin_users_select_self_guard ON public.admin_users;
CREATE POLICY admin_users_select_self
  ON public.admin_users
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (user_id = (SELECT auth.uid()));
CREATE POLICY admin_users_select_self_guard
  ON public.admin_users
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS bookings_select_admin ON public.bookings;
DROP POLICY IF EXISTS bookings_select_admin_guard ON public.bookings;
CREATE POLICY bookings_select_admin
  ON public.bookings
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.admin_users AS admins
      WHERE admins.user_id = (SELECT auth.uid())
    )
  );
CREATE POLICY bookings_select_admin_guard
  ON public.bookings
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.admin_users AS admins
      WHERE admins.user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS bookings_update_admin ON public.bookings;
DROP POLICY IF EXISTS bookings_update_admin_guard ON public.bookings;
CREATE POLICY bookings_update_admin
  ON public.bookings
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.admin_users AS admins
      WHERE admins.user_id = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.admin_users AS admins
      WHERE admins.user_id = (SELECT auth.uid())
    )
  );
CREATE POLICY bookings_update_admin_guard
  ON public.bookings
  AS RESTRICTIVE
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.admin_users AS admins
      WHERE admins.user_id = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.admin_users AS admins
      WHERE admins.user_id = (SELECT auth.uid())
    )
  );

COMMIT;

-- After creating the admin account in Supabase Authentication, authorize its UUID
-- manually in the SQL editor (replace the placeholder with that auth.users.id):
-- INSERT INTO public.admin_users (user_id) VALUES ('00000000-0000-0000-0000-000000000000');
