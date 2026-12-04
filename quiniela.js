(() => {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const params = new URLSearchParams(location.search);
  const season = params.get("season") || String(new Date().getFullYear());
  const type = (params.get("type") || "REG").toUpperCase();
  const week = Number(params.get("week"));
  const config = window.SPORTSLAB_CONFIG || {};
  const state = { games: [], picks: {}, user: null, client: null, busy: false, dirty: false };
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
      const awayCode=escapeHtml(g.away), homeCode=escapeHtml(g.home);
      const date=g.gameday?new Intl.DateTimeFormat("es-MX",{day:"2-digit",month:"short"}).format(new Date(g.gameday+"T12:00:00")):"";
      const option=(side,code,name,abbr,fullName)=>'<label class="q-list-team '+(pick===side?"selected":"")+' q-'+side+'"><input type="radio" name="pick-'+escapeHtml(key)+'" value="'+side+'" data-key="'+escapeHtml(key)+'" '+(pick===side?"checked":"")+'><span class="q-check" aria-hidden="true">✓</span>'+logo(abbr)+'<span class="q-team-full">'+name+'</span><span class="q-team-mobile">'+escapeHtml(abbr)+'</span></label>';
      const final=String(g.status||"").toUpperCase().startsWith("FINAL");
      const awayPts=Number(g.awayPts), homePts=Number(g.homePts);
      const hasScore=Number.isFinite(awayPts)&&Number.isFinite(homePts);
      const winner=hasScore&&awayPts!==homePts?(awayPts>homePts?"away":"home"):"";
      const correct=final&&winner!==""&&pick===winner;
      const result=correct?'<span class="q-result-check" aria-label="Pronóstico acertado" title="Pronóstico acertado">✓</span>':"";
      return '<article class="q-game-row"><span class="q-game-index">'+String(i+1).padStart(2,"0")+'</span>'+option("away",awayCode,away,g.away,away)+'<span class="q-at">@</span>'+option("home",homeCode,home,g.home,home)+'<span class="q-game-date">'+escapeHtml(date)+'</span><span class="q-game-result">'+result+'</span></article>';
    }).join("");
    updateProgress();
  };

  const renderWeekNavigation=(scopeGames)=>{
    const nav=$("#q-week-navigation"),prev=$("#q-week-prev"),next=$("#q-week-next");
    if(!nav||!prev||!next)return;
    const available=[...new Set((scopeGames||[]).map(g=>Number(g.week)).filter(n=>Number.isInteger(n)&&n>0))].sort((a,b)=>a-b);
    const previous=available.filter(n=>n<week).pop();
    const following=available.find(n=>n>week);
    const makeUrl=(target)=>`quiniela.html?season=${encodeURIComponent(season)}&type=${encodeURIComponent(type)}&week=${target}`;
    const configure=(link,target,direction)=>{
      if(target==null){
        link.hidden=true;
        link.removeAttribute("href");
        return;
      }
      link.hidden=false;
      link.href=makeUrl(target);
      link.textContent=direction==="prev"?`← Ir a semana ${target}`:`Ir a semana ${target} →`;
      link.setAttribute("aria-label",`Ir a la semana ${target}`);
    };
    configure(prev,previous,"prev");
    configure(next,following,"next");
    nav.hidden=previous==null&&following==null;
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
    if(error){
      const missing=error.code==="42P01"||/relation .*quinielas.* does not exist/i.test(error.message||"");
      setStatus(missing?"Falta crear la tabla quinielas. Ejecuta supabase/005_quinielas.sql en Supabase → SQL Editor.":"Error al recuperar ("+(error.code||"Supabase")+"): "+(error.message||"revisa permisos y políticas RLS"),"error");
      return;
    }
    if(data?.picks&&typeof data.picks==="object"){
      state.picks=Object.fromEntries(Object.entries(data.picks).filter(([,value])=>value==="away"||value==="home"));
      state.dirty=false;
      render();setStatus("Quiniela recuperada de tu cuenta.","success");
    }
  };
  const save=async()=>{
    if(!state.user||!state.client)return;
    state.busy=true;updateProgress();setStatus("Guardando quiniela…");
    const {error}=await state.client.from("quinielas").upsert({
      user_id:state.user.id,season:Number(season),game_type:type,week,picks:Object.fromEntries(Object.entries(state.picks).filter(([,value])=>value==="away"||value==="home")),updated_at:new Date().toISOString()
    },{onConflict:"user_id,season,game_type,week"});
    state.busy=false;updateProgress();
    if(error){
      const missing=error.code==="42P01"||/relation .*quinielas.* does not exist/i.test(error.message||"");
      const denied=error.code==="42501";
      setStatus(missing?"No existe public.quinielas. Ejecuta supabase/005_quinielas.sql en Supabase → SQL Editor.":denied?"Supabase bloqueó el guardado (RLS). Revisa las políticas de la tabla quinielas.":"Error al guardar ("+(error.code||"Supabase")+"): "+(error.message||"inténtalo de nuevo"),"error");
      return;
    }
    state.dirty=false;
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
      window.setTimeout(async()=>{state.user=session?.user||null;updateAccount();if(state.user)await loadSaved();else{state.picks={};state.dirty=false;render();setStatus("Sesión cerrada. Tus cambios actuales no se guardarán.");}},0);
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
      const scopeGames=scope?.games||[];
      renderWeekNavigation(scopeGames);
      state.games=scopeGames.filter(g=>Number(g.week)===week).sort((a,b)=>String(a.gameday||"").localeCompare(String(b.gameday||""))||String(a.away).localeCompare(String(b.away)));
      render();
    }catch(error){$("#q-games").innerHTML='<div class="q-empty">No pudimos cargar los partidos. Intenta recargar la página.</div>';}
  };
  $("#q-account-actions").addEventListener("click",event=>{if(event.target.closest("#q-login-toggle")){$("#q-login-form").hidden=false;event.target.closest("#q-login-toggle").hidden=true;}});
  $("#q-games").addEventListener("change",event=>{
    const input=event.target.closest('input[type="radio"][data-key]');
    if(!input)return;
    state.picks[input.dataset.key]=input.value;
    state.dirty=true;
    render();
    setStatus(state.user?"Tienes cambios sin guardar. Pulsa Guardar quiniela.":"Modo invitado: tus selecciones se mantienen mientras esta página siga abierta.");
  });
  $("#q-clear").addEventListener("click",()=>{state.picks={};state.dirty=true;render();setStatus("Pronósticos limpiados.");});
  $("#q-week-navigation").addEventListener("click",event=>{
    const link=event.target.closest("a[href]");
    if(!link)return;
    if(state.busy){event.preventDefault();return;}
    if(state.dirty&&!window.confirm("Tienes selecciones sin guardar. Si cambias de semana, perderás esos cambios. ¿Quieres continuar?")){
      event.preventDefault();
    }
  });
  $("#q-save").addEventListener("click",save);
  $("#q-capture").addEventListener("click",()=>{const active=document.body.classList.toggle("q-capture-mode");$("#q-capture").textContent=active?"Salir de vista":"Vista para captura";window.scrollTo({top:0,behavior:"smooth"});});
  $("#q-login-cancel").addEventListener("click",()=>{$("#q-login-form").hidden=true;$("#q-login-toggle").hidden=false;});
  $("#q-login-form").addEventListener("submit",async event=>{
    event.preventDefault();const feedback=$("#q-login-feedback");feedback.textContent="Verificando cuenta…";
    const {error}=await state.client.auth.signInWithPassword({email:$("#q-email").value.trim(),password:$("#q-password").value});
    feedback.textContent=error?"No se pudo iniciar sesión. Revisa tus datos e inténtalo de nuevo.":"Sesión iniciada.";
  });
  loadGames().then(initAuth);
})();