(() => {
  const section = document.querySelector("[data-gallery-management]");
  if (!section) return;

  const bucketName = "mehendi-gallery";
  const categories = {
    bridal: "Bridal",
    engagement: "Engagement",
    simple: "Simple",
    traditional: "Traditional",
    party: "Party",
    arabic: "Arabic",
    "baby-shower": "Baby Shower"
  };
  const supportedTypes = new Map([
    ["png", "image/png"],
    ["jpg", "image/jpeg"],
    ["jpeg", "image/jpeg"],
    ["webp", "image/webp"]
  ]);
  const maxFileSize = 20 * 1024 * 1024;
  const config = window.supabaseConfig;
  const form = section.querySelector("[data-gallery-upload-form]");
  const fileInput = section.querySelector("[data-gallery-upload-files]");
  const categoryInput = section.querySelector("[data-gallery-upload-category]");
  const uploadButton = section.querySelector("[data-gallery-upload-button]");
  const uploadFeedback = section.querySelector("[data-gallery-upload-feedback]");
  const previewGrid = section.querySelector("[data-gallery-previews]");
  const categoryFilter = section.querySelector("[data-gallery-category-filter]");
  const libraryFeedback = section.querySelector("[data-gallery-library-feedback]");
  const photoGrid = section.querySelector("[data-gallery-photos]");
  let client = null;
  let images = [];
  let previews = [];
  let isUploading = false;

  const setFeedback = (element, message, state) => {
    element.textContent = message;
    element.dataset.state = state || "";
  };

  const getFileType = (file) => {
    const extension = file.name.split(".").pop().toLowerCase();
    const expectedType = supportedTypes.get(extension);
    if (!expectedType || (file.type && file.type !== expectedType)) return "";
    return expectedType;
  };

  const revokePreviewUrls = () => {
    previews.forEach((preview) => URL.revokeObjectURL(preview.url));
    previews = [];
  };

  const renderPreviews = () => {
    revokePreviewUrls();
    previewGrid.replaceChildren();

    Array.from(fileInput.files).forEach((file) => {
      const card = document.createElement("article");
      card.className = "admin-gallery-preview-card";
      const image = document.createElement("img");
      const url = URL.createObjectURL(file);
      image.src = url;
      image.alt = `Preview of ${file.name}`;
      const name = document.createElement("p");
      name.textContent = file.name;
      const progress = document.createElement("progress");
      progress.max = 100;
      progress.value = 0;
      progress.setAttribute("aria-label", `Upload progress for ${file.name}`);
      const status = document.createElement("span");
      status.className = "admin-gallery-preview-status";
      status.textContent = "Ready to upload";
      card.append(image, name, progress, status);
      previewGrid.append(card);
      previews.push({ file, url, progress, status, uploaded: false });
    });
  };

  const objectNameFor = (file) => {
    const safeName = file.name
      .normalize("NFKC")
      .replace(/[^a-z0-9._-]+/gi, "-")
      .replace(/^-+|-+$/g, "");
    const uniqueId = typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    return `${categoryInput.value}/${uniqueId}-${safeName || "photo"}`;
  };

  const uploadObjectWithProgress = (file, storagePath, accessToken, mimeType, onProgress) => new Promise((resolve, reject) => {
    const encodedPath = storagePath.split("/").map(encodeURIComponent).join("/");
    const endpoint = `${config.projectUrl.replace(/\/+$/, "")}/storage/v1/object/${encodeURIComponent(bucketName)}/${encodedPath}`;
    const request = new XMLHttpRequest();
    request.open("POST", endpoint);
    request.setRequestHeader("apikey", config.publishableKey);
    request.setRequestHeader("Authorization", `Bearer ${accessToken}`);
    request.setRequestHeader("Content-Type", mimeType);
    request.setRequestHeader("x-upsert", "false");

    request.upload.addEventListener("progress", (event) => {
      if (event.lengthComputable) onProgress(Math.min(99, Math.round(event.loaded / event.total * 100)));
    });
    request.addEventListener("load", () => {
      let response = {};
      try {
        response = JSON.parse(request.responseText);
      } catch {
        response = {};
      }

      if (request.status >= 200 && request.status < 300) {
        resolve(response);
        return;
      }

      const error = new Error(response.message || response.error || `Storage upload failed with HTTP ${request.status}.`);
      error.status = request.status;
      error.code = response.error || response.code;
      reject(error);
    });
    request.addEventListener("error", () => reject(new Error("Network error while uploading the image.")));
    request.addEventListener("abort", () => reject(new Error("Image upload was cancelled.")));
    request.send(file);
  });

  const publicUrlFor = (storagePath) => {
    const { data } = client.storage.from(bucketName).getPublicUrl(storagePath);
    return data.publicUrl;
  };

  const renderImages = () => {
    const filter = categoryFilter.value;
    const visibleImages = images.filter((image) => filter === "all" || image.category === filter);
    photoGrid.replaceChildren();

    visibleImages.forEach((image) => {
      const card = document.createElement("article");
      card.className = "admin-gallery-photo-card";
      const photo = document.createElement("img");
      photo.src = publicUrlFor(image.storage_path);
      photo.alt = image.file_name;
      photo.loading = "lazy";
      photo.decoding = "async";

      const details = document.createElement("div");
      details.className = "admin-gallery-photo-details";
      const name = document.createElement("strong");
      name.textContent = image.file_name;
      const category = document.createElement("span");
      category.textContent = categories[image.category] || image.category;
      details.append(name, category);

      const removeButton = document.createElement("button");
      removeButton.className = "admin-gallery-photo-remove";
      removeButton.type = "button";
      removeButton.textContent = "Remove photo";
      removeButton.setAttribute("aria-label", `Remove ${image.file_name}`);
      removeButton.addEventListener("click", () => removeImage(image, removeButton));
      card.append(photo, details, removeButton);
      photoGrid.append(card);
    });

    if (visibleImages.length === 0) {
      setFeedback(libraryFeedback, images.length === 0
        ? "No uploaded gallery photos yet."
        : "No photos match this category.", "");
    } else {
      setFeedback(libraryFeedback, `${visibleImages.length} photo${visibleImages.length === 1 ? "" : "s"} shown.`, "success");
    }
  };

  const loadImages = async () => {
    setFeedback(libraryFeedback, "Loading gallery photos…", "");
    try {
      const allImages = [];
      const pageSize = 500;
      let start = 0;
      while (true) {
        const { data, error } = await client
          .from("gallery_images")
          .select("id,category,storage_path,file_name,created_at")
          .order("created_at", { ascending: false })
          .range(start, start + pageSize - 1);
        if (error) throw error;

        allImages.push(...data);
        if (data.length < pageSize) break;
        start += pageSize;
      }

      images = allImages;
      renderImages();
    } catch (error) {
      console.error("Unable to load gallery images.", error);
      setFeedback(libraryFeedback, "Gallery management is not available yet. Apply the gallery SQL migration and create its Storage bucket.", "error");
    }
  };

  const uploadOneImage = async (preview) => {
    const { file, progress, status } = preview;
    const mimeType = getFileType(file);
    if (!mimeType) throw new Error(`${file.name} is not a supported PNG, JPG, JPEG or WebP image.`);
    if (file.size > maxFileSize) throw new Error(`${file.name} is larger than 20 MB.`);

    const { data: sessionData, error: sessionError } = await client.auth.getSession();
    if (sessionError) throw sessionError;
    if (!sessionData.session) throw new Error("Your admin session has expired. Sign in again to upload photos.");

    const storagePath = objectNameFor(file);
    status.textContent = "Uploading…";
    await uploadObjectWithProgress(file, storagePath, sessionData.session.access_token, mimeType, (value) => {
      progress.value = value;
      status.textContent = `Uploading ${value}%`;
    });

    const { error: metadataError } = await client.from("gallery_images").insert({
      category: categoryInput.value,
      storage_path: storagePath,
      file_name: file.name,
      mime_type: mimeType,
      byte_size: file.size
    });
    if (metadataError) {
      const { error: cleanupError } = await client.storage.from(bucketName).remove([storagePath]);
      if (cleanupError) console.error("Unable to remove the image after its metadata insert failed.", cleanupError);
      throw metadataError;
    }

    preview.uploaded = true;
    progress.value = 100;
    status.textContent = "Uploaded";
  };

  const handleUpload = async (event) => {
    event.preventDefault();
    if (isUploading) return;

    const pending = previews.filter((preview) => !preview.uploaded);
    if (pending.length === 0) {
      setFeedback(uploadFeedback, "Choose one or more photos to upload.", "error");
      return;
    }

    isUploading = true;
    uploadButton.disabled = true;
    fileInput.disabled = true;
    categoryInput.disabled = true;
    let uploadedCount = 0;
    let failedCount = 0;

    for (const preview of pending) {
      try {
        await uploadOneImage(preview);
        uploadedCount += 1;
      } catch (error) {
        console.error("Unable to upload gallery photo.", {
          fileName: preview.file.name,
          message: error?.message || String(error),
          code: error?.code,
          status: error?.status
        });
        preview.status.textContent = "Upload failed";
        failedCount += 1;
      }
    }

    try {
      if (uploadedCount > 0) await loadImages();
      if (failedCount === 0) {
        setFeedback(uploadFeedback, `${uploadedCount} photo${uploadedCount === 1 ? "" : "s"} uploaded successfully.`, "success");
        fileInput.value = "";
        revokePreviewUrls();
        previewGrid.replaceChildren();
      } else {
        setFeedback(uploadFeedback, `${uploadedCount} uploaded; ${failedCount} failed. Failed photos can be retried.`, "error");
      }
    } finally {
      isUploading = false;
      uploadButton.disabled = false;
      fileInput.disabled = false;
      categoryInput.disabled = false;
    }
  };

  const removeImage = async (image, button) => {
    if (!window.confirm(`Remove "${image.file_name}" from the gallery?`)) return;

    button.disabled = true;
    setFeedback(libraryFeedback, "Removing photo…", "");
    try {
      const { error: metadataError } = await client
        .from("gallery_images")
        .delete()
        .eq("id", image.id);
      if (metadataError) throw metadataError;

      images = images.filter((entry) => entry.id !== image.id);
      renderImages();
      const { error: storageError } = await client.storage.from(bucketName).remove([image.storage_path]);
      if (storageError) {
        console.error("Gallery photo was removed from the public list, but its Storage object could not be deleted.", storageError);
        setFeedback(libraryFeedback, "Photo removed from the gallery, but its stored file could not be deleted. Check the Storage delete policy.", "error");
        return;
      }
      setFeedback(libraryFeedback, "Photo removed successfully.", "success");
    } catch (error) {
      console.error("Unable to remove gallery photo.", error);
      setFeedback(libraryFeedback, "The photo could not be removed. Check the gallery policies and try again.", "error");
      button.disabled = false;
    }
  };

  fileInput.addEventListener("change", () => {
    renderPreviews();
    const invalidFiles = previews.filter((preview) => !getFileType(preview.file) || preview.file.size > maxFileSize);
    if (invalidFiles.length > 0) {
      setFeedback(uploadFeedback, "Only PNG, JPG, JPEG and WebP images up to 20 MB each are supported.", "error");
    } else {
      setFeedback(uploadFeedback, "", "");
    }
  });
  categoryFilter.addEventListener("change", renderImages);
  form.addEventListener("submit", handleUpload);

  const initializeGalleryManagement = () => {
    if (client) return;
    try {
      client = window.getSandySupabaseClient();
      loadImages();
    } catch (error) {
      console.error("Unable to initialize gallery management.", error);
      setFeedback(libraryFeedback, "The gallery service could not be initialized. Check the Supabase client configuration.", "error");
    }
  };

  window.addEventListener("sandy:admin-ready", initializeGalleryManagement, { once: true });
  if (!document.querySelector("[data-admin-app]").hidden) initializeGalleryManagement();
})();
