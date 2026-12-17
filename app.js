(() => {
    const config = window.MEDICARE_SUPABASE_CONFIG;
    const searchForm = document.querySelector("[data-search-form]");
    const searchInput = searchForm?.querySelector('input[name="q"]');
    const yearLabel = document.querySelector("[data-current-year]");
    const navToggle = document.querySelector("[data-nav-toggle]");
    const nav = document.querySelector("[data-nav]");

    const catalogViews = {
        diseases: {
            table: "diseases",
            sectionId: "penyakit",
            select: "editorial_item_id,slug,display_name,summary",
            filters: { content_type: "eq.disease", order: "display_name.asc", limit: "250" },
            list: document.querySelector("[data-diseases]"),
            count: document.querySelector("[data-disease-count]"),
            state: document.querySelector("[data-disease-state]"),
            message: document.querySelector("[data-disease-message]"),
            emptyMessage: "Belum ada materi penyakit yang diterbitkan.",
            searchText: (row) => `${row.display_name} ${row.summary ?? ""}`,
        },
        symptoms: {
            table: "symptoms",
            sectionId: "gejala",
            select: "editorial_item_id,slug,display_name,description",
            filters: { content_type: "eq.symptom", order: "display_name.asc", limit: "250" },
            list: document.querySelector("[data-symptoms]"),
            count: document.querySelector("[data-symptom-count]"),
            state: document.querySelector("[data-symptom-state]"),
            message: document.querySelector("[data-symptom-message]"),
            emptyMessage: "Belum ada materi gejala yang diterbitkan.",
            searchText: (row) => `${row.display_name} ${row.description ?? ""}`,
        },
        medications: {
            table: "medications",
            sectionId: "obat",
            select: "editorial_item_id,slug,generic_name,brand_name,prescription_status",
            filters: { content_type: "eq.medication", order: "generic_name.asc", limit: "250" },
            list: document.querySelector("[data-medications]"),
            count: document.querySelector("[data-medication-count]"),
            state: document.querySelector("[data-medication-state]"),
            message: document.querySelector("[data-medication-message]"),
            emptyMessage: "Belum ada informasi obat yang diterbitkan.",
            searchText: (row) => `${row.generic_name} ${row.brand_name ?? ""}`,
        },
        videos: {
            table: "educational_videos",
            sectionId: "video",
            select: "title,provider_code,external_video_id,doctor_profile_id,doctor:doctor_profiles!fk_educational_videos_doctor(display_name,credentials_summary,institution_name,verification_status)",
            filters: { content_type: "eq.educational_video", order: "title.asc", limit: "100" },
            list: document.querySelector("[data-videos]"),
            count: document.querySelector("[data-video-count]"),
            state: document.querySelector("[data-video-state]"),
            message: document.querySelector("[data-video-message]"),
            emptyMessage: "Belum ada video dari dokter terverifikasi yang diterbitkan.",
            searchText: (row) => `${row.title} ${row.doctor.display_name} ${row.doctor.institution_name ?? ""}`,
        },
    };

    const catalogData = Object.fromEntries(Object.keys(catalogViews).map((key) => [key, []]));
    const catalogErrors = new Set();
    const detailsByItemId = new Map();
    let activeQuery = "";
    const searchStopWords = new Set([
        "apa", "untuk", "yang", "dan", "atau", "dengan", "ini", "itu",
        "saya", "bisa", "bagaimana", "obat", "umum",
    ]);
    const editorialFields = {
        diseases: [
            ["overview", "Gambaran umum"],
            ["symptoms", "Gejala yang mungkin muncul"],
            ["warning_signs", "Tanda bahaya"],
            ["treatment", "Gambaran penanganan"],
            ["prevention", "Pencegahan"],
            ["when_to_seek_care", "Kapan mencari pertolongan"],
        ],
        symptoms: [
            ["overview", "Penjelasan umum"],
            ["when_to_seek_care", "Kapan mencari pertolongan"],
        ],
        medications: [
            ["general_use", "Kegunaan umum"],
            ["safety_information", "Peringatan keselamatan"],
            ["common_side_effects", "Efek samping yang tercatat"],
            ["interactions", "Interaksi yang perlu ditinjau"],
            ["storage", "Penyimpanan"],
        ],
    };

    if (yearLabel) {
        yearLabel.textContent = String(new Date().getFullYear());
    }

    if (navToggle && nav) {
        const navLabel = navToggle.querySelector(".sr-only");
        const closeNavigation = () => {
            navToggle.setAttribute("aria-expanded", "false");
            nav.classList.remove("is-open");
            if (navLabel) {
                navLabel.textContent = "Buka navigasi";
            }
        };

        navToggle.addEventListener("click", () => {
            const isExpanded = navToggle.getAttribute("aria-expanded") === "true";
            navToggle.setAttribute("aria-expanded", String(!isExpanded));
            nav.classList.toggle("is-open", !isExpanded);
            if (navLabel) {
                navLabel.textContent = isExpanded ? "Buka navigasi" : "Tutup navigasi";
            }
        });

        nav.addEventListener("click", (event) => {
            if (event.target instanceof HTMLAnchorElement && window.matchMedia("(max-width: 640px)").matches) {
                closeNavigation();
            }
        });

        document.addEventListener("keydown", (event) => {
            if (event.key === "Escape" && navToggle.getAttribute("aria-expanded") === "true") {
                closeNavigation();
                navToggle.focus();
            }
        });
    }

    const setState = (key, state, message) => {
        const view = catalogViews[key];
        if (!view?.state || !view.message) {
            return;
        }

        view.state.dataset.state = state;
        view.message.textContent = message;
    };

    const isNullableString = (value) => value === null || typeof value === "string";
    const isValidId = (value) => Number.isSafeInteger(Number(value)) && Number(value) > 0;

    const validateCatalogRows = (key, rows) => {
        if (key === "diseases") {
            return rows.every((row) =>
                isValidId(row.editorial_item_id)
                && typeof row.slug === "string"
                && typeof row.display_name === "string"
                && isNullableString(row.summary)
            );
        }

        if (key === "symptoms") {
            return rows.every((row) =>
                isValidId(row.editorial_item_id)
                && typeof row.slug === "string"
                && typeof row.display_name === "string"
                && isNullableString(row.description)
            );
        }

        if (key === "medications") {
            return rows.every((row) =>
                isValidId(row.editorial_item_id)
                && typeof row.slug === "string"
                && typeof row.generic_name === "string"
                && isNullableString(row.brand_name)
                && ["unknown", "prescription_only", "nonprescription"].includes(row.prescription_status)
            );
        }

        return rows.every((row) =>
            typeof row.title === "string"
            && row.provider_code === "youtube"
            && typeof row.external_video_id === "string"
            && /^[A-Za-z0-9_-]{11}$/.test(row.external_video_id)
            && row.doctor !== null
            && typeof row.doctor === "object"
            && row.doctor.verification_status === "verified"
            && typeof row.doctor.display_name === "string"
            && isNullableString(row.doctor.credentials_summary)
            && isNullableString(row.doctor.institution_name)
        );
    };

    const fetchRows = async (projectUrl, publishableKey, table, parameters) => {
        const endpoint = new URL(`/rest/v1/${table}`, projectUrl);
        for (const [name, value] of Object.entries(parameters)) {
            endpoint.searchParams.set(name, value);
        }

        const controller = new AbortController();
        const timeout = window.setTimeout(() => controller.abort(), 10000);

        try {
            const response = await fetch(endpoint, {
                headers: {
                    Accept: "application/json",
                    apikey: publishableKey,
                },
                cache: "no-store",
                signal: controller.signal,
            });

            if (!response.ok) {
                const error = new Error(`Supabase request failed with status ${response.status}.`);
                error.status = response.status;
                throw error;
            }

            const rows = await response.json();
            if (!Array.isArray(rows)) {
                throw new Error("Supabase response was not a list.");
            }

            return rows;
        } finally {
            window.clearTimeout(timeout);
        }
    };

    const loadCatalog = async (projectUrl, publishableKey, key, definition) => {
        const parameters = {
            select: definition.select,
            ...definition.filters,
        };

        try {
            const rows = await fetchRows(projectUrl, publishableKey, definition.table, parameters);
            if (!validateCatalogRows(key, rows)) {
                throw new Error(`Invalid ${key} catalog response.`);
            }

            catalogData[key] = rows;
        } catch (error) {
            catalogErrors.add(key);
            console.error(`Unable to load ${key} catalog.`, error);
            const message = error?.status === 404
                ? "Tabel database MEDICARE belum tersedia. Jalankan medicare_supabase.sql di Supabase SQL Editor."
                : error?.status === 401 || error?.status === 403
                    ? "Supabase menolak akses katalog. Periksa Project URL, publishable key, dan policy RLS."
                    : "Katalog tidak dapat dimuat. Periksa koneksi Supabase dan konfigurasi proyek.";
            setState(key, "error", message);
        }
    };

    const loadPublishedDetails = async (projectUrl, publishableKey) => {
        const entries = ["diseases", "symptoms", "medications"]
            .flatMap((key) => catalogData[key].map((row) => ({
                key,
                itemId: Number(row.editorial_item_id),
            })));
        const itemIds = [...new Set(entries.map((entry) => entry.itemId))];
        if (itemIds.length === 0) {
            return;
        }

        const versions = await fetchRows(projectUrl, publishableKey, "editorial_versions", {
            select: "id,editorial_item_id,version_no,content_payload",
            editorial_item_id: `in.(${itemIds.join(",")})`,
            limit: "1000",
        });

        if (!versions.every((row) =>
            isValidId(row.id)
            && isValidId(row.editorial_item_id)
            && Number.isSafeInteger(row.version_no)
            && row.content_payload !== null
            && typeof row.content_payload === "object"
            && !Array.isArray(row.content_payload)
        )) {
            throw new Error("Invalid published content response.");
        }

        if (versions.length === 0) {
            return;
        }

        const versionIds = versions.map((row) => Number(row.id));
        const referenceRows = await fetchRows(projectUrl, publishableKey, "editorial_version_references", {
            select: "editorial_version_id,supported_claim,medical_reference:medical_references!fk_editorial_version_references_reference(id,organization_name,title,source_url,published_on)",
            editorial_version_id: `in.(${versionIds.join(",")})`,
            limit: "1000",
        });
        const referencesByVersionId = new Map();

        for (const row of referenceRows) {
            const reference = row.medical_reference;
            if (!isValidId(row.editorial_version_id)
                || !isNullableString(row.supported_claim)
                || !reference
                || !isValidId(reference.id)
                || typeof reference.organization_name !== "string"
                || typeof reference.title !== "string"
                || typeof reference.source_url !== "string"
                || !isNullableString(reference.published_on)
            ) {
                continue;
            }

            const versionId = Number(row.editorial_version_id);
            const list = referencesByVersionId.get(versionId) ?? [];
            list.push({ ...reference, supportedClaim: row.supported_claim });
            referencesByVersionId.set(versionId, list);
        }

        for (const version of versions) {
            detailsByItemId.set(Number(version.editorial_item_id), {
                payload: version.content_payload,
                references: referencesByVersionId.get(Number(version.id)) ?? [],
            });
        }
    };

    const appendDetailField = (container, label, value) => {
        if (typeof value !== "string" && !Array.isArray(value)) {
            return false;
        }

        const values = Array.isArray(value)
            ? value.filter((item) => typeof item === "string" && item.trim() !== "")
            : [value];
        if (values.length === 0) {
            return false;
        }

        const section = document.createElement("section");
        const heading = document.createElement("h4");
        heading.textContent = label;
        section.append(heading);

        if (values.length === 1) {
            const paragraph = document.createElement("p");
            paragraph.textContent = values[0];
            section.append(paragraph);
        } else {
            const list = document.createElement("ul");
            for (const valueText of values) {
                const item = document.createElement("li");
                item.textContent = valueText;
                list.append(item);
            }
            section.append(list);
        }

        container.append(section);
        return true;
    };

    const appendReferences = (container, references) => {
        const validReferences = references.filter((reference) => {
            try {
                return new URL(reference.source_url).protocol === "https:";
            } catch {
                return false;
            }
        });
        if (validReferences.length === 0) {
            return false;
        }

        const section = document.createElement("section");
        const heading = document.createElement("h4");
        heading.textContent = "Sumber";
        const list = document.createElement("ul");
        list.className = "reference-list";

        for (const reference of validReferences) {
            const item = document.createElement("li");
            const link = document.createElement("a");
            link.href = reference.source_url;
            link.target = "_blank";
            link.rel = "noopener noreferrer";
            link.textContent = `${reference.organization_name}: ${reference.title}`;
            item.append(link);

            if (reference.supportedClaim) {
                const claim = document.createElement("p");
                claim.textContent = `Mendukung: ${reference.supportedClaim}`;
                item.append(claim);
            }

            list.append(item);
        }

        section.append(heading, list);
        container.append(section);
        return true;
    };

    const appendEditorialDetails = (item, key, row) => {
        const details = detailsByItemId.get(Number(row.editorial_item_id));
        if (!details || details.references.length === 0) {
            return;
        }

        const content = document.createElement("div");
        content.className = "result-detail-content";
        let hasContent = false;

        for (const [field, label] of editorialFields[key]) {
            hasContent = appendDetailField(content, label, details.payload[field]) || hasContent;
        }
        hasContent = appendReferences(content, details.references) || hasContent;

        if (!hasContent) {
            return;
        }

        const disclosure = document.createElement("details");
        disclosure.className = "result-detail";
        const summary = document.createElement("summary");
        summary.textContent = "Baca rincian dan sumber";
        disclosure.append(summary, content);
        item.append(disclosure);
    };

    const createResultItem = (titleText, description) => {
        const item = document.createElement("li");
        item.className = "result-item";

        const title = document.createElement("h3");
        title.textContent = titleText;
        item.append(title);

        if (description) {
            const paragraph = document.createElement("p");
            paragraph.textContent = description;
            item.append(paragraph);
        }

        return item;
    };

    const renderDisease = (row) => {
        const item = createResultItem(row.display_name, row.summary);
        appendEditorialDetails(item, "diseases", row);
        return item;
    };

    const renderSymptom = (row) => {
        const item = createResultItem(row.display_name, row.description);
        appendEditorialDetails(item, "symptoms", row);
        return item;
    };

    const renderMedication = (row) => {
        const payload = detailsByItemId.get(Number(row.editorial_item_id))?.payload;
        const generalUse = Array.isArray(payload?.general_use)
            ? payload.general_use.filter((value) => typeof value === "string").join("; ")
            : typeof payload?.general_use === "string" ? payload.general_use : "";
        const description = [
            row.brand_name ? `Nama dagang: ${row.brand_name}` : "",
            generalUse ? `Kegunaan umum: ${generalUse}` : "",
        ].filter(Boolean).join(" — ");
        const item = createResultItem(row.generic_name, description);
        const prescriptionLabels = {
            unknown: "Status resep belum ditentukan",
            prescription_only: "Perlu resep",
            nonprescription: "Status tercatat: tanpa resep",
        };
        const status = document.createElement("span");
        status.className = "result-status";
        status.textContent = prescriptionLabels[row.prescription_status];
        item.append(status);
        appendEditorialDetails(item, "medications", row);
        return item;
    };

    const renderVideo = (row) => {
        const item = createResultItem(row.title, "");
        const credit = document.createElement("p");
        credit.className = "video-credit";
        const credentials = row.doctor.credentials_summary ? ` — ${row.doctor.credentials_summary}` : "";
        const institution = row.doctor.institution_name ? `, ${row.doctor.institution_name}` : "";
        credit.textContent = `Dokter terverifikasi: ${row.doctor.display_name}${credentials}${institution}`;
        item.append(credit);

        const link = document.createElement("a");
        link.className = "video-link";
        link.href = `https://www.youtube.com/watch?v=${encodeURIComponent(row.external_video_id)}`;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.referrerPolicy = "no-referrer";
        link.textContent = "Buka video edukasi di YouTube";
        item.append(link);
        return item;
    };

    const normalizeTerms = (query) => query
        .toLocaleLowerCase("id-ID")
        .replace(/[^\p{L}\p{N}\s-]/gu, " ")
        .split(/\s+/)
        .filter((term) => term.length >= 2 && !searchStopWords.has(term));

    const editorialTextFor = (key, row, fields = editorialFields[key]) => {
        const payload = detailsByItemId.get(Number(row.editorial_item_id))?.payload;
        if (!payload || !fields) {
            return "";
        }

        return fields
            .flatMap(([field, label]) => {
                const value = payload[field];
                const values = Array.isArray(value) ? value : [value];
                return values
                    .filter((item) => typeof item === "string")
                    .map((item) => `${label} ${field} ${item}`);
            })
            .join(" ");
    };

    const filterRecords = (key, query) => {
        const definition = catalogViews[key];
        const terms = normalizeTerms(query);
        if (query.trim() && terms.length === 0) {
            return [];
        }
        if (terms.length === 0) {
            return catalogData[key];
        }

        return catalogData[key].filter((row) => {
            const text = `${definition.searchText(row)} ${editorialTextFor(key, row)}`
                .toLocaleLowerCase("id-ID");
            return terms.every((term) => text.includes(term));
        });
    };

    const findDiseasesBySymptoms = (query) => {
        const terms = normalizeTerms(query);
        if (terms.length === 0) {
            return [];
        }

        return catalogData.diseases.filter((row) => {
            const detail = detailsByItemId.get(Number(row.editorial_item_id));
            const symptoms = detail?.payload?.symptoms;
            const symptomText = (Array.isArray(symptoms) ? symptoms : [symptoms])
                .filter((value) => typeof value === "string")
                .join(" ")
                .toLocaleLowerCase("id-ID");
            return detail?.references?.length > 0
                && terms.some((term) => symptomText.includes(term));
        });
    };

    const renderCatalog = (key, query) => {
        const definition = catalogViews[key];
        if (!definition.list || !definition.count) {
            return;
        }

        definition.list.replaceChildren();
        definition.count.textContent = "";
        if (catalogErrors.has(key)) {
            return;
        }

        const records = filterRecords(key, query);
        const renderers = {
            diseases: renderDisease,
            symptoms: renderSymptom,
            medications: renderMedication,
            videos: renderVideo,
        };
        for (const row of records) {
            definition.list.append(renderers[key](row));
        }

        if (records.length > 0) {
            definition.count.textContent = `${records.length} materi terbit`;
            const hasRecords = catalogData[key].length > 0;
            const message = query && !hasRecords
                ? "Tidak ada materi yang cocok dengan kata kunci."
                : "Hasil hanya memuat konten yang telah diterbitkan.";
            setState(key, "ready", message);
        } else if (catalogData[key].length === 0) {
            setState(key, "empty", definition.emptyMessage);
        } else {
            setState(key, "empty", "Tidak ada materi terbit yang cocok dengan kata kunci.");
        }
    };

    const renderCatalogs = (query = activeQuery) => {
        for (const key of Object.keys(catalogViews)) {
            renderCatalog(key, query);
        }
    };

    const loadCatalogs = async () => {
        if (!config || typeof config.url !== "string" || typeof config.publishableKey !== "string"
            || config.url.trim() === "" || !config.publishableKey.startsWith("sb_publishable_")
        ) {
            for (const key of Object.keys(catalogViews)) {
                catalogErrors.add(key);
                setState(key, "error", "Katalog belum dikonfigurasi untuk proyek Supabase.");
            }
            return;
        }

        let projectUrl;
        try {
            projectUrl = new URL(config.url);
        } catch {
            for (const key of Object.keys(catalogViews)) {
                catalogErrors.add(key);
                setState(key, "error", "Alamat proyek Supabase tidak valid.");
            }
            return;
        }

        if (projectUrl.protocol !== "https:" || !projectUrl.hostname.endsWith(".supabase.co")) {
            for (const key of Object.keys(catalogViews)) {
                catalogErrors.add(key);
                setState(key, "error", "Gunakan Project URL Supabase HTTPS yang valid.");
            }
            return;
        }

        await Promise.all(
            Object.entries(catalogViews).map(([key, definition]) =>
                loadCatalog(projectUrl, config.publishableKey, key, definition)
            ),
        );

        let detailsFailed = false;
        if (["diseases", "symptoms", "medications"].some((key) => catalogData[key].length > 0)) {
            try {
                await loadPublishedDetails(projectUrl, config.publishableKey);
            } catch (error) {
                detailsFailed = true;
                console.error("Unable to load published details and references.", error);
            }
        }

        renderCatalogs();
        if (detailsFailed) {
            for (const key of ["diseases", "symptoms", "medications"]) {
                if (!catalogErrors.has(key) && catalogData[key].length > 0) {
                    setState(key, "error", "Daftar dimuat, tetapi rincian dan sumber gagal dimuat.");
                }
            }
        }
    };

    if (searchForm && searchInput) {
        searchForm.addEventListener("submit", (event) => {
            event.preventDefault();
            activeQuery = searchInput.value.trim();
            renderCatalogs();
            const firstMatch = Object.keys(catalogViews).find((key) =>
                !catalogErrors.has(key) && filterRecords(key, activeQuery).length > 0
            );
            const sectionId = firstMatch ? catalogViews[firstMatch].sectionId : "penyakit";
            document.getElementById(sectionId)?.scrollIntoView({ behavior: "smooth", block: "start" });
        });
    }

    const symptomForm = document.querySelector("[data-symptom-form]");
    if (symptomForm) {
        symptomForm.addEventListener("submit", (event) => {
            event.preventDefault();
            const values = new FormData(symptomForm);
            const symptomQuery = String(values.get("symptoms") ?? "").trim();
            const view = catalogViews.symptoms;
            const diseaseList = document.querySelector("[data-symptom-diseases]");

            if (symptomQuery.length < 2) {
                setState("symptoms", "empty", "Masukkan satu atau beberapa kata gejala untuk mencari materi terbit.");
                return;
            }

            const matches = filterRecords("symptoms", symptomQuery);
            const diseaseMatches = findDiseasesBySymptoms(symptomQuery);
            view.list.replaceChildren();
            for (const row of matches) {
                view.list.append(renderSymptom(row));
            }
            if (diseaseList) {
                diseaseList.replaceChildren();
                for (const row of diseaseMatches) {
                    const item = renderDisease(row);
                    const note = document.createElement("p");
                    note.className = "match-note";
                    note.textContent = "Materi ini mencantumkan kata gejala yang dicari. Ini bukan diagnosis atau perkiraan penyakit.";
                    item.prepend(note);
                    diseaseList.append(item);
                }
            }

            if (matches.length === 0 && diseaseMatches.length === 0) {
                setState("symptoms", "empty", "Belum ada materi terbit yang menyebut kata tersebut. Hasil kosong tidak menyingkirkan kondisi apa pun.");
            } else {
                setState("symptoms", "ready", "Hasil adalah pencarian kata pada materi yang diterbitkan, bukan pemeriksaan kondisi atau diagnosis.");
            }
        });
    }

    const mediaForm = document.querySelector("[data-media-form]");
    const mediaState = document.querySelector("[data-media-state]");
    if (mediaForm && mediaState) {
        mediaForm.addEventListener("submit", (event) => {
            event.preventDefault();
            const file = new FormData(mediaForm).get("media");
            if (!(file instanceof File)) {
                mediaState.textContent = "Pilih satu file foto atau video.";
                return;
            }

            const allowedTypes = new Set([
                "image/jpeg",
                "image/png",
                "image/webp",
                "video/mp4",
                "video/webm",
            ]);
            const limits = file.type.startsWith("video/") ? 50 * 1024 * 1024 : 10 * 1024 * 1024;
            if (!allowedTypes.has(file.type)) {
                mediaState.textContent = "Format file ditolak. Gunakan JPEG, PNG, WebP, MP4, atau WebM.";
                return;
            }
            if (file.size > limits) {
                mediaState.textContent = "Ukuran file melebihi batas yang diizinkan.";
                return;
            }

            mediaState.textContent = "File memenuhi validasi awal. Pemrosesan membutuhkan endpoint privat dan persetujuan server; hasil tidak dibuat sebagai diagnosis.";
        });
    }

    const adminForm = document.querySelector("[data-admin-form]");
    const adminState = document.querySelector("[data-admin-state]");
    if (adminForm && adminState) {
        adminForm.addEventListener("submit", async (event) => {
            event.preventDefault();
            const form = new FormData(adminForm);
            const email = form.get("email");
            const password = form.get("password");
            if (typeof email !== "string" || typeof password !== "string") {
                return;
            }
            if (!config || typeof config.url !== "string" || typeof config.publishableKey !== "string") {
                adminState.textContent = "Konfigurasi Supabase belum tersedia.";
                return;
            }

            adminState.textContent = "Memeriksa sesi administrator…";
            try {
                const endpoint = new URL("/auth/v1/token", config.url);
                endpoint.searchParams.set("grant_type", "password");
                const response = await fetch(endpoint, {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        apikey: config.publishableKey,
                    },
                    body: JSON.stringify({ email, password }),
                    signal: AbortSignal.timeout(15000),
                });
                const payload = await response.json();
                if (!response.ok) {
                    throw new Error("Email atau kata sandi tidak valid.");
                }
                sessionStorage.setItem("medicare_admin_access", payload.access_token);
                adminState.textContent = "Sesi administrator aktif. Dashboard penuh memerlukan policy role dan tampilan CRUD.";
            } catch (error) {
                sessionStorage.removeItem("medicare_admin_access");
                adminState.textContent = error instanceof Error ? error.message : "Masuk gagal.";
            }
        });
    }

    void loadCatalogs();
})();
