(() => {
  "use strict";
  const $ = (selector) => document.querySelector(selector);
  const button = $("#account-quiniela-open");
  const panel = $("#account-quiniela-panel");
  const metrics = $("#account-quiniela-metrics");
  const history = $("#account-quiniela-history");
  const seasonSelect = $("#account-quiniela-season");
  const note = $("#account-quiniela-note");
  const standalone = document.body.dataset.page === "quiniela";
  const loginLink = $("#quiniela-login-link");
  if (!button || !panel || !metrics || !history || !seasonSelect) return;
  if (standalone) { button.hidden = true; panel.hidden = false; }

  let rows = [];
  let nflData = null;
  let loading = false;
  let selectedSeason = "";
  const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const weekLabel = (row) => `${row.game_type === "POST" ? "Playoffs" : "Semana"} ${row.week}`;
  const gamesFor = (season, type) => (nflData?.seasons?.[String(season)]?.games || []).filter(game => String(game.gameType || "REG").toUpperCase() === type);

  function evaluate(row) {
    const byId = new Map(gamesFor(row.season, row.game_type).map(game => [String(game.gameId || ""), game]));
    const picks = Object.entries(row.picks || {}).filter(([, side]) => side === "away" || side === "home");
    let evaluated = 0, correct = 0;
    for (const [id, side] of picks) {
      const game = byId.get(String(id));
      if (!game || !String(game.status || "").toUpperCase().startsWith("FINAL")) continue;
      const away = Number(game.awayPts), home = Number(game.homePts);
      if (!Number.isFinite(away) || !Number.isFinite(home)) continue;
      evaluated += 1;
      if (away !== home && ((away > home && side === "away") || (home > away && side === "home"))) correct += 1;
    }
    return { selected: picks.length, evaluated, correct };
  }

  function render() {
    const seasonRows = rows.filter(row => String(row.season) === String(selectedSeason));
    const evaluatedRows = seasonRows.map(row => ({ ...row, ...evaluate(row) }));
    const selected = evaluatedRows.reduce((sum, row) => sum + row.selected, 0);
    const evaluated = evaluatedRows.reduce((sum, row) => sum + row.evaluated, 0);
    const points = evaluatedRows.reduce((sum, row) => sum + row.correct, 0);
    const activeWeeks = evaluatedRows.filter(row => row.evaluated > 0).length;
    const savedWeeks = evaluatedRows.filter(row => row.selected > 0).length;
    const effectiveness = evaluated ? (points / evaluated) * 100 : 0;
    const avgPoints = activeWeeks ? points / activeWeeks : 0;
    const avgGames = savedWeeks ? selected / savedWeeks : 0;

    metrics.innerHTML = `
      <article class="account-quiniela-stat"><span>Puntos acumulados</span><strong>${points}</strong></article>
      <article class="account-quiniela-stat"><span>Efectividad</span><strong>${evaluated ? effectiveness.toFixed(1) : "0.0"}%</strong></article>
      <article class="account-quiniela-stat"><span>Promedio de puntos / semana</span><strong>${avgPoints.toFixed(1)}</strong></article>
      <article class="account-quiniela-stat"><span>Promedio de partidos / semana</span><strong>${avgGames.toFixed(1)}</strong></article>
      <p class="account-quiniela-footnote">${points} aciertos de ${evaluated} partidos finalizados · ${selected} pronósticos guardados · ${savedWeeks} semanas con quiniela</p>`;

    const sorted = evaluatedRows.sort((a, b) => Number(b.week) - Number(a.week) || String(a.game_type).localeCompare(String(b.game_type)));
    if (!sorted.length) {
      history.innerHTML = '<p class="account-quiniela-empty">Todavía no tienes quinielas guardadas en esta temporada.</p>';
      return;
    }
    history.innerHTML = `<div class="account-quiniela-table"><div class="account-quiniela-table-head"><span>SEMANA</span><span>PARTIDOS</span><span>ACIERTOS</span><span>PUNTOS</span></div>${sorted.map(row => `<div class="account-quiniela-table-row"><strong>${escapeHtml(weekLabel(row))}</strong><span>${row.selected}</span><span>${row.correct} / ${row.evaluated}</span><strong>${row.correct}</strong></div>`).join("")}</div>`;
  }

  async function load() {
    const auth = window.SPORTSLAB_AUTH;
    if (!auth?.user || !auth?.client) {
      note.textContent = "Inicia sesión para consultar tu historial personal.";
      return;
    }
    if (loading) return;
    loading = true;
    note.textContent = "Actualizando resultados con el calendario NFL…";
    metrics.innerHTML = '<p>Cargando tus estadísticas…</p>';
    history.innerHTML = '<p>Recuperando historial…</p>';
    try {
      const [picksResult, dataResponse] = await Promise.all([
        auth.client.from("quinielas").select("season,game_type,week,picks,updated_at").eq("user_id", auth.user.id).order("season", { ascending: false }).order("week", { ascending: false }),
        fetch("data/nfl.json?cache=" + Date.now(), { cache: "no-store" })
      ]);
      if (picksResult.error) throw picksResult.error;
      if (!dataResponse.ok) throw new Error("No se pudo cargar el calendario NFL.");
      rows = picksResult.data || [];
      nflData = await dataResponse.json();
      const seasons = [...new Set(rows.map(row => String(row.season)))].sort((a, b) => Number(b) - Number(a));
      if (!seasons.length) {
        seasonSelect.innerHTML = '<option value="">Sin temporadas</option>';
        selectedSeason = "";
        metrics.innerHTML = '<p class="account-quiniela-empty">Aún no has guardado ninguna quiniela. Guarda tus pronósticos semanales para comenzar tu registro.</p>';
        history.innerHTML = "";
        note.textContent = "Cada partido finalizado vale un punto posible; los empates cuentan como incorrectos.";
        return;
      }
      if (!seasons.includes(selectedSeason)) selectedSeason = seasons[0];
      seasonSelect.innerHTML = seasons.map(season => `<option value="${escapeHtml(season)}">Temporada ${escapeHtml(season)}</option>`).join("");
      seasonSelect.value = selectedSeason;
      render();
      note.textContent = "Los resultados se cotejan automáticamente con los marcadores finales publicados en SPORTSLAB. Los partidos pendientes no cuentan todavía.";
    } catch (error) {
      console.error("SPORTSLAB quiniela stats error:", error);
      metrics.innerHTML = '<p class="account-quiniela-empty">No pudimos recuperar tus estadísticas.</p>';
      history.innerHTML = "";
      note.textContent = error.message || "Revisa que la tabla quinielas exista y permita consultar tus propios registros.";
    } finally {
      loading = false;
    }
  }

  button.addEventListener("click", async () => {
    button.hidden = true;
    panel.hidden = false;
    await load();
  });
  if (standalone) {
    if (window.SPORTSLAB_AUTH?.user) load();
    else if (loginLink) loginLink.hidden = false;
  }
  $("#account-quiniela-back")?.addEventListener("click", () => {
    panel.hidden = true;
    button.hidden = false;
  });
  seasonSelect.addEventListener("change", () => {
    selectedSeason = seasonSelect.value;
    render();
  });
  window.addEventListener("sportslab:account-change", event => {
    if (!event.detail?.user) {
      panel.hidden = !standalone;
      button.hidden = standalone;
      if (loginLink) loginLink.hidden = false;
      rows = [];
      metrics.innerHTML = "";
      history.innerHTML = "";
      note.textContent = standalone ? "Inicia sesión desde Mi cuenta para consultar tu historial." : "";
    } else if (standalone) {
      if (loginLink) loginLink.hidden = true;
      load();
    }
  });
})();
