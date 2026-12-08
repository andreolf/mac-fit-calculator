/* Hugging Face Hub helpers: model autofill, best-fit search, run commands, result PR payload.
 * Pure functions are exported for Node tests; network calls take a `fetchFn` so they can be mocked.
 * Hub API used (public, CORS-enabled):
 *   GET https://huggingface.co/api/models/{id}                    (safetensors.total, gated, cardData.base_model)
 *   GET https://huggingface.co/{id}/resolve/main/config.json      (architecture)
 *   GET https://huggingface.co/api/models?author=mlx-community&search=…   (MLX repo lookup)
 *   GET https://huggingface.co/api/models?search=…&filter=gguf             (GGUF repo lookup)
 *   GET https://huggingface.co/api/models/{id}?blobs=true           (GGUF file sizes)
 *   POST https://huggingface.co/api/datasets/{id}/commit/main?create_pr=1  (NDJSON commit, opens a PR;
 *        same request huggingface.js `commit({ isPullRequest: true })` sends)
 */
(function (root) {
  "use strict";
  const HUB = "https://huggingface.co";
  const DATASET = "andreolf/mac-fit-results";

  const cleanId = (s) => String(s || "").trim().replace(/^https?:\/\/huggingface\.co\//, "").replace(/\/(tree|blob|resolve)\/.*$/, "").replace(/\/+$/, "");
  const validId = (s) => /^[A-Za-z0-9][\w.-]*\/[\w.-]+$/.test(s);

  /* Turn a transformers config.json into the calculator's attention groups.
   * Returns { layers, attn:[{layers,kvHeads,headDim,kvFactor,window}], experts, expertsPerTok, notes:[] } */
  function parseConfig(cfg) {
    const t = (cfg && (cfg.text_config || cfg.language_config || cfg.llm_config)) || cfg || {};
    const notes = [];
    const n = t.num_hidden_layers || t.n_layer || t.num_layers;
    const heads = t.num_attention_heads || t.n_head;
    const kv = t.num_key_value_heads || t.num_kv_heads || t.multi_query_group_num || heads;
    const hd = t.head_dim || (t.hidden_size && heads ? t.hidden_size / heads : undefined);
    const gKv = t.num_global_key_value_heads || kv, gHd = t.global_head_dim || hd;
    const kEqV = t.attention_k_eq_v === true;
    const win = t.sliding_window || null;
    const experts = t.num_experts || t.num_local_experts || t.n_routed_experts || null;
    const perTok = t.num_experts_per_tok || t.top_k_experts || t.moe_topk || null;
    if (!n || !kv || !hd) return { ok: false, notes: ["config.json lacks layer / KV-head / head-dim fields this tool understands."] };
    let attn = [];
    if (Array.isArray(t.layer_types) && t.layer_types.length) {
      const c = (k) => t.layer_types.filter((x) => x === k).length;
      const full = c("full_attention") + c("attention") + c("global_attention");
      const slide = c("sliding_attention") + c("local_attention") + c("sliding_window_attention");
      const other = t.layer_types.length - full - slide;
      if (full) attn.push({ layers: full, kvHeads: gKv, headDim: gHd, kvFactor: kEqV ? 1 : 2, window: null });
      if (slide) attn.push({ layers: slide, kvHeads: kv, headDim: hd, kvFactor: 2, window: win });
      if (other) notes.push(other + " linear / recurrent layers keep a fixed-size state and aren't counted.");
      if (slide && !win) notes.push("Sliding layers without a window size were counted as full context.");
    } else if (t.sliding_window_pattern && win) {
      const p = t.sliding_window_pattern, global = Math.floor(n / p), local = n - global;
      attn = [{ layers: global, kvHeads: kv, headDim: hd, kvFactor: 2, window: null }, { layers: local, kvHeads: kv, headDim: hd, kvFactor: 2, window: win }];
    } else {
      attn = [{ layers: n, kvHeads: kv, headDim: hd, kvFactor: 2, window: t.use_sliding_window === true && win ? win : null }];
      if (win && t.use_sliding_window !== true && t.use_sliding_window !== false) notes.push("config sets sliding_window but not which layers use it; counted as full context (upper bound).");
    }
    if (kEqV) notes.push("Global layers share keys and values (attention_k_eq_v).");
    return { ok: true, layers: n, kvHeads: kv, headDim: hd, attn, experts, expertsPerTok: perTok, window: win, notes };
  }

  /* Active params for MoE from config, only when the expert FFN size is stated. Returns null if unknown. */
  function moeActiveFromConfig(cfg, total) {
    const t = (cfg && (cfg.text_config || cfg.language_config)) || cfg || {};
    const E = t.num_experts || t.num_local_experts || t.n_routed_experts, k = t.num_experts_per_tok || t.top_k_experts;
    const ff = t.moe_intermediate_size || t.expert_intermediate_size, h = t.hidden_size, L = t.num_hidden_layers;
    if (!E || !k || !ff || !h || !L || !total) return null;
    const moeLayers = Array.isArray(t.mlp_only_layers) ? L - t.mlp_only_layers.length : L - (t.first_k_dense_replace || 0);
    const inactive = moeLayers * (E - k) * 3 * h * ff; // gate, up, down projections per expert
    const a = total - inactive;
    return a > 0 && a < total ? a : null;
  }
  const activeFromName = (id) => { const m = /(?:^|[-_])A(\d+(?:\.\d+)?)B(?:$|[-_])/i.exec(id.split("/").pop()); return m ? +m[1] * 1e9 : null; };

  async function getJSON(fetchFn, url, token) {
    const res = await fetchFn(url, token ? { headers: { Authorization: "Bearer " + token } } : undefined);
    if (!res.ok) { const e = new Error("HTTP " + res.status); e.status = res.status; throw e; }
    return res.json();
  }

  /* Fetch model info + config and build a calculator model. `builtins` maps lowercase repo ids to curated models. */
  async function fetchModel(fetchFn, rawId, opts) {
    opts = opts || {};
    let id = cleanId(rawId);
    if (!validId(id)) return { ok: false, error: "Enter a repo id like google/gemma-4-31B-it." };
    // Existence check through the search API first, so a missing/private repo doesn't trigger a 401 request.
    try {
      const [owner, name] = id.split("/");
      const hits = await getJSON(fetchFn, HUB + "/api/models?author=" + encodeURIComponent(owner) + "&search=" + encodeURIComponent(name) + "&limit=100");
      const hit = (hits || []).find((m) => String(m.id || m.modelId).toLowerCase() === id.toLowerCase());
      if (!hit) return { ok: false, error: "Model " + id + " wasn't found on the Hub (or it's private). Check the id; private repos aren't supported." };
      if (hit.id && hit.id !== id) id = hit.id; // canonical casing
    } catch (e) { return { ok: false, error: "Couldn't reach the Hub API (" + e.message + ")." }; }
    let info;
    try { info = await getJSON(fetchFn, HUB + "/api/models/" + id, opts.token); }
    catch (e) {
      if (e.status === 401 || e.status === 404) return { ok: false, error: "Model not found on the Hub, or it's private" + ". Check the id (private repos aren't supported)." };
      return { ok: false, error: "Couldn't reach the Hub API (" + e.message + ")." };
    }
    const base = info.cardData && info.cardData.base_model;
    const baseId = Array.isArray(base) ? base[0] : base;
    const builtin = (opts.builtins || {})[id.toLowerCase()] || (baseId && (opts.builtins || {})[String(baseId).toLowerCase()]);
    let cfg = null, cfgErr = null;
    const files = (info.siblings || []).map((x) => x.rfilename);
    if (info.gated && !opts.token) cfgErr = "gated";
    else if (files.length && !files.includes("config.json")) cfgErr = "missing";
    else try { cfg = await getJSON(fetchFn, HUB + "/" + id + "/resolve/main/config.json", opts.token); }
    catch (e) { cfgErr = e.status === 401 || e.status === 403 ? "gated" : e.status === 404 ? "missing" : "network"; }
    const q = cfg && (cfg.quantization || cfg.quantization_config);
    const quantBits = q && typeof q.bits === "number" ? q.bits : null;
    const st = info.safetensors || {};
    const packed = st.parameters && (st.parameters.U32 || st.parameters.I32 || st.parameters.U8) && quantBits;
    let total = st.total || null, totalSrc = "safetensors.total";
    if (packed && baseId) {
      try { const bi = await getJSON(fetchFn, HUB + "/api/models/" + baseId, opts.token); if (bi.safetensors && bi.safetensors.total) { total = bi.safetensors.total; totalSrc = "base model " + baseId; } }
      catch (e) { /* keep packed count, flagged below */ }
    }
    const out = { ok: true, id, baseId: baseId || null, gated: info.gated || false, quantBits, library: info.library_name || null, notes: [] };
    if (builtin) {
      Object.assign(out, { name: id, total: builtin.total, active: builtin.active, attn: builtin.attn, builtinId: builtin.id, maxCtx: builtin.maxCtx,
        source: "curated", notes: ["Matches the curated entry for " + builtin.name + " (numbers from its model card)."] });
      return out;
    }
    if (packed && totalSrc === "safetensors.total") out.notes.push("Weights are quantized/packed and no base model was found, so the parameter count may be too low.");
    if (!total) out.notes.push("The Hub API has no safetensors parameter count for this repo; enter it manually.");
    out.total = total; out.totalSrc = totalSrc;
    if (!cfg) {
      out.attn = null;
      out.notes.push(cfgErr === "gated" ? "This repo is gated: accept its terms on huggingface.co to read config.json. Layers / KV heads must be entered manually." :
        cfgErr === "missing" ? "No config.json in this repo (e.g. GGUF-only); enter layers / KV heads manually." : "Couldn't load config.json; enter layers / KV heads manually.");
      out.active = activeFromName(id) || total; if (activeFromName(id)) out.notes.push("Active params taken from the 'A…B' in the repo name.");
      return out;
    }
    const p = parseConfig(cfg);
    out.notes.push(...(p.notes || []));
    out.attn = p.ok ? p.attn : null;
    out.layers = p.layers; out.kvHeads = p.kvHeads; out.headDim = p.headDim; out.experts = p.experts; out.expertsPerTok = p.expertsPerTok; out.window = p.window;
    const t = cfg.text_config || cfg; out.maxCtx = t.max_position_embeddings || null;
    if (p.experts) {
      const fromCfg = moeActiveFromConfig(cfg, total), fromName = activeFromName(id) || (baseId && activeFromName(String(baseId)));
      out.active = fromName || fromCfg || total;
      out.notes.push(fromName ? "MoE: active params from the 'A…B' in the name." : fromCfg ? "MoE: active params estimated from config (experts × expert size)." : "MoE, but active params couldn't be derived; using total (slower, conservative). Edit if you know it.");
    } else out.active = total;
    return out;
  }

  /* Highest-precision quant whose total need is ≤ fraction × usable. quants sorted by bpw descending. */
  function bestQuant(M, p, quants, fraction) {
    const list = quants.filter((q) => q.bpw).slice().sort((a, b) => b.bpw - a.bpw);
    for (const q of list) {
      const r = M.estimate(Object.assign({}, p, { bpw: q.bpw }));
      if (r.need <= r.usable * fraction) return { quant: q, est: r };
    }
    return null;
  }

  const baseName = (id) => String(id).split("/").pop();
  async function findMlxRepo(fetchFn, id, bits) {
    if (/^mlx-community\//i.test(id)) return { exact: id, others: [] };
    const name = baseName(id);
    let list;
    try { list = await getJSON(fetchFn, HUB + "/api/models?author=mlx-community&search=" + encodeURIComponent(name) + "&limit=50"); }
    catch (e) { return { error: "MLX repo search failed (" + e.message + ")." }; }
    const ids = list.map((m) => m.id || m.modelId).filter(Boolean);
    const want = ("mlx-community/" + name + "-" + bits + "bit").toLowerCase();
    const exact = ids.find((x) => x.toLowerCase() === want) || null;
    const others = ids.filter((x) => x !== exact && x.toLowerCase().startsWith(("mlx-community/" + name).toLowerCase())).slice(0, 6);
    return { exact, others };
  }

  const GGUF_TAG = /(?:^|[-._/])((?:UD-)?(?:IQ\d_[A-Z]+|Q\d_K(?:_[A-Z]+)?|Q\d_\d|BF16|F16|F32|MXFP4(?:_MOE)?))(?:[-._]|$)/i;
  function ggufQuants(siblings) {
    const groups = {};
    for (const s of siblings || []) {
      const f = s.rfilename || "";
      if (!/\.gguf$/i.test(f) || /(^|\/)mmproj/i.test(f) || /(^|\/)mtp[-/]/i.test(f) || /^MTP\//.test(f)) continue;
      const m = GGUF_TAG.exec(f.split("/").pop()); if (!m || !s.size) continue;
      const tag = m[1].toUpperCase();
      groups[tag] = (groups[tag] || 0) + s.size;
    }
    return Object.entries(groups).map(([tag, bytes]) => ({ tag, bytes })).sort((a, b) => b.bytes - a.bytes);
  }
  async function findGguf(fetchFn, id, kvBytes, usable, fraction) {
    const name = baseName(id);
    let list;
    try { list = await getJSON(fetchFn, HUB + "/api/models?search=" + encodeURIComponent(name) + "&filter=gguf&sort=downloads&limit=10"); }
    catch (e) { return { error: "GGUF search failed (" + e.message + ")." }; }
    const repo = (list.map((m) => m.id || m.modelId) || []).find((x) => x && baseName(x).toLowerCase().startsWith(name.toLowerCase()) && /gguf/i.test(x));
    if (!repo) return { repo: null };
    let info;
    try { info = await getJSON(fetchFn, HUB + "/api/models/" + repo + "?blobs=true"); } catch (e) { return { repo, error: "Couldn't list files (" + e.message + ")." }; }
    const qs = ggufQuants(info.siblings);
    const fit = qs.find((q) => q.bytes + kvBytes <= usable * fraction) || null;
    return { repo, quants: qs, fit };
  }

  function commands(o) {
    const out = [];
    if (o.mlxRepo) out.push({ label: "MLX (mlx-lm)", cmd: "mlx_lm.generate --model " + o.mlxRepo + ' --prompt "Hello" --max-tokens 256' });
    if (o.ggufRepo && o.ggufTag) {
      out.push({ label: "llama.cpp", cmd: "llama-cli -hf " + o.ggufRepo + ":" + o.ggufTag });
      out.push({ label: "Ollama", cmd: "ollama run hf.co/" + o.ggufRepo + ":" + o.ggufTag });
    }
    return out;
  }

  /* ---------- result PR ---------- */
  function utf8ToBase64(str) {
    if (typeof Buffer !== "undefined" && typeof window === "undefined") return Buffer.from(str, "utf8").toString("base64");
    const bytes = new TextEncoder().encode(str); let bin = "";
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }
  const num = (v) => (v === "" || v == null || !isFinite(+v) ? null : +v);
  function buildEntry(f) {
    if (!f.hfUser) throw new Error("Sign in first.");
    if (!f.measuredMyself) throw new Error('Tick "I measured this myself".');
    if (!String(f.runtime || "").trim()) throw new Error("Runtime is required.");
    if (f.ran !== true && f.ran !== false) throw new Error("Say whether it ran.");
    return {
      id: f.id, submitted_at: f.now, hf_user: f.hfUser,
      chip: f.setup.chip || null, chip_name: f.chipName || null, ram_gb: num(f.ramGB), bandwidth_gbs: num(f.setup.bw),
      model_id: f.modelId || null, model_name: f.modelName || null, quant: f.quantName || null, bpw: num(f.bpw), context: num(f.setup.ctx),
      runtime: String(f.runtime).trim().slice(0, 120), tok_s: num(f.tokS), peak_memory_gb: num(f.peakGB), ran: f.ran,
      notes: String(f.notes || "").slice(0, 2000), measured_myself: true, setup: f.setup,
    };
  }
  function buildPrRequest(entry, token) {
    const safeUser = String(entry.hf_user).replace(/[^\w.-]/g, "_");
    const path = "submissions/" + entry.submitted_at.slice(0, 10) + "-" + safeUser + "-" + entry.id + ".jsonl";
    const summary = "Result: " + (entry.model_id || entry.model_name) + " · " + entry.quant + " · " + entry.chip_name + " " + entry.ram_gb + " GB";
    const description = "Self-reported result submitted by @" + entry.hf_user + " from the Mac fit calculator (https://huggingface.co/spaces/andreolf/mac-fit-calculator).\n\n" +
      "- Runtime: " + entry.runtime + "\n- Measured tok/s: " + (entry.tok_s ?? "not measured") + "\n- Peak memory: " + (entry.peak_memory_gb != null ? entry.peak_memory_gb + " GB" : "not measured") +
      "\n- Ran: " + (entry.ran ? "yes" : "no") + "\n- Submitter confirmed: I measured this myself.";
    const body = [
      { key: "header", value: { summary: summary.slice(0, 200), description } },
      { key: "file", value: { content: utf8ToBase64(JSON.stringify(entry) + "\n"), path, encoding: "base64" } },
    ].map((x) => JSON.stringify(x)).join("\n");
    return {
      url: HUB + "/api/datasets/" + DATASET + "/commit/main?create_pr=1",
      init: { method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/x-ndjson" }, body },
      path, summary,
    };
  }
  async function openResultPr(fetchFn, entry, token) {
    const req = buildPrRequest(entry, token);
    const res = await fetchFn(req.url, req.init);
    let json = null; try { json = await res.json(); } catch (e) { /* non-JSON error */ }
    if (!res.ok) {
      const msg = (json && json.error) || "HTTP " + res.status;
      const e = new Error(res.status === 401 || res.status === 403 ? "Hugging Face refused the request (" + msg + "). Sign out and back in, then try again." : "Couldn't open the pull request: " + msg);
      e.status = res.status; throw e;
    }
    return { url: json && json.pullRequestUrl, commit: json && json.commitOid, path: req.path };
  }

  /* ---------- leaderboard ---------- */
  function parseJsonl(text) {
    const rows = [];
    String(text || "").split(/\r?\n/).forEach((l) => { l = l.trim(); if (!l) return; try { const o = JSON.parse(l); if (o && typeof o === "object") rows.push(o); } catch (e) { /* skip bad line */ } });
    return rows;
  }
  function normalizeRow(r, src) {
    return {
      mac: r.chip_name || r.chip || "", ram_gb: num(r.ram_gb), model: r.model_id || r.model_name || r.model || "", quant: r.quant || "", runtime: r.runtime || "",
      context: num(r.context), tok_s: num(r.tok_s), peak_memory_gb: num(r.peak_memory_gb), ran: r.ran === false || /did not|fail/i.test(r.outcome || "") ? false : r.ran === true || /ran/i.test(r.outcome || "") ? true : null,
      user: r.hf_user || "", notes: r.notes || "", date: (r.submitted_at || r.date || "").slice(0, 10), source: src, link: r.source || null,
    };
  }
  async function loadLeaderboard(fetchFn) {
    const rows = [], errors = [];
    const D = HUB + "/datasets/" + DATASET + "/resolve/main/";
    await Promise.all([
      fetchFn("community.json", { cache: "no-cache" }).then((r) => (r.ok ? r.json() : [])).then((a) => { if (Array.isArray(a)) a.forEach((x) => rows.push(normalizeRow(x, "github"))); }).catch(() => errors.push("community.json")),
      fetchFn(D + "results.jsonl", { cache: "no-cache" }).then((r) => (r.ok ? r.text() : "")).then((t) => parseJsonl(t).forEach((x) => rows.push(normalizeRow(x, "hf")))).catch(() => errors.push("results.jsonl")),
      fetchFn(HUB + "/api/datasets/" + DATASET + "/tree/main/submissions", { cache: "no-cache" }).then((r) => (r.ok ? r.json() : []))
        .then((files) => Promise.all((files || []).filter((f) => f.type === "file" && /\.jsonl$/.test(f.path)).slice(0, 300)
          .map((f) => fetchFn(D + f.path).then((r) => (r.ok ? r.text() : "")).then((t) => parseJsonl(t).forEach((x) => rows.push(normalizeRow(x, "hf")))).catch(() => {}))))
        .catch(() => errors.push("submissions")),
    ]);
    return { rows, errors };
  }

  const api = { HUB, DATASET, cleanId, validId, parseConfig, moeActiveFromConfig, activeFromName, fetchModel, bestQuant, findMlxRepo, ggufQuants, findGguf, commands,
    utf8ToBase64, buildEntry, buildPrRequest, openResultPr, parseJsonl, normalizeRow, loadLeaderboard };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.MacFitHub = api;
})(typeof window !== "undefined" ? window : globalThis);
