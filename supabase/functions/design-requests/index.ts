const bucket = "customer-design-requests";
const maxImageBytes = 5 * 1024 * 1024;
const allowedTypes = new Set(["image/jpeg", "image/png", "image/webp"]);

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

const settings = () => {
  const projectUrl = Deno.env.get("SUPABASE_URL")?.replace(/\/+$/, "");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!projectUrl || !serviceKey) throw new Error("Missing Supabase server configuration.");
  return { projectUrl, serviceKey };
};

const cors = (origin: string, allowed: boolean) => ({
  "Access-Control-Allow-Origin": allowed ? origin : "null",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Max-Age": "600",
  "Cache-Control": "no-store",
  Vary: "Origin"
});

const reply = (status: number, body: Record<string, unknown>, origin: string, allowed: boolean) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors(origin, allowed), "Content-Type": "application/json; charset=utf-8" }
  });

const errorText = (value: unknown, max: number, label: string) => {
  if (typeof value !== "string") throw new Error(`${label} is required.`);
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > max) throw new Error(`${label} is required and must be no more than ${max} characters.`);
  return trimmed;
};

const mimeFromBytes = (bytes: Uint8Array): string => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (
    bytes.length >= 33 &&
    [137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => bytes[index] === value)
  ) {
    let offset = 8;
    let hasImageData = false;
    let hasValidHeader = false;
    while (offset + 12 <= bytes.length) {
      const length = view.getUint32(offset);
      if (length > bytes.length - offset - 12) return "";
      const type = String.fromCharCode(...bytes.slice(offset + 4, offset + 8));
      if (offset === 8 && type === "IHDR" && length === 13) {
        hasValidHeader = view.getUint32(offset + 8) > 0 && view.getUint32(offset + 12) > 0;
      }
      if (type === "IDAT" && length > 0) hasImageData = true;
      offset += 12 + length;
      if (type === "IEND") {
        return hasValidHeader && hasImageData && length === 0 && offset === bytes.length
          ? "image/png"
          : "";
      }
    }
    return "";
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 255 &&
    bytes[1] === 216 &&
    bytes[bytes.length - 2] === 255 &&
    bytes[bytes.length - 1] === 217
  ) {
    let offset = 2;
    let hasFrame = false;
    while (offset < bytes.length - 2) {
      if (bytes[offset] !== 255) {
        offset += 1;
        continue;
      }
      while (offset < bytes.length && bytes[offset] === 255) offset += 1;
      const marker = bytes[offset++];
      if (marker === 0xda) {
        if (offset + 2 > bytes.length) return "";
        const scanLength = (bytes[offset] << 8) | bytes[offset + 1];
        if (scanLength < 6 || offset + scanLength >= bytes.length - 2) return "";
        return hasFrame ? "image/jpeg" : "";
      }
      if (marker === 0xd9) break;
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
      if (offset + 2 > bytes.length) return "";
      const segmentLength = (bytes[offset] << 8) | bytes[offset + 1];
      if (segmentLength < 2 || offset + segmentLength > bytes.length) return "";
      if (
        [0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker) &&
        segmentLength >= 8
      ) {
        const height = (bytes[offset + 3] << 8) | bytes[offset + 4];
        const width = (bytes[offset + 5] << 8) | bytes[offset + 6];
        hasFrame = width > 0 && height > 0;
      }
      offset += segmentLength;
    }
  }
  if (
    bytes.length >= 30 &&
    String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
    view.getUint32(4, true) === bytes.length - 8 &&
    String.fromCharCode(...bytes.slice(8, 12)) === "WEBP"
  ) {
    const chunkType = String.fromCharCode(...bytes.slice(12, 16));
    const chunkLength = view.getUint32(16, true);
    if (
      ["VP8 ", "VP8L", "VP8X"].includes(chunkType) &&
      chunkLength >= 10 &&
      chunkLength <= bytes.length - 20
    ) return "image/webp";
  }
  return "";
};

const safeOriginalName = (name: string, mimeType: string) => {
  const extension = mimeType === "image/jpeg" ? "jpg" : mimeType === "image/png" ? "png" : "webp";
  const base = name
    .normalize("NFKC")
    .replace(/\.[^.]+$/, "")
    .replace(/[^a-z0-9_-]+/gi, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 70);
  return `${base || "mehendi-reference"}.${extension}`;
};

const restHeaders = (serviceKey: string) => ({
  apikey: serviceKey,
  Authorization: `Bearer ${serviceKey}`,
  "Accept-Profile": "public",
  "Content-Profile": "public",
  "Content-Type": "application/json"
});

const storageHeaders = (serviceKey: string, contentType = "application/json") => ({
  apikey: serviceKey,
  Authorization: `Bearer ${serviceKey}`,
  "Content-Type": contentType
});

const cleanupRequestUploads = async (projectUrl: string, serviceKey: string, requestId: string) => {
  try {
    const response = await fetch(`${projectUrl}/storage/v1/object/${bucket}`, {
      method: "DELETE",
      headers: storageHeaders(serviceKey),
      body: JSON.stringify({ prefixes: [requestId] })
    });
    if (!response.ok) throw new Error(`Storage cleanup returned HTTP ${response.status}.`);
  } catch (error) {
    console.error("Unable to clean up private reference photo uploads.", {
      requestId,
      message: error instanceof Error ? error.message : "Unexpected Storage cleanup error."
    });
  }
};

const consumeRateLimit = async (projectUrl: string, serviceKey: string, ip: string) => {
  const secret = Deno.env.get("FORM_RATE_LIMIT_HASH_SECRET");
  if (!secret || secret.length < 32) throw new Error("Upload protection is not configured.");
  const cryptoKey = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const digest = await crypto.subtle.sign("HMAC", cryptoKey, new TextEncoder().encode(ip));
  const ipHash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  const response = await fetch(`${projectUrl}/rest/v1/rpc/consume_form_submission_rate_limit`, {
    method: "POST",
    headers: restHeaders(serviceKey),
    body: JSON.stringify({ p_ip_hash: ipHash, p_form_kind: "design_request" })
  });
  if (!response.ok) throw new Error("Secure form submissions are temporarily unavailable.");
  if (await response.json() !== true) throw new Error("Too many requests were submitted recently. Please wait and try again.");
};

const createSignedPhotoUrl = async (request: Request, body: Record<string, unknown>, origin: string, allowed: boolean) => {
  const { projectUrl, serviceKey } = settings();
  const bearer = request.headers.get("authorization") || "";
  const accessToken = bearer.replace(/^Bearer\s+/i, "");
  if (!accessToken || accessToken === serviceKey) return reply(401, { ok: false, message: "Admin sign-in is required." }, origin, allowed);

  const userResponse = await fetch(`${projectUrl}/auth/v1/user`, {
    headers: { apikey: serviceKey, Authorization: `Bearer ${accessToken}` }
  });
  if (!userResponse.ok) return reply(401, { ok: false, message: "Admin sign-in is required." }, origin, allowed);
  const user = await userResponse.json();
  const adminResponse = await fetch(
    `${projectUrl}/rest/v1/admin_users?user_id=eq.${encodeURIComponent(user.id)}&select=user_id&limit=1`,
    { headers: restHeaders(serviceKey) }
  );
  if (!adminResponse.ok) throw new Error("Admin authorization could not be verified.");
  if (!(await adminResponse.json()).length) return reply(403, { ok: false, message: "Only authorized admins can view these photos." }, origin, allowed);

  const imageId = typeof body.image_id === "string" ? body.image_id : "";
  const requestId = typeof body.request_id === "string" ? body.request_id : "";
  if (!/^[0-9a-f-]{36}$/i.test(imageId) || !/^[0-9a-f-]{36}$/i.test(requestId)) {
    return reply(400, { ok: false, message: "A valid reference photo was not selected." }, origin, allowed);
  }
  const imageResponse = await fetch(
    `${projectUrl}/rest/v1/design_request_images?id=eq.${encodeURIComponent(imageId)}&request_id=eq.${encodeURIComponent(requestId)}&select=storage_path,file_name&limit=1`,
    { headers: restHeaders(serviceKey) }
  );
  if (!imageResponse.ok) throw new Error("The reference photo could not be checked.");
  const [image] = await imageResponse.json();
  if (!image) return reply(404, { ok: false, message: "The reference photo was not found." }, origin, allowed);

  const signedOptions: Record<string, unknown> = { expiresIn: 60 };
  if (body.download === true) signedOptions.download = image.file_name;
  const signedResponse = await fetch(
    `${projectUrl}/storage/v1/object/sign/${bucket}/${image.storage_path.split("/").map(encodeURIComponent).join("/")}`,
    {
      method: "POST",
      headers: storageHeaders(serviceKey),
      body: JSON.stringify(signedOptions)
    }
  );
  if (!signedResponse.ok) throw new Error("A temporary photo link could not be created.");
  const signed = await signedResponse.json();
  const signedPath = String(signed.signedURL || "");
  const signedUrl = signedPath.startsWith("http")
    ? signedPath
    : `${projectUrl}/storage/v1${signedPath.startsWith("/") ? signedPath : `/${signedPath}`}`;
  return reply(200, { ok: true, url: signedUrl, expires_in: 60 }, origin, allowed);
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
    return new Response(null, { status: allowed ? 204 : 403, headers: cors(normalizedOrigin, allowed) });
  }
  if (request.method !== "POST") return reply(405, { ok: false, message: "Method not allowed." }, normalizedOrigin, allowed);
  if (!allowed) return reply(403, { ok: false, message: "Origin is not allowed." }, normalizedOrigin, false);

  try {
    const contentLength = Number(request.headers.get("content-length"));
    if (Number.isFinite(contentLength) && contentLength > 27 * 1024 * 1024) {
      return reply(413, { ok: false, message: "The request is too large. Each image must be no more than 5 MB." }, normalizedOrigin, allowed);
    }
    const contentType = request.headers.get("content-type") || "";
    if (!contentType.toLowerCase().startsWith("multipart/form-data")) {
      const body = await request.json();
      if (body?.action === "signed-url") return await createSignedPhotoUrl(request, body, normalizedOrigin, allowed);
      return reply(415, { ok: false, message: "The submitted request is not valid." }, normalizedOrigin, allowed);
    }

    const requestBytes = await request.arrayBuffer();
    if (requestBytes.byteLength > 27 * 1024 * 1024) {
      return reply(413, { ok: false, message: "The request is too large. Each image must be no more than 5 MB." }, normalizedOrigin, allowed);
    }
    const bufferedRequest = new Request(request.url, {
      method: "POST",
      headers: request.headers,
      body: requestBytes
    });
    const form = await bufferedRequest.formData();
    const action = form.get("action");
    if (action !== "submit") return reply(400, { ok: false, message: "Unsupported request action." }, normalizedOrigin, allowed);
    const payloadValue = form.get("payload");
    if (typeof payloadValue !== "string" || payloadValue.length > 12000) {
      return reply(400, { ok: false, message: "Please check the submitted form fields." }, normalizedOrigin, allowed);
    }

    let payload: Record<string, unknown>;
    try { payload = JSON.parse(payloadValue); } catch { return reply(400, { ok: false, message: "Please check the submitted form fields." }, normalizedOrigin, allowed); }
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      return reply(400, { ok: false, message: "Please check the submitted form fields." }, normalizedOrigin, allowed);
    }
    const customerName = errorText(payload.customer_name, 100, "Name");
    const phone = errorText(payload.phone, 40, "Phone number");
    const requirements = errorText(payload.customization_requirements, 4000, "Design requirements");
    if (typeof payload.website !== "string" || payload.website.length > 200) {
      return reply(400, { ok: false, message: "Please check the submitted form fields." }, normalizedOrigin, allowed);
    }
    if (payload.website.trim()) return reply(400, { ok: false, message: "This submission could not be accepted." }, normalizedOrigin, allowed);
    const submissionKey = typeof payload.submission_key === "string" ? payload.submission_key : "";
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(submissionKey)) {
      return reply(400, { ok: false, message: "Please refresh the page and submit your request again." }, normalizedOrigin, allowed);
    }
    const files = form.getAll("photos").filter((file): file is File => file instanceof File && file.size > 0);
    if (files.length > 5) return reply(400, { ok: false, message: "Choose no more than five reference photos." }, normalizedOrigin, allowed);

    const forwardedIp = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
      || request.headers.get("x-real-ip")?.trim()
      || "";
    if (!forwardedIp) return reply(503, { ok: false, message: "Secure form submissions are temporarily unavailable." }, normalizedOrigin, allowed);
    const { projectUrl, serviceKey } = settings();
    await consumeRateLimit(projectUrl, serviceKey, forwardedIp);

    const requestId = crypto.randomUUID();
    const uploadedPaths: string[] = [];
    const fileNames: string[] = [];
    const mimeTypes: string[] = [];
    const byteSizes: number[] = [];
    try {
      for (const file of files) {
        if (file.size > maxImageBytes) throw new Error(`${file.name} is larger than 5 MB.`);
        if (!allowedTypes.has(file.type)) throw new Error(`${file.name} must be a JPG, PNG or WebP image.`);
        const bytes = new Uint8Array(await file.arrayBuffer());
        const actualType = mimeFromBytes(bytes);
        if (actualType !== file.type) throw new Error(`${file.name} is not a valid ${file.type.replace("image/", "").toUpperCase()} image.`);
        const fileName = safeOriginalName(file.name, actualType);
        const storagePath = `${requestId}/${crypto.randomUUID()}-${fileName}`;
        const uploadResponse = await fetch(
          `${projectUrl}/storage/v1/object/${bucket}/${storagePath.split("/").map(encodeURIComponent).join("/")}`,
          {
            method: "POST",
            headers: { ...storageHeaders(serviceKey, actualType), "x-upsert": "false" },
            body: bytes
          }
        );
        if (!uploadResponse.ok) {
          console.error("Private reference photo upload failed.", { status: uploadResponse.status });
          throw new Error("A reference photo could not be uploaded. Please try again.");
        }
        uploadedPaths.push(storagePath);
        fileNames.push(fileName);
        mimeTypes.push(actualType);
        byteSizes.push(file.size);
      }

      const insertResponse = await fetch(`${projectUrl}/rest/v1/rpc/create_design_request_with_images`, {
        method: "POST",
        headers: restHeaders(serviceKey),
        body: JSON.stringify({
          p_customer_name: customerName,
          p_phone: phone,
          p_email: null,
          p_service: null,
          p_event_date: null,
          p_event_location: null,
          p_customization_requirements: requirements,
          p_additional_message: null,
          p_submission_key: submissionKey,
          p_request_id: requestId,
          p_image_paths: uploadedPaths,
          p_file_names: fileNames,
          p_mime_types: mimeTypes,
          p_byte_sizes: byteSizes
        })
      });
      if (!insertResponse.ok) {
        const insertError = await insertResponse.json().catch(() => ({}));
        console.error("Supabase rejected the custom design request.", {
          status: insertResponse.status,
          code: insertError.code || null,
          message: typeof insertError.message === "string" ? insertError.message.slice(0, 300) : null
        });
        throw new Error("We couldn’t submit your request. Please try again or contact us directly.");
      }
      const inserted = await insertResponse.json();
      if (inserted.created !== true) {
        await cleanupRequestUploads(projectUrl, serviceKey, requestId);
      }
      return reply(201, { ok: true, request_id: inserted.request_id, duplicate: inserted.created !== true }, normalizedOrigin, allowed);
    } catch (error) {
      await cleanupRequestUploads(projectUrl, serviceKey, requestId);
      throw error;
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "The request could not be submitted.";
    const status = /Too many requests/.test(message) ? 429
      : /Verification failed|not allowed/.test(message) ? 403
        : /required|valid|choose|larger than|must be|no more than|JPG, PNG|not a valid/i.test(message) ? 400
          : 503;
    console.error("Secure custom design request failed.", { message });
    return reply(status, { ok: false, message }, normalizedOrigin, allowed);
  }
});
