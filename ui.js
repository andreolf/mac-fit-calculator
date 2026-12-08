(function () {
  "use strict";
  const M = window.MacFit, $ = (id) => document.getElementById(id);
  const fmtGB = (b) => (b / M.GIB).toFixed(b / M.GIB < 10 ? 2 : 1) + " GB";
  const CTX = [2048, 4096, 8192, 16384, 32768, 65536, 131072, 262144, 524288, 1048576];
  const opt = (sel, v, t) => { const o = document.createElement("option"); o.value = v; o.textContent = t; sel.appendChild(o); };

  M.CHIPS.forEach((c) => opt($("chip"), c.id, c.name));
  M.RAM_SIZES.forEach((r) => opt($("ram"), r, r + " GB")); opt($("ram"), "custom", "Other…");
  M.MODELS.forEach((m) => opt($("model"), m.id, m.name));
  M.QUANTS.forEach((q) => opt($("quant"), q.id, q.name));
  CTX.forEach((c) => opt($("ctx"), c, c >= 1024 ? (c / 1024) + "K" : c));

  $("chip").value = "m5max32"; $("ram").value = "36"; $("model").value = "qwen4-35b-a3b"; $("quant").value = "mlx3"; $("ctx").value = "8192";

  const chip = () => M.CHIPS.find((c) => c.id === $("chip").value);
  const ramGB = () => ($("ram").value === "custom" ? +$("ramCustom").value : +$("ram").value);

  function syncBandwidth() {
    const c = chip(), bw = M.chipBandwidth(c, ramGB());
    $("bw").value = bw == null ? "" : bw;
    $("bwSrc").innerHTML = c.src ? 'Apple spec: <a href="' + c.src + '" target="_blank" rel="noopener">' + c.src.replace("https://", "") + "</a>" + (c.bwNote ? " · " + c.bwNote : "")
      : "No verified figure: enter your Mac's bandwidth from Apple's spec page.";
  }
  function onChip() {
    const c = chip();
    if (c.ram && !c.ram.includes(ramGB())) { $("ram").value = String(c.ram[0]); $("ramCustom").classList.add("hidden"); }
    syncBandwidth(); calc();
  }

  function calc() { calcInner(); if (typeof updateHash === "function") updateHash(); }
  function calcInner() {
    $("ramCustom").classList.toggle("hidden", $("ram").value !== "custom");
    $("bpwCustom").classList.toggle("hidden", $("quant").value !== "custom");
    const m = M.MODELS.find((x) => x.id === $("model").value);
    $("customModel").classList.toggle("hidden", !m.custom);
    const q = M.QUANTS.find((x) => x.id === $("quant").value);
    const bpw = q.bpw == null ? +$("bpwCustom").value : q.bpw;
    let total, active, attn, note, kvNote;
    if (m.custom) {
      total = +$("cTotal").value * 1e9; active = (+$("cActive").value || +$("cTotal").value) * 1e9;
      attn = [{ layers: +$("cLayers").value || 0, kvHeads: +$("cKv").value || 0, headDim: +$("cHd").value || 0, kvFactor: 2, window: null }];
      note = "Enter values from the model's config.json / card."; kvNote = "Custom: KV = layers × KV heads × head dim × 2 (K and V) × context × bytes.";
    } else {
      total = m.total; active = m.active; attn = m.attn;
      note = m.paramNote + ' <a href="' + m.src + '" target="_blank" rel="noopener">Model card</a>'; kvNote = "KV cache: " + m.kvNote;
    }
    $("modelNote").innerHTML = note; $("kvNote").textContent = kvNote;
    const ctx = +$("ctx").value;
    if (m.maxCtx && ctx > m.maxCtx) kvNote += " Selected context exceeds this model's max (" + m.maxCtx.toLocaleString() + ").";
    $("kvNote").textContent = kvNote;

    const ram = ramGB(), bw = +$("bw").value, pct = +$("pct").value;
    const ready = total > 0 && bpw > 0 && ram > 0 && pct > 0;
    const v = $("verdict");
    if (!ready) {
      v.className = "verdict unknown"; v.innerHTML = "<b>Fill in the fields</b>Pick a Mac and a model to get an estimate.";
      ["kW", "kKv", "kU", "kH", "kT"].forEach((k) => ($(k).textContent = "–")); $("bar").innerHTML = ""; return;
    }
    const r = M.estimate({ ramGB: ram, bwGBs: bw, usablePct: pct, total, active, bpw, attn, ctx, kvBytesPerElem: +$("kvq").value, overheadGB: +$("ovh").value || 0 });
    const label = { fits: "Fits", tight: "Tight", nofit: "Won't fit" }[r.verdict];
    const desc = { fits: "Uses " + Math.round(r.ratio * 100) + "% of the estimated GPU-usable memory.",
      tight: "Uses " + Math.round(r.ratio * 100) + "% of the estimated GPU-usable memory: close the other apps, shorten the context, or drop a quant level.",
      nofit: "Needs " + fmtGB(r.need) + ", about " + fmtGB(-r.headroom) + " more than the estimated " + fmtGB(r.usable) + " usable. Try a shorter context, a smaller quant or a smaller model." }[r.verdict];
    v.className = "verdict " + r.verdict; v.innerHTML = "<b>" + label + "</b>" + desc;

    $("kW").textContent = fmtGB(r.weights); $("kWn").textContent = (total / 1e9).toFixed(1) + "B params × " + bpw + " bpw";
    $("kKv").textContent = fmtGB(r.kv); $("kKvn").textContent = ctx.toLocaleString() + " tokens";
    $("kU").textContent = fmtGB(r.usable); $("kUn").textContent = pct + "% of " + ram + " GB";
    $("kH").textContent = (r.headroom < 0 ? "−" : "") + fmtGB(Math.abs(r.headroom)); $("kH").style.color = r.headroom < 0 ? "var(--bad)" : "";
    $("kHn").textContent = "need " + fmtGB(r.need);
    if (r.tps) { $("kT").textContent = "≤ " + Math.round(r.tps) + " tok/s"; $("kTn").textContent = bw + " GB/s ÷ " + fmtGB(r.activeW + r.kv).replace(" GB", "") + " GB read/token" + (active < total * 0.5 ? " (MoE: active " + (active / 1e9).toFixed(1) + "B)" : ""); }
    else { $("kT").textContent = "–"; $("kTn").textContent = "Enter bandwidth to estimate"; }

    const scale = Math.max(r.usable, r.need);
    const seg = (b, c) => '<span style="width:' + ((b / scale) * 100).toFixed(2) + "%;background:" + c + '"></span>';
    $("bar").innerHTML = seg(r.weights, "#60a5fa") + seg(r.kv, "#a78bfa") + seg(r.overhead, "#f472b6") + (r.headroom > 0 ? seg(r.headroom, "#1f2937") : "");
  }

  $("chip").addEventListener("change", onChip);
  $("ram").addEventListener("change", () => { syncBandwidth(); calc(); });
  $("ramCustom").addEventListener("input", () => { syncBandwidth(); calc(); });
  ["bw", "pct", "ovh", "bpwCustom", "cTotal", "cActive", "cLayers", "cKv", "cHd"].forEach((id) => $(id).addEventListener("input", calc));
  ["model", "quant", "ctx", "kvq"].forEach((id) => $(id).addEventListener("change", calc));
  /* ---------- state: URL hash, saved setups, sharing ---------- */
  const FIELDS = ["chip", "ram", "ramCustom", "bw", "pct", "model", "quant", "bpwCustom", "ctx", "kvq", "ovh", "cTotal", "cActive", "cLayers", "cKv", "cHd"];
  const STORE_KEY = "macfit.setups.v1";
  const REPO = "andreolf/mac-fit-calculator";
  function getState() {
    const st = {};
    FIELDS.forEach((f) => { const v = $(f).value; if (v !== "" && !($(f).classList.contains("hidden") && $(f).tagName === "INPUT" && ["ramCustom", "bpwCustom"].includes(f))) st[f] = v; });
    const m = M.MODELS.find((x) => x.id === st.model);
    if (!m || !m.custom) ["cTotal", "cActive", "cLayers", "cKv", "cHd"].forEach((k) => delete st[k]);
    return st;
  }
  function setState(st) {
    if (!st || typeof st !== "object") return false;
    let ok = false;
    FIELDS.forEach((f) => {
      if (st[f] == null) return;
      const el = $(f), v = String(st[f]);
      if (el.tagName === "SELECT") { if ([...el.options].some((o) => o.value === v)) { el.value = v; ok = true; } }
      else if (v === "" || isFinite(+v)) { el.value = v; ok = true; }
    });
    if (st.bw == null) syncBandwidth(); else { const c = chip(); $("bwSrc").innerHTML = c.src ? 'Apple spec: <a href="' + c.src + '" target="_blank" rel="noopener">' + c.src.replace("https://", "") + "</a>" + (c.bwNote ? " · " + c.bwNote : "") : "No verified figure: enter your Mac's bandwidth from Apple's spec page."; }
    return ok;
  }
  const stateToHash = (st) => "#" + new URLSearchParams(st).toString();
  function hashToState(h) { const st = {}; new URLSearchParams((h || "").replace(/^#/, "")).forEach((v, k) => { if (FIELDS.includes(k)) st[k] = v; }); return st; }
  function updateHash() { const h = stateToHash(getState()); if (location.hash !== h) history.replaceState(null, "", h); }
  function msg(t) { $("actionMsg").textContent = t; }

  function loadSaved() { try { const a = JSON.parse(localStorage.getItem(STORE_KEY) || "[]"); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  function storeSaved(a) { try { localStorage.setItem(STORE_KEY, JSON.stringify(a)); return true; } catch (e) { msg("Couldn't save: this browser blocks local storage."); return false; } }
  function describe(st) {
    const c = M.CHIPS.find((x) => x.id === st.chip), m = M.MODELS.find((x) => x.id === st.model), q = M.QUANTS.find((x) => x.id === st.quant);
    const ram = st.ram === "custom" ? st.ramCustom : st.ram;
    return (m ? m.name.replace(/ \(.*\)$/, "") : "Model") + " · " + (q ? (q.bpw == null ? (st.bpwCustom || "?") + " bpw" : q.name.replace(/ \(.*\)$/, "")) : "") + " · " + (c && c.id !== "custom" ? c.name : "Mac") + " " + (ram || "?") + " GB";
  }
  function renderSaved() {
    const a = loadSaved(), ul = $("savedList");
    $("savedWrap").classList.toggle("hidden", a.length === 0);
    ul.innerHTML = "";
    a.forEach((s, i) => {
      const li = document.createElement("li");
      const t = document.createElement("span"); t.textContent = s.name; t.title = describe(s.state);
      const b = document.createElement("div"); b.className = "b";
      const ld = document.createElement("button"); ld.className = "btn ghost sm"; ld.type = "button"; ld.textContent = "Load";
      ld.addEventListener("click", () => { setState(s.state); calc(); msg('Loaded "' + s.name + '".'); });
      const del = document.createElement("button"); del.className = "btn ghost sm"; del.type = "button"; del.textContent = "Delete";
      del.addEventListener("click", () => { const x = loadSaved(); x.splice(i, 1); storeSaved(x); renderSaved(); msg('Deleted "' + s.name + '".'); });
      b.append(ld, del); li.append(t, b); ul.appendChild(li);
    });
  }
  $("saveBtn").addEventListener("click", () => {
    const st = getState(), name = ($("setupName").value.trim() || describe(st)).slice(0, 80);
    const a = loadSaved().filter((s) => s.name !== name); a.unshift({ name, state: st, saved: new Date().toISOString() });
    if (storeSaved(a.slice(0, 50))) { renderSaved(); $("setupName").value = ""; msg('Saved "' + name + '" in this browser.'); }
  });
  $("shareBtn").addEventListener("click", () => {
    updateHash(); const url = location.href;
    const done = () => msg("Share link copied. Opening it restores this exact setup.");
    const fallback = () => { window.prompt("Copy this link:", url); };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(url).then(done, () => { fallback(); });
    else fallback();
  });
  function issueUrl() {
    const st = getState(), d = describe(st);
    const p = new URLSearchParams({ template: "result.yml", labels: "result", title: "[result] " + d, setup: JSON.stringify(st, null, 2) });
    return "https://github.com/" + REPO + "/issues/new?" + p.toString();
  }
  $("submitBtn").addEventListener("click", () => { window.open(issueUrl(), "_blank", "noopener"); });

  /* ---------- community results ---------- */
  const esc = (v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  function renderCommunity(rows) {
    const el = $("communityBody");
    if (!Array.isArray(rows) || rows.length === 0) {
      el.innerHTML = '<div class="empty">No submissions yet. Ran a model on your Mac? Use <b>Submit your real result</b> above.</div>'; return;
    }
    const safeUrl = (u) => (/^https:\/\/github\.com\//.test(u || "") ? u : null);
    el.innerHTML = '<div class="tbl"><table><thead><tr><th>Mac</th><th>Model</th><th>Quant / runtime</th><th>Context</th><th>Measured tok/s</th><th>Peak memory</th><th>Notes</th></tr></thead><tbody>' +
      rows.map((r) => "<tr><td>" + esc(r.chip) + (r.ram_gb ? " · " + esc(r.ram_gb) + " GB" : "") + "</td><td>" + esc(r.model) + "</td><td>" + esc(r.quant) + (r.runtime ? " · " + esc(r.runtime) : "") +
        "</td><td>" + esc(r.context) + "</td><td>" + esc(r.tok_s) + "</td><td>" + (r.peak_memory_gb != null ? esc(r.peak_memory_gb) + " GB" : "") + "</td><td>" + esc(r.notes) +
        (safeUrl(r.source) ? ' <a href="' + esc(r.source) + '" target="_blank" rel="noopener">source</a>' : "") + (r.date ? " · " + esc(r.date) : "") + "</td></tr>").join("") + "</tbody></table></div>";
  }
  function loadCommunity() {
    if (!window.fetch) return renderCommunity([]);
    fetch("community.json", { cache: "no-cache" }).then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then(renderCommunity, () => { $("communityBody").textContent = "Couldn't load community.json right now."; });
  }

  window.addEventListener("hashchange", () => { if (setState(hashToState(location.hash))) calc(); });
  window.MacFitUI = { getState, setState, stateToHash, hashToState, issueUrl, describe };

  syncBandwidth();
  const fromHash = hashToState(location.hash);
  if (Object.keys(fromHash).length) setState(fromHash);
  calc(); renderSaved(); loadCommunity();
})();
