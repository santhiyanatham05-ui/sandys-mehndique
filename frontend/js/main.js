(() => {
  const menuToggle = document.querySelector(".menu-toggle");
  const primaryNav = document.querySelector(".primary-nav");

  if (menuToggle && primaryNav) {
    menuToggle.addEventListener("click", () => {
      const isExpanded = menuToggle.getAttribute("aria-expanded") === "true";
      menuToggle.setAttribute("aria-expanded", String(!isExpanded));
      menuToggle.setAttribute("aria-label", isExpanded ? "Open navigation" : "Close navigation");
      primaryNav.classList.toggle("is-open", !isExpanded);
    });

    primaryNav.addEventListener("click", (event) => {
      if (event.target.closest("a")) {
        menuToggle.setAttribute("aria-expanded", "false");
        menuToggle.setAttribute("aria-label", "Open navigation");
        primaryNav.classList.remove("is-open");
      }
    });
  }

  document.querySelectorAll("[data-current-year]").forEach((element) => {
    element.textContent = new Date().getFullYear();
  });

  const business = window.businessConfig;
  if (business) {
    const businessLinks = {
      instagram: business.instagramUrl,
      whatsapp: business.whatsappNumber
        ? `https://wa.me/${business.whatsappNumber.replace(/\D/g, "")}`
        : "",
      phone: business.phoneNumber
        ? `tel:${business.phoneNumber.replace(/[^\d+]/g, "")}`
        : "",
      email: business.email ? `mailto:${business.email}` : "",
      location: business.location
        ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(business.location)}`
        : ""
    };
    const businessLinkLabels = {
      instagram: "Open Sandy's Mehndique on Instagram",
      whatsapp: "Message Sandy's Mehndique on WhatsApp",
      phone: "Call Sandy's Mehndique",
      email: "Email Sandy's Mehndique",
      location: "View Sandy's Mehndique location"
    };
    const businessValues = {
      name: business.name,
      tagline: business.tagline,
      instagramHandle: business.instagramHandle,
      whatsappDisplay: business.phoneNumber,
      phoneNumber: business.phoneNumber,
      email: business.email,
      location: business.location
    };

    document.querySelectorAll("[data-business-name]").forEach((element) => {
      element.textContent = business.name;
    });
    document.querySelectorAll("[data-business-tagline]").forEach((element) => {
      element.textContent = business.tagline;
    });
    document.querySelectorAll("[data-business-value]").forEach((element) => {
      const value = businessValues[element.dataset.businessValue] || "";
      element.textContent = value;
      if (!value) element.hidden = true;
    });
    document.querySelectorAll("[data-business-link]").forEach((element) => {
      const href = businessLinks[element.dataset.businessLink] || "";
      if (!href) {
        element.hidden = true;
        return;
      }
      element.href = href;
      element.hidden = false;
      element.setAttribute("aria-label", businessLinkLabels[element.dataset.businessLink]);
      if (["instagram", "whatsapp", "location"].includes(element.dataset.businessLink)) {
        element.target = "_blank";
        element.rel = "noopener noreferrer";
      }
    });
    document.querySelectorAll("[data-business-contact]").forEach((element) => {
      if (!businessLinks[element.dataset.businessContact]) element.hidden = true;
    });
    document.querySelectorAll("[data-business-copyright]").forEach((element) => {
      element.textContent = `© ${new Date().getFullYear()} ${business.name}. All rights reserved.`;
    });
  }

  const homeHeroSlides = document.querySelector("[data-home-hero-slides]");
  const homeGallery = document.querySelector("[data-home-gallery]");
  const homeGalleryStatus = document.querySelector("[data-home-gallery-status]");

  if (homeHeroSlides) {
    const heroCurrent = document.querySelector("[data-hero-current]");
    const heroTotal = document.querySelector("[data-hero-total]");
    const heroCount = document.querySelector(".hero-count");
    const slideshowImageUrl = (path) =>
      `images/${path.split("/").map(encodeURIComponent).join("/")}`;
    const supportedImage = /\.(png|jpe?g|webp)$/i;

    fetch("slideshow-images.json")
      .then((response) => {
        if (!response.ok) throw new Error(`Slideshow manifest request failed: ${response.status}`);
        return response.json();
      })
      .then((manifest) => {
        if (!manifest || !Array.isArray(manifest.images)) {
          throw new Error("Slideshow manifest must contain an images array.");
        }

        const imagePaths = manifest.images.filter(
          (path) => typeof path === "string" && supportedImage.test(path)
        );
        return Promise.all(imagePaths.map((path) => {
          const image = document.createElement("img");
          image.src = slideshowImageUrl(path);
          image.alt = "";
          image.decoding = "async";
          return image.decode()
            .then(() => image)
            .catch((error) => {
              console.warn(`Skipping unavailable slideshow image: ${path}`, error);
              return null;
            });
        }));
      })
      .then((images) => {
        const validImages = images.filter(Boolean);
        if (validImages.length === 0) {
          if (heroCount) heroCount.hidden = true;
          return;
        }

        validImages.forEach((image, index) => {
          const slide = document.createElement("div");
          slide.className = `hero-slide${index === 0 ? " is-active" : ""}`;
          slide.append(image);
          homeHeroSlides.append(slide);
        });

        if (heroCurrent) heroCurrent.textContent = "01";
        if (heroTotal) heroTotal.textContent = String(validImages.length).padStart(2, "0");
        if (validImages.length > 1 && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
          let activeSlide = 0;
          window.setInterval(() => {
            homeHeroSlides.children[activeSlide].classList.remove("is-active");
            activeSlide = (activeSlide + 1) % validImages.length;
            homeHeroSlides.children[activeSlide].classList.add("is-active");
            if (heroCurrent) heroCurrent.textContent = String(activeSlide + 1).padStart(2, "0");
          }, 5000);
        }
      })
      .catch((error) => {
        console.error("Unable to load homepage slideshow photos.", error);
        if (heroCount) heroCount.hidden = true;
      });
  }

  if (homeHeroSlides && homeGallery && homeGalleryStatus) {
    const imageUrl = (path) => `images/${path.split("/").map(encodeURIComponent).join("/")}`;
    const supportedImage = /\.(png|jpe?g|webp)$/i;

    fetch("gallery-images.json")
      .then((response) => {
        if (!response.ok) throw new Error(`Gallery manifest request failed: ${response.status}`);
        return response.json();
      })
      .then((manifest) => {
        if (!manifest || !Array.isArray(manifest.categories)) {
          throw new Error("Gallery manifest must contain a categories array.");
        }

        const categories = manifest.categories.map((category) => {
          if (!category.id || !category.name || !Array.isArray(category.images)) {
            throw new Error("Gallery manifest contains an invalid category.");
          }
          return {
            ...category,
            images: category.images.filter((path) => typeof path === "string" && supportedImage.test(path))
          };
        });
        categories.forEach((category) => {
          const card = document.createElement("a");
          card.className = "preview-image home-gallery-card";
          card.href = `gallery.html?category=${encodeURIComponent(category.id)}`;
          card.setAttribute("aria-label", `View ${category.name} photos in the gallery`);

          if (category.images.length > 0) {
            const image = document.createElement("img");
            image.src = imageUrl(category.images[0]);
            image.alt = `${category.name} mehendi design`;
            image.loading = "lazy";
            image.decoding = "async";
            const caption = document.createElement("span");
            caption.textContent = category.name;
            const arrow = document.createElement("i");
            arrow.setAttribute("aria-hidden", "true");
            arrow.textContent = "↗";
            caption.append(arrow);
            card.append(image, caption);
          } else {
            card.classList.add("home-gallery-card-empty");
            const categoryName = document.createElement("strong");
            categoryName.textContent = category.name;
            const message = document.createElement("span");
            message.textContent = "Photos coming soon";
            card.append(categoryName, message);
          }
          homeGallery.append(card);
        });

        homeGalleryStatus.hidden = true;
      })
      .catch((error) => {
        console.error("Unable to load homepage gallery photos.", error);
        homeGalleryStatus.textContent = "Gallery photos could not be loaded. Please refresh the page to try again.";
      });
  }

  const lightbox = document.querySelector(".lightbox");
  const galleryGrid = document.querySelector("[data-gallery-grid]");
  const galleryStatus = document.querySelector("[data-gallery-status]");

  if (lightbox && galleryGrid && galleryStatus) {
    const lightboxImage = lightbox.querySelector("img");
    const lightboxCaption = lightbox.querySelector("p");
    const closeButton = lightbox.querySelector(".lightbox-close");
    const previousButton = lightbox.querySelector(".lightbox-prev");
    const nextButton = lightbox.querySelector(".lightbox-next");
    const lightboxDownloadButton = lightbox.querySelector(".gallery-download-preview");
    const galleryBack = document.querySelector("[data-gallery-back]");
    const galleryHeading = document.querySelector("[data-gallery-heading]");
    const gallerySubtitle = document.querySelector("[data-gallery-subtitle]");
    const imageUrl = (path) => /^https?:\/\//i.test(path)
      ? path
      : `images/${path.split("/").map(encodeURIComponent).join("/")}`;
    const supportedImage = /\.(png|jpe?g|webp)$/i;
    let categories = [];
    let activeCategory = null;
    let activeImages = [];
    let activeImageIndex = 0;

    const downloadGalleryImage = async (path, category, index) => {
      const source = imageUrl(path);
      const extension = new URL(source, window.location.href).pathname.split(".").pop().toLowerCase();
      const safeCategory = category.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      const fileName = `${safeCategory}-mehendi-design-${String(index + 1).padStart(3, "0")}.${extension}`;
      galleryStatus.hidden = false;
      galleryStatus.textContent = "Preparing your photo…";
      try {
        const response = await fetch(source, { mode: "cors", credentials: "omit" });
        if (!response.ok) throw new Error(`Image download returned ${response.status}.`);
        const blob = await response.blob();
        const objectUrl = URL.createObjectURL(blob);
        const downloadLink = document.createElement("a");
        downloadLink.href = objectUrl;
        downloadLink.download = fileName;
        downloadLink.hidden = true;
        document.body.append(downloadLink);
        downloadLink.click();
        downloadLink.remove();
        window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
        galleryStatus.textContent = "Photo download started.";
      } catch (error) {
        console.warn("Direct gallery photo download is unavailable; offering the original image.", error);
        galleryStatus.replaceChildren(document.createTextNode("This browser could not download the photo directly. "));
        const fallback = document.createElement("a");
        fallback.href = source;
        fallback.target = "_blank";
        fallback.rel = "noopener noreferrer";
        fallback.textContent = "Open original image";
        galleryStatus.append(fallback);
      }
    };

    const createPhotoCard = (category, path, index) => {
      const imagePath = imageUrl(path);
      const card = document.createElement("article");
      card.className = "gallery-item";
      card.dataset.category = category.id;
      card.dataset.full = imagePath;
      const previewButton = document.createElement("button");
      previewButton.className = "gallery-photo-open";
      previewButton.type = "button";
      previewButton.setAttribute("aria-label", `Preview ${category.name} photo ${index + 1}`);

      const image = document.createElement("img");
      image.src = imagePath;
      image.alt = `${category.name} mehendi design`;
      image.loading = "lazy";
      image.decoding = "async";
      previewButton.append(image);
      const downloadButton = document.createElement("button");
      downloadButton.className = "gallery-download";
      downloadButton.type = "button";
      downloadButton.textContent = "↓";
      downloadButton.title = "Download original photo";
      downloadButton.setAttribute("aria-label", `Download ${category.name} photo ${index + 1}`);
      downloadButton.addEventListener("click", () => downloadGalleryImage(path, category.name, index));
      card.append(previewButton, downloadButton);
      return card;
    };

    const createCategoryCard = (category) => {
      const card = document.createElement("button");
      card.className = "gallery-category-card";
      card.type = "button";
      card.dataset.category = category.id;
      card.setAttribute("aria-label", `View ${category.name} designs`);

      if (category.images.length === 0) {
        card.classList.add("gallery-category-card-empty");
        const text = document.createElement("span");
        const name = document.createElement("strong");
        name.textContent = category.name;
        const message = document.createElement("span");
        message.textContent = "Photos coming soon";
        text.append(name, message);
        card.append(text);
        return card;
      }

      const image = document.createElement("img");
      image.src = imageUrl(category.images[0]);
      image.alt = `${category.name} mehendi design`;
      image.loading = "lazy";
      image.decoding = "async";
      const label = document.createElement("span");
      label.textContent = category.name;
      card.append(image, label);
      return card;
    };

    const updateGalleryUrl = (categoryId) => {
      const url = new URL(window.location.href);
      if (categoryId) url.searchParams.set("category", categoryId);
      else url.searchParams.delete("category");
      window.history.pushState({}, "", `${url.pathname}${url.search}${url.hash}`);
    };

    const showCategories = (updateUrl) => {
      activeCategory = null;
      activeImages = [];
      galleryGrid.replaceChildren(...categories.map(createCategoryCard));
      galleryBack.hidden = true;
      galleryHeading.replaceChildren(
        document.createTextNode("Discover by "),
        Object.assign(document.createElement("em"), { textContent: "style." })
      );
      gallerySubtitle.textContent = "Choose a category to explore its original mehendi designs.";
      if (updateUrl) updateGalleryUrl(null);
    };

    function showCategory(categoryId, updateUrl) {
      const category = categories.find((entry) => entry.id === categoryId);
      if (!category) {
        showCategories(updateUrl);
        return;
      }

      activeCategory = category;
      activeImages = category.images;
      galleryBack.hidden = false;
      const emphasis = document.createElement("em");
      emphasis.textContent = "designs.";
      galleryHeading.replaceChildren(document.createTextNode(`${category.name} `), emphasis);
      gallerySubtitle.textContent = `Explore the original ${category.name.toLowerCase()} mehendi designs.`;
      if (category.images.length === 0) {
        const emptyState = document.createElement("p");
        emptyState.className = "gallery-empty";
        emptyState.textContent = "Photos coming soon";
        galleryGrid.replaceChildren(emptyState);
      } else {
        galleryGrid.replaceChildren(...category.images.map((path, index) => createPhotoCard(category, path, index)));
      }
      if (updateUrl) updateGalleryUrl(category.id);
    }

    const showLightboxImage = (index) => {
      if (!activeCategory || activeImages.length === 0) return;
      activeImageIndex = (index + activeImages.length) % activeImages.length;
      const path = activeImages[activeImageIndex];
      lightboxImage.src = imageUrl(path);
      lightboxImage.alt = `${activeCategory.name} mehendi design`;
      lightboxCaption.textContent = activeCategory.name;
      lightboxDownloadButton.dataset.index = String(activeImageIndex);
      previousButton.hidden = activeImages.length < 2;
      nextButton.hidden = activeImages.length < 2;
      lightbox.showModal();
    };

    galleryGrid.addEventListener("click", (event) => {
      if (!(event.target instanceof Element)) return;
      const categoryCard = event.target.closest(".gallery-category-card");
      if (categoryCard) {
        showCategory(categoryCard.dataset.category, true);
        return;
      }
      const photoCard = event.target.closest(".gallery-item");
      if (photoCard) {
        if (event.target.closest(".gallery-download")) return;
        const index = activeImages.findIndex((path) => imageUrl(path) === photoCard.dataset.full);
        showLightboxImage(index);
      }
    });

    galleryBack.addEventListener("click", () => showCategories(true));
    previousButton.addEventListener("click", () => showLightboxImage(activeImageIndex - 1));
    nextButton.addEventListener("click", () => showLightboxImage(activeImageIndex + 1));
    lightboxDownloadButton.addEventListener("click", () => {
      if (activeCategory) downloadGalleryImage(activeImages[activeImageIndex], activeCategory.name, activeImageIndex);
    });
    document.addEventListener("keydown", (event) => {
      if (!lightbox.open) return;
      if (event.key === "ArrowLeft") showLightboxImage(activeImageIndex - 1);
      if (event.key === "ArrowRight") showLightboxImage(activeImageIndex + 1);
    });

    const loadUploadedGalleryImages = async () => {
      if (typeof window.getSandySupabaseClient !== "function") return [];
      const client = window.getSandySupabaseClient();
      const { data, error } = await client
        .from("gallery_images")
        .select("category,storage_path")
        .order("created_at", { ascending: false });
      if (error) throw error;

      return data
        .filter((image) => categories.some((category) => category.id === image.category) && supportedImage.test(image.storage_path))
        .map((image) => ({
          category: image.category,
          url: client.storage.from("mehendi-gallery").getPublicUrl(image.storage_path).data.publicUrl
        }));
    };

    fetch("gallery-images.json")
      .then((response) => {
        if (!response.ok) throw new Error(`Gallery manifest request failed: ${response.status}`);
        return response.json();
      })
      .then(async (manifest) => {
        if (!manifest || !Array.isArray(manifest.categories)) {
          throw new Error("Gallery manifest must contain a categories array.");
        }

        categories = manifest.categories.map((category) => {
          if (!category.id || !category.name || !Array.isArray(category.images)) {
            throw new Error("Gallery manifest contains an invalid category.");
          }
          return {
            ...category,
            images: category.images.filter((path) => typeof path === "string" && supportedImage.test(path))
          };
        });

        try {
          const uploadedImages = await loadUploadedGalleryImages();
          categories = categories.map((category) => ({
            ...category,
            images: [
              ...uploadedImages.filter((image) => image.category === category.id).map((image) => image.url),
              ...category.images
            ]
          }));
        } catch (error) {
          console.error("Unable to load uploaded gallery photos. Showing existing gallery images.", error);
        }

        galleryStatus.hidden = true;
        const requestedCategory = new URLSearchParams(window.location.search).get("category");
        if (categories.some((category) => category.id === requestedCategory)) showCategory(requestedCategory);
        else showCategories(false);
      })
      .catch((error) => {
        console.error("Unable to load gallery photos.", error);
        galleryStatus.textContent = "Gallery photos could not be loaded. Please refresh the page to try again.";
      });

    closeButton.addEventListener("click", () => lightbox.close());
    lightbox.addEventListener("click", (event) => {
      if (event.target === lightbox) lightbox.close();
    });
    window.addEventListener("popstate", () => {
      const requestedCategory = new URLSearchParams(window.location.search).get("category");
      if (categories.some((category) => category.id === requestedCategory)) showCategory(requestedCategory);
      else showCategories(false);
    });
  }

  const revealSections = document.querySelectorAll(".reveal");
  if (revealSections.length > 0) {
    if ("IntersectionObserver" in window && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const revealObserver = new IntersectionObserver((entries, observer) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        });
      }, { threshold: 0.12 });
      revealSections.forEach((section) => revealObserver.observe(section));
    } else {
      revealSections.forEach((section) => section.classList.add("is-visible"));
    }
  }

  const eventDates = document.querySelectorAll("#event-date");
  if (eventDates.length) {
    const today = new Date();
    const localDate = new Date(today.getTime() - today.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 10);
    eventDates.forEach((eventDateInput) => { eventDateInput.min = localDate; });
  }

  const packageSelect = document.querySelector("#mehendi-package");
  const packageFromUrl = new URLSearchParams(window.location.search).get("package");
  if (packageSelect && packageFromUrl && Array.from(packageSelect.options).some((option) => option.value === packageFromUrl)) {
    packageSelect.value = packageFromUrl;
  }

  const submissionKeyCache = new Map();
  const submissionFingerprint = async (kind, payload) => {
    const bytes = new TextEncoder().encode(JSON.stringify(payload));
    const digest = await window.crypto.subtle.digest("SHA-256", bytes);
    const fingerprint = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
    return `${kind}:${fingerprint}`;
  };

  const getFormSubmissionKey = async (kind, payload) => {
    const fingerprint = await submissionFingerprint(kind, payload);
    const storageKey = "sandy-form-submission-keys";
    try {
      const saved = JSON.parse(window.sessionStorage.getItem(storageKey) || "{}");
      if (typeof saved[fingerprint] === "string") return saved[fingerprint];
      const key = window.crypto.randomUUID();
      saved[fingerprint] = key;
      const entries = Object.entries(saved);
      if (entries.length > 20) {
        entries.slice(0, entries.length - 20).forEach(([oldFingerprint]) => delete saved[oldFingerprint]);
      }
      window.sessionStorage.setItem(storageKey, JSON.stringify(saved));
      return key;
    } catch (error) {
      console.warn("Could not persist the form submission key; duplicate protection is limited to this page session.", error);
      if (!submissionKeyCache.has(fingerprint)) submissionKeyCache.set(fingerprint, window.crypto.randomUUID());
      return submissionKeyCache.get(fingerprint);
    }
  };

  const forgetFormSubmissionKey = async (kind, payload) => {
    const fingerprint = await submissionFingerprint(kind, payload);
    submissionKeyCache.delete(fingerprint);
    try {
      const storageKey = "sandy-form-submission-keys";
      const saved = JSON.parse(window.sessionStorage.getItem(storageKey) || "{}");
      delete saved[fingerprint];
      window.sessionStorage.setItem(storageKey, JSON.stringify(saved));
    } catch (error) {
      console.warn("Could not clear the completed form submission key.", error);
    }
  };

  const attachPublicForm = (form, getPayload, successMessage, options) => {
    const feedback = form.querySelector("[data-form-feedback]");
    const submitButton = form.querySelector('button[type="submit"]');
    const kind = form.dataset.publicFormKind;
    let isSubmitting = false;
    let submissionSucceeded = false;

    const showFeedback = (message, state) => {
      feedback.textContent = message;
      feedback.dataset.state = state;
      feedback.classList.add("is-visible");
    };

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (isSubmitting || submissionSucceeded) return;

      const payloadFromForm = getPayload();
      const honeypot = form.querySelector('[name="website"]');
      const basePayload = payloadFromForm ? { ...payloadFromForm, website: honeypot?.value || "" } : null;
      if (!basePayload) {
        showFeedback(options.validationMessage, "error");
        return;
      }

      isSubmitting = true;
      submitButton.disabled = true;
      submitButton.setAttribute("aria-busy", "true");
      let requestFailed = false;
      try {
        const submissionKey = options.preventDuplicates
          ? await getFormSubmissionKey(kind, basePayload)
          : "";
        const payload = options.preventDuplicates
          ? { ...basePayload, submission_key: submissionKey }
          : basePayload;
        const endpoint = window.formSecurityConfig?.publicSubmissionEndpoint;
        const apiKey = window.formSecurityConfig?.publicSubmissionApiKey;
        if (!endpoint || !apiKey) {
          const error = new Error("The Supabase form endpoint is not configured.");
          error.status = 503;
          throw error;
        }
        let response;
        try {
          response = await fetch(endpoint, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              apikey: apiKey,
              Authorization: `Bearer ${apiKey}`
            },
            body: JSON.stringify({ kind, payload })
          });
        } catch (error) {
          requestFailed = true;
          throw error;
        }
        const result = await response.json().catch(() => ({}));
        if (!response.ok || result.ok !== true) {
          const error = new Error(result.message || "The request could not be submitted.");
          error.status = response.status;
          throw error;
        }

        if (options.resetOnSuccess) form.reset();
        if (options.preventDuplicates) {
          submissionSucceeded = true;
          submitButton.disabled = true;
          submitButton.setAttribute("aria-busy", "false");
        }
        showFeedback(
          result.duplicate === true
            ? `We’ve already received this ${kind === "booking" ? "booking request" : "enquiry"}.`
            : successMessage,
          "success"
        );
      } catch (error) {
        console.error(`Unable to submit ${kind} through the secure form endpoint.`, {
          message: error?.message || String(error),
          status: error?.status
        });
        const message = error?.status === 429
          ? "Too many requests were submitted recently. Please wait and try again."
          : error?.status >= 400 && error.message
              ? error.message
              : requestFailed && window.formSecurityConfig?.mode === "development"
                ? `The hosted Supabase form service could not be reached from ${window.location.origin}. Confirm that public-submissions is deployed and ALLOWED_ORIGINS contains this exact origin.`
                : requestFailed
                  ? `The secure form service could not be reached from ${window.location.origin}. Please contact us directly if the issue continues.`
                  : "We couldn’t submit your request. Please try again or contact us directly.";
        showFeedback(message, "error");
      } finally {
        isSubmitting = false;
        if (!submissionSucceeded) submitButton.disabled = false;
        submitButton.removeAttribute("aria-busy");
      }
    });

    if (options.preventDuplicates) {
      form.addEventListener("input", () => {
        if (!submissionSucceeded) return;
        submissionSucceeded = false;
        submitButton.disabled = false;
      });
      form.addEventListener("change", () => {
        if (!submissionSucceeded) return;
        submissionSucceeded = false;
        submitButton.disabled = false;
      });
    }
  };

  const bookingForm = document.querySelector("[data-booking-form]");
  if (bookingForm) {
    attachPublicForm(
      bookingForm,
      () => {
        const customerName = bookingForm.querySelector("#customer-name").value.trim();
        const phone = bookingForm.querySelector("#customer-phone").value.trim();
        const serviceSelect = bookingForm.querySelector("#mehendi-package");
        const eventDateValue = bookingForm.querySelector("#event-date").value;
        if (!customerName || !phone || !serviceSelect.value || !eventDateValue) return null;

        const eventType = bookingForm.querySelector("#event-type").value.trim();
        return {
          customer_name: customerName,
          phone,
          email: bookingForm.querySelector("#customer-email").value.trim() || null,
          service: serviceSelect.selectedOptions[0].textContent.trim(),
          event_type: eventType,
          event_date: eventDateValue,
          event_time: bookingForm.querySelector("#event-time").value || null,
          location: bookingForm.querySelector("#event-location").value.trim() || null,
          message: bookingForm.querySelector("#event-message").value.trim() || null
        };
      },
      "Booking request submitted successfully!",
      {
        validationMessage: "Please enter your name and phone number, choose a service, and select your event date.",
        resetOnSuccess: false,
        preventDuplicates: true
      }
    );
  }

  const designRequestForm = document.querySelector("[data-design-request-form]");
  if (designRequestForm) {
    const feedback = designRequestForm.querySelector("[data-form-feedback]");
    const submitButton = designRequestForm.querySelector('button[type="submit"]');
    const fileInput = designRequestForm.querySelector("#design-reference-photos");
    const previewGrid = designRequestForm.querySelector("[data-design-previews]");
    const progress = designRequestForm.querySelector("[data-design-progress]");
    const progressLabel = designRequestForm.querySelector("[data-design-progress-label]");
    const maxFileSize = 5 * 1024 * 1024;
    const supportedTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
    let selectedFiles = [];
    let previewUrls = [];
    let isSubmitting = false;
    const setDesignFeedback = (message, state) => {
      feedback.textContent = message;
      feedback.dataset.state = state;
      feedback.classList.toggle("is-visible", Boolean(message));
    };

    const clearPreviews = () => {
      previewUrls.forEach((url) => URL.revokeObjectURL(url));
      previewUrls = [];
    };

    const renderDesignPreviews = () => {
      clearPreviews();
      previewGrid.replaceChildren();
      selectedFiles.forEach((file, index) => {
        const card = document.createElement("article");
        card.className = "design-reference-preview";
        const image = document.createElement("img");
        const url = URL.createObjectURL(file);
        previewUrls.push(url);
        image.src = url;
        image.alt = `Preview of ${file.name}`;
        const removeButton = document.createElement("button");
        removeButton.type = "button";
        removeButton.textContent = "Remove";
        removeButton.setAttribute("aria-label", `Remove ${file.name}`);
        removeButton.addEventListener("click", () => {
          selectedFiles.splice(index, 1);
          renderDesignPreviews();
        });
        const name = document.createElement("span");
        name.textContent = file.name;
        card.append(image, name, removeButton);
        previewGrid.append(card);
      });
    };

    fileInput.addEventListener("change", () => {
      const incoming = Array.from(fileInput.files);
      fileInput.value = "";
      if (selectedFiles.length + incoming.length > 5) {
        setDesignFeedback("Choose no more than five reference photos.", "error");
        return;
      }
      const invalid = incoming.find((file) => !supportedTypes.has(file.type) || file.size > maxFileSize || file.size === 0);
      if (invalid) {
        setDesignFeedback(`${invalid.name} is not a valid JPG, PNG or WebP image up to 5 MB.`, "error");
        return;
      }
      selectedFiles.push(...incoming);
      renderDesignPreviews();
      setDesignFeedback("", "");
    });

    const sendDesignRequest = (payload) => new Promise((resolve, reject) => {
      const endpoint = window.formSecurityConfig?.designRequestEndpoint;
      const apiKey = window.formSecurityConfig?.designRequestApiKey;
      if (!endpoint || !apiKey) {
        reject(new Error(window.formSecurityConfig?.mode === "development"
          ? "Local custom-request testing needs a staging Supabase URL and publishable key in js/form-security-config.js."
          : "The custom design request service is not configured. Please contact us directly."));
        return;
      }

      const data = new FormData();
      data.append("action", "submit");
      data.append("payload", JSON.stringify(payload));
      selectedFiles.forEach((file) => data.append("photos", file, file.name));

      const request = new XMLHttpRequest();
      request.open("POST", endpoint);
      request.timeout = 120000;
      request.setRequestHeader("apikey", apiKey);
      request.setRequestHeader("Authorization", `Bearer ${apiKey}`);
      request.upload.addEventListener("progress", (event) => {
        if (!event.lengthComputable) return;
        progress.hidden = false;
        progress.value = Math.round(event.loaded / event.total * 100);
        progressLabel.textContent = `Uploading securely: ${progress.value}%`;
      });
      request.addEventListener("load", () => {
        let result = {};
        try { result = JSON.parse(request.responseText); } catch { result = {}; }
        if (request.status >= 200 && request.status < 300 && result.ok === true) resolve(result);
        else {
          const error = new Error(result.message || "The design request could not be submitted.");
          error.status = request.status;
          reject(error);
        }
      });
      request.addEventListener("error", () => reject(new Error(
        `Could not reach the design request service from ${window.location.origin}. Confirm that the design-requests Edge Function is deployed and ALLOWED_ORIGINS contains this exact origin.`
      )));
      request.addEventListener("abort", () => reject(new Error("The reference photo upload was cancelled.")));
      request.addEventListener("timeout", () => reject(new Error("The reference photo upload timed out. Please try again.")));
      request.send(data);
    });

    designRequestForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (isSubmitting) return;
      const honeypot = designRequestForm.querySelector('[name="website"]');
      const payload = {
        customer_name: designRequestForm.querySelector("#design-customer-name").value.trim(),
        phone: designRequestForm.querySelector("#design-customer-phone").value.trim(),
        customization_requirements: designRequestForm.querySelector("#design-requirements").value.trim(),
        website: honeypot?.value || ""
      };
      if (!payload.customer_name || !payload.phone || !payload.customization_requirements) {
        setDesignFeedback("Please enter your name, phone number and design customization requirements.", "error");
        return;
      }
      const fingerprintPayload = {
        ...payload,
        photos: selectedFiles.map((file) => ({ name: file.name, size: file.size, last_modified: file.lastModified }))
      };
      isSubmitting = true;
      submitButton.disabled = true;
      submitButton.setAttribute("aria-busy", "true");
      setDesignFeedback("Submitting your private design request…", "info");
      try {
        payload.submission_key = await getFormSubmissionKey("design_request", fingerprintPayload);
        await sendDesignRequest(payload);
        await forgetFormSubmissionKey("design_request", fingerprintPayload);
        designRequestForm.reset();
        selectedFiles = [];
        renderDesignPreviews();
        progress.value = 0;
        progress.hidden = true;
        progressLabel.textContent = "";
        setDesignFeedback("Thank you! Your customized mehendi design request has been submitted successfully. We will contact you shortly.", "success");
      } catch (error) {
        progress.value = 0;
        progress.hidden = true;
        progressLabel.textContent = "";
        console.error("Unable to submit a custom design request.", {
          message: error?.message || String(error),
          status: error?.status
        });
        setDesignFeedback(error.message || "We couldn’t submit your request. Please try again.", "error");
      } finally {
        isSubmitting = false;
        submitButton.disabled = false;
        submitButton.removeAttribute("aria-busy");
      }
    });
  }

  const enquiryForm = document.querySelector("[data-enquiry-form]");
  if (enquiryForm) {
    attachPublicForm(
      enquiryForm,
      () => ({
        name: enquiryForm.querySelector("#contact-name").value.trim(),
        email: enquiryForm.querySelector("#contact-email").value.trim(),
        topic: enquiryForm.querySelector("#contact-topic").value,
        message: enquiryForm.querySelector("#contact-message").value.trim()
      }),
      "Enquiry submitted successfully!",
      {
        validationMessage: "Please complete your name, a valid email address, topic, and message.",
        resetOnSuccess: true,
        preventDuplicates: true
      }
    );
  }
})();
