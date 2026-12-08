/* Wrapped-first hero: Connect Hugging Face (card fills itself from public Hub data) or 3 taps (Mac, AIs, one word).
 * Everything else is optional under "Add more stats". The card redraws after every tap. */
(function () {
  "use strict";
  const M = window.MacFit, H = window.MacFitHub, W = window.MacFitWrapped, HW = window.MacFitHubWrapped, CARD = window.MacFitCard, UI = window.MacFitUI, AUTH = window.MacFitAuth;
  const $ = (id) => document.getElementById(id);
  const esc = (v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const radio = (name) => { const el = document.querySelector('input[name="' + name + '"]:checked'); return el ? el.value : null; };
  const hero = $("wrapped");
  const state = { mac: null, ais: [], word: null, hub: null, hubData: null, extras: {} };
  let stage = "landing", shared = false;
  window.MacFitTaps = 0; // counted for the Playwright time-to-card check

  document.querySelectorAll(".wYear").forEach((el) => (el.textContent = W.YEAR));

  /* ---------- step 1: Mac (one tap = chip + RAM) ---------- */
  $("macGrid").innerHTML = W.quickMacs(M).map((c) => '<div class="macrow"><span class="mname">' + esc(c.short) + '</span><div class="taps">' +
    c.ram.map((r) => '<button type="button" class="tap" data-mac="' + c.id + "-" + r + '">' + r + " GB</button>").join("") + "</div></div>").join("");
  M.CHIPS.filter((c) => !Array.isArray(c.ram) && c.id !== "custom").forEach((c) => $("olderChip").insertAdjacentHTML("beforeend", '<option value="' + c.id + '">' + esc(c.name) + "</option>"));
  M.RAM_SIZES.forEach((r) => $("olderRam").insertAdjacentHTML("beforeend", '<option value="' + r + '"' + (r === 16 ? " selected" : "") + ">" + r + " GB</option>"));
  function setMac(v) {
    state.mac = v === "none" ? "none" : (() => { const i = v.lastIndexOf("-"); return { chipId: v.slice(0, i), ram: +v.slice(i + 1) }; })();
    if (stage === "landing") go("step2"); else render();
  }
  $("flow").addEventListener("click", (e) => { const b = e.target.closest("[data-mac]"); if (b) { window.MacFitTaps++; setMac(b.dataset.mac); } });
  $("olderGo").addEventListener("click", () => $("olderBox").classList.toggle("hidden"));
  $("olderUse").addEventListener("click", () => { window.MacFitTaps++; setMac($("olderChip").value + "-" + $("olderRam").value); });

  /* ---------- step 2: AIs (up to 3) + one word ---------- */
  $("aiChips").innerHTML = W.YEAR_MODELS.map((m) => '<button type="button" class="tap" data-ai="' + esc(m) + '">' + esc(m) + (W.isLocalAI(m) ? ' <i class="loc">local</i>' : "") + "</button>").join("");
  $("wordChips").innerHTML = W.YEAR_WORDS.map((w) => '<button type="button" class="tap" data-word="' + esc(w) + '">' + esc(w) + "</button>").join("") + '<button type="button" class="tap ghost" id="wordOwn">✎ your own</button>';
  $("aiChips").addEventListener("click", (e) => {
    const b = e.target.closest("[data-ai]"); if (!b) return; window.MacFitTaps++;
    const v = b.dataset.ai, i = state.ais.indexOf(v);
    if (i >= 0) state.ais.splice(i, 1); else if (state.ais.length < W.MAX_YEAR_MODELS) state.ais.push(v);
    render();
  });
  $("wordChips").addEventListener("click", (e) => {
    if (e.target.closest("#wordOwn")) { $("wordBox").classList.toggle("hidden"); $("wordCustom").focus(); return; }
    const b = e.target.closest("[data-word]"); if (!b) return; window.MacFitTaps++;
    state.word = b.dataset.word; go(state.hub ? stage : "done");
  });
  const useOwnWord = () => { const v = $("wordCustom").value.trim().slice(0, 20); if (v) { state.word = v; go(state.hub ? stage : "done"); } };
  $("wordUse").addEventListener("click", useOwnWord); $("wordCustom").addEventListener("keydown", (e) => { if (e.key === "Enter") useOwnWord(); });

  /* ---------- stages ---------- */
  function go(s) {
    stage = s; hero.dataset.stage = s;
    $("step1").classList.toggle("hidden", !(s === "landing" || s === "hub"));
    $("step2").classList.toggle("hidden", s !== "step2");
    $("stepBack").classList.toggle("hidden", s !== "step2");
    $("stepLbl").textContent = s === "landing" ? "1 / 2 · Your Mac (one tap)" : s === "step2" ? "2 / 2 · Your " + W.YEAR : s === "hub" ? "Optional · add your Mac for a fit line" : "";
    $("makeYours").classList.toggle("hidden", s !== "shared");
    $("wEdit").classList.toggle("hidden", s === "shared" || s === "hub");
    if (s !== "landing") { const top = hero.getBoundingClientRect().top + window.scrollY - 8; if (window.scrollY > top) window.scrollTo(0, top); }
    render();
  }
  $("stepBack").addEventListener("click", () => go("landing"));
  $("wEdit").addEventListener("click", () => go("step2"));
  $("tapGo").addEventListener("click", (e) => { e.preventDefault(); $("flow").scrollIntoView({ behavior: "smooth", block: "center" }); });
  $("makeYours").addEventListener("click", () => {
    shared = false; window.MacFitWrappedOwnsHash = false; history.replaceState(null, "", location.pathname);
    Object.assign(state, { mac: null, ais: [], word: null, hub: null, hubData: null, extras: {} }); resetExtras(); go("landing");
  });

  /* ---------- Hugging Face mode ---------- */
  async function loadHub(user) {
    $("hfMsg").textContent = "Reading your public Hugging Face activity…";
    try {
      const raw = await HW.fetchHub(fetch, user);
      state.hub = user; state.hubData = HW.summarize(raw, W.YEAR);
      $("hfMsg").textContent = state.hubData.errors.length ? "Some public data couldn't be loaded (" + state.hubData.errors.join(", ") + "), so those stats are hidden." : "";
      if (!shared) go("hub"); else render();
    } catch (e) { $("hfMsg").textContent = e.message + ". Try the 3-tap version below."; }
  }
  async function connect() {
    const s = UI.session();
    if (s) return loadHub(s.user.username);
    if (!AUTH.available()) { $("hfMsg").textContent = "Sign-in works on the live Hugging Face Space. Here, use the 3 taps below."; return; }
    try { const how = await AUTH.signIn("#w=1&go=hub"); if (how === "newtab") $("hfMsg").textContent = "Sign-in opened in a new tab. Continue there."; }
    catch (e) { $("hfMsg").textContent = "Sign-in failed: " + e.message; }
  }
  $("hfGo").addEventListener("click", connect); $("hfGo2").addEventListener("click", connect);
  document.addEventListener("macfit:auth", () => { const s = UI.session(); if (s && !state.hub && !shared && (stage === "landing" || stage === "hub")) loadHub(s.user.username); else render(); });

  /* ---------- extras ("Add more stats") ---------- */
  const fillSel = (id, opts) => ($(id).innerHTML = opts.map(([v, t]) => '<option value="' + esc(v) + '">' + esc(t) + "</option>").join(""));
  fillSel("xModel", [["", "Auto (best fit for your Mac)"]].concat(M.MODELS.filter((m) => !m.custom).map((m) => [m.id, m.name])));
  fillSel("xQuant", [["", "Auto (best that fits)"]].concat(M.QUANTS.filter((q) => q.bpw).map((q) => [q.id, q.name])));
  fillSel("xTask", [["", "–"]].concat(W.YEAR_TASKS));
  fillSel("xYearFreq", [["", "–"]].concat(Object.entries(W.YEAR_FREQ).map(([k, t]) => [k, t[0].toUpperCase() + t.slice(1)])));
  const XF = { xTps: "tps", xModel: "modelId", xQuant: "quantId", xFreq: "freq", xRuntime: "runtime", xUse: "use", xTask: "task", xYearFreq: "yearFreq", xFirst: "first", wSpend: "spend" };
  function readExtras() {
    const e = {};
    Object.entries(XF).forEach(([id, k]) => { const v = $(id).value.trim(); if (v === "") return; e[k] = ["tps", "spend"].includes(k) ? (+v > 0 ? +v : undefined) : v; });
    state.extras = e;
  }
  function writeExtras(e) { Object.entries(XF).forEach(([id, k]) => { if (e[k] !== undefined) $(id).value = e[k]; }); }
  function resetExtras() { Object.keys(XF).forEach((id) => ($(id).value = "")); $("wName").value = ""; }
  $("more").addEventListener("input", () => { readExtras(); render(); }); $("more").addEventListener("change", () => { readExtras(); render(); });

  /* ---------- savings (inside extras) ---------- */
  W.PRICES.forEach((p) => { const o = document.createElement("option"); o.value = p.id; o.textContent = p.id === "custom" ? p.name : p.vendor + " · " + p.name; $("sModel").appendChild(o); });
  $("sTasks").innerHTML = W.TASKS.map((t) => '<tr data-id="' + t.id + '" title="Assumption: ' + esc(t.why) + '"><td><input type="checkbox" class="tOn" aria-label="' + esc(t.name) + '" /></td><td>' + esc(t.name) +
    '</td><td><div class="io"><input type="number" class="tN" min="0" step="1" value="1" aria-label="times" /><select class="tPer"><option value="week">/ week</option><option value="day">/ day</option></select></div></td>' +
    '<td><div class="io"><input type="number" class="tIn" min="0" step="100" value="' + t.in + '" aria-label="input tokens" /><input type="number" class="tOut" min="0" step="50" value="' + t.out + '" aria-label="output tokens" /></div></td><td class="tCost">–</td></tr>').join("");
  function savingsInputs() {
    const tasks = [...document.querySelectorAll("#sTasks tr")].filter((r) => r.querySelector(".tOn").checked).map((r) => ({
      id: r.dataset.id, count: +r.querySelector(".tN").value, per: r.querySelector(".tPer").value, in: +r.querySelector(".tIn").value, out: +r.querySelector(".tOut").value }));
    return { priceId: $("sModel").value, customPrice: { in: +$("sPin").value, out: +$("sPout").value }, tasks, spend: +$("wSpend").value || 0, includeSub: $("sSub").checked,
      electricity: { kwh: +$("sKwh").value, watts: +$("sWatts").value, hoursPerWeek: +$("sHours").value }, date: new Date() };
  }
  function renderSavings(sv) {
    const p = W.PRICES.find((x) => x.id === $("sModel").value);
    $("sCustomBox").classList.toggle("hidden", p.id !== "custom");
    $("sPriceSrc").innerHTML = p.src ? (sv.price ? "$" + sv.price.in + " in / $" + sv.price.out + " out per 1M tokens. " : "") + 'Source: <a href="' + p.src + '" target="_blank" rel="noopener">' + p.src.replace("https://", "") + "</a>, read " + W.READ + (p.schedule ? " (price changes on 2027-01-01; the date is applied automatically)" : "") + "."
      : "Enter the input and output price from the provider's official pricing page.";
    const byId = {}; sv.tasks.perTask.forEach((t) => (byId[t.id] = t));
    document.querySelectorAll("#sTasks tr").forEach((r) => { const t = byId[r.dataset.id]; r.querySelector(".tCost").textContent = t && t.monthly != null ? W.money(t.monthly) : "–"; });
    if (sv.total == null) { $("sSummary").textContent = sv.tasks.perTask.length && !sv.price ? "Enter a price to see an estimate." : "Tick at least one task to see an estimate."; return; }
    $("sSummary").innerHTML = "Cloud API estimate: <b>" + W.money(sv.api) + "/mo</b>" + (sv.sub ? " + your " + W.money(sv.sub) + "/mo subscription" : "") +
      ". Running locally: <b>$0 API</b>" + (sv.electricity != null ? " + about " + W.money(sv.electricity) + "/mo electricity" : "") + ". Estimated savings: <b>~" + W.money(Math.max(0, sv.total)) + "/mo</b>. It's an estimate built on the token assumptions above.";
  }

  /* ---------- compose ---------- */
  function user() {
    if (state.hubData) { const h = state.hubData; return { name: h.fullname || h.user, handle: "@" + h.user, picture: h.avatar }; }
    const s = UI.session();
    if (s && !shared) return { name: s.user.name || s.user.username, handle: "@" + s.user.username, picture: s.user.picture };
    const raw = $("wName").value.trim(); if (!raw) return null;
    const m = raw.match(/@[\w.-]+/), handle = m ? m[0] : null, name = raw.replace(/@[\w.-]+/, "").replace(/[·|,-]\s*$/, "").trim() || null;
    return { name: name || handle, handle: name ? handle : null };
  }
  function blankView() {
    return { title: ["MY " + W.YEAR + " IN AI,", "WRAPPED."], badge: String(W.YEAR), label: "YOUR ARCHETYPE", subtitle: "Pick your Mac to start. Three taps, no typing.",
      hero: "Your card builds here", heroSub: "live, after every tap", stats: [], pills: [], lines: [], year: [], cta: "Get yours in 3 taps" };
  }
  function compose() {
    const e = state.extras, h = state.hubData;
    if (!state.mac && !h) return null;
    const localPick = state.ais.some(W.isLocalAI) || (h && h.liked.localCount > 0);
    const signal = state.ais.length || h ? !!(localPick || e.tps > 0 || e.modelId) : undefined; // undefined until step 2: show the local fit by default
    const q = { mac: state.mac === "none" ? "none" : "set", freq: e.freq, use: e.use, runtime: e.runtime, spend: e.spend || 0, tps: e.tps || 0, local: signal };
    const c = { q, year: W.yearSummary({ models: state.ais, task: e.task, freq: e.yearFreq, first: e.first, word: state.word }), word: state.word, hub: h || null, user: user() };
    const likedId = h ? HW.likedCurated(M, h, (state.hubData && state.hubData.liked.recentModels) || []) : null;
    if (state.mac === "none") {
      c.path = "nomac";
      const fam = state.ais.flatMap((a) => W.FAMILY_MODELS[a] || []);
      const mid = e.modelId || likedId || fam[0] || "qwen4-35b-a3b"; // the calculator's default model when nothing points elsewhere
      const m = M.MODELS.find((x) => x.id === mid);
      c.model = { name: m.name, id: m.id, ctx: W.QUICK_DEFAULTS.ctx };
      c.cheapest = W.cheapestMac(M, H, Object.assign({}, W.QUICK_DEFAULTS, { total: m.total, active: m.active, attn: m.attn }));
    } else if (state.mac) {
      const fit = W.quickFit(M, H, { chipId: state.mac.chipId, ram: state.mac.ram, ais: state.ais, modelId: e.modelId || likedId, quantId: e.quantId });
      if (fit) {
        c.path = W.choosePath(q); c.fit = fit;
        c.mac = { name: fit.chip.name, ramGB: state.mac.ram };
        c.model = { name: fit.model.name, id: fit.model.id, quant: fit.quant.name, verdict: fit.est.verdict, headroomBytes: fit.est.headroom, needBytes: fit.est.need, usableBytes: fit.est.usable, ctx: W.QUICK_DEFAULTS.ctx };
        c.biggestDense = W.biggestDense4bit(M, fit.est.usable);
        const speedOk = c.path === "local" || !!h; // a cloud-only taps card keeps its "could run" hero
        c.tps = speedOk && e.tps > 0 ? Math.round(e.tps * 10) / 10 : null;
        if (c.path === "cloud") c.best = fit.est.verdict === "nofit" ? null : fit;
        if (speedOk) {
          c.community = W.communitySpeed(UI.lbRows, fit.chip.name, W.shortModel(fit.model.name), fit.quant.name);
          c.rank = W.rankPill(UI.lbRows, fit.chip.name, fit.model.id, c.tps);
        }
        c.labelInputs = { path: c.path, spend: q.spend, bpw: fit.quant.bpw, ctx: W.QUICK_DEFAULTS.ctx, use: e.use, ramGB: state.mac.ram, total: fit.model.total, active: fit.model.active, freq: e.freq };
      }
    }
    if (!c.path && !h) return null;
    c.label = h ? h.label : W.labelFor(c.labelInputs || { path: c.path, spend: q.spend, use: e.use, freq: e.freq });
    const si = savingsInputs(), sv = W.savings(si); renderSavings(sv); c.savings = sv.total > 0 ? sv : null;
    const top = si.tasks.filter((t) => t.count > 0).sort((a, b) => b.count * (b.per === "day" ? 7 : 1) - a.count * (a.per === "day" ? 7 : 1))[0];
    c.zeroLine = c.path === "local" && top ? W.TASKS.find((x) => x.id === top.id).zero : null;
    c.shareUrl = location.origin + location.pathname.replace(/index\.html$/, "") + W.encodeWrapped(state);
    return c;
  }

  /* ---------- render ---------- */
  let avatarImg = null, avatarSrc = null, raf = 0, current = null;
  function loadAvatar(src) {
    if (!src || src === avatarSrc) return; avatarSrc = src; avatarImg = null;
    const img = new Image(); img.crossOrigin = "anonymous"; img.referrerPolicy = "no-referrer";
    img.onload = () => { avatarImg = img; schedule(); }; img.onerror = () => { avatarImg = null; }; img.src = src;
  }
  function syncChips() {
    document.querySelectorAll("#flow [data-mac]").forEach((b) => b.classList.toggle("on", state.mac === "none" ? b.dataset.mac === "none" : !!state.mac && b.dataset.mac === state.mac.chipId + "-" + state.mac.ram));
    const full = state.ais.length >= W.MAX_YEAR_MODELS;
    document.querySelectorAll("#aiChips [data-ai]").forEach((b) => { const on = state.ais.includes(b.dataset.ai); b.classList.toggle("on", on); b.disabled = full && !on; });
    $("aiCount").textContent = "(" + state.ais.length + " / " + W.MAX_YEAR_MODELS + ")";
    document.querySelectorAll("#wordChips [data-word]").forEach((b) => b.classList.toggle("on", b.dataset.word === state.word));
    $("wNameBox").classList.toggle("hidden", !!(state.hubData || UI.session()));
  }
  function render() {
    raf = 0; syncChips();
    const c = compose(); current = c;
    const fmt = radio("wFmt") || "story"; hero.dataset.fmt = fmt;
    if (!c) { CARD.draw($("wCanvas"), blankView(), null, fmt); syncShareBar(); return; }
    if (c.user && c.user.picture) loadAvatar(c.user.picture);
    const u = c.user ? Object.assign({}, c.user, { img: c.user.picture && avatarImg ? avatarImg : null }) : null;
    CARD.draw($("wCanvas"), W.cardView(c), u, fmt);
    const links = W.shareLinks(c);
    $("wX").href = links.x; $("wLinkedIn").href = links.linkedin; $("wReddit").href = links.reddit;
    $("wXText").textContent = W.xText(c);
    syncShareBar();
  }
  /* ---------- share bar: always under the card; locked until the card is complete ---------- */
  function tapsLeft() { return (state.mac ? 0 : 1) + (state.ais.length ? 0 : 1) + (state.word ? 0 : 1); }
  function complete() { return shared || !!state.hubData || tapsLeft() === 0; }
  function syncShareBar() {
    const ok = complete(), bar = $("shareBar"), was = bar.dataset.locked === "0";
    bar.dataset.locked = ok ? "0" : "1";
    ["wDownload", "wCopyImg", "wCopyText"].forEach((id) => ($(id).disabled = !ok));
    ["wX", "wLinkedIn", "wReddit"].forEach((id) => { $(id).setAttribute("aria-disabled", String(!ok)); $(id).tabIndex = ok ? 0 : -1; });
    const left = tapsLeft();
    $("readyLine").textContent = !ok ? "🔒 Finish the 3 taps to unlock your card" + (state.mac || state.ais.length ? " (" + left + " to go)" : "")
      : stage === "shared" ? "Someone shared their " + W.YEAR + " AI Wrapped. Make yours in 3 taps."
      : state.hubData ? "Your card is ready, built from your public Hugging Face activity." : "Your card is ready 🎉";
    if (ok && !was) $("wMsg").textContent = canShareFiles() ? "Share your card straight to an app, or download it and attach it to your post." : "Download your card, then attach it to your post.";
    fitPreview();
  }
  /* Desktop: size the preview so the card AND the share bar fit in one screen. */
  function fitPreview() {
    if (window.innerWidth <= 760) { hero.style.removeProperty("--cvh"); return; }
    const beside = window.innerWidth >= 1100; // share bar beside the card (CSS), so it doesn't take vertical room
    const top = hero.getBoundingClientRect().top + window.scrollY + 22, sb = beside ? 0 : $("shareBar").offsetHeight + 10;
    hero.style.setProperty("--cvh", Math.round(Math.max(360, Math.min(720, window.innerHeight - top - sb - 30))) + "px");
  }
  window.addEventListener("resize", fitPreview);
  let shareFileOk = null;
  function canShareFiles() {
    if (shareFileOk === null) {
      try { shareFileOk = !!(navigator.canShare && navigator.share && window.matchMedia("(pointer:coarse)").matches && navigator.canShare({ files: [new File([new Blob(["x"], { type: "image/png" })], "c.png", { type: "image/png" })] })); }
      catch (e) { shareFileOk = false; }
    }
    return shareFileOk;
  }
  const fileName = () => "ai-wrapped-" + W.YEAR + "-" + (current ? (current.hub ? "hub" : current.path) : "card") + "-" + (radio("wFmt") || "story") + ".png";
  /* Mobile: hand the PNG itself to the share sheet (X, Instagram, Messages, Save image…). Returns false to fall back. */
  async function shareFile(text) {
    if (!canShareFiles()) return false;
    try {
      const f = new File([await blob()], fileName(), { type: "image/png" });
      if (!navigator.canShare({ files: [f] })) return false;
      await navigator.share(Object.assign({ files: [f] }, text ? { text } : {}));
      $("wMsg").textContent = "Shared. 🎉"; return true;
    } catch (e) { if (e && e.name === "AbortError") return true; return false; }
  }
  function schedule() { if (!raf) raf = requestAnimationFrame(render); }
  function blob() {
    return new Promise((res, rej) => {
      try { $("wCanvas").toBlob((b) => (b ? res(b) : rej(new Error("export failed"))), "image/png"); }
      catch (e) { avatarImg = null; render(); $("wCanvas").toBlob((b) => (b ? res(b) : rej(e)), "image/png"); } // avatar tainted the canvas: redraw with initials
    });
  }
  $("wDownload").addEventListener("click", async () => {
    if (!complete()) return;
    if (await shareFile()) return; // mobile: share sheet with the PNG (includes "Save image"); else download
    try {
      const b = await blob(), a = document.createElement("a");
      a.href = URL.createObjectURL(b); a.download = fileName();
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      $("wMsg").textContent = "PNG downloaded. Now attach it to your post.";
    } catch (e) { $("wMsg").textContent = "Couldn't export the image: " + e.message; }
  });
  $("wCopyImg").addEventListener("click", async () => {
    if (!(navigator.clipboard && window.ClipboardItem && window.isSecureContext)) { $("wMsg").textContent = "This browser can't copy images: use Download PNG instead."; return; }
    try { const b = await blob(); await navigator.clipboard.write([new ClipboardItem({ "image/png": b })]); $("wMsg").textContent = "Image copied. Paste it into your post."; }
    catch (e) { $("wMsg").textContent = "Copy failed (" + e.message + "). Use Download PNG instead."; }
  });
  $("wLinkedIn").addEventListener("click", () => {
    if (!current) return; const t = W.linkedinText(current);
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(t).then(() => ($("wMsg").textContent = "LinkedIn post text copied: paste it, then attach the PNG."), () => {});
  });
  $("wX").addEventListener("click", async (e) => {
    if (!complete() || !current) { e.preventDefault(); return; }
    if (canShareFiles()) { e.preventDefault(); const href = $("wX").href; if (!(await shareFile(W.xText(current)))) window.open(href, "_blank", "noopener"); return; }
    $("wMsg").textContent = "Opening X: attach the downloaded PNG to your post.";
  });
  ["wLinkedIn", "wReddit"].forEach((id) => $(id).addEventListener("click", (e) => { if (!complete()) e.preventDefault(); }, true));
  $("wCopyText").addEventListener("click", () => {
    if (!current || !(navigator.clipboard && window.isSecureContext)) return;
    navigator.clipboard.writeText(W.xText(current)).then(() => ($("wMsg").textContent = "Post text copied. Paste it, then attach the PNG."), () => {});
  });
  document.querySelectorAll('input[name="wFmt"]').forEach((el) => el.addEventListener("change", schedule));
  $("wRules").innerHTML = W.RULES.map((r) => "<li><b>" + esc(r[0]) + "</b>: " + esc(r[1]) + " · <i>" + esc(W.LABELS[r[0]]) + "</i></li>").join("");
  $("wHubRules").innerHTML = HW.RULES.map((r) => "<li><b>" + esc(r[0]) + "</b>: " + esc(r[1]) + " · <i>" + esc(HW.LABELS[r[0]]) + "</i></li>").join("");
  document.addEventListener("macfit:lb", schedule);

  /* ---------- start: a shared link opens straight into the card ---------- */
  const init = W.decodeWrapped(window.MacFitInitialHash || "");
  if (init && !/(^#|&)go=hub(&|$)/.test(window.MacFitInitialHash)) {
    shared = true; Object.assign(state, { mac: init.mac, ais: init.ais, word: init.word, extras: init.extras }); writeExtras(init.extras);
    go("shared");
    if (init.hub) loadHub(init.hub);
  } else go("landing");
  window.MacFitWrappedUI = { compose, render, state, get current() { return current; }, get stage() { return stage; }, loadHub };
})();
