(() => {
  const app = document.querySelector("[data-admin-app]");
  const verification = document.querySelector("[data-verification-state]");
  const verificationMessage = document.querySelector("[data-verification-message]");
  if (!app || !verification || !verificationMessage) return;

  const config = window.supabaseConfig;
  const supabaseApi = window.supabase;
  const allowedStatuses = ["pending", "confirmed", "cancelled", "completed"];

  if (
    !config ||
    typeof config.projectUrl !== "string" ||
    !config.projectUrl.trim() ||
    typeof config.publishableKey !== "string" ||
    !config.publishableKey.trim() ||
    !supabaseApi ||
    typeof window.getSandySupabaseClient !== "function"
  ) {
    verificationMessage.textContent = "The Supabase connection could not be loaded. Check the existing Supabase configuration.";
    return;
  }

  const client = window.getSandySupabaseClient();
  const rowsElement = app.querySelector("[data-booking-rows]");
  const feedback = app.querySelector("[data-dashboard-feedback]");
  const emptyState = app.querySelector("[data-empty-state]");
  const searchInput = app.querySelector("#booking-search");
  const statusFilter = app.querySelector("#booking-status-filter");
  const refreshButton = app.querySelector("[data-refresh]");
  const logoutButton = app.querySelector("[data-logout]");
  const pendingBookingsCounter = app.querySelector("[data-count-pending-bookings]");
  let bookings = [];

  const showFeedback = (message, state) => {
    feedback.textContent = message;
    feedback.dataset.state = state || "";
  };

  const formatCell = (value) => value === null || value === undefined || value === "" ? "—" : String(value);

  const addTextCell = (row, value) => {
    const cell = document.createElement("td");
    cell.textContent = formatCell(value);
    row.append(cell);
    return cell;
  };

  const normalizeIndianPhoneNumber = (phone) => {
    const digits = String(phone || "").replace(/\D/g, "");
    const nationalNumber = digits.length === 10
      ? digits
      : digits.length === 12 && digits.startsWith("91")
        ? digits.slice(2)
        : "";

    return /^[6-9]\d{9}$/.test(nationalNumber) ? `91${nationalNumber}` : "";
  };

  const openWhatsAppConfirmation = (booking) => {
    const phoneNumber = normalizeIndianPhoneNumber(booking.phone);
    if (!phoneNumber) {
      showFeedback(`WhatsApp was not opened: ${formatCell(booking.customer_name)} has an invalid Indian mobile number.`, "error");
      return;
    }

    const message = [
      "🌸 Sandy's Mehndique 🌸",
      "",
      `Hello ${formatCell(booking.customer_name)}! ❤️`,
      "",
      "Your Mehendi booking is CONFIRMED! ✅",
      "",
      `Service: ${formatCell(booking.service)}`,
      `Date: ${formatCell(booking.event_date)}`,
      `Time: ${formatCell(booking.event_time) === "—" ? "To be confirmed" : formatCell(booking.event_time)}`,
      `Location: ${formatCell(booking.location) === "—" ? "To be confirmed" : formatCell(booking.location)}`,
      "",
      "Thank you for choosing Sandy's Mehndique!",
      "",
      "We look forward to making your special day beautiful. 🌸"
    ].join("\n");
    const url = `https://wa.me/${phoneNumber}?text=${encodeURIComponent(message)}`;
    window.open(url, "_blank", "noopener,noreferrer");
    showFeedback("WhatsApp opened with a confirmation draft. Review it and tap Send in WhatsApp to send.", "success");
  };

  const renderBookings = () => {
    pendingBookingsCounter.textContent = String(
      bookings.filter((booking) => booking.status === "pending").length
    );
    const query = searchInput.value.trim().toLocaleLowerCase();
    const selectedStatus = statusFilter.value;
    const visibleBookings = bookings.filter((booking) => {
      const matchesStatus = selectedStatus === "all" || booking.status === selectedStatus;
      const searchableText = [
        booking.customer_name,
        booking.phone,
        booking.service,
        booking.location
      ].filter(Boolean).join(" ").toLocaleLowerCase();
      return matchesStatus && searchableText.includes(query);
    });

    rowsElement.replaceChildren();
    visibleBookings.forEach((booking) => {
      const row = document.createElement("tr");
      addTextCell(row, booking.customer_name);
      addTextCell(row, booking.phone);
      addTextCell(row, booking.service);
      addTextCell(row, booking.event_date);
      addTextCell(row, booking.event_time);
      addTextCell(row, booking.location);

      const statusCell = document.createElement("td");
      const select = document.createElement("select");
      select.className = "admin-status-select";
      select.setAttribute("aria-label", `Change status for ${formatCell(booking.customer_name)} booking`);
      if (!allowedStatuses.includes(booking.status)) {
        const currentOption = document.createElement("option");
        currentOption.value = booking.status || "";
        currentOption.textContent = formatCell(booking.status);
        currentOption.selected = true;
        currentOption.disabled = true;
        select.append(currentOption);
      }
      allowedStatuses.forEach((status) => {
        const option = document.createElement("option");
        option.value = status;
        option.textContent = status.charAt(0).toUpperCase() + status.slice(1);
        select.append(option);
      });
      select.value = allowedStatuses.includes(booking.status) ? booking.status : "";
      select.addEventListener("change", () => updateBookingStatus(booking, select));
      statusCell.append(select);
      row.append(statusCell);

      const whatsappCell = document.createElement("td");
      if (booking.status === "confirmed") {
        const whatsappButton = document.createElement("button");
        whatsappButton.className = "admin-whatsapp-confirm";
        whatsappButton.type = "button";
        whatsappButton.textContent = "Send WhatsApp Confirmation";
        whatsappButton.addEventListener("click", () => openWhatsAppConfirmation(booking));
        whatsappCell.append(whatsappButton);
      }
      row.append(whatsappCell);
      rowsElement.append(row);
    });

    emptyState.hidden = visibleBookings.length > 0;
    emptyState.textContent = bookings.length === 0
      ? "No booking requests yet."
      : "No bookings match your search and status filter.";
  };

  const loadBookings = async () => {
    refreshButton.disabled = true;
    showFeedback("Loading bookings…", "");
    try {
      const allBookings = [];
      const pageSize = 500;
      let start = 0;

      while (true) {
        const { data, error } = await client
          .from("bookings")
          .select("id,customer_name,phone,service,event_date,event_time,location,status")
          .order("event_date", { ascending: true })
          .range(start, start + pageSize - 1);
        if (error) throw error;

        allBookings.push(...data);
        if (data.length < pageSize) break;
        start += pageSize;
      }

      bookings = allBookings;
      renderBookings();
      showFeedback(`${bookings.length} booking${bookings.length === 1 ? "" : "s"} loaded.`, "success");
    } catch (error) {
      console.error("Unable to load booking requests.", error);
      showFeedback("Bookings could not be loaded. Check the admin SQL migration and your connection, then try again.", "error");
    } finally {
      refreshButton.disabled = false;
    }
  };

  let bookingReloadTimer = 0;
  const scheduleBookingReload = () => {
    window.clearTimeout(bookingReloadTimer);
    bookingReloadTimer = window.setTimeout(() => {
      loadBookings().catch((error) => console.error("Unable to refresh bookings after a realtime update.", error));
    }, 250);
  };

  const startBookingRealtime = () => {
    client.channel("admin-bookings")
      .on("postgres_changes", { event: "*", schema: "public", table: "bookings" }, scheduleBookingReload)
      .subscribe((status) => {
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          console.error("Admin booking realtime subscription failed.", status);
        }
      });
  };

  const updateBookingStatus = async (booking, select) => {
    const previousStatus = booking.status;
    const nextStatus = select.value;
    if (!allowedStatuses.includes(nextStatus)) {
      select.value = previousStatus;
      return;
    }

    select.disabled = true;
    showFeedback("Saving status…", "");
    try {
      const { data, error } = await client
        .from("bookings")
        .update({ status: nextStatus })
        .eq("id", booking.id)
        .select("id")
        .maybeSingle();
      if (error) throw error;
      if (!data) throw new Error("The booking was not found or could not be updated.");

      booking.status = nextStatus;
      renderBookings();
      showFeedback("Booking status updated.", "success");
    } catch (error) {
      console.error("Unable to update booking status.", error);
      select.value = previousStatus;
      showFeedback("The booking status could not be updated. Please try again.", "error");
    } finally {
      select.disabled = false;
    }
  };

  const verifyAdminAndStart = async () => {
    const { data: sessionData, error: sessionError } = await client.auth.getSession();
    if (sessionError) throw sessionError;
    if (!sessionData.session) {
      window.location.replace("admin-login.html");
      return;
    }

    const { data: membership, error: membershipError } = await client
      .from("admin_users")
      .select("user_id")
      .eq("user_id", sessionData.session.user.id)
      .maybeSingle();

    if (membershipError) {
      verificationMessage.textContent = "Admin access could not be verified. Apply the provided SQL migration, authorize your account, and try again.";
      return;
    }
    if (!membership) {
      await client.auth.signOut();
      window.location.replace("admin-login.html?denied=1");
      return;
    }

    verification.hidden = true;
    app.hidden = false;
    startBookingRealtime();
    window.dispatchEvent(new CustomEvent("sandy:admin-ready"));
    await loadBookings();
  };

  searchInput.addEventListener("input", renderBookings);
  statusFilter.addEventListener("change", renderBookings);
  refreshButton.addEventListener("click", () => {
    loadBookings();
    window.dispatchEvent(new CustomEvent("sandy:admin-refresh"));
  });
  logoutButton.addEventListener("click", async () => {
    logoutButton.disabled = true;
    const { error } = await client.auth.signOut();
    if (error) {
      console.error("Admin sign-out failed.", error);
      showFeedback("Could not sign out. Please try again.", "error");
      logoutButton.disabled = false;
      return;
    }
    window.location.replace("admin-login.html");
  });

  verifyAdminAndStart().catch((error) => {
    console.error("Admin access verification failed.", error);
    verificationMessage.textContent = "Admin access could not be verified. Check your connection and sign in again.";
  });
})();
