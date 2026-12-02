(() => {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const params = new URLSearchParams(location.search);
  const season = params.get("season") || String(new Date().getFullYear());
  const type = (params.get("type") || "REG").toUpperCase();
  const week = Number(params.get("week"));
  const config = window.SPORTSLAB_CONFIG || {};
  const state = { games: [], picks: {}, user: null, client: null, busy: false };
  const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const logo = (abbr) => {
    const code = ({WAS:"wsh"}[String(abbr||"").toUpperCase()] || String(abbr||"").toLowerCase());
    return '<img class="q-team-logo" src="https://a.espncdn.com/i/teamlogos/nfl/500/'+encodeURIComponent(code)+'.png" alt="" loading="lazy" onerror="this.hidden=true">';
  };
  const gameKey = (g) => String(g.gameId || [g.season,g.week,g.away,g.home].join("-"));
  const updateProgress = () => {
    const picked = Object.keys(state.picks).filter(k => state.picks[k]).length;
    $("#q-progress").textContent = picked+" de "+state.games.length+" pronósticos";
    $("#q-save").disabled = !state.user || !state.games.length || state.busy;
  };
  const render = () => {
    const root=$("#q-games");
    if(!state.games.length){root.innerHTML='<div class="q-empty">No encontramos partidos para la semana seleccionada.</div>';updateProgress();return;}
    root.innerHTML=state.games.map((g,i)=>{
      const key=gameKey(g), pick=state.picks[key]||"";
      const away=escapeHtml(g.awayName||g.away), home=escapeHtml(g.homeName||g.home);
      const date=g.gameday?new Intl.DateTimeFormat("es-MX",{day:"2-digit",month:"short"}).format(new Date(g.gameday+"T12:00:00")):"";
      return '<article class="q-game-card"><div class="q-game-top"><span>PARTIDO '+String(i+1).padStart(2,"0")+'</span><span>'+escapeHtml(date)+'</span></div><div class="q-matchup"><div class="q-team">'+logo(g.away)+'<span>'+away+'</span></div><span class="q-at">@</span><div class="q-team q-home">'+logo(g.home)+'<span>'+home+'</span></div></div><div class="q-choices" role="group" aria-label="Pronóstico '+away+' contra '+home+'"><label class="'+(pick==="away"?"selected":"")+'"><input type="radio" name="pick-'+escapeHtml(key)+'" value="away" data-key="'+escapeHtml(key)+'" '+(pick==="away"?"checked":"")+'><span>Gana '+escapeHtml(g.away)+'</span></label><label class="'+(pick==="tie"?"selected":"")+'"><input type="radio" name="pick-'+escapeHtml(key)+'" value="tie" data-key="'+escapeHtml(key)+'" '+(pick==="tie"?"checked":"")+'><span>Empate</span></label><label class="'+(pick==="home"?"selected":"")+'"><input type="radio" name="pick-'+escapeHtml(key)+'" value="home" data-key="'+escapeHtml(key)+'" '+(pick==="home"?"checked":"")+'><span>Gana '+escapeHtml(g.home)+'</span></label></div></article>';
    }).join("");
    updateProgress();
  };
  const setStatus=(message,kind="")=>{const el=$("#q-save-status");el.textContent=message;el.dataset.kind=kind;};
  const updateAccount=()=>{
    const logged=Boolean(state.user), actions=$("#q-account-actions");
    $("#q-account-title").textContent=logged?"Sesión iniciada":"Quiniela sin guardar";
    $("#q-account-note").textContent=logged?"Tu quiniela se puede guardar en tu cuenta y recuperar cuando vuelvas.":"Puedes jugar sin iniciar sesión. Para guardar tus selecciones, inicia sesión con tu cuenta SPORTSLAB.";
    $("#q-login-form").hidden=logged;
    if(logged){
      actions.innerHTML='<span class="q-user-email">'+escapeHtml(state.user.email||"Cuenta SPORTSLAB")+'</span><button class="q-button q-button-secondary" id="q-logout" type="button">Cerrar sesión</button>';
      $("#q-logout").addEventListener("click",async()=>{await state.client.auth.signOut();});
    }else{
      actions.innerHTML='<button class="q-button q-button-secondary" id="q-login-toggle" type="button">Iniciar sesión</button>';
        }
    updateProgress();
  };
  const loadSaved=async()=>{
    if(!state.user||!state.client)return;
    const {data,error}=await state.client.from("quinielas").select("picks").eq("user_id",state.user.id).eq("season",Number(season)).eq("game_type",type).eq("week",week).maybeSingle();
    if(error){setStatus("No se pudo consultar la quiniela guardada. Ejecuta la migración SQL de SPORTSLAB si aún no está instalada.","error");return;}
    if(data?.picks&&typeof data.picks==="object"){state.picks=data.picks;render();setStatus("Quiniela recuperada de tu cuenta.","success");}
  };
  const save=async()=>{
    if(!state.user||!state.client)return;
    state.busy=true;updateProgress();setStatus("Guardando quiniela…");
    const {error}=await state.client.from("quinielas").upsert({
      user_id:state.user.id,season:Number(season),game_type:type,week,picks:state.picks,updated_at:new Date().toISOString()
    },{onConflict:"user_id,season,game_type,week"});
    state.busy=false;updateProgress();
    if(error){setStatus("No se pudo guardar. Comprueba que la tabla quinielas esté creada en Supabase.","error");return;}
    setStatus("Quiniela guardada. Podrás recuperarla cuando vuelvas a esta semana.","success");
  };
  const initAuth=async()=>{
    if(!config.supabaseUrl||!config.supabasePublishableKey||!window.supabase?.createClient){
      $("#q-login-toggle").disabled=true;$("#q-login-toggle").textContent="Cuenta no disponible";
      return;
    }
    state.client=window.supabase.createClient(config.supabaseUrl,config.supabasePublishableKey,{auth:{persistSession:true,autoRefreshToken:true}});
    const {data}=await state.client.auth.getSession();
    state.user=data.session?.user||null;updateAccount();
    if(state.user)await loadSaved();
    state.client.auth.onAuthStateChange((_event,session)=>{
      window.setTimeout(async()=>{state.user=session?.user||null;updateAccount();if(state.user)await loadSaved();else{state.picks={};render();setStatus("Sesión cerrada. Tus cambios actuales no se guardarán.");}},0);
    });
  };
  const loadGames=async()=>{
    $("#q-season").textContent="TEMPORADA "+season;
    $("#q-week").textContent="SEMANA "+(Number.isFinite(week)?week:"—");
    $("#q-type").textContent=type==="POST"?"PLAYOFFS":"REGULAR";
    if(!Number.isInteger(week)||week<1){$("#q-games").innerHTML='<div class="q-empty">Selecciona una semana desde la pestaña Partidos.</div>';return;}
    try{
      const response=await fetch("data/nfl.json?cache="+Date.now(),{cache:"no-store"});
      if(!response.ok)throw new Error("No se pudo cargar el calendario.");
      const data=await response.json(), seasonData=data.seasons?.[season];
      const scope=seasonData?.types?.[type]||(type==="REG"?seasonData:null);
      state.games=(scope?.games||[]).filter(g=>Number(g.week)===week).sort((a,b)=>String(a.gameday||"").localeCompare(String(b.gameday||""))||String(a.away).localeCompare(String(b.away)));
      render();
    }catch(error){$("#q-games").innerHTML='<div class="q-empty">No pudimos cargar los partidos. Intenta recargar la página.</div>';}
  };
  $("#q-games").addEventListener("change",event=>{
    const input=event.target.closest('input[type="radio"][data-key]');
    if(!input)return;
    state.picks[input.dataset.key]=input.value;
    render();
    setStatus(state.user?"Tienes cambios sin guardar. Pulsa Guardar quiniela.":"Modo invitado: tus selecciones se mantienen mientras esta página siga abierta.");
  });
  $("#q-clear").addEventListener("click",()=>{state.picks={};render();setStatus("Pronósticos limpiados.");});
  $("#q-save").addEventListener("click",save);
  $("#q-capture").addEventListener("click",()=>{document.body.classList.add("q-capture-mode");window.setTimeout(()=>window.print(),100);});
  window.addEventListener("afterprint",()=>document.body.classList.remove("q-capture-mode"));
  $("#q-login-toggle").addEventListener("click",()=>{$("#q-login-form").hidden=false;$("#q-login-toggle").hidden=true;});
  $("#q-login-cancel").addEventListener("click",()=>{$("#q-login-form").hidden=true;$("#q-login-toggle").hidden=false;});
  $("#q-login-form").addEventListener("submit",async event=>{
    event.preventDefault();const feedback=$("#q-login-feedback");feedback.textContent="Verificando cuenta…";
    const {error}=await state.client.auth.signInWithPassword({email:$("#q-email").value.trim(),password:$("#q-password").value});
    feedback.textContent=error?"No se pudo iniciar sesión. Revisa tus datos e inténtalo de nuevo.":"Sesión iniciada.";
  });
  loadGames().then(initAuth);
})();