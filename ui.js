(function () {
  "use strict";
  const M = window.MacFit, $ = (id) => document.getElementById(id);
  const fmtGB = (b) => (b / M.GIB).toFixed(b / M.GIB < 10 ? 2 : 1) + " GB";
  const CTX = [2048, 4096, 8192, 16384, 32768, 65536, 131072, 262144, 524288, 1048576];
  const opt = (sel, v, t) => { const o = document.createElement("option"); o.value = v; o.textContent = t; sel.appendChild(o); };

  M.CHIPS.forEach((c) => opt($("chip"), c.id, c.name));
  M.RAM_SIZES.forEach((r) => opt($("ram"), r, r + " GB")); opt($("ram"), "custom", "Other…");
  M.MODELS.forEach((m) => opt($("model"), m.id, m.name));
  opt($("model"), "hub", "Any Hugging Face model…");
  const H = window.MacFitHub, AUTH = window.MacFitAuth;
  const esc = (v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  let hubModel = null; // last model loaded from the Hub
  let lastCalc = null;  // snapshot of the latest estimate, read by the Wrapped card
  const BUILTINS = {}; M.MODELS.filter((m) => m.src).forEach((m) => (BUILTINS[m.src.replace("https://huggingface.co/", "").toLowerCase()] = m));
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

  function calc() { calcInner(); if (typeof updateHash === "function") updateHash(); document.dispatchEvent(new CustomEvent("macfit:calc")); }
  function calcInner() {
    $("ramCustom").classList.toggle("hidden", $("ram").value !== "custom");
    $("bpwCustom").classList.toggle("hidden", $("quant").value !== "custom");
    const isHub = $("model").value === "hub";
    const m = isHub ? { hub: true } : M.MODELS.find((x) => x.id === $("model").value);
    $("hubBox").classList.toggle("hidden", !isHub);
    const hubNeedsManual = isHub && hubModel && (!hubModel.attn || !hubModel.total);
    $("customModel").classList.toggle("hidden", !(m.custom || hubNeedsManual));
    const q = M.QUANTS.find((x) => x.id === $("quant").value);
    const bpw = q.bpw == null ? +$("bpwCustom").value : q.bpw;
    let total, active, attn, note, kvNote;
    if (isHub) {
      if (hubModel) {
        total = hubModel.total || +$("cTotal").value * 1e9; active = (+$("cActive").value * 1e9) || hubModel.active || total;
        attn = hubModel.attn || [{ layers: +$("cLayers").value || 0, kvHeads: +$("cKv").value || 0, headDim: +$("cHd").value || 0, kvFactor: 2, window: null }];
        note = '<a href="https://huggingface.co/' + esc(hubModel.id) + '" target="_blank" rel="noopener">' + esc(hubModel.id) + "</a>: " + (total / 1e9).toFixed(2) + "B params" +
          (active && active < total ? ", ~" + (active / 1e9).toFixed(1) + "B active" : "") + ". " + esc(hubModel.notes.join(" "));
        kvNote = hubModel.attn ? "KV cache from config.json: " + hubModel.attn.map((g) => g.layers + " × (" + g.kvHeads + " KV heads × " + g.headDim + (g.kvFactor === 1 ? ", K=V" : "") + (g.window ? ", window " + g.window : "") + ")").join(" + ") + "." : "KV cache from the fields you entered.";
      } else { total = 0; note = "Enter a model id and press Load from Hub."; kvNote = ""; }
    } else if (m.custom) {
      total = +$("cTotal").value * 1e9; active = (+$("cActive").value || +$("cTotal").value) * 1e9;
      attn = [{ layers: +$("cLayers").value || 0, kvHeads: +$("cKv").value || 0, headDim: +$("cHd").value || 0, kvFactor: 2, window: null }];
      note = "Enter values from the model's config.json / card."; kvNote = "Custom: KV = layers × KV heads × head dim × 2 (K and V) × context × bytes.";
    } else {
      total = m.total; active = m.active; attn = m.attn;
      note = m.paramNote + ' <a href="' + m.src + '" target="_blank" rel="noopener">Model card</a>'; kvNote = "KV cache: " + m.kvNote;
    }
    $("modelNote").innerHTML = note; $("kvNote").textContent = kvNote;
    const ctx = +$("ctx").value;
    const maxCtx = isHub ? hubModel && hubModel.maxCtx : m.maxCtx;
    if (maxCtx && ctx > maxCtx) kvNote += " Selected context exceeds this model's max (" + maxCtx.toLocaleString() + ").";
    $("kvNote").textContent = kvNote;

    const ram = ramGB(), bw = +$("bw").value, pct = +$("pct").value;
    const ready = total > 0 && bpw > 0 && ram > 0 && pct > 0;
    const v = $("verdict");
    if (!ready) {
      v.className = "verdict unknown"; v.innerHTML = "<b>Fill in the fields</b>Pick a Mac and a model to get an estimate.";
      ["kW", "kKv", "kU", "kH", "kT"].forEach((k) => ($(k).textContent = "–")); $("bar").innerHTML = ""; $("bestBody").textContent = "–"; $("cmdBody").innerHTML = ""; lastCalc = null; return;
    }
    const r = M.estimate({ ramGB: ram, bwGBs: bw, usablePct: pct, total, active, bpw, attn, ctx, kvBytesPerElem: +$("kvq").value, overheadGB: +$("ovh").value || 0 });
    const cm = isHub ? null : m;
    lastCalc = { chip: chip(), ramGB: ram, bw, pct, ctx, kvq: +$("kvq").value, ovh: +$("ovh").value || 0, total, active, attn, bpw, est: r,
      quantName: q.bpw == null ? bpw + " bpw" : q.name,
      modelName: isHub ? (hubModel && hubModel.id) : cm && cm.custom ? "Custom model" : cm && cm.name, modelId: isHub ? hubModel && hubModel.id : cm && cm.src ? cm.src.replace("https://huggingface.co/", "") : null };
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
    bestFit({ ramGB: ram, bwGBs: bw, usablePct: pct, total, active, attn, ctx, kvBytesPerElem: +$("kvq").value, overheadGB: +$("ovh").value || 0 }, r.kv, r.usable, isHub ? hubModel : m);
  }

  /* ---------- best fit + run commands ---------- */
  const BEST_QUANTS = ["bf16", "mlx8", "mlx6", "mlx4", "mlx3"].map((id) => M.QUANTS.find((q) => q.id === id));
  const bitsOf = (q) => ({ mlx8: 8, mlx6: 6, mlx4: 4, mlx3: 3 })[q.id] || null;
  let lookupSeq = 0, lookupTimer = null; const lookupCache = {};
  function modelRepoId(m) {
    if (!m) return null;
    if (m.src) return m.src.replace("https://huggingface.co/", "");
    if (m.id && m.baseId && /^mlx-community\//i.test(m.id)) return m.baseId;
    return m.id && H.validId(m.id) ? m.id : null;
  }
  function bestFit(p, kvBytes, usable, m) {
    const b = H.bestQuant(M, p, BEST_QUANTS, M.TIGHT_FRACTION);
    const repo = modelRepoId(m);
    if (!b) {
      $("bestBody").innerHTML = "Nothing fits under the 90% line, even at MLX 3-bit, with this context. Try a shorter context or a smaller model.";
    } else {
      $("bestBody").innerHTML = "Highest precision that stays under 90% of usable memory: <b>" + esc(b.quant.name) + "</b> (needs " + fmtGB(b.est.need) + " of " + fmtGB(b.est.usable) +
        ", decode ceiling ≤ " + (b.est.tps ? Math.round(b.est.tps) + " tok/s" : "–") + ")." + (repo ? "" : " Pick a Hub model to get run commands.");
    }
    clearTimeout(lookupTimer);
    if (!repo) { $("cmdBody").innerHTML = ""; return; }
    const bits = b ? bitsOf(b.quant) : null, key = [repo, bits, Math.round(kvBytes / 1e6), Math.round(usable / 1e6)].join("|"), seq = ++lookupSeq;
    if (lookupCache[key]) { renderCmds(lookupCache[key], repo, bits); return; }
    $("cmdBody").innerHTML = '<p class="small">Looking up matching repos on the Hub…</p>';
    lookupTimer = setTimeout(async () => {
      const [mlx, gguf] = await Promise.all([
        bits ? H.findMlxRepo(fetch, repo, bits) : Promise.resolve(b && b.quant.id === "bf16" ? { bf16: true } : null),
        H.findGguf(fetch, repo, kvBytes, usable, M.TIGHT_FRACTION).catch((e) => ({ error: e.message })),
      ]);
      lookupCache[key] = { mlx, gguf };
      if (seq === lookupSeq) renderCmds(lookupCache[key], repo, bits);
    }, 350);
  }
  function cmdBlock(label, cmd) {
    return '<div class="lab">' + esc(label) + '</div><div class="cmd"><pre>' + esc(cmd) + '</pre><button class="btn ghost sm copy" type="button" data-cmd="' + esc(cmd) + '">Copy</button></div>';
  }
  function renderCmds(res, repo, bits) {
    let h = "";
    const mlx = res.mlx, gguf = res.gguf;
    if (mlx && mlx.exact) h += cmdBlock("MLX (mlx-lm) · " + mlx.exact, H.commands({ mlxRepo: mlx.exact })[0].cmd);
    else if (mlx && mlx.bf16) h += cmdBlock("MLX (mlx-lm), full precision from the original repo", H.commands({ mlxRepo: repo })[0].cmd);
    else if (mlx && mlx.error) h += '<p class="small err">' + esc(mlx.error) + "</p>";
    else if (bits) {
      h += '<p class="small">No <code>mlx-community/' + esc(repo.split("/").pop()) + "-" + bits + 'bit</code> repo found on the Hub.' +
        (mlx && mlx.others && mlx.others.length ? " Related mlx-community repos: " + mlx.others.map((x) => '<a href="https://huggingface.co/' + esc(x) + '" target="_blank" rel="noopener">' + esc(x) + "</a>").join(", ") + "." : " No related mlx-community repos found either.") +
        " You can convert it yourself:</p>" + cmdBlock("MLX conversion (mlx-lm)", "mlx_lm.convert --hf-path " + repo + " -q --q-bits " + bits);
    }
    if (gguf && gguf.repo && gguf.fit) {
      const c = H.commands({ ggufRepo: gguf.repo, ggufTag: gguf.fit.tag });
      h += '<p class="small" style="margin-top:12px">Largest GGUF in <a href="https://huggingface.co/' + esc(gguf.repo) + '" target="_blank" rel="noopener">' + esc(gguf.repo) + "</a> that fits: <b>" + esc(gguf.fit.tag) + "</b> (" + (gguf.fit.bytes / 1e9).toFixed(1) + " GB of files, from the repo's file sizes).</p>" + c.map((x) => cmdBlock(x.label, x.cmd)).join("");
    } else if (gguf && gguf.repo && gguf.quants) {
      h += '<p class="small" style="margin-top:12px">GGUF repo <a href="https://huggingface.co/' + esc(gguf.repo) + '" target="_blank" rel="noopener">' + esc(gguf.repo) + "</a> found, but none of its " + gguf.quants.length + " quants fit under the 90% line (smallest: " + (gguf.quants.length ? esc(gguf.quants[gguf.quants.length - 1].tag) + ", " + (gguf.quants[gguf.quants.length - 1].bytes / 1e9).toFixed(1) + " GB" : "–") + ").</p>";
    } else if (gguf && gguf.error) h += '<p class="small err">' + esc(gguf.error) + "</p>";
    else h += '<p class="small" style="margin-top:12px">No GGUF repo found on the Hub for this model, so no llama.cpp / Ollama command.</p>';
    h += '<p class="small">Commands use repos that exist on the Hub right now. Whether a runtime supports this architecture (e.g. multimodal models may need mlx-vlm) isn\'t checked here.</p>';
    $("cmdBody").innerHTML = h;
  }
  $("cmdBody").addEventListener("click", (e) => {
    const b = e.target.closest(".copy"); if (!b) return;
    const t = b.getAttribute("data-cmd");
    const ok = () => { b.textContent = "Copied"; setTimeout(() => (b.textContent = "Copy"), 1500); };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(t).then(ok, () => window.prompt("Copy:", t)); else window.prompt("Copy:", t);
  });

  /* ---------- any HF model ---------- */
  async function loadHub(id, quiet) {
    id = H.cleanId(id); $("hubId").value = id;
    $("hubMsg").textContent = "Loading " + id + " from the Hub…"; $("hubMsg").className = "hint";
    const r = await H.fetchModel(fetch, id, { builtins: BUILTINS });
    if (!r.ok) { hubModel = null; $("hubMsg").textContent = r.error; $("hubMsg").className = "hint err"; calc(); return; }
    hubModel = r;
    if (!r.attn || !r.total) {
      if (r.total) $("cTotal").value = (r.total / 1e9).toFixed(2);
      if (r.active && r.active !== r.total) $("cActive").value = (r.active / 1e9).toFixed(2);
    } else { $("cActive").value = ""; }
    if (r.quantBits && !quiet) { const qid = "mlx" + r.quantBits; if (M.QUANTS.some((q) => q.id === qid)) $("quant").value = qid; }
    $("hubMsg").textContent = "Loaded " + id + (r.gated ? " (gated)" : "") + "." + (r.quantBits ? " Repo is " + r.quantBits + "-bit quantized." : "");
    calc();
  }
  $("hubLoad").addEventListener("click", () => loadHub($("hubId").value));
  $("hubId").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); loadHub($("hubId").value); } });

  $("chip").addEventListener("change", onChip);
  $("ram").addEventListener("change", () => { syncBandwidth(); calc(); });
  $("ramCustom").addEventListener("input", () => { syncBandwidth(); calc(); });
  ["bw", "pct", "ovh", "bpwCustom", "cTotal", "cActive", "cLayers", "cKv", "cHd"].forEach((id) => $(id).addEventListener("input", calc));
  ["model", "quant", "ctx", "kvq"].forEach((id) => $(id).addEventListener("change", calc));
  /* ---------- state: URL hash, saved setups, sharing ---------- */
  const FIELDS = ["chip", "ram", "ramCustom", "bw", "pct", "model", "hubId", "quant", "bpwCustom", "ctx", "kvq", "ovh", "cTotal", "cActive", "cLayers", "cKv", "cHd"];
  const STORE_KEY = "macfit.setups.v1";
  const REPO = "andreolf/mac-fit-calculator";
  function getState() {
    const st = {};
    FIELDS.forEach((f) => { const v = $(f).value; if (v !== "" && !($(f).classList.contains("hidden") && $(f).tagName === "INPUT" && ["ramCustom", "bpwCustom"].includes(f))) st[f] = v; });
    const m = M.MODELS.find((x) => x.id === st.model);
    if (st.model !== "hub") delete st.hubId;
    if ((!m || !m.custom) && !(st.model === "hub" && $("customModel").offsetParent !== null)) ["cTotal", "cActive", "cLayers", "cKv", "cHd"].forEach((k) => delete st[k]);
    return st;
  }
  function setState(st) {
    if (!st || typeof st !== "object") return false;
    let ok = false;
    FIELDS.forEach((f) => {
      if (st[f] == null) return;
      const el = $(f), v = String(st[f]);
      if (el.tagName === "SELECT") { if ([...el.options].some((o) => o.value === v)) { el.value = v; ok = true; } }
      else if (f === "hubId") { if (H.validId(H.cleanId(v))) { el.value = H.cleanId(v); ok = true; } }
      else if (v === "" || isFinite(+v)) { el.value = v; ok = true; }
    });
    if (st.model === "hub" && st.hubId && (!hubModel || hubModel.id !== H.cleanId(st.hubId))) loadHub(st.hubId, true);
    if (st.bw == null) syncBandwidth(); else { const c = chip(); $("bwSrc").innerHTML = c.src ? 'Apple spec: <a href="' + c.src + '" target="_blank" rel="noopener">' + c.src.replace("https://", "") + "</a>" + (c.bwNote ? " · " + c.bwNote : "") : "No verified figure: enter your Mac's bandwidth from Apple's spec page."; }
    return ok;
  }
  const stateToHash = (st) => "#" + new URLSearchParams(st).toString();
  function hashToState(h) { const st = {}; new URLSearchParams((h || "").replace(/^#/, "")).forEach((v, k) => { if (FIELDS.includes(k)) st[k] = v; }); return st; }
  function updateHash() { if (window.MacFitWrappedOwnsHash) return; const h = stateToHash(getState()); if (location.hash !== h) history.replaceState(null, "", h); } // a shared Wrapped link keeps its own hash
  function msg(t) { $("actionMsg").textContent = t; }

  function loadSaved() { try { const a = JSON.parse(localStorage.getItem(STORE_KEY) || "[]"); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  function storeSaved(a) { try { localStorage.setItem(STORE_KEY, JSON.stringify(a)); return true; } catch (e) { msg("Couldn't save: this browser blocks local storage."); return false; } }
  function describe(st) {
    const c = M.CHIPS.find((x) => x.id === st.chip), m = M.MODELS.find((x) => x.id === st.model), q = M.QUANTS.find((x) => x.id === st.quant);
    const ram = st.ram === "custom" ? st.ramCustom : st.ram;
    return (st.model === "hub" && st.hubId ? st.hubId : m ? m.name.replace(/ \(.*\)$/, "") : "Model") + " · " + (q ? (q.bpw == null ? (st.bpwCustom || "?") + " bpw" : q.name.replace(/ \(.*\)$/, "")) : "") + " · " + (c && c.id !== "custom" ? c.name : "Mac") + " " + (ram || "?") + " GB";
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
    const extra = { runtime: $("sRuntime").value.trim(), tok_s: $("sTok").value, peak_memory: $("sPeak").value, notes: $("sNotes").value.trim() };
    Object.keys(extra).forEach((k) => { if (extra[k]) p.set(k, extra[k]); });
    return "https://github.com/" + REPO + "/issues/new?" + p.toString();
  }
  $("submitBtn").addEventListener("click", () => {
    const open = $("submitPanel").classList.toggle("hidden") === false;
    $("submitBtn").setAttribute("aria-expanded", String(open)); refreshAuthUI();
  });
  $("ghBtn").addEventListener("click", () => { window.open(issueUrl(), "_blank", "noopener"); });
  function currentEntry(session) {
    const st = getState(), c = chip(), q = M.QUANTS.find((x) => x.id === st.quant), isHub = st.model === "hub";
    const m = isHub ? null : M.MODELS.find((x) => x.id === st.model);
    const ranEl = document.querySelector('input[name="sRan"]:checked');
    return H.buildEntry({
      id: (crypto.randomUUID ? crypto.randomUUID() : String(Date.now())).slice(0, 8), now: new Date().toISOString(), hfUser: session && session.user && session.user.username,
      setup: st, chipName: c ? c.name : null, ramGB: ramGB(), modelId: isHub ? st.hubId : m && m.src ? m.src.replace("https://huggingface.co/", "") : null,
      modelName: isHub ? st.hubId : m ? m.name : null, quantName: q ? q.name : null, bpw: q && q.bpw != null ? q.bpw : +$("bpwCustom").value,
      runtime: $("sRuntime").value, tokS: $("sTok").value, peakGB: $("sPeak").value, ran: ranEl ? ranEl.value === "yes" : null, notes: $("sNotes").value, measuredMyself: $("sMine").checked,
    });
  }
  $("prBtn").addEventListener("click", async () => {
    const session = AUTH.getSession(), out = $("submitMsg");
    if (!session) { out.textContent = "Sign in with Hugging Face first, or use the GitHub issue button."; out.className = "hint err"; return; }
    let entry; try { entry = currentEntry(session); } catch (e) { out.textContent = e.message; out.className = "hint err"; return; }
    $("prBtn").disabled = true; out.className = "hint"; out.textContent = "Opening a pull request on andreolf/mac-fit-results…";
    try {
      const r = await H.openResultPr(fetch, entry, session.accessToken);
      out.innerHTML = 'Pull request opened: <a href="' + esc(r.url) + '" target="_blank" rel="noopener">' + esc(r.url) + "</a>. It appears in the leaderboard once merged.";
    } catch (e) { out.textContent = e.message; out.className = "hint err"; }
    finally { $("prBtn").disabled = false; }
  });

  /* ---------- auth UI ---------- */
  function refreshAuthUI() {
    const s = AUTH.getSession(), avail = AUTH.available();
    $("signinBtn").classList.toggle("hidden", !!s);
    $("userBox").classList.toggle("hidden", !s);
    if (s) {
      $("userPic").src = s.user.picture || ""; $("userPic").classList.toggle("hidden", !s.user.picture);
      $("userName").textContent = s.user.name || s.user.username; $("userName").href = s.user.profile || "https://huggingface.co/" + encodeURIComponent(s.user.username);
      $("userName").title = "@" + s.user.username;
    }
    $("signinBtn").disabled = !avail; $("signinBtn").title = avail ? "" : "Sign-in works on the live Hugging Face Space";
    document.dispatchEvent(new CustomEvent("macfit:auth"));
    $("prBtn").disabled = !s; $("prBtn").textContent = s ? "Open pull request on Hugging Face as @" + s.user.username : "Sign in to open a pull request on Hugging Face";
  }
  $("signinBtn").addEventListener("click", async () => {
    try { const how = await AUTH.signIn(location.hash); if (how === "newtab") $("authMsg").textContent = "Sign-in opened in a new tab (Hugging Face recommends this inside the Space frame). Continue there."; }
    catch (e) { $("authMsg").textContent = e.message; }
  });
  $("signoutBtn").addEventListener("click", () => { AUTH.signOut(); refreshAuthUI(); $("authMsg").textContent = "Signed out. Your access token was removed from this browser."; });
  async function initAuth() {
    try {
      const r = await AUTH.handleRedirect();
      if (r) {
        if (r.appState && r.appState.startsWith("#")) { history.replaceState(null, "", location.pathname + r.appState); if (setState(hashToState(r.appState))) calc(); }
        $("authMsg").textContent = "Signed in as @" + r.session.user.username + ".";
      } else if (new URLSearchParams(location.search).get("signin") === "1" && !AUTH.getSession() && AUTH.available() && !AUTH.inIframe()) {
        location.href = await AUTH.loginUrl(location.hash); return;
      }
    } catch (e) { $("authMsg").textContent = "Sign-in failed: " + e.message; }
    if (new URLSearchParams(location.search).has("signin")) history.replaceState(null, "", location.pathname + location.hash);
    refreshAuthUI();
  }

  /* ---------- speed leaderboard ---------- */
  let lbRows = [], lbSort = { key: "tok_s", dir: -1 };
  const LB_COLS = [["mac", "Mac"], ["model", "Model"], ["quant", "Quant / runtime"], ["context", "Context"], ["tok_s", "Measured tok/s"], ["peak_memory_gb", "Peak GB"], ["ran", "Ran"], ["user", "By"], ["date", "Date"]];
  function renderLeaderboard() {
    const el = $("communityBody");
    if (!lbRows.length) { el.innerHTML = '<div class="empty">No submissions yet. Ran a model on your Mac? Use <b>Submit your real result</b> above.</div>'; return; }
    const f = $("lbFilter").value.trim().toLowerCase(), chipF = $("lbChip").value;
    let rows = lbRows.filter((r) => (!chipF || r.mac === chipF) && (!f || [r.mac, r.model, r.quant, r.runtime, r.user, r.notes].join(" ").toLowerCase().includes(f)));
    const k = lbSort.key, d = lbSort.dir;
    rows = rows.slice().sort((a, b) => { const x = a[k], y = b[k]; if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1; return (typeof x === "number" ? x - y : String(x).localeCompare(String(y))) * d; });
    const safeLink = (u) => (/^https:\/\/(github\.com|huggingface\.co)\//.test(u || "") ? u : null);
    el.innerHTML = '<div class="tbl"><table><thead><tr>' + LB_COLS.map(([key, lab]) => '<th class="sort" data-k="' + key + '" aria-sort="' + (k === key ? (d > 0 ? "ascending" : "descending") : "none") + '">' + lab + (k === key ? (d > 0 ? " ▲" : " ▼") : "") + "</th>").join("") + "</tr></thead><tbody>" +
      (rows.length ? rows.map((r) => "<tr><td>" + esc(r.mac) + (r.ram_gb ? " · " + esc(r.ram_gb) + " GB" : "") + "</td><td>" + esc(r.model) + "</td><td>" + esc(r.quant) + (r.runtime ? " · " + esc(r.runtime) : "") + "</td><td>" + esc(r.context) +
        "</td><td><b>" + (r.tok_s != null ? esc(r.tok_s) : "–") + "</b></td><td>" + (r.peak_memory_gb != null ? esc(r.peak_memory_gb) : "–") + "</td><td>" + (r.ran == null ? "–" : r.ran ? "yes" : "no") + "</td><td>" + esc(r.user || (r.source === "github" ? "GitHub" : "")) +
        (safeLink(r.link) ? ' <a href="' + esc(r.link) + '" target="_blank" rel="noopener">source</a>' : "") + "</td><td>" + esc(r.date) + "</td></tr>").join("") : '<tr><td colspan="9">No results match the filter.</td></tr>') + "</tbody></table></div>";
  }
  $("communityBody").addEventListener("click", (e) => { const th = e.target.closest("th.sort"); if (!th) return; const key = th.getAttribute("data-k"); lbSort = { key, dir: lbSort.key === key ? -lbSort.dir : key === "tok_s" ? -1 : 1 }; renderLeaderboard(); });
  $("lbFilter").addEventListener("input", renderLeaderboard); $("lbChip").addEventListener("change", renderLeaderboard);
  async function loadCommunity() {
    const r = await H.loadLeaderboard(fetch);
    lbRows = r.rows;
    const chips = [...new Set(lbRows.map((x) => x.mac).filter(Boolean))].sort();
    chips.forEach((c) => opt($("lbChip"), c, c));
    renderLeaderboard(); document.dispatchEvent(new CustomEvent("macfit:lb"));
    if (r.errors.length && !lbRows.length) $("communityBody").insertAdjacentHTML("beforeend", '<p class="small">Some sources couldn\'t be loaded right now: ' + esc(r.errors.join(", ")) + ".</p>");
  }

  window.addEventListener("hashchange", () => { if (setState(hashToState(location.hash))) calc(); });
  window.MacFitUI = { getState, setState, stateToHash, hashToState, issueUrl, describe, currentEntry, refreshAuthUI, get hubModel() { return hubModel; }, get lastCalc() { return lastCalc; }, get lbRows() { return lbRows; }, session: () => AUTH.getSession() };

  syncBandwidth();
  window.MacFitSharedCard = /(^#|&)card=1(&|$)/.test(location.hash);
  const fromHash = hashToState(location.hash);
  if (Object.keys(fromHash).length) setState(fromHash);
  calc(); renderSaved(); loadCommunity(); initAuth();
})();
