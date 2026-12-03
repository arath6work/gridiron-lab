(() => {
  "use strict";
  const $ = (selector) => document.querySelector(selector);
  const panel = $("#account-quiniela-panel"), metrics = $("#account-quiniela-metrics");
  const history = $("#account-quiniela-history"), seasonSelect = $("#account-quiniela-season");
  const note = $("#account-quiniela-note"), loginLink = $("#quiniela-login-link");
  if (!panel || !metrics || !history || !seasonSelect) return;
  let rows = [], nflData = null, loading = false, selectedSeason = "";
  const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const allGames = season => nflData?.seasons?.[String(season)]?.games || [];
  const regGames = season => allGames(season).filter(g => String(g.gameType || "REG").toUpperCase() === "REG");
  const isFinal = game => /^FINAL(?:\b|_)/i.test(String(game.status || ""));
  const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; };

  function currentWeekFor(season) {
    const games = regGames(season);
    if (!games.length) return 0;
    const seasonYear = Number(season), thisYear = new Date().getFullYear();
    if (seasonYear < thisYear) return Math.max(...games.map(g => Number(g.week) || 0));
    const today = todayISO();
    const started = games.filter(g => String(g.gameday || "") <= today);
    return started.length ? Math.max(...started.map(g => Number(g.week) || 0)) : 0;
  }

  function evaluateWeek(games, row) {
    const picks = row?.picks && typeof row.picks === "object" ? row.picks : {};
    let selected = 0, evaluated = 0, correct = 0;
    for (const [gameId, side] of Object.entries(picks)) {
      if (side !== "away" && side !== "home") continue;
      selected++;
      const game = games.find(g => String(g.gameId) === String(gameId));
      if (!game || !isFinal(game)) continue;
      const away = Number(game.awayPts), home = Number(game.homePts);
      if (!Number.isFinite(away) || !Number.isFinite(home)) continue;
      evaluated++;
      if (away !== home && ((away > home && side === "away") || (home > away && side === "home"))) correct++;
    }
    const finalGames = games.filter(isFinal).length;
    const complete = games.length > 0 && finalGames === games.length;
    return { selected, evaluated, correct, finalGames, scheduledGames: games.length, complete };
  }

  function render() {
    const season = String(selectedSeason);
    const games = regGames(season);
    const weekMax = currentWeekFor(season);
    const currentLink = $("#account-quiniela-current-link");
    if (currentLink) currentLink.href = `quiniela.html?season=${encodeURIComponent(season)}&type=REG&week=${weekMax || 1}`;
    const savedByWeek = new Map(rows.filter(r => String(r.season) === season && String(r.game_type || "REG").toUpperCase() === "REG").map(r => [Number(r.week), r]));
    const weeks = [];
    for (let week = 1; week <= weekMax; week++) {
      const weekGames = games.filter(g => Number(g.week) === week);
      const row = savedByWeek.get(week) || null;
      weeks.push({ week, ...evaluateWeek(weekGames, row) });
    }
    const completedWeeks = weeks.filter(w => w.complete).length;
    const totalPoints = weeks.reduce((n,w) => n + w.correct, 0);
    const totalEvaluatedPicks = weeks.reduce((n,w) => n + w.evaluated, 0);
    const totalSelected = weeks.reduce((n,w) => n + w.selected, 0);
    const completedWeekPoints = weeks.filter(w => w.complete).reduce((n,w) => n + w.correct, 0);
    const totalFinalGamesInCompletedWeeks = weeks.filter(w => w.complete).reduce((n,w) => n + w.finalGames, 0);
    const effectiveness = totalEvaluatedPicks ? totalPoints / totalEvaluatedPicks * 100 : 0;
    const avgPoints = completedWeeks ? completedWeekPoints / completedWeeks : 0;
    const avgGames = completedWeeks ? totalFinalGamesInCompletedWeeks / completedWeeks : 0;
    metrics.innerHTML = `
      <article class="account-quiniela-stat"><span>Puntos acumulados</span><strong>${totalPoints}</strong></article>
      <article class="account-quiniela-stat"><span>Efectividad</span><strong>${effectiveness.toFixed(1)}%</strong></article>
      <article class="account-quiniela-stat"><span>Promedio de puntos / semana terminada</span><strong>${avgPoints.toFixed(1)}</strong></article>
      <article class="account-quiniela-stat"><span>Promedio de partidos / semana terminada</span><strong>${avgGames.toFixed(1)}</strong></article>
      <p class="account-quiniela-footnote">${totalPoints} aciertos · ${totalEvaluatedPicks} picks evaluados · ${totalSelected} picks guardados · ${completedWeeks} semanas completas</p>`;
    if (!weekMax) {
      history.innerHTML = '<p class="account-quiniela-empty">La temporada todavía no tiene semanas iniciadas en el calendario.</p>';
      return;
    }
    history.innerHTML = `<div class="account-quiniela-table account-quiniela-week-table">
      <div class="account-quiniela-table-head"><span>SEMANA</span><span>PARTIDOS NFL</span><span>TUS PICKS</span><span>ACIERTOS</span><span>PUNTOS</span></div>
      ${weeks.map(w => `<a class="account-quiniela-table-row account-quiniela-week-link" href="quiniela.html?season=${encodeURIComponent(season)}&type=REG&week=${w.week}" aria-label="Ver picks de la semana ${w.week}"><strong>Semana ${w.week}</strong><span>${w.finalGames}/${w.scheduledGames}</span><span>${w.selected}</span><span>${w.correct}/${w.evaluated}</span><strong>${w.correct}</strong></a>`).join("")}
    </div>`;
  }

  async function load() {
    const auth = window.SPORTSLAB_AUTH;
    if (!auth?.user || !auth?.client) {
      note.textContent = "Inicia sesión desde Mi cuenta para consultar tus estadísticas.";
      if (loginLink) loginLink.hidden = false;
      metrics.innerHTML = '<p class="account-quiniela-empty">Inicia sesión para consultar tu registro de temporada.</p>';
      history.innerHTML = "";
      return;
    }
    if (loading) return;
    loading = true;
    note.textContent = "Cotejando tus picks con los marcadores finales…";
    metrics.innerHTML = '<p>Cargando tus estadísticas…</p>';
    history.innerHTML = '<p>Recuperando historial semanal…</p>';
    try {
      const [picksResult, dataResponse] = await Promise.all([
        auth.client.from("quinielas").select("season,game_type,week,picks,updated_at").eq("user_id", auth.user.id).order("season", { ascending: false }).order("week", { ascending: false }),
        fetch("data/nfl.json?cache=" + Date.now(), { cache: "no-store" })
      ]);
      if (picksResult.error) throw picksResult.error;
      if (!dataResponse.ok) throw new Error("No se pudo cargar el calendario NFL.");
      rows = picksResult.data || [];
      nflData = await dataResponse.json();
      const seasons = Object.keys(nflData.seasons || {}).sort((a,b) => Number(b)-Number(a));
      if (!seasons.length) throw new Error("No hay temporadas disponibles en el calendario NFL.");
      const currentYear = String(new Date().getFullYear());
      if (!selectedSeason) selectedSeason = seasons.includes(currentYear) ? currentYear : seasons[0];
      seasonSelect.innerHTML = seasons.map(y => `<option value="${escapeHtml(y)}">Temporada ${escapeHtml(y)}</option>`).join("");
      if (!seasons.includes(selectedSeason)) selectedSeason = seasons[0];
      seasonSelect.value = selectedSeason;
      render();
      note.textContent = "Se muestran todas las semanas desde la 1 hasta la semana corriente. Las semanas sin picks guardados aparecen en cero; los partidos pendientes no se evalúan.";
      if (loginLink) loginLink.hidden = true;
    } catch (error) {
      console.error("SPORTSLAB quiniela stats error:", error);
      metrics.innerHTML = '<p class="account-quiniela-empty">No pudimos recuperar tus estadísticas.</p>';
      history.innerHTML = "";
      note.textContent = error.message || "Revisa la conexión con Supabase y el calendario NFL.";
    } finally { loading = false; }
  }
  seasonSelect.addEventListener("change", () => { selectedSeason = seasonSelect.value; render(); });
  window.addEventListener("sportslab:account-change", event => {
    if (event.detail?.user) load();
    else {
      rows = []; metrics.innerHTML = '<p class="account-quiniela-empty">Inicia sesión para consultar tu registro.</p>';
      history.innerHTML = ""; note.textContent = "Inicia sesión desde Mi cuenta.";
      if (loginLink) loginLink.hidden = false;
    }
  });
  load();
})();
