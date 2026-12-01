(() => {
  const isLocalDevelopment = ["localhost", "127.0.0.1"].includes(window.location.hostname);
  const supabase = window.supabaseConfig;
  const projectUrl = typeof supabase?.projectUrl === "string" ? supabase.projectUrl.replace(/\/+$/, "") : "";
  const publishableKey = typeof supabase?.publishableKey === "string" ? supabase.publishableKey : "";

  window.formSecurityConfig = Object.freeze({
    mode: isLocalDevelopment ? "development" : "production",
    publicSubmissionEndpoint: projectUrl ? `${projectUrl}/functions/v1/public-submissions` : "",
    publicSubmissionApiKey: publishableKey,
    designRequestEndpoint: projectUrl ? `${projectUrl}/functions/v1/design-requests` : "",
    designRequestApiKey: publishableKey
  });
})();
