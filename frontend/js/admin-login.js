(() => {
  const form = document.querySelector("#admin-login-form");
  if (!form) return;

  const feedback = form.querySelector("[data-login-feedback]");
  const submitButton = form.querySelector('button[type="submit"]');
  const params = new URLSearchParams(window.location.search);
  const clientConfig = window.supabaseConfig;
  const supabaseApi = window.supabase;
  let isSubmitting = false;

  const showFeedback = (message, state) => {
    feedback.textContent = message;
    feedback.dataset.state = state;
  };

  const hasConfiguration = Boolean(
    clientConfig &&
    typeof clientConfig.projectUrl === "string" &&
    clientConfig.projectUrl.trim() &&
    typeof clientConfig.publishableKey === "string" &&
    clientConfig.publishableKey.trim() &&
    supabaseApi &&
    typeof supabaseApi.createClient === "function"
  );

  if (params.get("denied") === "1") {
    showFeedback("This account is not authorized to view bookings.", "error");
  }

  if (!hasConfiguration) {
    showFeedback("The admin sign-in service could not be loaded. Check the Supabase configuration and try again.", "error");
    submitButton.disabled = true;
    return;
  }

  const client = supabaseApi.createClient(clientConfig.projectUrl, clientConfig.publishableKey);

  const verifyCurrentAdmin = async () => {
    const { data: sessionData, error: sessionError } = await client.auth.getSession();
    if (sessionError || !sessionData.session) return;

    const { data: membership, error: membershipError } = await client
      .from("admin_users")
      .select("user_id")
      .eq("user_id", sessionData.session.user.id)
      .maybeSingle();

    if (!membershipError && membership) {
      window.location.replace("admin.html");
    } else if (!membershipError) {
      await client.auth.signOut();
    }
  };

  verifyCurrentAdmin().catch(() => {
    showFeedback("Admin access could not be verified. Please sign in again.", "error");
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (isSubmitting) return;

    isSubmitting = true;
    submitButton.disabled = true;
    submitButton.setAttribute("aria-busy", "true");
    showFeedback("", "");

    try {
      const email = form.querySelector("#admin-email").value.trim();
      const password = form.querySelector("#admin-password").value;
      const { data, error } = await client.auth.signInWithPassword({ email, password });
      if (error) throw error;

      const { data: membership, error: membershipError } = await client
        .from("admin_users")
        .select("user_id")
        .eq("user_id", data.user.id)
        .maybeSingle();

      if (membershipError) {
        await client.auth.signOut();
        showFeedback("Admin authorization is not configured yet. Apply the provided SQL migration and authorize your account.", "error");
        return;
      }

      if (!membership) {
        await client.auth.signOut();
        showFeedback("This account is not authorized to view bookings.", "error");
        return;
      }

      window.location.assign("admin.html");
    } catch (error) {
      console.error("Admin sign-in failed.", error);
      showFeedback("Sign-in failed. Check your email and password, then try again.", "error");
    } finally {
      isSubmitting = false;
      submitButton.disabled = false;
      submitButton.removeAttribute("aria-busy");
    }
  });
})();
