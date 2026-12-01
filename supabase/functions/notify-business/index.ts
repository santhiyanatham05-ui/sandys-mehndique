const notificationEmail = "sandysmehndique@gmail.com";
const allowedTables = new Set(["bookings", "design_requests", "enquiries"]);

const jsonResponse = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
  });

const constantTimeEquals = (left: string, right: string) => {
  const encoder = new TextEncoder();
  const a = encoder.encode(left);
  const b = encoder.encode(right);
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let index = 0; index < a.length; index += 1) difference |= a[index] ^ b[index];
  return difference === 0;
};

const escapeHtml = (value: unknown) => String(value ?? "—")
  .replaceAll("&", "&amp;")
  .replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;")
  .replaceAll("'", "&#39;");

const formatDate = (value: unknown) => {
  if (!value) return "—";
  const date = new Date(String(value));
  return Number.isNaN(date.getTime())
    ? String(value)
    : new Intl.DateTimeFormat("en-IN", { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(date);
};

const wait = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));

const sendResendEmail = async (
  resendKey: string,
  sender: string,
  email: { subject: string; html: string },
  table: string,
  recordId: string
) => {
  let lastError: Error = new Error("Resend delivery failed.");
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendKey}`,
          "Content-Type": "application/json",
          "Idempotency-Key": `sandy-${table}-${recordId}`
        },
        body: JSON.stringify({
          from: sender,
          to: [notificationEmail],
          subject: email.subject,
          html: email.html
        }),
        signal: AbortSignal.timeout(15000)
      });
      const result = await response.json().catch(() => ({}));
      if (response.ok) return result;

      const detail = typeof result.message === "string" ? result.message : `Resend returned HTTP ${response.status}.`;
      lastError = new Error(detail);
      if (response.status < 500 && response.status !== 429) break;
    } catch (error) {
      lastError = error instanceof Error ? error : new Error("Unexpected Resend request error.");
    }

    if (attempt < 2) await wait(300 * (2 ** attempt));
  }
  throw lastError;
};

const rowFor = async (projectUrl: string, serviceKey: string, table: string, id: string) => {
  const response = await fetch(
    `${projectUrl}/rest/v1/${table}?id=eq.${encodeURIComponent(id)}&select=*&limit=1`,
    {
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        "Accept-Profile": "public",
        "Content-Profile": "public"
      }
    }
  );
  if (!response.ok) throw new Error(`Could not load the inserted ${table} record (HTTP ${response.status}).`);
  const [record] = await response.json();
  if (!record) throw new Error(`The inserted ${table} record was not found.`);
  return record;
};

const template = (title: string, fields: Array<[string, unknown]>, dashboardUrl: string) => {
  const rows = fields.map(([label, value]) => `
    <tr>
      <td style="padding:11px 14px;border-bottom:1px solid #eee5d9;color:#76665a;font-size:13px;width:38%">${escapeHtml(label)}</td>
      <td style="padding:11px 14px;border-bottom:1px solid #eee5d9;color:#38291f;font-size:13px;white-space:pre-wrap">${escapeHtml(value)}</td>
    </tr>`).join("");
  return `<!doctype html><html><body style="margin:0;padding:24px;background:#f7f3eb;font-family:Arial,sans-serif;color:#38291f">
  <table role="presentation" style="width:100%;max-width:640px;margin:auto;border:1px solid #e6dbcc;background:#fffefa;border-collapse:collapse">
    <tr><td style="padding:28px 30px;background:#38291f;color:#fff">
      <p style="margin:0 0 8px;color:#d9bd90;font-size:11px;letter-spacing:2px;text-transform:uppercase">Sandy's Mehndique</p>
      <h1 style="margin:0;font-family:Georgia,serif;font-size:25px;font-weight:normal">${escapeHtml(title)}</h1>
    </td></tr>
    <tr><td style="padding:22px 30px"><p style="margin:0 0 17px;color:#6b5c50;font-size:14px">A new customer submission is ready for your review.</p>
      <table role="presentation" style="width:100%;border-collapse:collapse">${rows}</table>
      <p style="margin:24px 0 0"><a href="${escapeHtml(dashboardUrl)}" style="display:inline-block;padding:12px 18px;background:#8b6a43;color:#fff;text-decoration:none;font-size:13px">Open admin dashboard</a></p>
    </td></tr>
    <tr><td style="padding:16px 30px;border-top:1px solid #eee5d9;color:#8b7b6e;font-size:11px">This is an automated notification for Sandy's Mehndique. Customer reference photos remain private.</td></tr>
  </table></body></html>`;
};

const emailFor = (table: string, record: Record<string, unknown>, dashboardUrl: string) => {
  if (table === "bookings") {
    return {
      subject: "New Booking Received | Sandy's Mehndique",
      html: template("New booking received", [
        ["Customer name", record.customer_name],
        ["Phone number", record.phone],
        ["Customer email", record.email],
        ["Selected mehendi service", record.service],
        ["Event date", record.event_date],
        ["Event time", record.event_time],
        ["Event location", record.location],
        ["Customer message", record.message],
        ["Booking ID", record.id],
        ["Booking status", record.status],
        ["Submitted", formatDate(record.created_at)]
      ], dashboardUrl)
    };
  }
  if (table === "design_requests") {
    return {
      subject: "New Custom Design Request | Sandy's Mehndique",
      html: template("Custom design request", [
        ["Customer name", record.customer_name],
        ["Phone number", record.phone],
        ["Customer email", record.email],
        ["Selected service", record.service],
        ["Event date", record.event_date],
        ["Event location", record.event_location],
        ["Reference photo count", record.reference_photo_count],
        ["Customization requirements", record.customization_requirements],
        ["Additional message", record.additional_message],
        ["Request ID", record.id],
        ["Request status", record.status],
        ["Submitted", formatDate(record.created_at)]
      ], dashboardUrl)
    };
  }
  return {
    subject: "New Customer Enquiry | Sandy's Mehndique",
    html: template("Customer enquiry", [
      ["Customer name", record.name],
      ["Customer email", record.email],
      ["Topic", record.topic],
      ["Message", record.message],
      ["Enquiry ID", record.id],
      ["Submitted", formatDate(record.created_at)]
    ], dashboardUrl)
  };
};

Deno.serve(async (request: Request) => {
  if (request.method !== "POST") return jsonResponse(405, { ok: false, message: "Method not allowed." });
  const expectedSecret = Deno.env.get("NOTIFICATION_WEBHOOK_SECRET");
  const authorization = request.headers.get("authorization") || "";
  const suppliedSecret = authorization.replace(/^Bearer\s+/i, "");
  if (!expectedSecret || !constantTimeEquals(suppliedSecret, expectedSecret)) {
    return jsonResponse(401, { ok: false, message: "Webhook authentication failed." });
  }

  const projectUrl = Deno.env.get("SUPABASE_URL")?.replace(/\/+$/, "");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const resendKey = Deno.env.get("RESEND_API_KEY");
  const sender = Deno.env.get("RESEND_FROM_EMAIL");
  const dashboardUrlValue = Deno.env.get("ADMIN_DASHBOARD_URL");
  if (!projectUrl || !serviceKey || !resendKey || !sender || !dashboardUrlValue) {
    console.error("Business notification function is missing required secrets.");
    return jsonResponse(503, { ok: false, message: "Notification service is not configured." });
  }
  let dashboardUrl: string;
  try {
    const parsedUrl = new URL(dashboardUrlValue);
    if (parsedUrl.protocol !== "https:") throw new Error("Admin dashboard URL must use HTTPS.");
    dashboardUrl = parsedUrl.toString();
  } catch {
    console.error("Business notification function has an invalid admin dashboard URL.");
    return jsonResponse(503, { ok: false, message: "Notification service is not configured." });
  }

  let webhook: Record<string, unknown>;
  try {
    webhook = await request.json();
  } catch {
    return jsonResponse(400, { ok: false, message: "Webhook payload is invalid." });
  }
  const table = typeof webhook.table === "string" ? webhook.table : "";
  const record = webhook.record && typeof webhook.record === "object" ? webhook.record as Record<string, unknown> : null;
  if (webhook.type !== "INSERT" || !allowedTables.has(table) || !record || typeof record.id !== "string") {
    return jsonResponse(400, { ok: false, message: "Unsupported database webhook event." });
  }

  const adminHeaders = {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    "Accept-Profile": "public",
    "Content-Profile": "public",
    "Content-Type": "application/json"
  };
  let logId: string | null = null;
  try {
    const insertLog = await fetch(`${projectUrl}/rest/v1/notification_deliveries?on_conflict=source_table,record_id`, {
      method: "POST",
      headers: { ...adminHeaders, Prefer: "resolution=ignore-duplicates,return=representation" },
      body: JSON.stringify({ source_table: table, record_id: record.id, status: "processing" })
    });
    if (!insertLog.ok) throw new Error(`Notification delivery log insert failed (HTTP ${insertLog.status}).`);
    const insertedLogs = await insertLog.json();
    if (insertedLogs.length) {
      logId = insertedLogs[0].id;
    } else {
      const retryUrl = new URL(`${projectUrl}/rest/v1/notification_deliveries`);
      retryUrl.searchParams.set("source_table", `eq.${table}`);
      retryUrl.searchParams.set("record_id", `eq.${record.id}`);
      const staleProcessingBefore = new Date(Date.now() - 5 * 60 * 1000).toISOString();
      retryUrl.searchParams.set("or", `(status.eq.failed,and(status.eq.processing,updated_at.lt.${staleProcessingBefore}))`);
      const retryFailed = await fetch(retryUrl, {
        method: "PATCH",
        headers: { ...adminHeaders, Prefer: "return=representation" },
        body: JSON.stringify({ status: "processing", last_error: null, updated_at: new Date().toISOString() })
      });
      if (!retryFailed.ok) throw new Error(`Notification retry claim failed (HTTP ${retryFailed.status}).`);
      const claimed = await retryFailed.json();
      if (!claimed.length) return jsonResponse(200, { ok: true, duplicate: true });
      logId = claimed[0].id;
    }

    const freshRecord = await rowFor(projectUrl, serviceKey, table, record.id);
    const email = emailFor(table, freshRecord, dashboardUrl);
    const resendResult = await sendResendEmail(resendKey, sender, email, table, record.id);

    const updateLog = await fetch(`${projectUrl}/rest/v1/notification_deliveries?id=eq.${encodeURIComponent(logId)}`, {
      method: "PATCH",
      headers: adminHeaders,
      body: JSON.stringify({ status: "sent", resend_id: resendResult.id || null, last_error: null, updated_at: new Date().toISOString() })
    });
    if (!updateLog.ok) console.error("Email was accepted, but notification delivery status could not be updated.", { table, recordId: record.id, status: updateLog.status });
    return jsonResponse(200, { ok: true, delivered: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected notification error.";
    console.error("Business notification processing failed.", { table, recordId: record.id, message });
    if (logId) {
      const failureUpdate = await fetch(`${projectUrl}/rest/v1/notification_deliveries?id=eq.${encodeURIComponent(logId)}`, {
        method: "PATCH",
        headers: adminHeaders,
        body: JSON.stringify({ status: "failed", last_error: message.slice(0, 1000), updated_at: new Date().toISOString() })
      });
      if (!failureUpdate.ok) {
        console.error("Notification failure could not be recorded.", { table, recordId: record.id, status: failureUpdate.status });
      }
    }
    return jsonResponse(200, { ok: true, delivered: false, logged: Boolean(logId) });
  }
});
