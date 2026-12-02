(() => {
  "use strict";
  const root = document.querySelector("#view-comparador");
  if (!root) return;

  const state = { a: "", b: "", week: "all", ready: false };
  const $ = (selector) => root.querySelector(selector);
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  })[c]);
  const currentTeams = () => Array.isArray(teams) ? teams : [];
  const currentGames = () => Array.isArray(games) ? games : [];
  const finalGame = (g) => typeof gameIsFinal === "function"
    ? gameIsFinal(g)
    : String(g?.status || "").toUpperCase() === "FINAL" && g.homePts != null && g.awayPts != null;
  const n = (v) => v !== null && v !== undefined && v !== "" && Number.isFinite(Number(v)) ? Number(v) : null;
  const fmt = (v,d=1) => n(v) === null ? "—" : Number(v).toLocaleString("es-MX",{minimumFractionDigits:d,maximumFractionDigits:d});
  const signed = (v,d=2) => n(v) === null ? "—" : (Number(v)>0?"+":"") + fmt(v,d);
  const percent = (v) => n(v) === null ? "—" : (Number(v)*100).toFixed(1)+"%";
  const rec = (t) => [Number(t.w)||0,Number(t.l)||0,Number(t.t)||0].join("-");
  const winPct = (t) => {
    const gp=(Number(t.w)||0)+(Number(t.l)||0)+(Number(t.t)||0);
    return gp?((Number(t.w)||0)+.5*(Number(t.t)||0))/gp:0;
  };
  const logo = (abbr) => typeof teamLogo === "function" ? teamLogo(abbr,"cmp-logo") : "";
  const nameOf = (abbr) => currentTeams().find(t=>t.abbr===abbr)?.name || abbr;
  const seasonText = () => document.querySelector("#season")?.value || "—";
  const phaseText = () => (document.querySelector("#game-type")?.value || "REG")==="POST" ? "PLAYOFFS" : "REGULAR";
  const opponent = (g,abbr) => g.home===abbr?g.away:g.home;
  const ownPoints = (g,abbr) => Number(g.home===abbr?g.homePts:g.awayPts);
  const oppPoints = (g,abbr) => Number(g.home===abbr?g.awayPts:g.homePts);
  const ownStats = (g,abbr) => g.home===abbr?g.homeStats:g.awayStats;
  const dateText = (value) => {
    const p=String(value||"").slice(0,10).split("-");
    return p.length===3?p[2]+"/"+p[1]+"/"+p[0]:"Fecha no disponible";
  };
  const phase = (v) => ({REG:"Regular",WC:"Comodines",DIV:"Divisional",CON:"Conferencia",SB:"Super Bowl",POST:"Playoffs"})[String(v||"REG").toUpperCase()] || String(v||"Regular");

  const groups = [
    {title:"Producción ofensiva",desc:"Lo que genera cada equipo con el balón",items:[
      {label:"Puntos por partido",key:"pointsPerGame",dir:"high"},
      {label:"Yardas totales por partido",key:"yardsPerGame",dir:"high"},
      {label:"Pase neto por partido",key:"passPerGame",dir:"high"},
      {label:"Carrera por partido",key:"rushPerGame",dir:"high"},
      {label:"Conversión en 3er down",key:"thirdDownRate",type:"pct",dir:"high"},
      {label:"EPA por jugada",key:"epaPerPlay",type:"signed",digits:3,dir:"high",advanced:true},
      {label:"Success Rate",key:"successRate",type:"pct",dir:"high",advanced:true}
    ]},
    {title:"Rendimiento defensivo",desc:"Lo que permite y lo que consigue detener",items:[
      {label:"Puntos permitidos por partido",key:"pointsAllowedPerGame",dir:"low"},
      {label:"Yardas permitidas por partido",key:"yardsAllowedPerGame",dir:"low"},
      {label:"Pase neto permitido por partido",key:"passAllowedPerGame",dir:"low"},
      {label:"Carrera permitida por partido",key:"rushAllowedPerGame",dir:"low"},
      {label:"Capturas realizadas por partido",key:"sacksMade",type:"perGame",dir:"high"},
      {label:"Intercepciones por partido",key:"interceptionsMade",type:"perGame",dir:"high"},
      {label:"3er down permitido",key:"thirdDownRateAllowed",type:"pct",dir:"low"}
    ]},
    {title:"Cuidado del balón y resultados",desc:"Producción neta y control de posesiones",items:[
      {label:"Balones perdidos por partido",key:"turnovers",type:"perGame",dir:"low"},
      {label:"Diferencial de puntos por partido",key:"margin",type:"signed",digits:1,dir:"high",derived:true},
      {label:"Victorias",key:"w",type:"integer",dir:"high"},
      {label:"Porcentaje de victorias",key:"winPct",type:"pct",dir:"high",derived:true}
    ]}
  ];

  function metricValue(team,metric){
    if(!team)return null;
    if(metric.key==="margin"){
      const gp=Number(team.gp)||0;
      return gp?((Number(team.points)||0)-(Number(team.pointsAllowed)||0))/gp:null;
    }
    if(metric.key==="winPct")return winPct(team);
    if(metric.type==="perGame"){
      const gp=Number(team.gp)||0;
      return gp&&n(team[metric.key])!==null?Number(team[metric.key])/gp:null;
    }
    return n(team[metric.key]);
  }
  function metricText(v,metric){
    if(v===null)return "—";
    if(metric.type==="pct")return percent(v);
    if(metric.type==="signed")return signed(v,metric.digits??2);
    if(metric.type==="integer")return fmt(v,0);
    return fmt(v,metric.digits??1);
  }
  function rankOf(team,metric){
    const ranked=currentTeams().map(t=>({abbr:t.abbr,value:metricValue(t,metric)}))
      .filter(x=>x.value!==null)
      .sort((a,b)=>metric.dir==="low"?a.value-b.value:b.value-a.value);
    const i=ranked.findIndex(x=>x.abbr===team.abbr);
    return i<0?"—":"NFL #"+(i+1);
  }

  function buildView(){
    root.innerHTML=[
      '<div class="cmp-shell">',
        '<header class="cmp-hero"><div><p class="cmp-eyebrow">MATCHUP LAB · NFL ANALYTICS</p><h2>Comparador de equipos</h2><p class="cmp-hero-copy">Enfrenta a dos equipos con estadísticas, eficiencia, rivales en común e historial directo.</p></div><span class="cmp-context" id="cmp-context">TEMPORADA — · REGULAR</span></header>',
        '<section class="cmp-pickers">',
          '<div class="cmp-picker cmp-a"><label for="cmp-a">EQUIPO A</label><div class="cmp-picker-input"><span>A</span><select id="cmp-a"></select></div><div class="cmp-picker-preview" id="cmp-preview-a"></div></div>',
          '<div class="cmp-vs"><b>VS</b><button id="cmp-swap" type="button" title="Intercambiar equipos" aria-label="Intercambiar equipos">⇄</button></div>',
          '<div class="cmp-picker cmp-b"><label for="cmp-b">EQUIPO B</label><div class="cmp-picker-input"><span>B</span><select id="cmp-b"></select></div><div class="cmp-picker-preview" id="cmp-preview-b"></div></div>',
        '</section>',
        '<div class="cmp-empty" id="cmp-empty" hidden></div>',
        '<div id="cmp-results">',
          '<section class="cmp-scoreboard" id="cmp-scoreboard"></section>',
          '<section class="cmp-panel"><div class="cmp-heading"><div><p class="cmp-eyebrow">LECTURA RÁPIDA</p><h3>Balance del enfrentamiento</h3></div><span>VENTAJAS POR MÉTRICA</span></div><div class="cmp-balance" id="cmp-balance"></div></section>',
          '<div id="cmp-groups"></div>',
          '<div class="cmp-lower-grid">',
            '<section class="cmp-panel"><div class="cmp-heading"><div><p class="cmp-eyebrow">BOX SCORE</p><h3 id="cmp-week-title">Último partido finalizado</h3></div><label class="cmp-week-label">SEMANA<select id="cmp-week"><option value="all">Último juego</option></select></label></div><div id="cmp-weekly" class="cmp-weekly"></div></section>',
            '<section class="cmp-panel"><div class="cmp-heading"><div><p class="cmp-eyebrow">CALENDARIO COMPARTIDO</p><h3>Rivales en común</h3></div><span id="cmp-common-count">—</span></div><div id="cmp-common" class="cmp-table-wrap"></div></section>',
          '</div>',
          '<section class="cmp-panel"><div class="cmp-heading"><div><p class="cmp-eyebrow">HISTORIAL NFL</p><h3>Enfrentamientos directos</h3><p id="cmp-h2h-summary" class="cmp-panel-copy"></p></div><span>1999–ACTUALIDAD</span></div><div id="cmp-h2h" class="cmp-table-wrap"></div></section>',
          '<p class="cmp-disclaimer">Los rankings comparan a los equipos incluidos en la temporada seleccionada. EPA/play y Success Rate solo aparecen cuando la fuente proporciona datos avanzados válidos. El balance describe diferencias estadísticas; no predice el resultado.</p>',
        '</div>',
      '</div>'
    ].join("");

    $("#cmp-a").addEventListener("change",()=>{
      state.a=$("#cmp-a").value;
      if(state.a===state.b)state.b=currentTeams().find(t=>t.abbr!==state.a)?.abbr||"";
      render();
    });
    $("#cmp-b").addEventListener("change",()=>{
      state.b=$("#cmp-b").value;
      if(state.a===state.b)state.a=currentTeams().find(t=>t.abbr!==state.b)?.abbr||"";
      render();
    });
    $("#cmp-swap").addEventListener("click",()=>{
      const old=state.a;state.a=state.b;state.b=old;render();
    });
    $("#cmp-week").addEventListener("change",()=>{
      state.week=$("#cmp-week").value;renderResultPanels();
    });
    state.ready=true;
  }

  function updateSelectors(list){
    const a=$("#cmp-a"),b=$("#cmp-b");
    const oldA=state.a||a.value,oldB=state.b||b.value;
    const options=[...list].sort((x,y)=>x.name.localeCompare(y.name,"es"))
      .map(t=>'<option value="'+esc(t.abbr)+'">'+esc(t.name)+' · '+esc(t.conf)+'</option>').join("");
    a.innerHTML=options;b.innerHTML=options;
    state.a=list.some(t=>t.abbr===oldA)?oldA:(list[0]?.abbr||"");
    state.b=list.some(t=>t.abbr===oldB&&t.abbr!==state.a)?oldB:(list.find(t=>t.abbr!==state.a)?.abbr||"");
    a.value=state.a;b.value=state.b;
  }
  function updateWeeks(){
    const select=$("#cmp-week"),old=state.week||"all";
    const weeks=[...new Set(currentGames().map(g=>Number(g.week)).filter(v=>Number.isFinite(v)&&v>0))].sort((a,b)=>a-b);
    select.innerHTML=['<option value="all">Último juego</option>'].concat(weeks.map(w=>'<option value="'+w+'">Semana '+w+'</option>')).join("");
    state.week=old==="all"||weeks.includes(Number(old))?old:"all";
    select.value=state.week;
  }
  function renderPreview(team,slot){
    const target=$("#cmp-preview-"+slot);
    target.innerHTML=logo(team.abbr)+'<div><strong>'+esc(team.name)+'</strong><span>'+esc(team.conf)+' · '+esc(team.div)+'</span></div>';
  }
  function renderScoreboard(a,b){
    const make=(team,side)=>'<article class="cmp-team-card cmp-team-'+side+'"><div class="cmp-card-team">'+logo(team.abbr)+'<div><span>'+esc(team.conf)+' · '+esc(team.div)+'</span><h3>'+esc(team.name)+'</h3></div></div><div class="cmp-record"><strong>'+rec(team)+'</strong><span>'+percent(winPct(team))+' · '+(Number(team.gp)||0)+' juegos</span></div><div class="cmp-kpis"><div><small>PTS / J</small><b>'+fmt(team.pointsPerGame)+'</b></div><div><small>YDS / J</small><b>'+fmt(team.yardsPerGame)+'</b></div><div><small>DIF. / J</small><b>'+signed(((Number(team.points)||0)-(Number(team.pointsAllowed)||0))/(Number(team.gp)||1),1)+'</b></div></div></article>';
    $("#cmp-scoreboard").innerHTML=make(a,"a")+make(b,"b");
  }
  function renderOneMetric(metric,a,b){
    const va=metricValue(a,metric),vb=metricValue(b,metric);
    const unavailable=metric.advanced&&(a.advancedAvailable!==true||b.advancedAvailable!==true||va===null||vb===null);
    const valid=va!==null&&vb!==null&&!unavailable;
    const winner=valid&&va!==vb?(metric.dir==="low"?(va<vb?"a":"b"):(va>vb?"a":"b")):"tie";
    const max=Math.max(Math.abs(va??0),Math.abs(vb??0),.0001);
    const wa=valid?Math.max(3,Math.abs(va)/max*100):0;
    const wb=valid?Math.max(3,Math.abs(vb)/max*100):0;
    return '<div class="cmp-metric '+(winner==="a"?"cmp-win-a":winner==="b"?"cmp-win-b":"")+'"><div class="cmp-val"><b>'+(unavailable?"N/D":metricText(va,metric))+'</b><small>'+(unavailable?"Sin dato avanzado":valid?rankOf(a,metric):"—")+'</small></div><div class="cmp-mid"><strong>'+esc(metric.label)+'</strong><div class="cmp-bars"><span><i class="cmp-fill-a" style="width:'+wa+'%"></i></span><span><i class="cmp-fill-b" style="width:'+wb+'%"></i></span></div></div><div class="cmp-val cmp-val-b"><b>'+(unavailable?"N/D":metricText(vb,metric))+'</b><small>'+(unavailable?"Sin dato avanzado":valid?rankOf(b,metric):"—")+'</small></div></div>';
  }
  function renderMetrics(a,b){
    let ca=0,cb=0,ties=0,total=0;
    const html=groups.map(group=>{
      const rows=group.items.map(metric=>{
        const va=metricValue(a,metric),vb=metricValue(b,metric);
        const unavailable=metric.advanced&&(a.advancedAvailable!==true||b.advancedAvailable!==true||va===null||vb===null);
        if(va!==null&&vb!==null&&!unavailable){
          total++;
          if(va===vb)ties++;
          else if(metric.dir==="low"?va<vb:va>vb)ca++;
          else cb++;
        }
        return renderOneMetric(metric,a,b);
      }).join("");
      return '<section class="cmp-panel cmp-metrics-group"><div class="cmp-heading"><div><p class="cmp-eyebrow">COMPARACIÓN</p><h3>'+esc(group.title)+'</h3><p class="cmp-panel-copy">'+esc(group.desc)+'</p></div></div><div class="cmp-metric-head"><span>'+esc(a.abbr)+'</span><span>MÉTRICA</span><span>'+esc(b.abbr)+'</span></div>'+rows+'</section>';
    }).join("");
    $("#cmp-groups").innerHTML=html;
    $("#cmp-balance").innerHTML='<div><span>'+esc(a.abbr)+'</span><b>'+ca+'</b><small>métricas a favor</small></div><div class="cmp-ties"><b>'+ties+'</b><span>empatadas</span><small>'+total+' comparables</small></div><div><span>'+esc(b.abbr)+'</span><b>'+cb+'</b><small>métricas a favor</small></div>';
  }

  function gamesFor(abbr,week){
    let list=currentGames().filter(g=>g.home===abbr||g.away===abbr);
    if(week!=="all")list=list.filter(g=>Number(g.week)===Number(week));
    return list.sort((a,b)=>Number(a.week||0)-Number(b.week||0)||String(a.gameday||"").localeCompare(String(b.gameday||"")));
  }
  function renderWeeklyCard(team,week){
    const list=gamesFor(team.abbr,week);
    const game=week==="all"?([...list].reverse().find(finalGame)||list[list.length-1]):(list.find(finalGame)||list[0]);
    if(!game)return '<article class="cmp-week-card"><div class="cmp-card-team">'+logo(team.abbr)+'<h4>'+esc(team.name)+'</h4></div><p>No aparece un partido en esta semana.</p></article>';
    const done=finalGame(game),scored=ownPoints(game,team.abbr),allowed=oppPoints(game,team.abbr);
    const win=done&&scored>allowed,loss=done&&scored<allowed;
    const stats=ownStats(game,team.abbr)||{},opp=opponent(game,team.abbr);
    const metrics=[["Pase neto",n(stats.passNet)===null?"—":fmt(stats.passNet,0)],["Carrera",n(stats.rush)===null?"—":fmt(stats.rush,0)],["Balones perdidos",n(stats.turnovers)===null?"—":fmt(stats.turnovers,0)],["EPA total",n(stats.epa)===null?"—":signed(stats.epa,1)]];
    return '<article class="cmp-week-card"><div class="cmp-week-card-head">'+logo(team.abbr)+'<div><strong>'+esc(team.name)+'</strong><span>vs. '+esc(nameOf(opp))+' · Semana '+esc(game.week)+'</span></div><em class="'+(win?"cmp-win":loss?"cmp-loss":done?"cmp-tie":"cmp-pending")+'">'+(done?(win?"VICTORIA":loss?"DERROTA":"EMPATE"):"PENDIENTE")+'</em></div><div class="cmp-week-score">'+(done?scored+' <span>—</span> '+allowed:"Marcador pendiente")+'</div><div class="cmp-week-stats">'+metrics.map(x=>'<div><small>'+x[0]+'</small><b>'+x[1]+'</b></div>').join("")+'</div><p class="cmp-date">'+dateText(game.gameday)+' · '+phase(game.gameType)+'</p></article>';
  }
  function recordVs(teamAbbr,opponentAbbr,completed){
    const r={w:0,l:0,t:0,diff:0};
    completed.forEach(g=>{
      if((g.home!==teamAbbr&&g.away!==teamAbbr)||opponent(g,teamAbbr)!==opponentAbbr)return;
      const pf=ownPoints(g,teamAbbr),pa=oppPoints(g,teamAbbr);
      if(pf>pa)r.w++;else if(pf<pa)r.l++;else r.t++;
      r.diff+=pf-pa;
    });
    return r;
  }
  function renderCommon(a,b){
    const completed=currentGames().filter(finalGame);
    const oa=new Set(completed.filter(g=>g.home===a.abbr||g.away===a.abbr).map(g=>opponent(g,a.abbr)));
    const ob=new Set(completed.filter(g=>g.home===b.abbr||g.away===b.abbr).map(g=>opponent(g,b.abbr)));
    const common=[...oa].filter(x=>ob.has(x)).sort((x,y)=>nameOf(x).localeCompare(nameOf(y),"es"));
    $("#cmp-common-count").textContent=common.length+" rivales";
    if(!common.length){$("#cmp-common").innerHTML='<div class="cmp-empty-inline">Todavía no hay rivales en común con partidos finalizados.</div>';return;}
    $("#cmp-common").innerHTML='<table class="cmp-table"><thead><tr><th>RIVAL</th><th>'+esc(a.abbr)+'</th><th>'+esc(b.abbr)+'</th></tr></thead><tbody>'+common.map(opp=>{
      const ra=recordVs(a.abbr,opp,completed),rb=recordVs(b.abbr,opp,completed);
      return '<tr><td><span class="cmp-opponent">'+logo(opp)+'<b>'+esc(nameOf(opp))+'</b></span></td><td><b>'+ra.w+'-'+ra.l+(ra.t?"-"+ra.t:"")+'</b><small>'+signed(ra.diff,0)+' pts</small></td><td><b>'+rb.w+'-'+rb.l+(rb.t?"-"+rb.t:"")+'</b><small>'+signed(rb.diff,0)+' pts</small></td></tr>';
    }).join("")+'</tbody></table>';
  }
  function allGames(){
    const seasons=allData&&allData.seasons?allData.seasons:{};
    return Object.keys(seasons).flatMap(year=>(seasons[year].games||[]).map(g=>({...g,_season:Number(year)})));
  }
  function renderHistory(a,b){
    const list=allGames().filter(g=>((g.home===a.abbr&&g.away===b.abbr)||(g.home===b.abbr&&g.away===a.abbr))&&finalGame(g))
      .sort((x,y)=>(Number(y._season||y.season)-Number(x._season||x.season))||Number(y.week||0)-Number(x.week||0));
    let aw=0,bw=0,ties=0;
    list.forEach(g=>{const pa=ownPoints(g,a.abbr),pb=ownPoints(g,b.abbr);if(pa>pb)aw++;else if(pa<pb)bw++;else ties++;});
    $("#cmp-h2h-summary").textContent=list.length?a.abbr+" "+aw+" victorias · "+ties+" empates · "+bw+" victorias "+b.abbr+" en "+list.length+" juegos":"No hay enfrentamientos directos en los datos disponibles.";
    if(!list.length){$("#cmp-h2h").innerHTML='<div class="cmp-empty-inline">No encontramos enfrentamientos directos en el histórico disponible.</div>';return;}
    $("#cmp-h2h").innerHTML='<table class="cmp-table cmp-history-table"><thead><tr><th>TEMP.</th><th>SEM.</th><th>ENFRENTAMIENTO</th><th>MARCADOR</th><th>FASE</th></tr></thead><tbody>'+list.slice(0,8).map(g=>{
      const aScore=ownPoints(g,a.abbr),bScore=ownPoints(g,b.abbr);
      const awayName=g.awayName||nameOf(g.away),homeName=g.homeName||nameOf(g.home);
      return '<tr><td>'+(g._season||g.season)+'</td><td>'+g.week+'</td><td><span class="cmp-h2h-match">'+logo(g.away)+'<span>'+esc(awayName)+'</span><b>@</b>'+logo(g.home)+'<span>'+esc(homeName)+'</span></span></td><td><b class="'+(aScore>bScore?"cmp-h2h-win":aScore<bScore?"cmp-h2h-loss":"")+'">'+g.awayPts+' — '+g.homePts+'</b></td><td>'+esc(phase(g.gameType))+'</td></tr>';
    }).join("")+'</tbody></table>';
  }
  function renderResultPanels(){
    const a=currentTeams().find(t=>t.abbr===state.a),b=currentTeams().find(t=>t.abbr===state.b);
    if(!a||!b||a.abbr===b.abbr)return;
    $("#cmp-week-title").textContent=state.week==="all"?"Último partido finalizado":"Partido de semana "+state.week;
    $("#cmp-weekly").innerHTML=renderWeeklyCard(a,state.week)+renderWeeklyCard(b,state.week);
    renderCommon(a,b);
    renderHistory(a,b);
  }
  function render(){
    if(!state.ready)return;
    const list=currentTeams();
    if(list.length<2){
      $("#cmp-results").hidden=true;$("#cmp-empty").hidden=false;
      $("#cmp-empty").textContent="No hay datos suficientes para comparar equipos en esta selección.";
      $("#cmp-context").textContent="DATOS NO DISPONIBLES";return;
    }
    updateSelectors(list);updateWeeks();
    const a=list.find(t=>t.abbr===state.a),b=list.find(t=>t.abbr===state.b);
    if(!a||!b||a.abbr===b.abbr){
      $("#cmp-results").hidden=true;$("#cmp-empty").hidden=false;
      $("#cmp-empty").textContent="Selecciona dos equipos distintos para construir la comparación.";return;
    }
    $("#cmp-results").hidden=false;$("#cmp-empty").hidden=true;
    $("#cmp-context").textContent="TEMPORADA "+seasonText()+" · "+phaseText();
    renderPreview(a,"a");renderPreview(b,"b");renderScoreboard(a,b);renderMetrics(a,b);renderResultPanels();
  }

  function accountStatusMessage(account){
    if(account.user && account.access && typeof account.access.isPremium === "boolean" && account.access.isPremium !== true && account.access.isAdmin !== true){
      return "Tu cuenta tiene acceso Free. El comparador es una herramienta Premium. Abre Mi cuenta para consultar tu plan o canjear un código de regalo.";
    }
    if(account.user){
      return "Estamos verificando los permisos de tu cuenta. El comparador permanecerá bloqueado hasta confirmar el acceso.";
    }
    return "Inicia sesión o crea una cuenta SPORTSLAB para verificar tu acceso. Si tienes un código Premium, podrás canjearlo desde Mi cuenta.";
  }

  function renderLocked(account){
    state.ready=false;
    root.innerHTML=[
      '<div class="cmp-access-shell">',
        '<section class="cmp-access-card" aria-labelledby="cmp-access-title">',
          '<div class="cmp-access-lock" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/></svg></div>',
          '<p class="cmp-eyebrow">SPORTSLAB PREMIUM · MATCHUP LAB</p>',
          '<h2 id="cmp-access-title">Compara equipos más allá del marcador.</h2>',
          '<p class="cmp-access-copy">Una herramienta de análisis para enfrentar el rendimiento de dos equipos y encontrar ventajas que no aparecen en la tabla.</p>',
          '<div class="cmp-access-features">',
            '<span>Estadísticas ofensivas y defensivas</span>',
            '<span>EPA por jugada y Success Rate</span>',
            '<span>Rivales en común e historial directo</span>',
            '<span>Resultados y métricas por semana</span>',
          '</div>',
          '<p class="cmp-access-status" id="cmp-access-status" role="status" aria-live="polite"></p>',
          '<button class="cmp-access-button" type="button" data-cmp-open-account>ABRIR MI CUENTA <span aria-hidden="true">→</span></button>',
          '<p class="cmp-access-footnote">Las estadísticas públicas de Gridiron Lab siguen disponibles en las demás secciones.</p>',
        '</section>',
      '</div>'
    ].join("");
    const status=$("#cmp-access-status");
    if(status)status.textContent=accountStatusMessage(account||{user:null,access:null});
    root.querySelector("[data-cmp-open-account]")?.addEventListener("click",()=>document.querySelector("#account-trigger")?.click());
  }

  function syncAccountAccess(account){
    const access=account?.access;
    const allowed=access?.isPremium===true||access?.isAdmin===true;
    if(allowed){
      if(!state.ready)buildView();
      // Los datos NFL pueden haber terminado de cargar antes de confirmar el acceso.
      // Renderiza siempre al habilitar la vista para poblar los selectores.
      render();
      return;
    }
    renderLocked(account||{user:null,access:null});
  }

  const currentAccount=()=>({
    user:window.SPORTSLAB_AUTH?.user||null,
    access:window.SPORTSLAB_AUTH?.access||null
  });
  window.addEventListener("sportslab:account-change",event=>syncAccountAccess(event.detail||currentAccount()));
  syncAccountAccess(currentAccount());

  // La carga de datos NFL es asíncrona; renderiza selectores al recibir los 32 equipos.
  window.addEventListener("sportslab:data-ready",()=>window.setTimeout(render,0));
  document.querySelector('.nav-item[data-view="comparador"]')?.addEventListener("click",()=>window.setTimeout(render,0));
  document.querySelector("#season")?.addEventListener("change",()=>window.setTimeout(render,0));
  document.querySelector("#game-type")?.addEventListener("change",()=>window.setTimeout(render,0));
  if(typeof MutationObserver!=="undefined"){
    const observer=new MutationObserver(()=>{if(document.querySelector('.nav-item[data-view="comparador"]')?.classList.contains("active"))window.setTimeout(render,0);});
    ["#standings-table","#offense-table"].forEach(selector=>{const target=document.querySelector(selector);if(target)observer.observe(target,{childList:true,subtree:true});});
  }
  if(document.querySelector('.nav-item[data-view="comparador"]')?.classList.contains("active"))window.setTimeout(render,0);
})();
