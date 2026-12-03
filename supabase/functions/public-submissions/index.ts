const bookingEventTypes = new Set(["Wedding / Bridal", "Engagement", "Festival", "Party / Celebration", "Other"]);
const bookingServices = new Set([
  "Bridal mehendi",
  "Engagement & occasion",
  "Party & group",
  "Bridal Bliss",
  "Celebration Duo",
  "Mom-to-Be",
  "Friends & Festive",
  "Not sure yet"
]);
const emailPattern = /^[A-Za-z0-9_%+-]+(?:\.[A-Za-z0-9_%+-]+)*@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+$/;
const maxBodyLength = 16_000;

class SubmissionError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

const jsonResponse = (status: number, body: Record<string, unknown>, origin: string, allowed: boolean) => {
  const headers = new Headers({
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Max-Age": "600",
    "Cache-Control": "no-store",
    "Content-Type": "application/json; charset=utf-8",
    Vary: "Origin"
  });
  if (allowed && origin) headers.set("Access-Control-Allow-Origin", origin);
  return new Response(JSON.stringify(body), { status, headers });
};

const settings = () => {
  const projectUrl = Deno.env.get("SUPABASE_URL")?.replace(/\/+$/, "");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const rateLimitSecret = Deno.env.get("FORM_RATE_LIMIT_HASH_SECRET");
  if (!projectUrl || !serviceKey || !rateLimitSecret || rateLimitSecret.length < 32) {
    throw new Error("Supabase form service configuration is incomplete.");
  }
  const parsedUrl = new URL(projectUrl);
  if (parsedUrl.protocol !== "https:") throw new Error("Supabase form service URL must use HTTPS.");
  return { projectUrl, serviceKey, rateLimitSecret };
};

const requiredText = (payload: Record<string, unknown>, key: string, maxLength: number, label: string) => {
  const value = typeof payload[key] === "string" ? payload[key].trim() : "";
  if (!value || value.length > maxLength) {
    throw new SubmissionError(`${label} is required and must be no more than ${maxLength} characters.`, 400);
  }
  return value;
};

const optionalText = (payload: Record<string, unknown>, key: string, maxLength: number, label: string) => {
  const value = typeof payload[key] === "string" ? payload[key].trim() : "";
  if (value.length > maxLength) throw new SubmissionError(`${label} must be no more than ${maxLength} characters.`, 400);
  return value || null;
};

const validEmail = (value: string) => emailPattern.test(value);

const validDate = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
};

const normalizeOrigin = (value: string) => {
  try {
    const url = new URL(value.trim());
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return "";
    if (url.pathname !== "/" || url.search || url.hash) return "";
    if (url.protocol === "http:" && !["localhost", "127.0.0.1"].includes(url.hostname)) return "";
    return url.origin;
  } catch {
    return "";
  }
};

const submissionKey = (payload: Record<string, unknown>) => {
  const value = requiredText(payload, "submission_key", 36, "Submission key");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {
    throw new SubmissionError("Please refresh the page and submit your request again.", 400);
  }
  return value;
};

const buildInsert = (kind: unknown, payload: unknown) => {
  if (kind !== "booking" && kind !== "enquiry") {
    throw new SubmissionError("Unsupported form type.", 400);
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new SubmissionError("Please check the submitted form fields.", 400);
  }
  const fields = payload as Record<string, unknown>;

  if (kind === "booking") {
    const customerName = requiredText(fields, "customer_name", 120, "Name");
    const phone = requiredText(fields, "phone", 40, "Phone number");
    const service = requiredText(fields, "service", 120, "Service");
    const eventType = requiredText(fields, "event_type", 100, "Event type");
    const eventDate = requiredText(fields, "event_date", 10, "Event date");
    if (!bookingServices.has(service)) throw new SubmissionError("Please choose a valid service.", 400);
    if (!bookingEventTypes.has(eventType)) throw new SubmissionError("Please choose a valid event type.", 400);
    if (!validDate(eventDate)) throw new SubmissionError("Please enter a valid event date.", 400);

    const email = optionalText(fields, "email", 320, "Email address");
    if (email && !validEmail(email)) throw new SubmissionError("Please enter a valid email address.", 400);
    const eventTime = optionalText(fields, "event_time", 8, "Event time");
    if (eventTime && !/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(eventTime)) {
      throw new SubmissionError("Please enter a valid preferred time.", 400);
    }
    const customerMessage = optionalText(fields, "message", 4000, "Message");

    return {
      table: "bookings",
      row: {
        customer_name: customerName,
        phone,
        email,
        service,
        event_date: eventDate,
        event_time: eventTime,
        location: optionalText(fields, "location", 300, "Location"),
        message: [`Event type: ${eventType}`, customerMessage].filter(Boolean).join("\n\n"),
        status: "pending",
        submission_key: submissionKey(fields)
      }
    };
  }

  const name = requiredText(fields, "name", 100, "Name");
  const email = requiredText(fields, "email", 320, "Email address");
  if (!validEmail(email)) throw new SubmissionError("Please enter a valid email address.", 400);
  return {
    table: "enquiries",
    row: {
      name,
      email,
      topic: requiredText(fields, "topic", 120, "Topic"),
      message: requiredText(fields, "message", 4000, "Message"),
      submission_key: submissionKey(fields)
    }
  };
};

const profileHeaders = (serviceKey: string) => ({
  apikey: serviceKey,
  Authorization: `Bearer ${serviceKey}`,
  "Accept-Profile": "public",
  "Content-Profile": "public",
  "Content-Type": "application/json"
});

const errorInfo = async (response: Response) => {
  const body = await response.json().catch(() => ({}));
  return {
    code: typeof body.code === "string" ? body.code : null,
    message: typeof body.message === "string" ? body.message.slice(0, 300) : null
  };
};

const consumeRateLimit = async (
  projectUrl: string,
  serviceKey: string,
  secret: string,
  ip: string,
  kind: string
) => {
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const digest = await crypto.subtle.sign("HMAC", cryptoKey, new TextEncoder().encode(ip));
  const ipHash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  const response = await fetch(`${projectUrl}/rest/v1/rpc/consume_form_submission_rate_limit`, {
    method: "POST",
    headers: profileHeaders(serviceKey),
    body: JSON.stringify({ p_ip_hash: ipHash, p_form_kind: kind }),
    signal: AbortSignal.timeout(10_000)
  });
  if (!response.ok) {
    console.error("Form rate-limit RPC failed.", { status: response.status, ...(await errorInfo(response)) });
    throw new Error("Secure form submissions are temporarily unavailable.");
  }
  if (await response.json() !== true) {
    throw new SubmissionError("Too many requests were submitted recently. Please wait and try again.", 429);
  }
};

const saveSubmission = async (
  projectUrl: string,
  serviceKey: string,
  insert: ReturnType<typeof buildInsert>
) => {
  const insertUrl = new URL(`${projectUrl}/rest/v1/${insert.table}`);
  insertUrl.searchParams.set("on_conflict", "submission_key");
  const insertResponse = await fetch(insertUrl, {
    method: "POST",
    headers: {
      ...profileHeaders(serviceKey),
      Prefer: "resolution=ignore-duplicates,return=representation"
    },
    body: JSON.stringify(insert.row),
    signal: AbortSignal.timeout(10_000)
  });
  if (!insertResponse.ok) {
    console.error("Supabase rejected a public form insert.", {
      table: insert.table,
      status: insertResponse.status,
      ...(await errorInfo(insertResponse))
    });
    throw new Error("The request could not be saved. Please try again or contact us directly.");
  }

  const insertedRows = await insertResponse.json();
  let recordId = Array.isArray(insertedRows) && insertedRows.length ? insertedRows[0].id : null;
  const duplicate = !recordId;
  if (duplicate) {
    const existingUrl = new URL(`${projectUrl}/rest/v1/${insert.table}`);
    existingUrl.searchParams.set("submission_key", `eq.${insert.row.submission_key}`);
    existingUrl.searchParams.set("select", "id");
    existingUrl.searchParams.set("limit", "1");
    const existingResponse = await fetch(existingUrl, {
      headers: profileHeaders(serviceKey),
      signal: AbortSignal.timeout(10_000)
    });
    if (!existingResponse.ok) {
      console.error("Could not confirm an existing idempotent submission.", {
        table: insert.table,
        status: existingResponse.status,
        ...(await errorInfo(existingResponse))
      });
      throw new Error("We could not confirm your submission. Please try again.");
    }
    const existingRows = await existingResponse.json();
    recordId = Array.isArray(existingRows) && existingRows.length ? existingRows[0].id : null;
  }
  if (typeof recordId !== "string") {
    throw new Error("Supabase did not confirm a saved form record.");
  }
  return { recordId, duplicate };
};

Deno.serve(async (request: Request) => {
  const origin = request.headers.get("origin") || "";
  const allowedOrigins = new Set(
    [
      "https://sandys-mehndique.pages.dev",
      ...(Deno.env.get("ALLOWED_ORIGINS") || "")
        .split(",")
        .map(normalizeOrigin)
        .filter(Boolean)
    ]
  );
  const normalizedOrigin = normalizeOrigin(origin);
  const allowed = Boolean(normalizedOrigin) && allowedOrigins.has(normalizedOrigin);

  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: allowed ? 204 : 403,
      headers: {
        "Access-Control-Allow-Origin": allowed ? normalizedOrigin : "null",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
        "Access-Control-Max-Age": "600",
        Vary: "Origin"
      }
    });
  }
  if (!allowed) return jsonResponse(403, { ok: false, message: "Origin is not allowed." }, normalizedOrigin, false);
  if (request.method !== "POST") return jsonResponse(405, { ok: false, message: "Method not allowed." }, normalizedOrigin, allowed);

  try {
    const contentType = request.headers.get("content-type") || "";
    if (!contentType.toLowerCase().startsWith("application/json")) {
      throw new SubmissionError("Please check the submitted form fields.", 415);
    }
    const contentLength = Number(request.headers.get("content-length"));
    if (Number.isFinite(contentLength) && contentLength > maxBodyLength) {
      throw new SubmissionError("The submitted form is too large.", 413);
    }
    const rawBody = await request.text();
    if (new TextEncoder().encode(rawBody).byteLength > maxBodyLength) {
      throw new SubmissionError("The submitted form is too large.", 413);
    }
    let body: Record<string, unknown>;
    try {
      body = JSON.parse(rawBody);
    } catch {
      throw new SubmissionError("Please check the submitted form fields.", 400);
    }
    if (!body || typeof body !== "object" || Array.isArray(body) || !body.payload || typeof body.payload !== "object") {
      throw new SubmissionError("Please check the submitted form fields.", 400);
    }
    const kind = body.kind;
    if (kind !== "booking" && kind !== "enquiry") {
      throw new SubmissionError("Unsupported form type.", 400);
    }
    const payload = body.payload as Record<string, unknown>;
    if (typeof payload.website !== "string" || payload.website.length > 200) {
      throw new SubmissionError("Please check the submitted form fields.", 400);
    }
    if (payload.website.trim()) {
      throw new SubmissionError("This submission could not be accepted.", 400);
    }

    const insert = buildInsert(kind, payload);
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
      || request.headers.get("x-real-ip")?.trim()
      || "";
    if (!ip) throw new Error("Supabase did not provide a client IP for form rate limiting.");
    const { projectUrl, serviceKey, rateLimitSecret } = settings();
    await consumeRateLimit(projectUrl, serviceKey, rateLimitSecret, ip, kind);
    const saved = await saveSubmission(projectUrl, serviceKey, insert);
    return jsonResponse(201, {
      ok: true,
      record_id: saved.recordId,
      duplicate: saved.duplicate
    }, normalizedOrigin, allowed);
  } catch (error) {
    if (error instanceof SubmissionError) {
      return jsonResponse(error.status, { ok: false, message: error.message }, normalizedOrigin, allowed);
    }
    console.error("Secure Supabase form submission failed.", {
      message: error instanceof Error ? error.message : "Unexpected server error."
    });
    return jsonResponse(503, {
      ok: false,
      message: "Secure form submissions are temporarily unavailable. Please try again or contact us directly."
    }, normalizedOrigin, allowed);
  }
});
