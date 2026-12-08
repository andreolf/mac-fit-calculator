(function () {
  "use strict";
  const M = window.MacFit, H = window.MacFitHub, W = window.MacFitWrapped, CARD = window.MacFitCard, UI = window.MacFitUI;
  const $ = (id) => document.getElementById(id);
  const esc = (v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const radio = (name) => { const el = document.querySelector('input[name="' + name + '"]:checked'); return el ? el.value : null; };

  /* ---------- year-in-review quiz (all user-entered) ---------- */
  document.querySelectorAll(".wYear").forEach((el) => (el.textContent = W.YEAR));
  const segHtml = (name, type, opts, checked) => opts.map(([v, t]) => '<label><input type="' + type + '" name="' + name + '" value="' + esc(v) + '"' + (v === checked ? " checked" : "") + " /><span>" + esc(t) + "</span></label>").join("");
  $("yModels").innerHTML = segHtml("yModel", "checkbox", W.YEAR_MODELS.map((m) => [m, m]));
  $("yTask").innerHTML = segHtml("yTask", "radio", W.YEAR_TASKS);
  $("yFreq").innerHTML = segHtml("yFreq", "radio", Object.entries(W.YEAR_FREQ).map(([k, t]) => [k, t[0].toUpperCase() + t.slice(1)]));
  $("yWord").innerHTML = segHtml("yWord", "radio", W.YEAR_WORDS.map((w) => [w, w]));
  let pickOrder = []; // keep the order people tap models in, so "most used" reads the way they picked it
  $("yModels").addEventListener("change", (e) => { const v = e.target.value; pickOrder = pickOrder.filter((x) => x !== v); if (e.target.checked) pickOrder.push(v); });
  function yearInputs() {
    const checked = new Set([...document.querySelectorAll('input[name="yModel"]:checked')].map((el) => el.value));
    const picked = pickOrder.filter((v) => checked.has(v)).concat([...checked].filter((v) => !pickOrder.includes(v)));
    const other = $("yOther").value.trim(); if (other) picked.push(other);
    // enforce "up to 3": once 3 are chosen, the rest are disabled
    const full = picked.length >= W.MAX_YEAR_MODELS;
    document.querySelectorAll('input[name="yModel"]').forEach((el) => { el.disabled = full && !el.checked; el.parentElement.classList.toggle("off", el.disabled); });
    $("yOther").disabled = full && !other;
    $("yModelsHint").textContent = picked.length + " / " + W.MAX_YEAR_MODELS + " picked";
    return W.yearSummary({ models: picked, task: radio("yTask"), freq: radio("yFreq"), word: radio("yWord"), first: $("yFirst").value });
  }

  /* ---------- savings UI ---------- */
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
    const s = UI.session();
    if (s) return { name: s.user.name || s.user.username, handle: "@" + s.user.username, picture: s.user.picture };
    const raw = $("wName").value.trim(); if (!raw) return null;
    const m = raw.match(/@[\w.-]+/), handle = m ? m[0] : null, name = raw.replace(/@[\w.-]+/, "").replace(/[·|,-]\s*$/, "").trim() || null;
    return { name: name || handle, handle: name ? handle : null };
  }
  function compose() {
    const lc = UI.lastCalc;
    if (!lc) return null;
    const q = { mac: radio("wMac"), freq: radio("wFreq"), use: radio("wUse"), runtime: radio("wRuntime"), spend: +$("wSpend").value || 0, tps: +$("wTps").value || 0 };
    const path = W.choosePath(q);
    const p = { ramGB: lc.ramGB, bwGBs: lc.bw, usablePct: lc.pct, ctx: lc.ctx, kvBytesPerElem: lc.kvq, overheadGB: lc.ovh };
    const macName = lc.chip && lc.chip.id !== "custom" ? lc.chip.name : "Mac";
    const c = { q, path, mac: { name: macName, ramGB: lc.ramGB },
      model: { name: lc.modelName || "Custom model", id: lc.modelId, quant: lc.quantName, verdict: lc.est.verdict, headroomBytes: lc.est.headroom, needBytes: lc.est.need, usableBytes: lc.est.usable, ctx: lc.ctx },
      tps: path === "local" && q.tps > 0 ? Math.round(q.tps * 10) / 10 : null, biggestDense: W.biggestDense4bit(M, lc.est.usable) };
    if (path === "cloud") c.best = W.bestCurated(M, H, p);
    if (path === "nomac") c.cheapest = W.cheapestMac(M, H, { usablePct: lc.pct, ctx: lc.ctx, kvBytesPerElem: lc.kvq, overheadGB: lc.ovh, total: lc.total, active: lc.active, attn: lc.attn });
    c.label = W.labelFor({ path, spend: q.spend, bpw: lc.bpw, ctx: lc.ctx, use: q.use, ramGB: lc.ramGB, total: lc.total, active: lc.active, freq: q.freq });
    c.rank = path === "local" ? W.rankPill(UI.lbRows, macName, lc.modelId || lc.modelName, c.tps) : null;
    const si = savingsInputs(), sv = W.savings(si); renderSavings(sv); c.savings = sv.total > 0 ? sv : null;
    const top = si.tasks.filter((t) => t.count > 0).sort((a, b) => b.count * (b.per === "day" ? 7 : 1) - a.count * (a.per === "day" ? 7 : 1))[0];
    c.zeroLine = path === "local" && top ? W.TASKS.find((x) => x.id === top.id).zero : null;
    c.year = yearInputs();
    c.user = user();
    const st = UI.stateToHash(UI.getState());
    c.shareUrl = location.origin + location.pathname.replace(/index\.html$/, "") + st + "&card=1";
    return c;
  }

  /* ---------- render ---------- */
  let avatarImg = null, avatarSrc = null, raf = 0, current = null;
  function loadAvatar(src) {
    if (!src || src === avatarSrc) return; avatarSrc = src; avatarImg = null;
    const img = new Image(); img.crossOrigin = "anonymous"; img.referrerPolicy = "no-referrer";
    img.onload = () => { avatarImg = img; schedule(); }; img.onerror = () => { avatarImg = null; }; img.src = src;
  }
  function render() {
    raf = 0;
    const lc = UI.lastCalc;
    $("wMacName").textContent = lc && lc.chip ? (lc.chip.id === "custom" ? "custom Mac" : lc.chip.name.replace(/ \(.*\)$/, "")) + " · " + lc.ramGB + " GB" : "–";
    $("wModelName").textContent = lc ? (lc.modelName || "Custom model") + " · " + lc.quantName : "Pick a model above first.";
    $("wNameBox").classList.toggle("hidden", !!UI.session());
    const c = compose(); current = c;
    if (!c) { $("wMsg").textContent = "Pick a Mac and a model above to make your card."; return; }
    if (c.user && c.user.picture) loadAvatar(c.user.picture);
    const u = c.user ? Object.assign({}, c.user, { img: c.user.picture && avatarImg ? avatarImg : null }) : null;
    CARD.draw($("wCanvas"), W.cardView(c), u, radio("wFmt"));
    const links = W.shareLinks(c);
    $("wX").href = links.x; $("wLinkedIn").href = links.linkedin; $("wReddit").href = links.reddit;
    $("wXText").textContent = W.xText(c);
  }
  function schedule() { if (!raf) raf = requestAnimationFrame(render); }
  function blob() {
    return new Promise((res, rej) => {
      try { $("wCanvas").toBlob((b) => (b ? res(b) : rej(new Error("export failed"))), "image/png"); }
      catch (e) { avatarImg = null; render(); $("wCanvas").toBlob((b) => (b ? res(b) : rej(e)), "image/png"); } // avatar tainted the canvas: redraw with initials
    });
  }
  $("wDownload").addEventListener("click", async () => {
    try {
      const b = await blob(), a = document.createElement("a");
      a.href = URL.createObjectURL(b); a.download = "ai-wrapped-" + W.YEAR + "-" + (current ? current.path : "card") + "-" + radio("wFmt") + ".png";
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      $("wMsg").textContent = "PNG downloaded. Attach it to your post: X and LinkedIn can't pull the image from a link.";
    } catch (e) { $("wMsg").textContent = "Couldn't export the image: " + e.message; }
  });
  $("wCopyImg").addEventListener("click", async () => {
    if (!(navigator.clipboard && window.ClipboardItem && window.isSecureContext)) { $("wMsg").textContent = "This browser can't copy images: use Download PNG instead."; return; }
    try { const b = await blob(); await navigator.clipboard.write([new ClipboardItem({ "image/png": b })]); $("wMsg").textContent = "Image copied. Paste it into your post."; }
    catch (e) { $("wMsg").textContent = "Copy failed (" + e.message + "). Use Download PNG instead."; }
  });
  $("wCopyLi").addEventListener("click", () => {
    if (!current) return; const t = W.linkedinText(current);
    const ok = () => ($("wMsg").textContent = "LinkedIn text copied. Paste it into the post, then attach the PNG.");
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(t).then(ok, () => window.prompt("Copy:", t)); else window.prompt("Copy:", t);
  });
  $("wX").addEventListener("click", () => { $("wMsg").textContent = "Opening X. Attach the downloaded PNG to the post: X can't add the image from a link."; });
  $("wRules").innerHTML = W.RULES.map((r) => "<li><b>" + esc(r[0]) + "</b>: " + esc(r[1]) + " · <i>" + esc(W.LABELS[r[0]]) + "</i></li>").join("");
  $("wrapped").addEventListener("input", schedule); $("wrapped").addEventListener("change", schedule);
  document.addEventListener("macfit:calc", schedule); document.addEventListener("macfit:auth", schedule);
  if (window.MacFitSharedCard) {
    $("sharedBanner").classList.remove("hidden");
    $("sharedGo").addEventListener("click", (e) => { e.preventDefault(); $("wrapped").scrollIntoView({ behavior: "smooth" }); });
  }
  window.MacFitWrappedUI = { compose, render, get current() { return current; } };
  render();
})();
