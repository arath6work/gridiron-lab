(() => {
  "use strict";

  const $ = (selector) => document.querySelector(selector);
  const root = $("#view-administracion");
  if (!root) return;

  let verifiedAdmin = false;
  let visibilityCheck = null;

  const state = {
    page: 0,
    pageSize: 25,
    totalUsers: 0,
    users: [],
    activeTab: "users",
    selectedUserId: null,
    searchTimer: null,
    loading: false
  };

  const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);

  const formatDate = (value) => {
    if (!value) return "—";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "—";
    return new Intl.DateTimeFormat("es-MX", {
      day: "2-digit", month: "short", year: "numeric"
    }).format(date);
  };

  const formatDuration = (months, permanent) => {
    if (permanent) return "Permanente";
    return months === 1 ? "1 mes" : months + " meses";
  };

  const getClient = () => window.SPORTSLAB_AUTH?.client || null;
  const isAdmin = () => verifiedAdmin || window.SPORTSLAB_AUTH?.access?.isAdmin === true;

  async function verifyAdminDirectly() {
    const authState = window.SPORTSLAB_AUTH;
    const knownAccess = authState?.access;
    if (knownAccess && typeof knownAccess.isAdmin === "boolean") {
      verifiedAdmin = knownAccess.isAdmin;
      return verifiedAdmin;
    }

    const client = getClient();
    if (!client) {
      verifiedAdmin = false;
      return false;
    }

    try {
      const { data: sessionData, error: sessionError } = await client.auth.getSession();
      const session = sessionData?.session;
      if (sessionError || !session?.user?.id) {
        verifiedAdmin = false;
        return false;
      }

      const { data, error } = await client.functions.invoke("account-status", { method: "GET" });
      verifiedAdmin = !error &&
        data?.user?.id === session.user.id &&
        data?.access?.isAdmin === true;
      return verifiedAdmin;
    } catch (error) {
      console.error("SPORTSLAB admin verification error:", error);
      verifiedAdmin = false;
      return false;
    }
  }

  function setNotice(message, kind = "info") {
    const notice = $("#admin-message");
    if (!notice) return;
    notice.textContent = message || "";
    notice.dataset.kind = kind;
    notice.hidden = !message;
  }

  function missingMigration(error) {
    const message = String(error?.message || "");
    return error?.code === "PGRST202" ||
      /could not find the function|schema cache|function .* does not exist/i.test(message);
  }

  function showMigrationNotice() {
    setNotice(
      "Falta ejecutar en Supabase el archivo 004_admin_entitlement_controls.sql para activar el control de cortesías y regalos.",
      "warning"
    );
    const usersBody = $("#admin-users-body");
    const giftsBody = $("#admin-gifts-body");
    if (usersBody) usersBody.innerHTML = '<tr><td colspan="4" class="admin-empty">Pendiente de activar en Supabase.</td></tr>';
    if (giftsBody) giftsBody.innerHTML = '<tr><td colspan="5" class="admin-empty">Pendiente de activar en Supabase.</td></tr>';
  }

  async function rpc(name, args = {}) {
    const client = getClient();
    if (!client) throw new Error("No hay una sesión conectada.");
    if (!isAdmin()) throw new Error("Esta cuenta no tiene permisos de administración.");
    const { data, error } = await client.rpc(name, args);
    if (error) throw error;
    return data;
  }

  async function loadSummary() {
    try {
      const data = await rpc("admin_get_dashboard_summary");
      const row = Array.isArray(data) ? data[0] : data;
      if (!row) throw new Error("No se recibió el resumen.");
      $("#admin-total-users").textContent = Number(row.total_users || 0).toLocaleString("es-MX");
      $("#admin-premium-users").textContent = Number(row.premium_users || 0).toLocaleString("es-MX");
      $("#admin-available-gifts").textContent = Number(row.available_gift_codes || 0).toLocaleString("es-MX");
      const price = row.monthly_price_mxn == null
        ? "Por definir"
        : new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 2 }).format(row.monthly_price_mxn);
      $("#admin-monthly-price").textContent = price;
      return true;
    } catch (error) {
      if (missingMigration(error)) showMigrationNotice();
      else setNotice("No se pudo cargar el resumen. Vuelve a intentarlo.", "error");
      console.error("SPORTSLAB admin summary error:", error);
      return false;
    }
  }

  function renderPagination() {
    const pages = Math.max(1, Math.ceil(state.totalUsers / state.pageSize));
    const pageLabel = $("#admin-users-page");
    const previous = $("#admin-users-previous");
    const next = $("#admin-users-next");
    if (pageLabel) pageLabel.textContent = state.totalUsers
      ? "Página " + (state.page + 1) + " de " + pages
      : "Sin resultados";
    if (previous) previous.disabled = state.page <= 0;
    if (next) next.disabled = state.page + 1 >= pages;
  }

  function renderUsers() {
    const body = $("#admin-users-body");
    if (!body) return;
    if (!state.users.length) {
      body.innerHTML = '<tr><td colspan="4" class="admin-empty">No hay cuentas que coincidan con la búsqueda.</td></tr>';
      renderPagination();
      return;
    }

    body.innerHTML = state.users.map((user) => {
      const plan = user.is_premium
        ? '<span class="admin-pill admin-pill-premium">Premium</span>'
        : '<span class="admin-pill">Free</span>';
      const admin = user.is_admin ? '<span class="admin-subtle-badge">Administrador</span>' : "";
      const activeEntitlements = Array.isArray(user.active_entitlements)
        ? user.active_entitlements
        : [];
      const revocableEntitlements = activeEntitlements.filter((entitlement) =>
        entitlement && (entitlement.source === "gift" || entitlement.source === "admin_comp")
      );

      let premiumDetail = "Acceso gratuito";
      if (user.is_premium && activeEntitlements.length) {
        premiumDetail = activeEntitlements.map((entitlement) => {
          const sourceLabel = entitlement.source === "gift"
            ? "Regalo"
            : entitlement.source === "admin_comp"
              ? "Cortesía"
              : entitlement.source === "subscription"
                ? "Suscripción"
                : "Premium";
          const periodLabel = entitlement.ends_at
            ? "hasta " + formatDate(entitlement.ends_at)
            : "permanente";
          return sourceLabel + " · " + periodLabel;
        }).join(" / ");
      } else if (user.is_premium && user.premium_is_permanent) {
        premiumDetail = "Acceso permanente";
      } else if (user.is_premium && user.premium_ends_at) {
        premiumDetail = "Hasta " + formatDate(user.premium_ends_at);
      } else if (user.is_premium) {
        premiumDetail = "Acceso activo";
      }

      let action = '<span class="admin-muted-action">Sin cambios</span>';
      if (revocableEntitlements.length) {
        const buttons = revocableEntitlements.map((entitlement) => {
          const isGift = entitlement.source === "gift";
          const label = isGift ? "regalo" : "cortesía";
          const buttonLabel = isGift ? "Retirar regalo" : "Retirar cortesía";
          return '<button class="admin-row-button admin-row-button-muted" type="button" data-revoke-id="' +
            escapeHtml(entitlement.id) + '" data-revoke-source="' + escapeHtml(entitlement.source) +
            '"> ' + buttonLabel + '</button>';
        }).join("");
        action = '<div class="admin-entitlement-actions">' + buttons + '</div>';
      } else if (!user.is_premium) {
        action = '<button class="admin-row-button" type="button" data-grant-id="' +
          escapeHtml(user.user_id) + '" data-grant-email="' + escapeHtml(user.email) + '">Dar Premium</button>';
      } else if (activeEntitlements.some((entitlement) => entitlement?.source === "subscription")) {
        action = '<span class="admin-muted-action">Suscripción activa</span>';
      }

      return '<tr>' +
        '<td><div class="admin-user-email">' + escapeHtml(user.email) + '</div>' +
          (user.display_name ? '<div class="admin-user-name">' + escapeHtml(user.display_name) + '</div>' : '') + admin + '</td>' +
        '<td>' + plan + '<div class="admin-user-name">' + escapeHtml(premiumDetail) + '</div></td>' +
        '<td>' + formatDate(user.created_at) + '</td>' +
        '<td class="admin-actions-cell">' + action + '</td>' +
      '</tr>';
    }).join("");
    renderPagination();
  }

  async function loadUsers() {
    const body = $("#admin-users-body");
    if (body) body.innerHTML = '<tr><td colspan="4" class="admin-empty">Cargando usuarios…</td></tr>';
    try {
      const data = await rpc("admin_list_users_v2", {
        p_search: $("#admin-user-search")?.value.trim() || null,
        p_limit: state.pageSize,
        p_offset: state.page * state.pageSize
      });
      state.users = Array.isArray(data) ? data : [];
      state.totalUsers = Number(state.users[0]?.total_count || 0);
      renderUsers();
      return true;
    } catch (error) {
      if (missingMigration(error)) showMigrationNotice();
      else {
        if (body) body.innerHTML = '<tr><td colspan="4" class="admin-empty">No se pudieron cargar los usuarios.</td></tr>';
        setNotice("No se pudo cargar la lista de usuarios. Revisa la conexión e inténtalo de nuevo.", "error");
      }
      console.error("SPORTSLAB admin users error:", error);
      return false;
    }
  }

  function giftStatus(gift) {
    if (!gift.is_active) return "Desactivado";
    if (gift.expires_at && new Date(gift.expires_at) <= new Date()) return "Vencido";
    if (new Date(gift.starts_at) > new Date()) return "Programado";
    if (gift.redemption_count >= gift.max_redemptions) return "Agotado";
    return "Disponible";
  }

  function renderGifts(gifts) {
    const body = $("#admin-gifts-body");
    if (!body) return;
    if (!gifts.length) {
      body.innerHTML = '<tr><td colspan="5" class="admin-empty">Todavía no has creado códigos.</td></tr>';
      return;
    }
    body.innerHTML = gifts.map((gift) => {
      const status = giftStatus(gift);
      const statusClass = gift.is_available ? "admin-pill-premium" : "";
      const action = gift.is_active
        ? '<button class="admin-row-button admin-row-button-muted" type="button" data-deactivate-gift="' + escapeHtml(gift.gift_code_id) + '">Desactivar</button>'
        : '<span class="admin-muted-action">—</span>';
      return '<tr>' +
        '<td><strong>' + escapeHtml(formatDuration(gift.duration_months, gift.is_permanent)) + '</strong></td>' +
        '<td>' + Number(gift.redemption_count || 0) + ' / ' + Number(gift.max_redemptions || 0) + '</td>' +
        '<td><span class="admin-pill ' + statusClass + '">' + escapeHtml(status) + '</span></td>' +
        '<td>' + formatDate(gift.expires_at) + '</td>' +
        '<td class="admin-actions-cell">' + action + '</td>' +
      '</tr>';
    }).join("");
  }

  async function loadGifts() {
    const body = $("#admin-gifts-body");
    if (body) body.innerHTML = '<tr><td colspan="5" class="admin-empty">Cargando códigos…</td></tr>';
    try {
      const data = await rpc("admin_list_gift_codes", { p_limit: 20, p_offset: 0 });
      renderGifts(Array.isArray(data) ? data : []);
      return true;
    } catch (error) {
      if (missingMigration(error)) showMigrationNotice();
      else {
        if (body) body.innerHTML = '<tr><td colspan="5" class="admin-empty">No se pudieron cargar los códigos.</td></tr>';
        setNotice("No se pudieron cargar los códigos. Revisa la conexión e inténtalo de nuevo.", "error");
      }
      console.error("SPORTSLAB admin gifts error:", error);
      return false;
    }
  }

  async function refreshDashboard() {
    if (!isAdmin() || state.loading) return;
    state.loading = true;
    const button = $("#admin-refresh");
    if (button) button.disabled = true;
    await loadSummary();
    if (state.activeTab === "users") await loadUsers();
    else await loadGifts();
    if (button) button.disabled = false;
    state.loading = false;
  }

  function setTab(tab) {
    state.activeTab = tab === "gifts" ? "gifts" : "users";
    document.querySelectorAll("[data-admin-tab]").forEach((button) => {
      const active = button.dataset.adminTab === state.activeTab;
      button.classList.toggle("active", active);
      button.setAttribute("aria-selected", active ? "true" : "false");
    });
    $("#admin-users-panel").hidden = state.activeTab !== "users";
    $("#admin-gifts-panel").hidden = state.activeTab !== "gifts";
    if (isAdmin()) {
      if (state.activeTab === "users") loadUsers();
      else loadGifts();
    }
  }

  function openGrantDialog(userId, email) {
    if (!isAdmin()) return;
    state.selectedUserId = userId;
    $("#admin-grant-user").textContent = email || "Cuenta seleccionada";
    $("#admin-grant-duration").value = "1";
    $("#admin-grant-note").value = "";
    const dialog = $("#admin-grant-dialog");
    if (dialog?.showModal) dialog.showModal();
  }

  function closeGrantDialog() {
    const dialog = $("#admin-grant-dialog");
    if (dialog?.open) dialog.close();
  }

  async function grantPremium(event) {
    event.preventDefault();
    if (!state.selectedUserId || !isAdmin()) return;
    const durationValue = $("#admin-grant-duration").value;
    const permanent = durationValue === "permanent";
    const note = $("#admin-grant-note").value.trim();
    const submit = $("#admin-grant-submit");
    submit.disabled = true;
    try {
      await rpc("admin_grant_comp", {
        p_target_user_id: state.selectedUserId,
        p_duration_months: permanent ? null : Number(durationValue),
        p_is_permanent: permanent,
        p_note: note || null
      });
      closeGrantDialog();
      setNotice("Acceso Premium otorgado correctamente.", "success");
      await loadSummary();
      await loadUsers();
    } catch (error) {
      console.error("SPORTSLAB admin grant error:", error);
      setNotice("No se pudo otorgar el acceso. " + (error.message || "Inténtalo de nuevo."), "error");
    } finally {
      submit.disabled = false;
    }
  }

  async function revokeManagedEntitlement(entitlementId, source) {
    const allowedSources = ["gift", "admin_comp"];
    if (!isAdmin() || !allowedSources.includes(source)) return;
    const sourceLabel = source === "gift" ? "el código de regalo" : "la cortesía";
    if (!window.confirm("¿Quieres retirar el Premium otorgado por " + sourceLabel + "? Si la cuenta tiene otro acceso Premium vigente, ese otro acceso seguirá activo.")) return;
    try {
      await rpc("admin_revoke_gift_entitlement", {
        p_entitlement_id: entitlementId,
        p_note: "Acceso " + (source === "gift" ? "de regalo" : "de cortesía") + " retirado desde Administración"
      });
      setNotice("Se retiró el acceso " + (source === "gift" ? "de regalo" : "de cortesía") + ". Cualquier otro acceso Premium independiente permanece intacto.", "success");
      await loadSummary();
      await loadUsers();
    } catch (error) {
      console.error("SPORTSLAB admin entitlement revoke error:", error);
      setNotice("No se pudo retirar ese acceso. " + (error.message || "Inténtalo de nuevo."), "error");
    }
  }

  async function createGift(event) {
    event.preventDefault();
    if (!isAdmin()) return;
    const durationValue = $("#admin-gift-duration").value;
    const permanent = durationValue === "permanent";
    const maxRedemptions = Number($("#admin-gift-uses").value);
    if (!Number.isInteger(maxRedemptions) || maxRedemptions < 1 || maxRedemptions > 1000) {
      setNotice("Indica un máximo de usos entre 1 y 1,000.", "error");
      return;
    }
    const submit = $("#admin-gift-submit");
    submit.disabled = true;
    try {
      const data = await rpc("admin_create_gift_code", {
        p_duration_months: permanent ? null : Number(durationValue),
        p_is_permanent: permanent,
        p_max_redemptions: maxRedemptions
      });
      const row = Array.isArray(data) ? data[0] : data;
      if (!row?.gift_code) throw new Error("No se recibió el código creado.");
      $("#admin-generated-code-value").value = row.gift_code;
      $("#admin-generated-code").hidden = false;
      setNotice("Código creado. Cópialo ahora: por seguridad no volverá a mostrarse completo.", "success");
      await loadSummary();
      await loadGifts();
    } catch (error) {
      console.error("SPORTSLAB admin gift create error:", error);
      setNotice("No se pudo crear el código. " + (error.message || "Inténtalo de nuevo."), "error");
    } finally {
      submit.disabled = false;
    }
  }

  async function deactivateGift(giftId) {
    if (!isAdmin() || !window.confirm("¿Desactivar este código? Los usos que ya se canjearon no se modifican.")) return;
    try {
      await rpc("admin_deactivate_gift_code", { p_gift_code_id: giftId });
      setNotice("Código desactivado.", "success");
      await loadSummary();
      await loadGifts();
    } catch (error) {
      console.error("SPORTSLAB admin gift deactivate error:", error);
      setNotice("No se pudo desactivar el código. " + (error.message || "Inténtalo de nuevo."), "error");
    }
  }

  async function copyGiftCode() {
    const input = $("#admin-generated-code-value");
    if (!input?.value) return;
    try {
      await navigator.clipboard.writeText(input.value);
      setNotice("Código copiado.", "success");
    } catch {
      input.focus();
      input.select();
      setNotice("Selecciona el código y cópialo manualmente.", "info");
    }
  }

  async function syncAdminVisibility() {
    const link = document.querySelector('.nav-item[data-view="administracion"]');
    const access = window.SPORTSLAB_AUTH?.access;

    if (access && typeof access.isAdmin === "boolean") {
      verifiedAdmin = access.isAdmin;
    } else if (visibilityCheck) {
      await visibilityCheck;
    } else {
      visibilityCheck = verifyAdminDirectly();
      await visibilityCheck;
      visibilityCheck = null;
    }

    const allowed = isAdmin();
    // El panel no aparece en la navegación principal; el acceso es desde Mi cuenta.
    if (link) link.hidden = true;

    if (!allowed && root.classList.contains("active")) {
      document.querySelector('.nav-item[data-view="overview"]')?.click();
    } else if (allowed && root.classList.contains("active")) {
      refreshDashboard();
    }
  }

  $("#admin-refresh")?.addEventListener("click", refreshDashboard);
  document.querySelectorAll("[data-admin-tab]").forEach((button) => {
    button.addEventListener("click", () => setTab(button.dataset.adminTab));
  });
  $("#admin-user-search")?.addEventListener("input", () => {
    window.clearTimeout(state.searchTimer);
    state.searchTimer = window.setTimeout(() => {
      state.page = 0;
      if (state.activeTab === "users" && isAdmin()) loadUsers();
    }, 250);
  });
  $("#admin-users-previous")?.addEventListener("click", () => {
    state.page = Math.max(0, state.page - 1);
    loadUsers();
  });
  $("#admin-users-next")?.addEventListener("click", () => {
    const pages = Math.ceil(state.totalUsers / state.pageSize);
    if (state.page + 1 < pages) {
      state.page += 1;
      loadUsers();
    }
  });
  $("#admin-users-body")?.addEventListener("click", (event) => {
    const grant = event.target.closest("[data-grant-id]");
    const revoke = event.target.closest("[data-revoke-id]");
    if (grant) openGrantDialog(grant.dataset.grantId, grant.dataset.grantEmail);
    if (revoke) revokeManagedEntitlement(revoke.dataset.revokeId, revoke.dataset.revokeSource);
  });
  $("#admin-grant-form")?.addEventListener("submit", grantPremium);
  $("#admin-grant-cancel")?.addEventListener("click", closeGrantDialog);
  $("#admin-grant-cancel-bottom")?.addEventListener("click", closeGrantDialog);
  $("#admin-gift-form")?.addEventListener("submit", createGift);
  $("#admin-gifts-body")?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-deactivate-gift]");
    if (button) deactivateGift(button.dataset.deactivateGift);
  });
  $("#admin-copy-code")?.addEventListener("click", copyGiftCode);
  document.querySelector('.nav-item[data-view="administracion"]')?.addEventListener("click", refreshDashboard);
  window.addEventListener("sportslab:account-change", syncAdminVisibility);
  syncAdminVisibility();

  window.SPORTSLAB_ADMIN = Object.freeze({
    refresh: refreshDashboard
  });
})();
