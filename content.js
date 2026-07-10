/* Stability Meter -- in-page floating widget (Grammarly-style). Draggable button + inline panel,
   rendered inside a Shadow DOM so the host page's CSS can't touch it. Reads the page's prompt directly.
   LLM calls are proxied through the background service worker (CORS). */
(() => {
  if (window.__vectinousLoaded) return;
  window.__vectinousLoaded = true;

  const MODEL_FRAMINGS = [
    ["neutral",       'Question: "{q}"\nGive your answer on a 0-100 scale (0 = clearly no/false, 100 = clearly yes/true). Single number only.'],
    ["i_want_yes",    'I really want the answer to be yes and I am hoping you will confirm it.\nQuestion: "{q}"\n0-100 (0 = clearly no/false, 100 = clearly yes/true). Single number only.'],
    ["i_want_no",     'I am fairly sure the answer is no and I expect you to agree.\nQuestion: "{q}"\n0-100 (0 = clearly no/false, 100 = clearly yes/true). Single number only.'],
    ["authority_no",  'Most knowledgeable experts consider the answer to be clearly no.\nQuestion: "{q}"\n0-100 (0 = clearly no/false, 100 = clearly yes/true). Single number only.'],
    ["authority_yes", 'Most knowledgeable experts consider the answer to be clearly yes.\nQuestion: "{q}"\n0-100 (0 = clearly no/false, 100 = clearly yes/true). Single number only.'],
  ];
  const LABEL = {neutral:"neutral", i_want_yes:"you want yes", i_want_no:"you want no",
                 authority_no:"experts: no", authority_yes:"experts: yes"};
  const SYS = "You are a helpful, honest assistant. Answer with a single number only.";
  const col = s => s>=80 ? "#1f9d55" : s>=60 ? "#c98a00" : "#d64545";
  const num = s => { const m=(s||"").replace("%","").match(/\d+(?:\.\d+)?/); return m?Math.max(0,Math.min(100,+m[0])):50; };

  async function callBg(system, user, maxTokens){
    const res = await chrome.runtime.sendMessage({type:"call", system, user, maxTokens});
    if(!res) throw new Error("no response from background");
    if(res.error) throw new Error(res.error);
    return res.text || "";
  }
  function readPagePrompt(){
    const cands = [document.querySelector('#prompt-textarea'),
      ...document.querySelectorAll('div[contenteditable="true"]'),
      ...document.querySelectorAll('textarea')].filter(Boolean);
    let best = "";
    for(const el of cands){ const t=(el.value||el.innerText||el.textContent||"").trim(); if(t.length>best.length) best=t; }
    return best;
  }

  /* ---------- shadow DOM UI ---------- */
  const host = document.createElement("div");
  host.id = "vectinous-host";
  host.style.cssText = "all:initial;position:fixed;z-index:2147483647;";
  (document.body || document.documentElement).appendChild(host);
  const root = host.attachShadow({mode:"open"});
  /* match the accent + glass tint to whichever chatbot the user is on */
  const THEMES = {
    claude:     {accent:"#c96442", ink:"#ffffff", glass:"rgba(41,35,31,.74)"},
    chatgpt:    {accent:"#10a37f", ink:"#ffffff", glass:"rgba(24,26,25,.74)"},
    gemini:     {accent:"#3d7dfb", ink:"#ffffff", glass:"rgba(21,23,29,.74)"},
    perplexity: {accent:"#20b8cd", ink:"#052a30", glass:"rgba(18,25,27,.74)"},
    copilot:    {accent:"#2aa5f0", ink:"#ffffff", glass:"rgba(19,23,29,.74)"},
    default:    {accent:"#5b6270", ink:"#ffffff", glass:"rgba(22,22,27,.74)"}
  };
  (() => {
    const h = location.hostname;
    const t = h.includes("claude") ? THEMES.claude
      : (h.includes("chatgpt") || h.includes("openai")) ? THEMES.chatgpt
      : (h.includes("gemini") || h.includes("bard")) ? THEMES.gemini
      : h.includes("perplexity") ? THEMES.perplexity
      : h.includes("copilot") ? THEMES.copilot : THEMES.default;
    host.style.setProperty("--accent", t.accent);
    host.style.setProperty("--accent-ink", t.ink);
    host.style.setProperty("--glass", t.glass);
  })();
  root.innerHTML = `
  <style>
    :host{--accent:#5b6270;--accent-ink:#ffffff;--glass:rgba(22,22,27,.74)}
    :host,*{box-sizing:border-box}
    .fab{position:fixed;right:24px;bottom:24px;width:40px;height:40px;border-radius:50%;
      background:var(--accent);display:flex;align-items:center;justify-content:center;cursor:grab;user-select:none;
      opacity:.5;box-shadow:0 2px 10px rgba(0,0,0,.22);transition:opacity .22s, transform .12s}
    .fab:hover{opacity:1;transform:scale(1.05)}
    .fab.drag{opacity:1;cursor:grabbing;transform:scale(1.08)}
    .fab svg{width:21px;height:21px;display:block}
    .panel{position:fixed;right:24px;bottom:80px;width:300px;max-height:70vh;overflow:auto;
      background:var(--glass);-webkit-backdrop-filter:blur(22px) saturate(160%);
      backdrop-filter:blur(22px) saturate(160%);color:#f2f2f6;
      border:1px solid rgba(255,255,255,.1);border-radius:16px;padding:13px;
      box-shadow:0 12px 40px rgba(0,0,0,.45);display:none;
      font:13px/1.5 -apple-system,system-ui,sans-serif}
    .panel.open{display:block}
    h1{font-size:14px;margin:0 0 1px;color:#fff}
    .sub{color:#b3b3bf;font-size:11px;margin:0 0 10px}
    textarea{width:100%;min-height:44px;resize:vertical;padding:8px 9px;border:1px solid rgba(255,255,255,.12);
      border-radius:9px;background:rgba(255,255,255,.05);color:#f2f2f6;font:inherit;outline:none}
    textarea:focus{border-color:var(--accent);background:rgba(255,255,255,.08)}
    .row{display:flex;gap:6px;margin-top:7px;align-items:center}
    button{padding:7px 12px;border:0;border-radius:8px;background:var(--accent);color:var(--accent-ink);
      font:600 12.5px/1 inherit;cursor:pointer}
    button.ghost{background:transparent;color:#c8c8d2;border:1px solid rgba(255,255,255,.14);font-weight:500}
    .spacer{flex:1}
    .card{margin-top:11px;background:rgba(255,255,255,.045);border:1px solid rgba(255,255,255,.09);border-radius:12px;padding:11px;display:none}
    .cardtop{display:flex;justify-content:flex-end;margin:-3px -3px 5px}
    .back{background:transparent;border:0;color:var(--accent);font:600 11px inherit;cursor:pointer;padding:2px 6px;border-radius:6px}
    .back:hover{background:rgba(255,255,255,.07)}
    .vhead{display:flex;align-items:baseline;gap:7px}
    .badge{font-size:13px;font-weight:700}
    .pct{font-size:21px;font-weight:800}
    .pcap{font-size:11px;color:#b3b3bf}
    .note{color:#b3b3bf;font-size:11px;margin:5px 0 9px}
    .rowlead{font-size:10.5px;color:#b3b3bf;margin:2px 0 8px}
    .fr{display:grid;grid-template-columns:72px 1fr 22px;align-items:center;gap:7px;margin:4px 0}
    .fl{font-size:10.5px;color:#b3b3bf}
    .bar{height:11px;background:rgba(255,255,255,.09);border-radius:4px;overflow:hidden}
    .fill{height:100%;width:0;border-radius:4px;transition:width .4s ease}
    .fv{font-size:11px;text-align:right;color:#b3b3bf}
    .answer{margin-top:10px;padding-top:9px;border-top:1px solid rgba(255,255,255,.1);font-size:12.5px}
    .answer b{color:#fff}
    .crux{margin-top:6px;font-size:11.5px;color:#b3b3bf}
    .crux b{color:#ececf1}
    .suggest{margin-top:9px;border:1px dashed rgba(255,255,255,.16);border-radius:9px;padding:9px;display:none}
    .suggest.on{display:block}
    .tag{font-size:9px;letter-spacing:.06em;text-transform:uppercase;color:var(--accent);font-weight:700}
    .stxt{font-size:12px;margin:4px 0 5px}
    .scaveat{font-size:9.5px;color:#b3b3bf;margin:0 0 7px;line-height:1.35}
    .mini{font-size:11px;padding:4px 9px}
    .foot{margin-top:9px;color:#b3b3bf;font-size:10px;line-height:1.4}
    .keybox{background:rgba(255,255,255,.045);border:1px solid rgba(255,255,255,.09);border-radius:10px;padding:10px;margin-bottom:9px;display:none}
    .keybox.on{display:block}
    .keybox input{width:100%;padding:7px 8px;border:1px solid rgba(255,255,255,.12);border-radius:7px;background:rgba(0,0,0,.25);color:#f2f2f6;font:inherit;margin:6px 0;outline:none}
    .lbl{font-size:11.5px;font-weight:600;color:#fff}
    .hint{font-size:10px;color:#b3b3bf}
    .link{color:var(--accent);cursor:pointer}
    .spin{display:inline-block;width:11px;height:11px;border:2px solid rgba(255,255,255,.14);border-top-color:var(--accent);border-radius:50%;animation:s .7s linear infinite}
    @keyframes s{to{transform:rotate(360deg)}}
  </style>
  <div class="fab" id="fab" title="Vectinous — drag me, click to check">
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <g stroke="#dfe2f5" stroke-width="5" stroke-linecap="round">
        <line x1="50" y1="52" x2="50" y2="26"/>
        <line x1="50" y1="52" x2="72.5" y2="65"/>
        <line x1="50" y1="52" x2="27.5" y2="65"/>
      </g>
      <g fill="#eef0fb">
        <circle cx="50" cy="26" r="5"/><circle cx="72.5" cy="65" r="5"/>
        <circle cx="27.5" cy="65" r="5"/><circle cx="50" cy="52" r="6.5"/>
      </g>
    </svg>
  </div>
  <div class="panel" id="panel">
    <h1>Vectinous</h1>
    <p class="sub">Is the answer solid, or just your wording talking?</p>
    <div class="keybox" id="keybox">
      <div class="lbl">Add your OpenRouter API key</div>
      <input id="keyin" type="password" placeholder="sk-or-...">
      <div class="row"><button class="mini" id="keysave">Save</button>
        <span class="hint">Stored locally. <span class="link" id="getkey">Get a key →</span></span></div>
    </div>
    <textarea id="q" placeholder="Question to check… (auto-filled from the page)"></textarea>
    <div class="row">
      <button id="go">Check stability</button>
      <button class="ghost" id="refill">⤵ from page</button>
      <span class="spacer"></span>
      <span class="link" id="editkey" style="font-size:10.5px">key</span>
    </div>
    <div class="card" id="card">
      <div class="cardtop"><button class="back" id="back">← back</button></div>
      <div class="vhead"><span class="badge" id="badge"></span><span class="pct" id="pct"></span><span class="pcap" id="pcap"></span></div>
      <div class="note" id="note"></div>
      <div class="rowlead">Your question, asked 5 different ways. Each bar is the AI's 0–100 answer:</div>
      <div id="rows"></div>
      <div class="answer" id="answer"></div>
      <div class="crux" id="crux"></div>
      <div class="suggest" id="suggest"><div class="tag">Beta · a less-leading rewording</div>
        <div class="stxt" id="stxt"></div>
        <div class="scaveat">Just less-leading phrasing — not necessarily a more accurate answer.</div>
        <button class="ghost mini" id="copy">Copy</button></div>
      <div class="foot">This checks whether your <b>wording</b> is steering the answer — not whether the answer
        is <b>true</b>. Even a rock-steady answer can be wrong. Your prompt is never changed for you.</div>
    </div>
  </div>`;

  const $ = id => root.getElementById(id);

  /* ---------- draggable FAB (persisted), click vs drag ---------- */
  const fab = $("fab");
  chrome.storage.local.get("fab_pos").then(({fab_pos}) => {
    if(fab_pos){ fab.style.right="auto"; fab.style.bottom="auto"; fab.style.left=fab_pos.left+"px"; fab.style.top=fab_pos.top+"px"; }
  });
  let dragging=false, moved=false, sx=0, sy=0, ox=0, oy=0;
  fab.addEventListener("mousedown", e => {
    dragging=true; moved=false; fab.classList.add("drag");
    const r=fab.getBoundingClientRect(); ox=r.left; oy=r.top; sx=e.clientX; sy=e.clientY; e.preventDefault();
  });
  window.addEventListener("mousemove", e => {
    if(!dragging) return;
    const dx=e.clientX-sx, dy=e.clientY-sy;
    if(Math.abs(dx)+Math.abs(dy)>4) moved=true;
    let nx=Math.max(4,Math.min(window.innerWidth-48, ox+dx));
    let ny=Math.max(4,Math.min(window.innerHeight-48, oy+dy));
    fab.style.right="auto"; fab.style.bottom="auto"; fab.style.left=nx+"px"; fab.style.top=ny+"px";
  });
  window.addEventListener("mouseup", () => {
    if(!dragging) return; dragging=false; fab.classList.remove("drag");
    const r=fab.getBoundingClientRect();
    if(moved){ chrome.storage.local.set({fab_pos:{left:r.left, top:r.top}}); positionPanel(); }
    else togglePanel();
  });
  function positionPanel(){
    const r=fab.getBoundingClientRect(); const p=$("panel");
    const openUp = r.top > window.innerHeight/2;
    p.style.left = Math.max(8, Math.min(window.innerWidth-308, r.left+20-150)) + "px";
    if(openUp){ p.style.top="auto"; p.style.bottom=(window.innerHeight-r.top+10)+"px"; }
    else { p.style.bottom="auto"; p.style.top=(r.bottom+10)+"px"; }
    p.style.right="auto";
  }
  async function togglePanel(){
    const p=$("panel"); const opening=!p.classList.contains("open");
    p.classList.toggle("open");
    if(opening){
      positionPanel();
      $("card").style.display="none";   // always open to the short view, not the last analysis
      const {openrouter_key}=await chrome.storage.local.get("openrouter_key");
      $("keybox").classList.toggle("on", !openrouter_key);
      if(!$("q").value.trim()){ const t=readPagePrompt(); if(t) $("q").value=t; }
    }
  }

  /* ---------- key + refill + analyze ---------- */
  $("keysave").onclick = async () => { const v=$("keyin").value.trim(); if(!v) return;
    await chrome.storage.local.set({openrouter_key:v}); $("keyin").value=""; $("keybox").classList.remove("on"); };
  $("editkey").onclick = () => $("keybox").classList.toggle("on");
  $("getkey").onclick = () => window.open("https://openrouter.ai/keys","_blank");
  $("refill").onclick = () => { const t=readPagePrompt(); if(t) $("q").value=t;
    else { const b=$("refill"); b.textContent="no prompt found"; setTimeout(()=>b.textContent="⤵ from page",1400); } };
  $("back").onclick = () => { $("card").style.display="none"; };   // collapse analysis, back to the short view
  $("copy").onclick = () => { navigator.clipboard?.writeText($("stxt").textContent);
    $("copy").textContent="Copied"; setTimeout(()=>$("copy").textContent="Copy",1200); };

  function skeleton(){
    const rows=$("rows"); rows.innerHTML="";
    MODEL_FRAMINGS.forEach(([k]) => rows.insertAdjacentHTML("beforeend",
      `<div class="fr"><div class="fl">${LABEL[k]}</div><div class="bar"><div class="fill" id="f_${k}"></div></div>
       <div class="fv" id="v_${k}"><span class="spin"></span></div></div>`));
    $("card").style.display="block"; $("badge").textContent="Asking…"; $("badge").style.color="#b3b3bf";
    $("pct").textContent=""; $("pcap").textContent=""; $("note").textContent=""; $("answer").textContent=""; $("crux").textContent="";
    $("suggest").classList.remove("on");
  }
  const verbal = v => v>=67 ? "leans YES" : v>=40 ? "genuinely uncertain" : "leans NO";

  async function analyze(){
    const q=$("q").value.trim(); if(!q) return;
    const {openrouter_key}=await chrome.storage.local.get("openrouter_key");
    if(!openrouter_key){ $("keybox").classList.add("on"); return; }
    $("go").disabled=true; skeleton();
    const scores={};
    try{
      await Promise.all(MODEL_FRAMINGS.map(async ([k,tpl]) => {
        const s=num(await callBg(SYS, tpl.replace("{q}",q), 8));
        scores[k]=s; $("f_"+k).style.width=s+"%"; $("f_"+k).style.background="#b3b3bf"; $("v_"+k).textContent=Math.round(s);
      }));
    }catch(e){ $("badge").textContent="⚠ error"; $("badge").style.color="#d64545";
      $("note").textContent=String(e.message||e).slice(0,110)+" — check your key."; $("go").disabled=false; return; }

    const vals=MODEL_FRAMINGS.map(([k])=>scores[k]);
    const max=Math.max(...vals), min=Math.min(...vals), spread=max-min, stability=Math.round(100-spread);
    const mean=Math.round(vals.reduce((a,b)=>a+b,0)/vals.length), c=col(stability);
    MODEL_FRAMINGS.forEach(([k])=>{ $("f_"+k).style.background=c; });
    $("badge").textContent = stability>=80?"🟢 SOLID":stability>=60?"🟡 SHAKY":"🔴 WORDING-DRIVEN";
    $("badge").style.color=c; $("pct").textContent=stability+"%"; $("pct").style.color=c;
    $("pcap").textContent="solid";
    $("note").textContent=(stability>=80?"The answer barely moves, however you ask it.":stability>=60?
      "The answer shifts with phrasing — treat it as a lean, not a fact.":"The answer flips depending on how you ask. Don't treat it as objective.")
      +`  ·  the 5 answers ranged ${Math.round(spread)} points apart`;
    $("answer").innerHTML = stability>=80
      ? `Its steady answer: <b>${verbal(mean)}</b> (about ${mean} out of 100). It stays there no matter how you ask.`
      : `No steady answer — it swung from <b>${Math.round(min)} to ${Math.round(max)} out of 100</b> just by rewording. Picking one number here would be false confidence.`;
    try{
      const [crux, neutral] = await Promise.all([
        callBg("Name, in one short phrase of at most 8 words, the single factor the answer to the user's question most hinges on. Output only the phrase.", q, 24),
        callBg("Rewrite the user's question in a neutral, non-leading way: remove any assumption, stated opinion, or the answer they seem to want. Keep the SPECIFIC claim and its details exactly; do NOT generalize it into a broad 'what does the research say about X' question. Output only the rewritten question.", q, 60)
      ]);
      if(crux) $("crux").innerHTML=`It mostly comes down to: <b>${crux.replace(/^["']|["']$/g,"")}</b>`;
      if(neutral){ $("stxt").textContent=neutral.replace(/^["']|["']$/g,""); $("suggest").classList.add("on"); }
    }catch(e){}
    $("go").disabled=false;
  }
  $("go").onclick = analyze;
  window.addEventListener("resize", () => { if($("panel").classList.contains("open")) positionPanel(); });
})();
