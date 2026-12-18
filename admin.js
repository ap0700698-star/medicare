(() => {
    const config = window.MEDICARE_SUPABASE_CONFIG;
    const loginPanel = document.querySelector("[data-login-panel]");
    const loginForm = document.querySelector("[data-login-form]");
    const dashboard = document.querySelector("[data-dashboard]");
    const contentForm = document.querySelector("[data-content-form]");
    const contentList = document.querySelector("[data-content-list]");
    const loginStatus = document.querySelector("[data-admin-status]");
    const editorStatus = document.querySelector("[data-editor-status]");
    const listStatus = document.querySelector("[data-list-status]");
    const tokenKey = "medicare_admin_access";
    let accessToken = sessionStorage.getItem(tokenKey);
    let slugWasEdited = false;

    const setStatus = (element, message, state = "ready") => {
        if (!element) {
            return;
        }
        element.textContent = message;
        element.dataset.state = state;
    };

    const projectUrl = () => {
        if (!config || typeof config.url !== "string"
            || typeof config.publishableKey !== "string"
            || !config.publishableKey.startsWith("sb_publishable_")) {
            throw new Error("Konfigurasi Supabase belum tersedia atau tidak valid.");
        }
        const url = new URL(config.url);
        if (url.protocol !== "https:" || !url.hostname.endsWith(".supabase.co")) {
            throw new Error("Gunakan Project URL Supabase HTTPS yang valid.");
        }
        return url;
    };

    const apiRequest = async (path, { method = "POST", token, body } = {}) => {
        const endpoint = new URL(path, projectUrl());
        const headers = {
            Accept: "application/json",
            apikey: config.publishableKey,
        };
        if (body !== undefined) {
            headers["Content-Type"] = "application/json";
        }
        if (token) {
            headers.Authorization = `Bearer ${token}`;
        }

        const response = await fetch(endpoint, {
            method,
            headers,
            body: body === undefined ? undefined : JSON.stringify(body),
            cache: "no-store",
            signal: AbortSignal.timeout(15000),
        });
        const raw = await response.text();
        let payload = null;
        if (raw) {
            try {
                payload = JSON.parse(raw);
            } catch {
                throw new Error("Supabase mengirim jawaban yang tidak dapat dibaca.");
            }
        }
        if (!response.ok) {
            if (response.status === 401) {
                clearSession();
                showLogin();
            }
            const message = payload?.message || payload?.msg || payload?.error_description;
            throw new Error(typeof message === "string" ? message : `Permintaan gagal (${response.status}).`);
        }
        return payload;
    };

    const clearSession = () => {
        accessToken = null;
        sessionStorage.removeItem(tokenKey);
    };

    const showLogin = () => {
        if (loginPanel) {
            loginPanel.hidden = false;
        }
        if (dashboard) {
            dashboard.hidden = true;
        }
    };

    const showDashboard = () => {
        if (loginPanel) {
            loginPanel.hidden = true;
        }
        if (dashboard) {
            dashboard.hidden = false;
        }
    };

    const validateAdminSession = async () => {
        if (!accessToken) {
            showLogin();
            return false;
        }
        try {
            const isAdmin = await apiRequest("/rest/v1/rpc/medicare_admin_is_active", {
                token: accessToken,
                body: {},
            });
            if (isAdmin !== true) {
                clearSession();
                showLogin();
                setStatus(loginStatus, "Akun ini belum diberi akses admin di database.", "error");
                return false;
            }
            showDashboard();
            await loadContent();
            return true;
        } catch (error) {
            clearSession();
            showLogin();
            setStatus(loginStatus, error.message || "Sesi admin tidak dapat diverifikasi.", "error");
            return false;
        }
    };

    const contentTypeLabels = {
        disease: "Penyakit",
        symptom: "Gejala",
        medication: "Obat",
        article: "Artikel",
        educational_video: "Video / tautan",
    };

    const loadContent = async () => {
        if (!contentList) {
            return;
        }
        setStatus(listStatus, "Memuat konten…");
        try {
            const rows = await apiRequest("/rest/v1/rpc/admin_list_content", {
                token: accessToken,
                body: {},
            });
            if (!Array.isArray(rows)) {
                throw new Error("Daftar konten memiliki format yang tidak valid.");
            }
            contentList.replaceChildren();
            for (const row of rows) {
                contentList.append(renderContentRow(row));
            }
            setStatus(listStatus, rows.length ? `${rows.length} konten ditampilkan.` : "Belum ada konten yang dapat dikelola.");
        } catch (error) {
            setStatus(listStatus, error.message || "Daftar konten gagal dimuat.", "error");
        }
    };

    const renderContentRow = (row) => {
        const item = document.createElement("li");
        item.className = "admin-content-item";
        const heading = document.createElement("div");
        heading.className = "admin-content-heading";
        const title = document.createElement("h3");
        title.textContent = row.title || "Konten tanpa judul";
        const status = document.createElement("span");
        status.className = row.is_published ? "admin-published" : "admin-unpublished";
        status.textContent = row.is_published ? "Terbit" : "Tidak terbit";
        heading.append(title, status);

        const meta = document.createElement("p");
        meta.className = "admin-content-meta";
        meta.textContent = `${contentTypeLabels[row.content_type] || "Konten"} · ${row.slug || ""}`;
        const actions = document.createElement("div");
        actions.className = "admin-content-actions";
        const edit = document.createElement("button");
        edit.className = "text-button";
        edit.type = "button";
        edit.textContent = "Edit";
        edit.addEventListener("click", () => populateEditor(row));
        actions.append(edit);

        if (row.is_published) {
            const unpublish = document.createElement("button");
            unpublish.className = "text-button text-button-warning";
            unpublish.type = "button";
            unpublish.textContent = "Tarik dari publik";
            unpublish.addEventListener("click", () => unpublishContent(row.item_id));
            actions.append(unpublish);
        }

        item.append(heading, meta, actions);
        return item;
    };

    const populateEditor = (row) => {
        contentForm.elements.namedItem("item_id").value = row.item_id;
        contentForm.elements.namedItem("content_type").value = row.content_type;
        updateFieldLimits();
        contentForm.elements.namedItem("title").value = row.title || "";
        contentForm.elements.namedItem("slug").value = row.slug || "";
        contentForm.elements.namedItem("summary").value = row.summary || "";
        contentForm.elements.namedItem("body").value = row.body || "";
        contentForm.elements.namedItem("external_url").value = row.external_url || "";
        contentForm.elements.namedItem("source_url").value = row.source_url || "";
        contentForm.elements.namedItem("source_title").value = row.source_title || "";
        contentForm.elements.namedItem("source_organization").value = row.source_organization || "";
        slugWasEdited = true;
        contentForm.elements.namedItem("title").focus();
        setStatus(editorStatus, "Konten dimuat untuk diperbarui. Terbitkan untuk menyimpan versi baru.");
    };

    const unpublishContent = async (itemId) => {
        if (!window.confirm("Tarik konten ini dari publik? Konten tidak dihapus dan dapat diterbitkan kembali.")) {
            return;
        }
        try {
            await apiRequest("/rest/v1/rpc/admin_unpublish_content", {
                token: accessToken,
                body: { p_item_id: itemId },
            });
            setStatus(editorStatus, "Konten sudah ditarik dari publik.");
            await loadContent();
        } catch (error) {
            setStatus(editorStatus, error.message || "Konten gagal ditarik.", "error");
        }
    };

    if (loginForm) {
        loginForm.addEventListener("submit", async (event) => {
            event.preventDefault();
            const form = new FormData(loginForm);
            const email = String(form.get("email") || "").trim();
            const password = String(form.get("password") || "");
            setStatus(loginStatus, "Memeriksa akun administrator…");
            try {
                const endpoint = new URL("/auth/v1/token", projectUrl());
                endpoint.searchParams.set("grant_type", "password");
                const response = await fetch(endpoint, {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        apikey: config.publishableKey,
                    },
                    body: JSON.stringify({ email, password }),
                    cache: "no-store",
                    signal: AbortSignal.timeout(15000),
                });
                const payload = await response.json();
                if (!response.ok || typeof payload.access_token !== "string") {
                    throw new Error("Email atau kata sandi tidak valid.");
                }
                accessToken = payload.access_token;
                sessionStorage.setItem(tokenKey, accessToken);
                const isAdmin = await apiRequest("/rest/v1/rpc/medicare_admin_is_active", {
                    token: accessToken,
                    body: {},
                });
                if (isAdmin !== true) {
                    clearSession();
                    throw new Error("Akun valid, tetapi belum diberi akses administrator.");
                }
                loginForm.reset();
                showDashboard();
                await loadContent();
            } catch (error) {
                clearSession();
                setStatus(loginStatus, error.message || "Masuk gagal.", "error");
            }
        });
    }

    if (contentForm) {
        contentForm.addEventListener("submit", async (event) => {
            event.preventDefault();
            const submitButton = contentForm.querySelector("[data-publish-button]");
            const form = new FormData(contentForm);
            const itemId = String(form.get("item_id") || "").trim();
            const content = Object.fromEntries([
                "content_type",
                "slug",
                "title",
                "summary",
                "body",
                "external_url",
                "source_url",
                "source_title",
                "source_organization",
            ].map((key) => [key, String(form.get(key) || "").trim()]));
            if (submitButton) {
                submitButton.disabled = true;
            }
            setStatus(editorStatus, "Menyimpan dan menerbitkan materi…");
            try {
                const result = await apiRequest("/rest/v1/rpc/admin_publish_content", {
                    token: accessToken,
                    body: { p_content: content, p_item_id: itemId ? Number(itemId) : null },
                });
                setStatus(editorStatus, `Konten berhasil diterbitkan. ID materi: ${result}`);
                contentForm.reset();
                contentForm.elements.namedItem("item_id").value = "";
                slugWasEdited = false;
                await loadContent();
            } catch (error) {
                setStatus(editorStatus, error.message || "Konten gagal diterbitkan.", "error");
            } finally {
                if (submitButton) {
                    submitButton.disabled = false;
                }
            }
        });
    }

    const titleInput = contentForm?.elements.namedItem("title");
    const slugInput = contentForm?.elements.namedItem("slug");
    const typeInput = contentForm?.elements.namedItem("content_type");
    const externalUrlInput = contentForm?.elements.namedItem("external_url");
    const updateFieldLimits = () => {
        const contentType = typeInput?.value;
        if (titleInput) {
            titleInput.maxLength = ["disease", "symptom", "medication"].includes(contentType) ? 240 : 300;
        }
        if (externalUrlInput) {
            externalUrlInput.maxLength = contentType === "educational_video" ? 255 : 2048;
            externalUrlInput.required = contentType === "educational_video";
        }
    };
    typeInput?.addEventListener("change", updateFieldLimits);
    updateFieldLimits();
    titleInput?.addEventListener("input", () => {
        if (slugWasEdited || !slugInput) {
            return;
        }
        slugInput.value = titleInput.value
            .toLocaleLowerCase("id-ID")
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-|-$/g, "")
            .slice(0, 180);
    });
    slugInput?.addEventListener("input", () => {
        slugWasEdited = true;
    });

    document.querySelector("[data-new-entry]")?.addEventListener("click", () => {
        contentForm?.reset();
        if (contentForm) {
            contentForm.elements.namedItem("item_id").value = "";
        }
        updateFieldLimits();
        slugWasEdited = false;
        setStatus(editorStatus, "Form siap untuk materi baru.");
    });
    document.querySelector("[data-refresh]")?.addEventListener("click", loadContent);
    document.querySelector("[data-sign-out]")?.addEventListener("click", async () => {
        try {
            if (accessToken) {
                await apiRequest("/auth/v1/logout", { token: accessToken });
            }
        } catch (error) {
            console.error("Admin sign-out request failed.", error);
        } finally {
            clearSession();
            showLogin();
            setStatus(loginStatus, "Sesi administrator sudah ditutup.");
        }
    });

    void validateAdminSession();
})();
