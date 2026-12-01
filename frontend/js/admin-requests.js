(() => {
  const designRows = document.querySelector("[data-design-request-rows]");
  const enquiryRows = document.querySelector("[data-enquiry-rows]");
  const designFeedback = document.querySelector("[data-design-requests-feedback]");
  const enquiryFeedback = document.querySelector("[data-enquiries-feedback]");
  const notificationRows = document.querySelector("[data-notification-rows]");
  const notificationFeedback = document.querySelector("[data-notification-feedback]");
  const designCounter = document.querySelector("[data-count-new-design-requests]");
  const enquiryCounter = document.querySelector("[data-count-new-enquiries]");
  const designSearch = document.querySelector("#design-request-search");
  const designStatusFilter = document.querySelector("#design-request-status-filter");
  const photoDialog = document.querySelector("[data-design-photo-dialog]");
  const photoDialogImage = document.querySelector("[data-design-photo-image]");
  const photoDialogCaption = document.querySelector("[data-design-photo-caption]");
  const photoDialogDownload = document.querySelector("[data-design-photo-download]");
  if (!designRows || !enquiryRows || !designFeedback || !enquiryFeedback) return;
  let designRequests = [];
  let activePhoto = null;

  const setFeedback = (element, message, state) => {
    element.textContent = message;
    element.dataset.state = state;
    element.classList.toggle("is-visible", Boolean(message));
  };

  const appendCell = (row, value, className) => {
    const cell = document.createElement("td");
    cell.textContent = value === null || value === undefined || value === "" ? "—" : String(value);
    if (className) cell.className = className;
    row.append(cell);
    return cell;
  };

  const formatDate = (value) => {
    if (!value) return "—";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleDateString();
  };

  const formatDateTime = (value) => {
    if (!value) return "—";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString();
  };

  const displayStatus = (status) => status === "in_progress" ? "Under Review"
    : String(status || "").replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());

  const normalizeIndianPhoneNumber = (phone) => {
    const digits = String(phone || "").replace(/\D/g, "");
    const nationalNumber = digits.length === 10
      ? digits
      : digits.length === 12 && digits.startsWith("91")
        ? digits.slice(2)
        : "";
    return /^[6-9]\d{9}$/.test(nationalNumber) ? `91${nationalNumber}` : "";
  };

  const createActionButton = (label, className, onClick) => {
    const button = document.createElement("button");
    button.className = className;
    button.type = "button";
    button.textContent = label;
    button.addEventListener("click", onClick);
    return button;
  };

  const describeError = (error) => {
    const message = error?.message || "Unexpected Supabase error.";
    return error?.code ? `${message} (${error.code})` : message;
  };

  const requestSignedPhotoUrl = async (request, image, download) => {
    const client = window.getSandySupabaseClient();
    const { data: sessionData, error: sessionError } = await client.auth.getSession();
    if (sessionError) throw sessionError;
    if (!sessionData.session) throw new Error("Your admin session has expired. Sign in again.");
    const response = await fetch(`${window.supabaseConfig.projectUrl.replace(/\/+$/, "")}/functions/v1/design-requests`, {
      method: "POST",
      headers: {
        apikey: window.supabaseConfig.publishableKey,
        Authorization: `Bearer ${sessionData.session.access_token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        action: "signed-url",
        request_id: request.id,
        image_id: image.id,
        download
      })
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || result.ok !== true || typeof result.url !== "string") {
      throw new Error(result.message || "A temporary reference photo link could not be created.");
    }
    return result.url;
  };

  const showReferencePhoto = async (request, image, button) => {
    button.disabled = true;
    setFeedback(designFeedback, "Opening a secure photo preview…", "info");
    try {
      const signedUrl = await requestSignedPhotoUrl(request, image, false);
      activePhoto = { request, image };
      photoDialogImage.src = signedUrl;
      photoDialogImage.alt = `Reference photo from ${request.customer_name}`;
      photoDialogCaption.textContent = image.file_name;
      photoDialog.showModal();
      setFeedback(designFeedback, "", "success");
    } catch (error) {
      console.error("Unable to create a secure reference photo preview URL.", error);
      setFeedback(designFeedback, "The reference photo could not be opened. Check the Edge Function configuration and admin access.", "error");
    } finally {
      button.disabled = false;
    }
  };

  const downloadReferencePhoto = async (request, image, button) => {
    button.disabled = true;
    try {
      const signedUrl = await requestSignedPhotoUrl(request, image, true);
      const link = document.createElement("a");
      link.href = signedUrl;
      link.download = image.file_name;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      document.body.append(link);
      link.click();
      link.remove();
      setFeedback(designFeedback, "The private reference photo download has started.", "success");
    } catch (error) {
      console.error("Unable to create a secure reference photo download URL.", error);
      setFeedback(designFeedback, "The reference photo could not be downloaded. Please try again.", "error");
    } finally {
      button.disabled = false;
    }
  };

  if (photoDialog && photoDialogDownload) {
    photoDialog.querySelector("[data-design-photo-close]").addEventListener("click", () => photoDialog.close());
    photoDialog.addEventListener("click", (event) => {
      if (event.target === photoDialog) photoDialog.close();
    });
    photoDialog.addEventListener("close", () => { photoDialogImage.removeAttribute("src"); });
    photoDialogDownload.addEventListener("click", async () => {
      if (!activePhoto) return;
      photoDialogDownload.disabled = true;
      try {
        const signedUrl = await requestSignedPhotoUrl(activePhoto.request, activePhoto.image, true);
        const link = document.createElement("a");
        link.href = signedUrl;
        link.download = activePhoto.image.file_name;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        document.body.append(link);
        link.click();
        link.remove();
      } catch (error) {
        console.error("Unable to create a secure reference photo download URL.", error);
        setFeedback(designFeedback, "The reference photo could not be downloaded. Please try again.", "error");
      } finally {
        photoDialogDownload.disabled = false;
      }
    });
  }

  const isValidEmail = (email) => /^[A-Za-z0-9_%+-]+(?:\.[A-Za-z0-9_%+-]+)*@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+$/.test(email);

  const openEmailReply = (enquiry, feedback = enquiryFeedback) => {
    const email = String(enquiry.email || "").trim();
    if (!isValidEmail(email)) {
      setFeedback(feedback, "This customer has an invalid email address, so no reply draft was opened.", "error");
      return;
    }

    const customerName = String(enquiry.name || "there");
    const topic = String(enquiry.topic || "your enquiry");
    const subject = `Re: Sandy's Mehndique – ${topic}`;
    const body = [
      `Hello ${customerName},`,
      "",
      "Thank you for contacting Sandy's Mehndique!",
      "",
      `Regarding your enquiry about ${topic}, we would be happy to assist you.`,
      "",
      "[Add your response here]",
      "",
      "Warm regards,",
      "Sandy's Mehndique",
      "Trichy, Tamil Nadu"
    ].join("\n");
    const emailLink = document.createElement("a");
    emailLink.href = `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    emailLink.hidden = true;
    emailLink.setAttribute("aria-hidden", "true");
    document.body.append(emailLink);
    emailLink.click();
    emailLink.remove();
    setFeedback(feedback, "Email draft prepared. Send it manually, then update the request status if appropriate.", "success");
  };

  const createStatusSelect = (record, tableName, options, feedback, onSaved) => {
    const select = document.createElement("select");
    select.className = "admin-status-select";
    select.setAttribute("aria-label", `Change status for ${tableName === "enquiries" ? "enquiry" : "design request"}`);
    options.forEach(([value, label]) => {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = label;
      select.append(option);
    });
    select.value = record.status;
    select.addEventListener("change", async () => {
      const previousStatus = record.status;
      const nextStatus = select.value;
      select.disabled = true;
      try {
        const { data, error } = await window.getSandySupabaseClient()
          .from(tableName)
          .update({ status: nextStatus })
          .eq("id", record.id)
          .select("id")
          .maybeSingle();
        if (error) throw error;
        if (!data) throw new Error(`The ${tableName === "enquiries" ? "enquiry" : "design request"} could not be updated.`);
        record.status = nextStatus;
        onSaved();
        setFeedback(feedback, "Status updated.", "success");
      } catch (error) {
        console.error(`Unable to update ${tableName} status.`, {
          message: error?.message || String(error),
          code: error?.code,
          details: error?.details
        });
        select.value = previousStatus;
        setFeedback(feedback, "The status could not be updated. Please try again.", "error");
      } finally {
        select.disabled = false;
      }
    });
    return select;
  };

  const loadAll = async (client, table, columns) => {
    const records = [];
    const pageSize = 500;
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await client
        .from(table)
        .select(columns)
        .order("created_at", { ascending: false })
        .range(offset, offset + pageSize - 1);
      if (error) throw error;
      records.push(...data);
      if (data.length < pageSize) return records;
    }
  };

  const renderDesignRequests = (records) => {
    designRows.replaceChildren();
    designCounter.textContent = String(records.filter((request) => request.status === "new").length);
    const query = designSearch.value.trim().toLocaleLowerCase();
    const selectedStatus = designStatusFilter.value;
    const visibleRecords = records.filter((request) => {
      const status = request.status === "in_progress" ? "under_review" : request.status;
      const searchableText = [
        request.customer_name, request.phone, request.email, request.service, request.event_location,
        request.customization_requirements, request.design_notes, request.couple_initials,
        request.favourite_motifs, request.preferred_style, request.additional_message, request.id
      ].filter(Boolean).join(" ").toLocaleLowerCase();
      return (selectedStatus === "all" || status === selectedStatus) && searchableText.includes(query);
    });
    if (!visibleRecords.length) {
      const row = document.createElement("tr");
      const cell = appendCell(row, records.length ? "No design requests match your search and status filter." : "No design requests yet.", "admin-empty-state");
      cell.colSpan = 12;
      designRows.append(row);
      return;
    }

    visibleRecords.forEach((request) => {
      const row = document.createElement("tr");
      appendCell(row, request.customer_name);
      appendCell(row, request.phone);
      appendCell(row, request.email);
      appendCell(row, request.service);
      appendCell(row, formatDate(request.event_date));
      appendCell(row, request.event_location, "admin-request-long-text");
      const photosCell = document.createElement("td");
      if (request.images.length) {
        request.images.forEach((image) => {
          const photoCard = document.createElement("div");
          photoCard.className = "admin-reference-photo";
          const viewButton = createActionButton("", "admin-reference-photo-preview", () => showReferencePhoto(request, image, viewButton));
          if (image.preview_url) {
            const thumbnail = document.createElement("img");
            thumbnail.src = image.preview_url;
            thumbnail.alt = `Reference photo from ${request.customer_name}`;
            thumbnail.loading = "lazy";
            viewButton.append(thumbnail);
          } else {
            viewButton.textContent = "Preview";
          }
          viewButton.setAttribute("aria-label", `Enlarge ${image.file_name}`);
          const downloadButton = createActionButton("Download", "admin-email-reply", () => downloadReferencePhoto(request, image, downloadButton));
          downloadButton.setAttribute("aria-label", `Download ${image.file_name}`);
          photoCard.append(viewButton, downloadButton);
          photosCell.append(photoCard);
        });
      } else {
        photosCell.textContent = Number(request.reference_photo_count) > 0
          ? "Reference photo metadata unavailable"
          : "No photos";
      }
      row.append(photosCell);
      const oldRequestDetails = [
        request.design_notes,
        request.additional_message,
        request.couple_initials && `Couple initials: ${request.couple_initials}`,
        request.favourite_motifs && `Favourite motifs: ${request.favourite_motifs}`,
        request.preferred_style && `Preferred style: ${request.preferred_style}`
      ].filter(Boolean).join("\n");
      appendCell(row, request.customization_requirements || oldRequestDetails, "admin-request-long-text");
      appendCell(row, request.id);
      appendCell(row, formatDateTime(request.created_at));
      const statusCell = document.createElement("td");
      statusCell.append(createStatusSelect(
        request,
        "design_requests",
        [["new", "New"], ["under_review", "Under Review"], ["in_progress", "Under Review"], ["accepted", "Accepted"], ["rejected", "Rejected"], ["completed", "Completed"]],
        designFeedback,
        () => {
          designCounter.textContent = String(records.filter((entry) => entry.status === "new").length);
          renderDesignRequests(records);
        }
      ));
      row.append(statusCell);

      const contactCell = document.createElement("td");
      const phone = String(request.phone || "").replace(/[^\d+]/g, "");
      if (phone) {
        const callLink = document.createElement("a");
        callLink.className = "admin-email-reply";
        callLink.href = `tel:${phone}`;
        callLink.textContent = "Call";
        contactCell.append(callLink);
      }
      const whatsappNumber = normalizeIndianPhoneNumber(request.phone);
      if (whatsappNumber) {
        const whatsappButton = createActionButton("WhatsApp", "admin-whatsapp-confirm", () => {
          const message = `Hello ${request.customer_name || "there"}, thank you for submitting your customized mehendi design request to Sandy's Mehndique. We have received your reference photos and will discuss your design requirements, pricing and availability with you.`;
          window.open(`https://wa.me/${whatsappNumber}?text=${encodeURIComponent(message)}`, "_blank", "noopener,noreferrer");
        });
        contactCell.append(whatsappButton);
      }
      const customerEmail = String(request.email || "").trim();
      if (isValidEmail(customerEmail)) {
        const emailLink = document.createElement("a");
        emailLink.className = "admin-email-reply";
        emailLink.href = `mailto:${encodeURIComponent(customerEmail)}?subject=${encodeURIComponent("Your customized mehendi design request")}&body=${encodeURIComponent(`Hello ${request.customer_name || "there"}, thank you for reaching out to Sandy's Mehndique. We would be happy to discuss your customized mehendi design requirements, pricing and availability with you.`)}`;
        emailLink.textContent = "Email";
        contactCell.append(emailLink);
      }
      row.append(contactCell);
      designRows.append(row);
    });
  };

  const renderNotifications = (records) => {
    notificationRows.replaceChildren();
    if (!records.length) {
      const row = document.createElement("tr");
      const cell = appendCell(row, "No notification attempts recorded yet.", "admin-empty-state");
      cell.colSpan = 5;
      notificationRows.append(row);
      return;
    }
    records.forEach((record) => {
      const row = document.createElement("tr");
      appendCell(row, record.source_table.replaceAll("_", " "));
      appendCell(row, record.record_id);
      appendCell(row, displayStatus(record.status));
      appendCell(row, record.last_error, "admin-request-long-text");
      appendCell(row, formatDateTime(record.updated_at));
      notificationRows.append(row);
    });
  };

  const renderEnquiries = (records) => {
    enquiryRows.replaceChildren();
    enquiryCounter.textContent = String(records.filter((enquiry) => enquiry.status === "new").length);
    if (!records.length) {
      const row = document.createElement("tr");
      const cell = appendCell(row, "No customer enquiries yet.", "admin-empty-state");
      cell.colSpan = 7;
      enquiryRows.append(row);
      return;
    }

    records.forEach((enquiry) => {
      const row = document.createElement("tr");
      appendCell(row, enquiry.name);
      appendCell(row, enquiry.email);
      appendCell(row, enquiry.topic);
      appendCell(row, enquiry.message, "admin-request-long-text");
      appendCell(row, formatDate(enquiry.created_at));
      const statusCell = document.createElement("td");
      statusCell.append(createStatusSelect(
        enquiry,
        "enquiries",
        [["new", "New"], ["replied", "Replied"], ["closed", "Closed"]],
        enquiryFeedback,
        () => {
          enquiryCounter.textContent = String(records.filter((entry) => entry.status === "new").length);
        }
      ));
      row.append(statusCell);

      const replyCell = document.createElement("td");
      const replyButton = document.createElement("button");
      replyButton.className = "admin-email-reply";
      replyButton.type = "button";
      replyButton.textContent = "Reply via Email";
      replyButton.addEventListener("click", () => openEmailReply(enquiry));
      replyCell.append(replyButton);
      row.append(replyCell);
      enquiryRows.append(row);
    });
  };

  const loadRequests = async () => {
    if (typeof window.getSandySupabaseClient !== "function") {
      const message = "The request service could not be loaded.";
      setFeedback(designFeedback, message, "error");
      setFeedback(enquiryFeedback, message, "error");
      return;
    }

    const client = window.getSandySupabaseClient();
    setFeedback(designFeedback, "Loading design requests…", "info");
    setFeedback(enquiryFeedback, "Loading customer enquiries…", "info");
    setFeedback(notificationFeedback, "Loading recent notification statuses…", "info");
    const results = await Promise.allSettled([
      loadAll(client, "design_requests", "id, customer_name, phone, email, service, event_date, event_location, customization_requirements, additional_message, couple_initials, favourite_motifs, preferred_style, design_notes, reference_photo_count, status, created_at"),
      loadAll(client, "enquiries", "id, name, email, topic, message, status, created_at"),
      loadAll(client, "design_request_images", "id, request_id, file_name, mime_type, byte_size, created_at"),
      client.from("notification_deliveries").select("id,source_table,record_id,status,last_error,updated_at").order("updated_at", { ascending: false }).limit(20)
    ]);

    if (results[0].status === "fulfilled") {
      const images = results[2].status === "fulfilled" ? results[2].value : [];
      const imagesByRequest = new Map();
      images.forEach((image) => {
        if (!imagesByRequest.has(image.request_id)) imagesByRequest.set(image.request_id, []);
        imagesByRequest.get(image.request_id).push(image);
      });
      designRequests = results[0].value.map((request) => ({ ...request, images: imagesByRequest.get(request.id) || [] }));
      renderDesignRequests(designRequests);
      await addPhotoPreviews();
      setFeedback(designFeedback, "", "success");
      if (results[2].status === "rejected") {
        console.error("Unable to load custom design reference photo metadata.", results[2].reason);
        setFeedback(designFeedback, "Design requests loaded, but photo metadata could not be loaded. Confirm the private image migration and admin access.", "error");
      }
    } else {
      console.error("Unable to load design requests.", results[0].reason);
      designCounter.textContent = "—";
      setFeedback(designFeedback, `Could not load design requests: ${describeError(results[0].reason)}. Confirm the customer requests and private photo migrations have been applied and this account is authorized.`, "error");
    }

    if (results[1].status === "fulfilled") {
      renderEnquiries(results[1].value);
      setFeedback(enquiryFeedback, "", "success");
    } else {
      console.error("Unable to load customer enquiries.", results[1].reason);
      enquiryCounter.textContent = "—";
      setFeedback(enquiryFeedback, `Could not load customer enquiries: ${describeError(results[1].reason)}. Confirm the customer requests migration has been applied and this account is authorized.`, "error");
    }
    if (results[3].status === "fulfilled" && !results[3].value.error) {
      renderNotifications(results[3].value.data || []);
      setFeedback(notificationFeedback, "", "success");
    } else {
      const reason = results[3].status === "rejected" ? results[3].reason : results[3].value.error;
      console.error("Unable to load notification delivery statuses.", reason);
      setFeedback(notificationFeedback, `Email delivery status is unavailable: ${describeError(reason)}. Confirm the notification migration and admin authorization.`, "error");
    }
  };

  const addPhotoPreviews = async () => {
    const photos = designRequests.flatMap((request) =>
      request.images.map(async (image) => {
        try {
          image.preview_url = await requestSignedPhotoUrl(request, image, false);
        } catch (error) {
          console.error("Unable to create a secure reference photo thumbnail URL.", {
            requestId: request.id,
            imageId: image.id,
            message: error?.message || String(error)
          });
        }
      })
    );
    await Promise.all(photos);
    renderDesignRequests(designRequests);
  };

  let reloadTimer = 0;
  const scheduleReload = () => {
    window.clearTimeout(reloadTimer);
    reloadTimer = window.setTimeout(() => {
      loadRequests().catch((error) => console.error("Unable to refresh admin requests.", error));
    }, 250);
  };

  designSearch.addEventListener("input", () => renderDesignRequests(designRequests));
  designStatusFilter.addEventListener("change", () => renderDesignRequests(designRequests));
  window.addEventListener("sandy:admin-ready", () => {
    loadRequests().catch((error) => {
      console.error("Unable to load admin customer requests.", error);
    });
    const client = window.getSandySupabaseClient();
    client.channel("admin-customer-requests")
      .on("postgres_changes", { event: "*", schema: "public", table: "design_requests" }, scheduleReload)
      .on("postgres_changes", { event: "*", schema: "public", table: "design_request_images" }, scheduleReload)
      .on("postgres_changes", { event: "*", schema: "public", table: "enquiries" }, scheduleReload)
      .on("postgres_changes", { event: "*", schema: "public", table: "notification_deliveries" }, scheduleReload)
      .subscribe((status) => {
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          console.error("Admin request realtime subscription failed.", status);
        }
      });
  }, { once: true });

  window.addEventListener("sandy:admin-refresh", scheduleReload);
})();
