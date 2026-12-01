(() => {
  window.supabaseConfig = Object.freeze({
    projectUrl: "https://stcvctiwphkkzmdqzrxz.supabase.co", // Paste the Project URL from Supabase Project Settings > API.
    publishableKey: "sb_publishable_2GCc0uVEikWDruagaXCitw_LC7TGudu" // Paste the publishable key (sb_publishable_...) from the same page.
  });

  let sharedClient;
  window.getSandySupabaseClient = () => {
    if (sharedClient) return sharedClient;

    const config = window.supabaseConfig;
    if (
      !window.supabase ||
      typeof window.supabase.createClient !== "function" ||
      !config?.projectUrl ||
      !config?.publishableKey
    ) {
      throw new Error("Supabase is not configured or its client library is unavailable.");
    }

    sharedClient = window.supabase.createClient(config.projectUrl, config.publishableKey);
    return sharedClient;
  };
})();
