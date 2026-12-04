(() => {
  "use strict";

  const $ = (selector) => document.querySelector(selector);
  const dialog = $("#account-dialog");
  const trigger = $("#account-trigger");
  const form = $("#auth-form");
  const configNote = $("#account-config-note");
  const accountPanel = $("#account-panel");
  const giftForm = $("#account-gift-form");
  const giftInput = $("#account-gift-code");
  const giftSubmit = $("#account-gift-submit");
  const feedback = $("#account-feedback");
  const identifierInput = $("#auth-identifier");
  const passwordInput = $("#auth-password");
  const confirmWrap = $("#auth-confirm-wrap");
  const confirmInput = $("#auth-password-confirm");
  const otpStep = $("#auth-otp-step");
  const otpInput = $("#auth-otp-code");
  const accountTitle = $("#account-title");
  const accountEyebrow = $("#account-eyebrow");

  if (!dialog || !trigger || !form || !feedback) return;

  const config = window.SPORTSLAB_CONFIG || {};
  const configured = Boolean(
    config.supabaseUrl &&
    config.supabasePublishableKey &&
    window.supabase &&
    typeof window.supabase.createClient === "function"
  );

  let client = null;
  let mode = "signin";
  let busy = false;
  let currentUser = null;
  let currentAccess = null;
  let pendingPhone = null;

  const setAdminEntry = (allowed) => {
    const menuItem = document.querySelector('.nav-item[data-view="administracion"]');
    const accountShortcut = $("#account-admin-open");
    // Administración se abre únicamente desde Mi cuenta.
    if (menuItem) menuItem.hidden = true;
    if (accountShortcut) accountShortcut.hidden = !allowed;
  };

  const publishAuthState = () => {
    window.dispatchEvent(new CustomEvent("sportslab:account-change", {
      detail: { user: currentUser, access: currentAccess }
    }));
  };

  window.SPORTSLAB_AUTH = Object.freeze({
    get client() { return client; },
    get user() { return currentUser; },
    get access() { return currentAccess; }
  });

  const setFeedback = (message, kind = "info") => {
    feedback.textContent = message || "";
    feedback.dataset.kind = kind;
  };

  const setPasswordVisibility = (inputId, visible) => {
    const input = document.getElementById(inputId);
    const button = document.querySelector(`[data-toggle-password="${inputId}"]`);
    if (!input || !button) return;
    input.type = visible ? "text" : "password";
    button.textContent = visible ? "Ocultar" : "Mostrar";
    button.setAttribute("aria-pressed", visible ? "true" : "false");
    button.setAttribute("aria-label", visible ? "Ocultar contraseña" : "Mostrar contraseña");
  };

  const normalizeIdentifier = (raw) => {
    const value = String(raw || "").trim();
    if (value.includes("@")) {
      const email = value.toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        throw new Error("Escribe un correo electrónico válido.");
      }
      return { kind: "email", value: email };
    }
    const digits = value.replace(/[\s().-]/g, "");
    if (!/^\d{10}$/.test(digits)) {
      throw new Error("Escribe un correo válido o un celular mexicano de exactamente 10 dígitos.");
    }
    return { kind: "phone", value: `+52${digits}` };
  };

  const setBusy = (value) => {
    busy = value;
    const submit = $("#auth-submit");
    const signout = $("#account-signout");
    if (submit) submit.disabled = value;
    if (signout) signout.disabled = value;
    if (submit) submit.textContent = value
      ? "Procesando…"
      : (mode === "signup" ? "Crear cuenta" : "Iniciar sesión");
  };

  const setMode = (nextMode) => {
    mode = nextMode === "signup" ? "signup" : "signin";
    const intro = $("#auth-intro");
    const toggle = $("#auth-mode-toggle");
    const isSignup = mode === "signup";

    form.dataset.mode = mode;
    intro.textContent = isSignup
      ? "Crea tu cuenta con correo electrónico o celular y establece tu contraseña."
      : "Entra a SPORTSLAB con tu correo electrónico o celular.";
    if (accountTitle) accountTitle.textContent = isSignup ? "Crear cuenta" : "Iniciar sesión";
    if (accountEyebrow) accountEyebrow.textContent = isSignup ? "NUEVA CUENTA SPORTSLAB" : "SPORTSLAB ACCESS";
    $("#auth-mode-tag").textContent = isSignup ? "REGISTRO DE CUENTA" : "INICIAR SESIÓN";
    confirmWrap.hidden = !isSignup;
    confirmInput.required = isSignup;
    confirmInput.value = "";
    passwordInput.autocomplete = isSignup ? "new-password" : "current-password";
    if (identifierInput) {
      identifierInput.autocomplete = isSignup ? "username" : "username";
      identifierInput.placeholder = "tu@correo.com o 10 dígitos";
    }
    $("#auth-submit").textContent = isSignup ? "Crear cuenta" : "Iniciar sesión";
    toggle.textContent = isSignup
      ? "¿Ya tienes cuenta? Iniciar sesión"
      : "¿No tienes cuenta? Crear cuenta";
    otpStep.hidden = true;
    form.hidden = !configured;
    setPasswordVisibility("auth-password", false);
    setPasswordVisibility("auth-password-confirm", false);
    setFeedback("");
  };

  const showSignedOut = () => {
    currentUser = null;
    currentAccess = null;
    trigger.textContent = "Mi cuenta";
    accountPanel.hidden = true;
    if (giftForm) giftForm.hidden = true;
    form.hidden = !configured;
    otpStep.hidden = true;
    pendingPhone = null;
    configNote.hidden = configured;
    if (!configured) {
      configNote.textContent = "El acceso con cuenta está preparado, pero falta conectar Supabase. Las estadísticas públicas siguen disponibles.";
    }
    setMode("signin");
    setAdminEntry(false);
    publishAuthState();
  };

  const showSignedIn = (user, access = null) => {
    currentUser = user;
    currentAccess = access;
    trigger.textContent = "Mi cuenta";
    if (accountTitle) accountTitle.textContent = "Tu cuenta";
    if (accountEyebrow) accountEyebrow.textContent = "SPORTSLAB ACCOUNT";
    form.hidden = true;
    otpStep.hidden = true;
    pendingPhone = null;
    configNote.hidden = true;
    accountPanel.hidden = false;

    $("#account-user-email").textContent = user.email || user.phone || "Cuenta SPORTSLAB";
    const verified = access && typeof access.isPremium === "boolean";
    const isPremium = verified && access.isPremium === true;
    const isAdmin = verified && access.isAdmin === true;

    const badge = $("#account-plan-badge");
    badge.textContent = !verified ? "SIN VERIFICAR" : (isPremium ? "PREMIUM" : "FREE");
    badge.dataset.tier = !verified ? "unknown" : (isPremium ? "premium" : "free");

    const description = $("#account-plan-description");
    if (giftForm) giftForm.hidden = !verified || isPremium;
    if (!verified) {
      description.textContent = "No pudimos comprobar tus permisos. El acceso Premium permanece desactivado hasta verificar la cuenta.";
    } else if (isPremium) {
      description.textContent = "Tu acceso Premium está activo.";
    } else {
      description.textContent = "Tu cuenta Free está activa. Las estadísticas públicas siguen disponibles.";
    }

    if (isAdmin) {
      description.textContent += " Perfil administrador.";
    }
    setAdminEntry(isAdmin);
    publishAuthState();


  };

  const refreshAccount = async (user) => {
    showSignedIn(user, null);
    try {
      const { data, error } = await client.functions.invoke("account-status", { method: "GET" });
      if (error) throw error;
      if (!data || !data.user || data.user.id !== user.id || !data.access) {
        throw new Error("Respuesta de cuenta no válida.");
      }
      showSignedIn(user, data.access);

      const openAdminRequested = new URLSearchParams(window.location.search).get("openAdmin") === "1";
      if (openAdminRequested) {
        const cleanUrl = new URL(window.location.href);
        cleanUrl.searchParams.delete("openAdmin");
        window.history.replaceState({}, "", cleanUrl.pathname + cleanUrl.search + cleanUrl.hash);

        if (data.access.isAdmin !== true) {
          setFeedback("Esta cuenta no tiene permisos de administración.", "error");
        } else {
          const openVerifiedAdminPanel = (attempt = 0) => {
            const openerReady = typeof window.SPORTSLAB_OPEN_ADMIN === "function";
            const adminReady = Boolean(window.SPORTSLAB_ADMIN?.refresh);
            if (openerReady && adminReady) {
              const opened = window.SPORTSLAB_OPEN_ADMIN();
              if (!opened) setFeedback("No se pudo abrir el panel administrativo. Recarga SPORTSLAB e inténtalo de nuevo.", "error");
              return;
            }
            if (attempt < 40) {
              window.setTimeout(() => openVerifiedAdminPanel(attempt + 1), 100);
            } else {
              setFeedback("El panel administrativo no terminó de cargar. Recarga SPORTSLAB e inténtalo de nuevo.", "error");
            }
          };
          window.setTimeout(() => openVerifiedAdminPanel(), 0);
        }
      }
      return true;
    } catch (error) {
      console.error("SPORTSLAB account status error:", error);
      showSignedIn(user, null);
      setFeedback("Sesión iniciada, pero no se pudo verificar el nivel de acceso. Premium queda bloqueado.", "error");
      return false;
    }
  };

  const openDialog = () => {
    setFeedback("");
    if (typeof dialog.showModal === "function") {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute("open", "");
    }
  };

  const closeDialog = () => {
    if (typeof dialog.close === "function" && dialog.open) dialog.close();
    else dialog.removeAttribute("open");
  };

  if (trigger.tagName !== "A") trigger.addEventListener("click", openDialog);
  dialog.querySelectorAll("[data-close-account]").forEach((button) => {
    button.addEventListener("click", closeDialog);
  });
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) closeDialog();
  });
  $("#auth-mode-toggle").addEventListener("click", () => {
    setMode(mode === "signin" ? "signup" : "signin");
  });

  dialog.querySelectorAll("[data-toggle-password]").forEach((button) => {
    button.addEventListener("click", () => {
      const inputId = button.dataset.togglePassword;
      const input = document.getElementById(inputId);
      setPasswordVisibility(inputId, input?.type === "password");
    });
  });

  $("#auth-otp-back")?.addEventListener("click", () => {
    otpStep.hidden = true;
    form.hidden = false;
    otpInput.value = "";
    setFeedback("Puedes revisar tu número antes de solicitar otro código.", "info");
  });

  $("#auth-otp-resend")?.addEventListener("click", async () => {
    if (!client || !pendingPhone || busy) return;
    setBusy(true);
    try {
      const { error } = await client.auth.resend({ type: "sms", phone: pendingPhone });
      if (error) throw error;
      setFeedback("Te enviamos un nuevo código por SMS.", "success");
    } catch (error) {
      setFeedback(error?.message || "No se pudo reenviar el código.", "error");
    } finally {
      setBusy(false);
    }
  });

  $("#auth-otp-submit")?.addEventListener("click", async () => {
    if (!client || !pendingPhone || busy) return;
    const token = String(otpInput.value || "").trim();
    if (!/^\d{6}$/.test(token)) {
      setFeedback("Escribe el código SMS de 6 dígitos.", "error");
      otpInput.focus();
      return;
    }
    setBusy(true);
    $("#auth-otp-submit").disabled = true;
    try {
      const { data, error } = await client.auth.verifyOtp({
        phone: pendingPhone,
        token,
        type: "sms"
      });
      if (error) throw error;
      otpStep.hidden = true;
      if (data.user) {
        await refreshAccount(data.user);
        setFeedback("¡Número verificado y cuenta creada correctamente!", "success");
      } else {
        throw new Error("El código se verificó, pero no recibimos la cuenta. Intenta iniciar sesión.");
      }
    } catch (error) {
      setFeedback(error?.message || "No se pudo verificar el código.", "error");
    } finally {
      setBusy(false);
      $("#auth-otp-submit").disabled = false;
    }
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!client || busy) return;

    let identifier;
    try {
      identifier = normalizeIdentifier(identifierInput.value);
    } catch (error) {
      setFeedback(error.message, "error");
      identifierInput.focus();
      return;
    }

    const password = passwordInput.value;
    const confirmation = confirmInput.value;

    if (!password) {
      setFeedback("Escribe tu contraseña.", "error");
      passwordInput.focus();
      return;
    }
    if (password.length < 8) {
      setFeedback("La contraseña debe tener al menos 8 caracteres.", "error");
      passwordInput.focus();
      return;
    }
    if (mode === "signup" && password !== confirmation) {
      setFeedback("Las contraseñas no coinciden. Revísalas e inténtalo de nuevo.", "error");
      confirmInput.focus();
      return;
    }

    setBusy(true);
    setFeedback("");
    try {
      if (mode === "signup") {
        const credentials = { password };
        if (identifier.kind === "email") credentials.email = identifier.value;
        else credentials.phone = identifier.value;

        const { data, error } = await client.auth.signUp(credentials);
        if (error) throw error;

        if (data.session && data.user) {
          await refreshAccount(data.user);
          setFeedback("Cuenta creada correctamente.", "success");
        } else if (identifier.kind === "phone" && data.user) {
          pendingPhone = identifier.value;
          form.hidden = true;
          otpStep.hidden = false;
          otpInput.value = "";
          setFeedback(`Enviamos un código SMS al número terminado en ${identifier.value.slice(-4)}.`, "success");
          otpInput.focus();
        } else {
          setMode("signin");
          identifierInput.value = identifier.value;
          setFeedback("Cuenta creada. Revisa tu correo para confirmar el registro y después inicia sesión.", "success");
        }
      } else {
        const credentials = { password };
        if (identifier.kind === "email") credentials.email = identifier.value;
        else credentials.phone = identifier.value;

        const { data, error } = await client.auth.signInWithPassword(credentials);
        if (error) throw error;
        if (data.user) {
          await refreshAccount(data.user);
          setFeedback("Sesión iniciada.", "success");
        }
      }
    } catch (error) {
      const rawMessage = error && error.message ? error.message : "";
      const lower = rawMessage.toLowerCase();
      let message = rawMessage || "No se pudo completar la operación.";
      if (lower.includes("phone") && (lower.includes("disabled") || lower.includes("provider") || lower.includes("not enabled"))) {
        message = "El acceso por celular aún no está habilitado en Supabase. Activa Phone y configura un proveedor SMS para continuar.";
      } else if (lower.includes("sms") && (lower.includes("provider") || lower.includes("not configured"))) {
        message = "Supabase todavía no tiene configurado el proveedor SMS. Configúralo en Authentication para enviar códigos.";
      } else if (lower.includes("user already registered") || lower.includes("already been registered")) {
        message = "Ese correo o celular ya tiene una cuenta. Prueba iniciar sesión.";
      }
      setFeedback(message, "error");
    } finally {
      setBusy(false);
    }
  });

  giftForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!client || busy || !giftInput || !giftSubmit) return;

    const code = giftInput.value.trim();
    if (!/^SL-[0-9A-F]{48}$/i.test(code)) {
      setFeedback("El código no tiene el formato esperado. Revisa que esté completo.", "error");
      giftInput.focus();
      return;
    }

    if (!window.crypto?.subtle || typeof TextEncoder === "undefined") {
      setFeedback("Este navegador no permite validar el código de forma segura. Actualiza Chrome e inténtalo de nuevo.", "error");
      return;
    }

    giftInput.disabled = true;
    giftSubmit.disabled = true;
    giftSubmit.textContent = "Canjeando…";
    setFeedback("");
    try {
      const normalizedCode = code.toLowerCase();
      const bytes = new TextEncoder().encode(normalizedCode);
      const digest = await window.crypto.subtle.digest("SHA-256", bytes);
      const codeHash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");

      const { error } = await client.rpc("redeem_gift_code", { p_code_hash: codeHash });
      if (error) {
        if (error.code === "23505") {
          throw new Error("Esta cuenta ya canjeó ese código.");
        }
        if (error.code === "22023") {
          throw new Error("El código no es válido, venció o ya no tiene usos disponibles.");
        }
        if (error.code === "28000") {
          throw new Error("Tu sesión venció. Inicia sesión nuevamente.");
        }
        throw new Error("No se pudo canjear el código. Inténtalo de nuevo.");
      }

      giftInput.value = "";
      const refreshed = await refreshAccount(currentUser);
      if (refreshed && currentAccess?.isPremium === true) {
        setFeedback("¡Código canjeado! Tu acceso Premium está activo.", "success");
      } else {
        setFeedback("El código se aplicó, pero no pudimos actualizar tu plan. Cierra y vuelve a abrir Mi cuenta.", "error");
      }
    } catch (error) {
      console.error("SPORTSLAB gift redemption error:", error);
      setFeedback(error.message || "No se pudo canjear el código.", "error");
    } finally {
      giftInput.disabled = false;
      giftSubmit.disabled = false;
      giftSubmit.textContent = "Canjear";
    }
  });

  $("#account-admin-open")?.addEventListener("click", () => {
    if (currentAccess?.isAdmin !== true) {
      setFeedback("Esta cuenta no tiene permisos de administración.", "error");
      return;
    }
    window.location.href = "index.html?openAdmin=1";
  });

    $("#account-signout").addEventListener("click", async () => {
    if (!client || busy) return;
    setBusy(true);
    try {
      const { error } = await client.auth.signOut();
      if (error) throw error;
      showSignedOut();
      setFeedback("Sesión cerrada.", "success");
    } catch (error) {
      setFeedback(error.message || "No se pudo cerrar la sesión.", "error");
    } finally {
      setBusy(false);
    }
  });

  if (!configured) {
    showSignedOut();
    return;
  }

  try {
    client = window.supabase.createClient(config.supabaseUrl, config.supabasePublishableKey, {
      auth: {
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: true
      }
    });

    client.auth.onAuthStateChange((_event, session) => {
      // Avoid awaiting other Supabase calls inside the auth-state callback.
      window.setTimeout(() => {
        if (session && session.user) refreshAccount(session.user);
        else showSignedOut();
      }, 0);
    });

    client.auth.getSession().then(({ data, error }) => {
      if (error) throw error;
      if (data.session && data.session.user) refreshAccount(data.session.user);
      else showSignedOut();
    }).catch((error) => {
      console.error("SPORTSLAB session restore error:", error);
      showSignedOut();
      setFeedback("No se pudo recuperar la sesión. Inicia sesión otra vez.", "error");
    });
  } catch (error) {
    console.error("SPORTSLAB auth initialization error:", error);
    showSignedOut();
    setFeedback("No se pudo inicializar el acceso a cuentas.", "error");
  }
})();
