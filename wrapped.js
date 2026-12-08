/* "My <YEAR> in AI, Wrapped": pure logic (paths, labels, savings, share texts). No DOM; exported for Node tests.
 *
 * API PRICES (USD per 1M tokens, standard tier, short context; read 2026-12-07):
 *   OpenAI gpt-6.2-astra $8 in / $40 out, gpt-6.2-sol $2 / $10 ...... https://platform.openai.com/docs/pricing
 *   Anthropic Claude Opus 5.5 $4 / $20, Claude Sonnet 5.5 $2 / $10 ... https://docs.claude.com/en/docs/about-claude/pricing
 *   Google Gemini 3.8 Flash $0.75 / $3.75 through 2026-12-31, $1.50 / $7.50 from 2027-01-01 (paid tier)
 *                                                                   ... https://ai.google.dev/gemini-api/docs/pricing
 *   Anything else: "Custom" with user-entered prices (no default).
 * TOKEN ESTIMATES are assumptions, editable in the UI. Basis:
 *   "1 token is approximately 4 characters or 0.75 words for English text" — https://platform.openai.com/docs/concepts
 *   "Video: 263 tokens per second" (Gemini) — https://ai.google.dev/gemini-api/docs/tokens
 */
(function (root) {
  "use strict";
  const SPACE_URL = "https://huggingface.co/spaces/andreolf/mac-fit-calculator";
  const SPACE_SHORT = "huggingface.co/spaces/andreolf/mac-fit-calculator";
  const READ = "2026-12-07";
  /* The Wrapped year. Change this one constant to roll the feature to 2027 (page copy, card, share texts and file names follow it). */
  const YEAR = 2026;

  /* Year-in-review quiz options. Everything on the card comes from what the user picks or types; nothing is inferred. */
  const YEAR_MODELS = ["ChatGPT", "Claude", "Gemini", "Grok", "Copilot", "Cursor", "Perplexity", "Meta AI", "Le Chat", "DeepSeek", "Qwen", "Llama", "Gemma", "Mistral", "gpt-oss"];
  const MAX_YEAR_MODELS = 3;
  const YEAR_TASKS = [["coding", "Coding"], ["writing", "Writing"], ["research", "Research"], ["email", "Email + Slack"], ["summaries", "Summaries"], ["brainstorm", "Brainstorming"],
    ["learning", "Learning"], ["images", "Images / video"], ["agents", "Agents"], ["translate", "Translation"]];
  const YEAR_FREQ = { daily: "every day", weekly: "a few times a week", monthly: "a few times a month", rarely: "rarely" };
  const YEAR_WORDS = ["shipped", "cooked", "locked in", "vibe-coded", "curious", "automated", "overwhelmed", "hallucinated", "learning", "skeptical"];
  /* Normalise the year answers: dedupe, cap at 3 models, trim free text. Missing answers stay null and are simply left off the card. */
  function yearSummary(y) {
    y = y || {};
    const seen = new Set(), models = [];
    (y.models || []).forEach((m) => { const t = String(m || "").trim().slice(0, 24); if (t && !seen.has(t.toLowerCase()) && models.length < MAX_YEAR_MODELS) { seen.add(t.toLowerCase()); models.push(t); } });
    const task = (YEAR_TASKS.find((t) => t[0] === y.task) || [])[1] || null;
    const first = String(y.first || "").trim().slice(0, 32) || null;
    return { models, task, freq: YEAR_FREQ[y.freq] || null, first, word: YEAR_WORDS.includes(y.word) ? y.word : null };
  }
  /* X's weighted length: URLs count 23, emoji and other astral/CJK characters count 2. */
  function xLength(text) {
    let n = 0; const t = String(text).replace(/https?:\/\/\S+/g, (u) => { n += 23; return ""; });
    for (const ch of t) { const cp = ch.codePointAt(0); n += cp > 0x10ff ? 2 : 1; }
    return n;
  }
  const X_LIMIT = 280;

  const PRICES = [
    { id: "claude-sonnet-5.5", name: "Claude Sonnet 5.5", vendor: "Anthropic", in: 2, out: 10, src: "https://docs.claude.com/en/docs/about-claude/pricing" },
    { id: "claude-opus-5.5", name: "Claude Opus 5.5", vendor: "Anthropic", in: 4, out: 20, src: "https://docs.claude.com/en/docs/about-claude/pricing" },
    { id: "gpt-6.2-sol", name: "GPT-6.2 Sol", vendor: "OpenAI", in: 2, out: 10, src: "https://platform.openai.com/docs/pricing" },
    { id: "gpt-6.2-astra", name: "GPT-6.2 Astra", vendor: "OpenAI", in: 8, out: 40, src: "https://platform.openai.com/docs/pricing" },
    { id: "gemini-3.8-flash", name: "Gemini 3.8 Flash", vendor: "Google", src: "https://ai.google.dev/gemini-api/docs/pricing",
      schedule: [{ until: "2026-12-31", in: 0.75, out: 3.75 }, { until: null, in: 1.5, out: 7.5 }] },
    { id: "custom", name: "Custom price…", vendor: "", in: null, out: null, src: null },
  ];
  function priceFor(id, date, custom) {
    const p = PRICES.find((x) => x.id === id);
    if (!p) return null;
    if (p.id === "custom") return custom && custom.in > 0 && custom.out >= 0 ? { in: +custom.in, out: +custom.out, name: "custom price" } : null;
    if (p.schedule) {
      const d = (date || new Date()).toISOString().slice(0, 10);
      const s = p.schedule.find((x) => !x.until || d <= x.until);
      return { in: s.in, out: s.out, name: p.name };
    }
    return { in: p.in, out: p.out, name: p.name };
  }

  /* Tasks: default tokens are ASSUMPTIONS (see `why`), editable in the UI. short = name used in card lines. */
  const TASKS = [
    { id: "coding", name: "Coding help", short: "coding", in: 8000, out: 1500, why: "a few source files (~600 lines ≈ 8K tokens) of context plus an answer with code", zero: "my mac pair-programs with me for $0" },
    { id: "writing", name: "Writing / drafting emails", short: "writing", in: 800, out: 500, why: "a ~600-word brief and a ~375-word draft (0.75 words per token)", zero: "my mac ghostwrites for $0" },
    { id: "summaries", name: "Summarising documents", short: "summaries", in: 10000, out: 500, why: "a ~7,500-word document in, a short summary out", zero: "my mac reads the docs so i don't have to, for $0" },
    { id: "video", name: "Video captioning (per minute of video)", short: "video captions", in: 15780, out: 300, why: "60 s × 263 tokens/s (Gemini's video rate) plus a short caption", zero: "my mac captions my videos for $0" },
    { id: "agents", name: "Agent runs (multi-step task)", short: "agents", in: 60000, out: 6000, why: "~10 tool-call steps, each resending ~6K tokens of context", zero: "my agents run on my mac for $0" },
    { id: "triage", name: "Triaging / summarising an email thread", short: "email triage", in: 1000, out: 150, why: "a ~750-word thread in, a 2-line summary out", zero: "my mac triages my inbox for $0" },
    { id: "slack", name: "Drafting Slack messages", short: "slack drafts", in: 300, out: 100, why: "a bit of thread context in, a short message out", zero: "my mac drafts my slack messages for $0" },
    { id: "reply", name: "Replying to emails", short: "email replies", in: 800, out: 250, why: "the email you're answering plus a ~190-word reply", zero: "my mac answers my emails for $0" },
    { id: "meetings", name: "Meeting-notes summaries", short: "meeting notes", in: 12000, out: 600, why: "~1 h transcript (~9,000 words at an assumed ~150 words/min) in, notes out", zero: "my mac sits through my meetings for $0" },
    { id: "calendar", name: "Calendar / to-do cleanup", short: "to-do cleanup", in: 1500, out: 400, why: "a week of events or a to-do list in, a cleaned-up list out", zero: "my mac cleans up my to-do list for $0" },
    { id: "tweets", name: "Tweet / caption drafts", short: "tweet drafts", in: 300, out: 80, why: "an idea in, a ~60-word post out", zero: "my mac writes my tweets for $0" },
    { id: "translate", name: "Translating messages", short: "translations", in: 300, out: 300, why: "a ~225-word message in and out", zero: "my mac translates my messages for $0" },
    { id: "files", name: "Renaming / organising files", short: "file renaming", in: 2000, out: 1000, why: "a list of ~100 filenames in, new names out", zero: "my mac renames my files for $0" },
  ];
  const WEEKS_PER_MONTH = 52 / 12;

  /* selected: [{id, count, per:'day'|'week', in, out}] -> {monthly, perTask:[{id, monthly, tokensIn, tokensOut}]} */
  function taskCosts(selected, price) {
    const per = [];
    let monthly = 0;
    for (const s of selected || []) {
      const n = +s.count; if (!(n > 0)) continue;
      const perWeek = s.per === "day" ? n * 7 : n;
      const tin = perWeek * WEEKS_PER_MONTH * (+s.in || 0), tout = perWeek * WEEKS_PER_MONTH * (+s.out || 0);
      const cost = price ? (tin * price.in + tout * price.out) / 1e6 : null;
      per.push({ id: s.id, monthly: cost, tokensIn: tin, tokensOut: tout });
      if (cost != null) monthly += cost;
    }
    return { monthly: price && per.length ? monthly : null, perTask: per };
  }
  function electricity(e) {
    if (!e || !(e.kwh > 0) || !(e.watts > 0) || !(e.hoursPerWeek > 0)) return null;
    return (e.watts / 1000) * e.hoursPerWeek * WEEKS_PER_MONTH * e.kwh;
  }
  /* Returns null unless tasks + a price are set. */
  function savings(s) {
    const price = priceFor(s.priceId, s.date, s.customPrice);
    const tc = taskCosts(s.tasks, price);
    const elec = electricity(s.electricity);
    const sub = s.includeSub && s.spend > 0 ? +s.spend : 0;
    if (tc.monthly == null && !sub) return { price, tasks: tc, electricity: elec, total: null };
    const api = tc.monthly || 0;
    const total = api + sub - (elec || 0);
    const names = tc.perTask.filter((t) => t.monthly > 0).sort((a, b) => b.monthly - a.monthly).slice(0, 2).map((t) => TASKS.find((x) => x.id === t.id).short);
    return { price, tasks: tc, electricity: elec, api, sub, total, names };
  }

  /* ---------- paths and labels ---------- */
  /* Path: no Mac -> nomac. Otherwise an explicit "how often do you run local AI" answer wins; without it, any local signal
   * (an open-weights pick, a measured tok/s or a chosen local model) means local, else cloud. */
  function choosePath(q) {
    if (q.mac === "none") return "nomac";
    if (q.freq === "never") return "cloud";
    if (q.freq === "daily" || q.freq === "sometimes") return "local";
    return q.local ? "local" : q.freq === undefined && q.local === undefined ? "local" : "cloud";
  }

  const LABELS = {
    "MAC WINDOW SHOPPER": "Already picked the RAM. Just needs the Mac.",
    "CLOUD MAXI": "Why run it when you can rent it?",
    "LOCAL CURIOUS": "One download away from never paying per token.",
    "QUANT GOBLIN": "3 bits per weight and zero regrets.",
    "CONTEXT HOARDER": "Never trims a prompt. Never closes a tab.",
    "VIDEO WIZARD": "Renders frames while the cloud sends invoices.",
    "RAM MAXXER": "Bought the RAM first, asked questions later.",
    "MOE ENJOYER": "Only wakes up the experts it needs.",
    "TINY MODEL MONK": "Small model, big inner peace.",
    "CLOUD REFUGEE": "Fled the API bill. Never looking back.",
  };
  /* Rules, first match wins (shown in the UI as "how labels work"). */
  const RULES = [
    ["MAC WINDOW SHOPPER", "No Mac picked", (c) => c.path === "nomac"],
    ["CLOUD MAXI", "Cloud only (only cloud AIs picked, or 'never' runs local AI), unless a spend under $20/mo was typed", (c) => c.path === "cloud" && !(c.spend > 0 && c.spend < 20)],
    ["LOCAL CURIOUS", "Cloud only with a typed spend under $20/mo", (c) => c.path === "cloud"],
    ["QUANT GOBLIN", "Runs a ≤ 3-bit quant (≤ 3.5 bits per weight)", (c) => c.bpw > 0 && c.bpw <= 3.5],
    ["CONTEXT HOARDER", "Context ≥ 128K tokens", (c) => c.ctx >= 131072],
    ["VIDEO WIZARD", "Main use is video / image", (c) => c.use === "video"],
    ["RAM MAXXER", "Mac with ≥ 96 GB of memory", (c) => c.ramGB >= 96],
    ["MOE ENJOYER", "Model is a mixture-of-experts (active < half of total params)", (c) => c.total > 0 && c.active < c.total * 0.5],
    ["TINY MODEL MONK", "Model under 10B params", (c) => c.total > 0 && c.total < 10e9],
    ["CLOUD REFUGEE", "Runs local AI daily (no other match)", (c) => c.freq === "daily"],
    ["LOCAL CURIOUS", "Runs local AI, no other rule matched", () => true],
  ];
  function labelFor(c) {
    const r = RULES.find((x) => x[2](c));
    return { label: r[0], subtitle: LABELS[r[0]], rule: r[1] };
  }

  /* ---------- computed facts ---------- */
  const QUANT_LADDER = ["bf16", "mlx8", "mlx6", "mlx4", "mlx3"];
  function ladder(M) { return QUANT_LADDER.map((id) => M.QUANTS.find((q) => q.id === id)); }
  /* Largest dense model whose MLX 4-bit weights fit under the 90% line (KV cache not included). */
  function biggestDense4bit(M, usableBytes) { return (usableBytes * M.TIGHT_FRACTION) / (4.5 / 8); }
  /* Best curated model for this Mac: the largest (total params) one that fits at some quant on the ladder. */
  function bestCurated(M, H, p) {
    let best = null;
    for (const m of M.MODELS.filter((x) => !x.custom && x.total)) {
      const b = H.bestQuant(M, Object.assign({}, p, { total: m.total, active: m.active, attn: m.attn }), ladder(M), M.TIGHT_FRACTION);
      if (b && (!best || m.total > best.model.total)) best = { model: m, quant: b.quant, est: b.est };
    }
    return best;
  }
  /* ---------- 3-tap flow ---------- */
  /* Open-weights families among the year picks: picking one counts as a local-AI signal. */
  const LOCAL_AIS = ["Qwen", "Llama", "Gemma", "gpt-oss", "DeepSeek", "Mistral"];
  /* Picks that map to curated models in app.js (the only ones with verified configs). Other families fall back to the best curated fit. */
  const FAMILY_MODELS = { Qwen: ["qwen4-35b-a3b"], Gemma: ["gemma-4-31b", "gemma-4-26b-a4b"] };
  const isLocalAI = (name) => LOCAL_AIS.some((x) => x.toLowerCase() === String(name || "").trim().toLowerCase());
  /* Quick Mac picker: current lineup (chips with Apple-listed memory configs), one tap = chip + RAM. */
  function quickMacs(M) {
    const short = { "M5 Max (32-core GPU)": "M5 Max 32c", "M5 Max (40-core GPU)": "M5 Max 40c" };
    return M.CHIPS.filter((c) => Array.isArray(c.ram)).map((c) => ({ id: c.id, name: c.name, short: short[c.name] || c.name, ram: c.ram.slice() }));
  }
  const QUICK_DEFAULTS = { usablePct: 75, ctx: 8192, kvBytesPerElem: 2, overheadGB: 0 }; // the calculator's own defaults
  /* Pick the model + quant for the card: the chosen local model if any, else the largest curated model from a picked family
   * that fits, else the largest curated model that fits. If nothing fits, the smallest candidate at the lowest quant (verdict: nofit). */
  function quickFit(M, H, o) {
    const chip = M.CHIPS.find((c) => c.id === o.chipId); if (!chip || !(o.ram > 0)) return null;
    const p = Object.assign({}, QUICK_DEFAULTS, { ramGB: o.ram, bwGBs: M.chipBandwidth(chip, o.ram) });
    const curated = M.MODELS.filter((x) => !x.custom && x.total);
    let cands, source;
    if (o.modelId && curated.some((m) => m.id === o.modelId)) { cands = curated.filter((m) => m.id === o.modelId); source = "chosen"; }
    else {
      const fam = [...new Set((o.ais || []).flatMap((a) => FAMILY_MODELS[a] || []))];
      cands = fam.length ? curated.filter((m) => fam.includes(m.id)) : curated; source = fam.length ? "family" : "best";
    }
    const quants = o.quantId ? M.QUANTS.filter((q) => q.id === o.quantId && q.bpw) : ladder(M);
    let best = null;
    for (const m of cands) {
      const b = H.bestQuant(M, Object.assign({}, p, { total: m.total, active: m.active, attn: m.attn }), quants, M.TIGHT_FRACTION);
      if (b && (!best || m.total > best.model.total)) best = { model: m, quant: b.quant, est: b.est };
    }
    if (!best) {
      const m = cands.slice().sort((a, b) => a.total - b.total)[0], q = quants[quants.length - 1];
      best = { model: m, quant: q, est: M.estimate(Object.assign({}, p, { total: m.total, active: m.active, attn: m.attn, bpw: q.bpw })) };
    }
    return Object.assign(best, { chip, p, source });
  }
  /* Community speed for exactly this Mac + model + quant (real leaderboard rows only). */
  function communitySpeed(rows, macName, model, quantName) {
    const norm = (s) => String(s || "").toLowerCase().replace(/^.*\//, "").replace(/ \(.*\)$/, "").trim();
    const q = norm(quantName).replace(/ \(.*$/, "");
    const hits = (rows || []).filter((r) => r.tok_s > 0 && r.mac === macName && norm(r.model) === norm(model) && norm(r.quant).startsWith(q));
    if (!hits.length) return null;
    const v = hits.map((r) => r.tok_s).sort((a, b) => a - b), mid = v[Math.floor((v.length - 1) / 2)];
    return { tok_s: mid, n: hits.length };
  }
  /* Share-link state for the Wrapped card (its own hash keys, prefixed so they never clash with the calculator's). */
  const HASH_KEYS = ["w", "mac", "ai", "word", "hub", "tps", "m", "q", "task", "freq", "yf", "first", "rt", "use", "spend"];
  function encodeWrapped(s) {
    const u = new URLSearchParams(); u.set("w", "1");
    if (s.mac === "none") u.set("mac", "none"); else if (s.mac && s.mac.chipId) u.set("mac", s.mac.chipId + "-" + s.mac.ram);
    if (s.ais && s.ais.length) u.set("ai", s.ais.join(","));
    if (s.word) u.set("word", s.word);
    if (s.hub) u.set("hub", s.hub);
    const e = s.extras || {};
    [["tps", e.tps], ["m", e.modelId], ["q", e.quantId], ["task", e.task], ["freq", e.freq], ["yf", e.yearFreq], ["first", e.first], ["rt", e.runtime], ["use", e.use], ["spend", e.spend]]
      .forEach(([k, v]) => { if (v !== undefined && v !== null && v !== "" && v !== 0) u.set(k, String(v)); });
    return "#" + u.toString();
  }
  function decodeWrapped(hash) {
    const u = new URLSearchParams(String(hash || "").replace(/^#/, ""));
    if (u.get("w") !== "1") return null;
    const s = { mac: null, ais: [], word: null, hub: null, extras: {} }, mac = u.get("mac");
    if (mac === "none") s.mac = "none"; else if (mac && /^[\w]+-\d+$/.test(mac)) { const i = mac.lastIndexOf("-"); s.mac = { chipId: mac.slice(0, i), ram: +mac.slice(i + 1) }; }
    if (u.get("ai")) s.ais = u.get("ai").split(",").map((x) => x.trim().slice(0, 24)).filter(Boolean).slice(0, MAX_YEAR_MODELS);
    if (YEAR_WORDS.includes(u.get("word")) || (u.get("word") && u.get("word").length <= 20)) s.word = u.get("word");
    if (u.get("hub") && /^[\w.-]{1,64}$/.test(u.get("hub"))) s.hub = u.get("hub");
    const n = (k) => (u.get(k) && isFinite(+u.get(k)) && +u.get(k) > 0 ? +u.get(k) : undefined);
    s.extras = { tps: n("tps"), modelId: u.get("m") || undefined, quantId: u.get("q") || undefined, task: u.get("task") || undefined, freq: u.get("freq") || undefined,
      yearFreq: u.get("yf") || undefined, first: u.get("first") ? u.get("first").slice(0, 32) : undefined, runtime: u.get("rt") || undefined, use: u.get("use") || undefined, spend: n("spend") };
    return s;
  }
  /* Smallest current Mac config (by memory, then chip order in app.js) that fits the model. No prices. */
  function cheapestMac(M, H, p) {
    const configs = [];
    M.CHIPS.filter((c) => Array.isArray(c.ram)).forEach((c, i) => c.ram.forEach((r) => configs.push({ chip: c, ram: r, i })));
    configs.sort((a, b) => a.ram - b.ram || a.i - b.i);
    for (const cfg of configs) {
      const bw = M.chipBandwidth(cfg.chip, cfg.ram);
      const b = H.bestQuant(M, Object.assign({}, p, { ramGB: cfg.ram, bwGBs: bw }), ladder(M), M.TIGHT_FRACTION);
      if (b) return { chip: cfg.chip, ram: cfg.ram, quant: b.quant, est: b.est };
    }
    return null;
  }
  /* "faster than N% of <chip> users on <model>": only with ≥ 10 real entries with tok/s in the same bucket. */
  const MIN_BUCKET = 10;
  function rankPill(rows, macName, model, tps) {
    if (!(tps > 0) || !macName || !model) return null;
    const norm = (s) => String(s || "").toLowerCase().replace(/^.*\//, "").trim();
    const bucket = (rows || []).filter((r) => r.tok_s > 0 && r.mac === macName && norm(r.model) === norm(model));
    if (bucket.length < MIN_BUCKET) return null;
    const pct = Math.round((100 * bucket.filter((r) => r.tok_s < tps).length) / bucket.length);
    return { pct, n: bucket.length, text: "faster than " + pct + "% of " + macName + " users" };
  }

  /* ---------- card + share texts ---------- */
  const shortQuant = (name) => String(name || "").replace(/ \(.*\)$/, "");
  const shortModel = (name) => String(name || "").replace(/ \(.*\)$/, "").replace(/^.*\//, "");
  const gb = (bytes) => (bytes / 2 ** 30).toFixed(bytes / 2 ** 30 < 10 ? 1 : 0);
  const money = (x) => "$" + (x >= 100 ? Math.round(x).toLocaleString("en-US") : x >= 10 ? x.toFixed(0) : x.toFixed(2));
  const chip = (n) => String(n).replace(/ \(.*\)$/, "");
  const RUNTIME_TAG = { ollama: "@ollama", lmstudio: "@lmstudio" };
  const RUNTIME_NAME = { mlx: "MLX", ollama: "Ollama", lmstudio: "LM Studio", llamacpp: "llama.cpp", none: "none" };

  /* inp: { q, path, label, mac:{name, ramGB}, model:{name, quant, verdict, headroomBytes, needBytes, usableBytes, ctx}, tps,
   *        best (cloud), cheapest (nomac), biggestDense, savings, zeroLine, rank, user, shareUrl } */
  function xText(c) {
    if (c.hub) return xTextHub(c);
    const yr = c.year || yearSummary(), Y = "my " + YEAR + " in AI, wrapped";
    const runtime = c.q.runtime && c.q.runtime !== "none" ? (RUNTIME_TAG[c.q.runtime] || RUNTIME_NAME[c.q.runtime]) : null;
    const save = c.savings && c.savings.total > 0 ? (c.path === "nomac" ? "> a mac could save me ~" : "> could save ~") + money(c.savings.total) + "/mo" + (c.savings.names && c.savings.names.length ? " on " + c.savings.names.join(" + ") : "") + " (estimate)" : null;
    const L = []; // [priority, line]: lower priority is dropped first if the post is over X's 280 limit
    const add = (p, line) => { if (line) L.push([p, line]); };
    let hook, end;
    add(9, "> archetype: " + c.label.label);
    if (yr.models.length) add(8, "> top models: " + yr.models.join(", "));
    if (yr.task) add(2, "> top task: " + yr.task.toLowerCase());
    if (c.path === "local") {
      const m = c.model, fits = m.verdict !== "nofit";
      if (!fits) {
        hook = Y + ": my " + c.mac.ramGB + " GB mac can't run " + shortModel(m.name) + " 💀";
        add(7, "> " + chip(c.mac.name) + ", " + c.mac.ramGB + " GB, needs " + gb(m.needBytes - m.usableBytes) + " GB more");
        end = "how much ram do you actually need?";
      } else {
        hook = Y + " 🎁";
        add(10, "> " + chip(c.mac.name) + ", " + c.mac.ramGB + " GB: " + shortModel(m.name) + " (" + shortQuant(m.quant) + ")" + (c.tps > 0 ? " at " + c.tps + " tok/s" : ", fits with " + gb(m.headroomBytes) + " GB left"));
        if (c.zeroLine) add(4, "> " + c.zeroLine);
        if (c.community && !(c.tps > 0)) add(7, "> community-measured: " + c.community.tok_s + " tok/s on this setup");
        end = "can your mac beat this?";
      }
      if (runtime) add(5, "> runtime: " + runtime);
      if (save && fits) add(3, save);
    } else if (c.path === "cloud") {
      hook = Y + ": I'm a " + c.label.label + " apparently ☁️";
      L.shift(); // the label is already in the hook
      add(10, c.best ? "> my " + chip(c.mac.name) + " could run " + shortModel(c.best.model.name) + " (" + shortQuant(c.best.quant.name) + ") free + offline" : "> my " + chip(c.mac.name) + " is waiting for a model that fits");
      if (c.q.spend > 0) add(9, "> paying " + money(+c.q.spend) + "/mo for what my mac could do");
      if (save) add(6, save);
      end = "should i switch to local?";
    } else {
      hook = Y + ": I'm a " + c.label.label + " apparently 🛒";
      L.shift();
      add(10, c.cheapest ? "> smallest mac for " + shortModel(c.model.name) + ": " + chip(c.cheapest.chip.name) + ", " + c.cheapest.ram + " GB" : "> no current mac fits " + shortModel(c.model.name) + " at this context");
      if (save) add(6, save);
      end = "which mac should i get?";
    }
    if (yr.word) add(6, "> " + YEAR + " in one word: " + yr.word);
    if (yr.first) add(1, "> first local model: " + yr.first);
    const tail = ["get your " + YEAR + " AI wrapped on @huggingface", c.shareUrl || SPACE_URL];
    const build = (keep) => [hook, "", ...L.filter((x) => keep.includes(x)).map((x) => x[1]), "", end, "", ...tail].join("\n");
    let keep = L.slice();
    while (xLength(build(keep)) > X_LIMIT && keep.length > 1) { const low = keep.reduce((a, x) => (x[0] < a[0] ? x : a)); keep = keep.filter((x) => x !== low); }
    return build(keep);
  }
  function fitTrim(hook, L, end, tail) {
    const build = (keep) => [hook, "", ...L.filter((x) => keep.includes(x)).map((x) => x[1]), "", end, "", ...tail].join("\n");
    let keep = L.slice();
    while (xLength(build(keep)) > X_LIMIT && keep.length > 1) { const low = keep.reduce((a, x) => (x[0] < a[0] ? x : a)); keep = keep.filter((x) => x !== low); }
    return build(keep);
  }
  function xTextHub(c) {
    const h = c.hub, cr = h.created, L = [], add = (p, l) => { if (l) L.push([p, l]); };
    const made = [cr.spaces > 0 && plural(cr.spaces, "space"), cr.models > 0 && plural(cr.models, "model"), cr.datasets > 0 && plural(cr.datasets, "dataset")].filter(Boolean);
    if (made.length) add(9, "> shipped " + made.join(", ") + " in " + YEAR);
    if (h.liked.total > 0) add(7, "> " + plural(h.liked.total, "like") + " in " + YEAR + (h.liked.recentModels.length ? " (latest: " + repoShort(h.liked.recentModels[0]) + ")" : ""));
    if (h.liked.topOrgs.length) add(5, "> top orgs I liked: " + h.liked.topOrgs.join(", "));
    let fl = hubFitLine(c);
    if (fl && c.fit && c.fit.est.verdict !== "nofit") fl += c.tps > 0 ? " at " + c.tps + " tok/s (measured)" : c.community ? " at " + c.community.tok_s + " tok/s (community-measured)" : "";
    if (fl) add(8, "> " + fl.charAt(0).toLowerCase() + fl.slice(1));
    if (c.word) add(6, "> " + YEAR + " in one word: " + c.word);
    if (h.joinedYear) add(3, "> on the hub since " + h.joinedYear);
    return fitTrim("my " + YEAR + " in AI, wrapped: I'm a " + h.label.label + " 🤗", L, "what did your " + YEAR + " look like?", ["get your " + YEAR + " AI wrapped on @huggingface", c.shareUrl || SPACE_URL]);
  }
  function linkedinText(c) {
    if (c.hub) {
      const h = c.hub, cr = h.created, made = [cr.spaces > 0 && plural(cr.spaces, "Space"), cr.models > 0 && plural(cr.models, "model"), cr.datasets > 0 && plural(cr.datasets, "dataset")].filter(Boolean);
      return "My " + YEAR + " in AI, wrapped: apparently I'm a " + h.label.label.toLowerCase() + " on Hugging Face." + (made.length ? " This year I shipped " + made.join(", ") + "." : "") +
        (h.liked.total > 0 ? " I liked " + plural(h.liked.total, "repo") + (h.liked.recentModels.length ? ", most recently " + h.liked.recentModels.slice(0, 2).map(repoShort).join(" and ") : "") + "." : "") +
        (hubFitLine(c) ? " " + hubFitLine(c) + "." : "") + "\n\nMake your own " + YEAR + " AI wrapped: " + (c.shareUrl || SPACE_URL);
    }
    const yr = c.year || yearSummary(), url = c.shareUrl || SPACE_URL;
    const intro = "My " + YEAR + " in AI, wrapped." + (yr.models.length ? " The models I used most: " + yr.models.join(", ") + "." : "") + (yr.task ? " Top task: " + yr.task.toLowerCase() + "." : "") +
      (yr.word ? " " + YEAR + " in one word: " + yr.word + "." : "") + "\n\n";
    let body;
    if (c.path === "local") {
      const m = c.model, fits = m.verdict !== "nofit";
      if (!fits) body = "I also checked whether my " + c.mac.name + " with " + c.mac.ramGB + " GB can run " + shortModel(m.name) + " locally. It can't: it needs about " + gb(m.needBytes - m.usableBytes) + " GB more. Useful reality check before buying RAM.\n\nCheck your own Mac: " + url;
      else body = "I've been running " + shortModel(m.name) + " (" + shortQuant(m.quant) + ") locally on my " + c.mac.name + " with " + c.mac.ramGB + " GB" + (c.tps > 0 ? ", at " + c.tps + " tokens per second" : "") + ". It fits with " + gb(m.headroomBytes) + " GB to spare: no cloud, no API bill." +
        (c.savings && c.savings.total > 0 ? " By my own estimate that's about " + money(c.savings.total) + "/month I don't spend on " + (c.savings.names || []).join(" and ") + "." : "") + "\n\nMake your own " + YEAR + " AI wrapped: " + url;
    } else if (c.path === "cloud") body = "Apparently I'm a " + c.label.label.toLowerCase() + ": I use cloud AI only, but my " + c.mac.name + " with " + c.mac.ramGB + " GB could run " + (c.best ? shortModel(c.best.model.name) + " (" + shortQuant(c.best.quant.name) + ")" : "a local model") + " for free, offline." +
      (c.savings && c.savings.total > 0 ? " My rough estimate: about " + money(c.savings.total) + "/month in API costs." : "") + "\n\nMake your own " + YEAR + " AI wrapped: " + url;
    else body = "I want to run " + shortModel(c.model.name) + " locally. The smallest current Mac that fits it: " + (c.cheapest ? c.cheapest.chip.name + " with " + c.cheapest.ram + " GB (" + shortQuant(c.cheapest.quant.name) + ")" : "none of today's configs at this context") + ".\n\nMake your own " + YEAR + " AI wrapped: " + url;
    return intro + body;
  }
  function redditTitle(c) {
    if (c.hub) { const cr = c.hub.created, made = [cr.spaces > 0 && plural(cr.spaces, "Space"), cr.models > 0 && plural(cr.models, "model"), cr.datasets > 0 && plural(cr.datasets, "dataset")].filter(Boolean);
      return "[" + YEAR + " wrapped] " + (made.length ? made.join(", ") + " on Hugging Face this year" : plural(c.hub.liked.total, "like") + " on Hugging Face this year") + (hubFitLine(c) ? "; " + hubFitLine(c) : ""); }
    return "[" + YEAR + " wrapped] " + redditBase(c);
  }
  function redditBase(c) {
    const chipShort = chip;
    if (c.path === "local") {
      const m = c.model, base = chipShort(c.mac.name) + " " + c.mac.ramGB + "GB: " + shortModel(m.name) + " " + shortQuant(m.quant).replace(/^MLX /, "");
      if (m.verdict === "nofit") return base + " doesn't fit (needs ~" + gb(m.needBytes - m.usableBytes) + " GB more)";
      return c.tps > 0 ? base + " at " + c.tps + " tok/s" : base + " fits with " + gb(m.headroomBytes) + " GB left";
    }
    if (c.path === "cloud") return chipShort(c.mac.name) + " " + c.mac.ramGB + "GB: could run " + (c.best ? shortModel(c.best.model.name) + " " + shortQuant(c.best.quant.name).replace(/^MLX /, "") : "nothing from the list") + " locally";
    return "Smallest current Mac for " + shortModel(c.model.name) + ": " + (c.cheapest ? chipShort(c.cheapest.chip.name) + " " + c.cheapest.ram + "GB" : "none fits");
  }
  function shareLinks(c) {
    const url = c.shareUrl || SPACE_URL;
    return {
      x: "https://x.com/intent/post?text=" + encodeURIComponent(xText(c)),
      linkedin: "https://www.linkedin.com/sharing/share-offsite/?url=" + encodeURIComponent(url),
      reddit: "https://www.reddit.com/submit?url=" + encodeURIComponent(url) + "&title=" + encodeURIComponent(redditTitle(c)),
    };
  }


  /* View model for the canvas card. stats: up to 8 [label, value]; pills: lime rank/verdict pills; lines: extra lines. */
  /* Hub mode: only stats that came back from the public API. Zero counts are hidden (boring, not missing). */
  const plural = (n, one, many) => n + " " + (n === 1 ? one : many || one + "s");
  const repoShort = (n) => String(n).split("/").pop();
  function hubFitLine(c) {
    if (c.path !== "nomac" && c.fit) return "My " + chip(c.mac.name) + " · " + c.mac.ramGB + " GB " + (c.fit.est.verdict === "nofit" ? "can't run " : "runs ") + shortModel(c.fit.model.name) + " at " + shortQuant(c.fit.quant.name);
    if (c.path === "nomac" && c.cheapest) return "Smallest Mac for " + shortModel(c.model.name) + ": " + chip(c.cheapest.chip.name) + " · " + c.cheapest.ram + " GB";
    return null;
  }
  /* Big lime hero stat, in priority order (first that applies wins):
   *  1. tok/s: the user's own measurement, or a real community measurement for this exact Mac + model + quant;
   *  2. Hub mode: the most impressive 2026 count among Spaces / models / datasets created (the archetype's own kind first);
   *  3. a fit line when a Mac is picked and the model fits ("Runs a 35B model locally", size from the model's name);
   *  4. Hub mode: likes in 2026.
   * Counts under 3 never become the hero: with nothing left, the hero is dropped and the archetype carries the card. */
  const HERO_MIN = 3;
  const sizeFromName = (name) => { const m = /(?:^|[\s-])(\d+(?:\.\d+)?)B(?:$|[\s-])/i.exec(shortModel(name)); return m ? m[1] + "B" : null; };
  function heroStat(c) {
    const fit = c.fit || (c.path === "local" && c.model && c.model.quant ? { model: { name: c.model.name }, quant: { name: c.model.quant }, est: { verdict: c.model.verdict } } : null);
    const fits = !!fit && fit.est.verdict !== "nofit" && c.path !== "nomac";
    const setup = fit ? shortModel(fit.model.name) + " · " + shortQuant(fit.quant.name) : "";
    if (c.tps > 0 && fits) return { kind: "tps", hero: c.tps + " tok/s", heroSub: "measured on my Mac · " + setup };
    if (c.community && fits) return { kind: "community", hero: c.community.tok_s + " tok/s", heroSub: "community-measured on this exact setup · " + setup };
    const h = c.hub;
    if (h) {
      const pref = { "SPACE BUILDER": "spaces", "MODEL MAKER": "models", "QUANT SMITH": "models", "DATASET DIGGER": "datasets" }[h.label.label];
      const names = { spaces: ["Space", "Spaces"], models: ["model", "models"], datasets: ["dataset", "datasets"] };
      const cands = ["spaces", "models", "datasets"].map((k) => [k, h.created[k] || 0]).filter((x) => x[1] >= HERO_MIN)
        .sort((a, b) => (b[0] === pref) - (a[0] === pref) || b[1] - a[1]);
      if (cands.length) { const [k, n] = cands[0]; return { kind: "created:" + k, hero: n + " " + names[k][1] + " shipped in " + h.year, heroSub: "on Hugging Face as @" + h.user }; }
    }
    if (fits) { const s = sizeFromName(fit.model.name); return { kind: "fit", hero: s ? "Runs a " + s + " model locally" : "Runs " + shortModel(fit.model.name) + " locally", heroSub: setup + " on " + chip(c.mac.name) + " · " + c.mac.ramGB + " GB" }; }
    if (h && h.liked.total >= HERO_MIN) return { kind: "likes", hero: h.liked.total + " likes in " + h.year, heroSub: "on Hugging Face as @" + h.user };
    return null;
  }
  function hubView(c) {
    const h = c.hub, Y = h.year, v = { label: h.label.label, subtitle: h.label.subtitle, stats: [], pills: [], lines: [], badge: String(YEAR), year: [], title: ["MY " + YEAR + " IN AI,", "WRAPPED."] };
    const cr = h.created;
    const hs = heroStat(c); v.heroKind = hs ? hs.kind : null;
    if (hs) { v.hero = hs.hero; v.heroSub = hs.heroSub; }
    if (h.liked.recentModels && h.liked.recentModels.length) v.year.push(["MODELS I LIKED IN " + Y, h.liked.recentModels.slice(0, 2).map((n) => { const s = repoShort(n); return s.length > 22 ? s.slice(0, 21) + "…" : s; }).join(" · ")]);
    if (h.liked.topOrgs && h.liked.topOrgs.length) v.year.push(["TOP ORGS I LIKED", h.liked.topOrgs.join(" · ")]);
    if (h.liked.localCount > 0) v.year.push(["LOCAL-READY LIKES", h.liked.localCount + " of " + h.liked.models + " models"]);
    if (c.word) v.year.push([Y + " IN ONE WORD", c.word]);
    if (cr.spaces > 0 && v.heroKind !== "created:spaces") v.stats.push(["SPACES CREATED", String(cr.spaces)]);
    if (cr.models > 0 && v.heroKind !== "created:models") v.stats.push(["MODELS CREATED", String(cr.models)]);
    if (cr.datasets > 0 && v.heroKind !== "created:datasets") v.stats.push(["DATASETS CREATED", String(cr.datasets)]);
    if (h.liked.total > 0 && v.heroKind !== "likes") v.stats.push(["LIKES IN " + Y, String(h.liked.total)]);
    if (h.joinedYear) v.stats.push(["ON THE HUB SINCE", String(h.joinedYear)]);
    if (h.followers > 0) v.stats.push(["FOLLOWERS", String(h.followers)]);
    if (c.path !== "nomac" && c.fit) {
      v.stats.unshift(["MAC", chip(c.mac.name) + " · " + c.mac.ramGB + " GB"]);
      v.pills.push(c.fit.est.verdict === "nofit" ? "DOESN'T FIT" : "FITS");
    }
    v.stats = v.stats.slice(0, 8);
    const fl = hubFitLine(c); if (fl && v.heroKind !== "fit") v.lines.push(fl);
    if (v.heroKind === "community") v.lines.push("Speed: " + plural(c.community.n, "real run") + " on the community leaderboard");
    v.cta = "What did your " + Y + " on the Hub look like?";
    return v;
  }
  const PLACEHOLDER = /^(–|-|none|not shared|n\/a|unknown|undefined|null|nan)$/i;
  function cardView(c) {
    if (c.hub) return hubView(c);
    const v = { label: c.label.label, subtitle: c.label.subtitle, stats: [], pills: [], lines: [], badge: String(YEAR), year: [] };
    const yr = c.year || yearSummary();
    if (yr.models.length) v.year.push(["TOP MODELS OF " + YEAR, yr.models.join(" · ")]);
    if (yr.task) v.year.push(["TOP TASK", yr.task]);
    if (yr.word) v.year.push([YEAR + " IN ONE WORD", yr.word]);
    if (yr.freq) v.year.push(["USED AI", yr.freq]);
    if (yr.first) v.year.push(["FIRST LOCAL MODEL", yr.first]);
    const fmtB = (p) => "~" + Math.floor(p / 1e9) + "B params";
    const use = { coding: "Coding", writing: "Writing", video: "Video / image", chat: "Chat", agents: "Agents" }[c.q.use] || "–";
    if (c.path === "local") {
      const m = c.model, fits = m.verdict !== "nofit";
      v.title = ["MY " + YEAR + " IN AI,", "WRAPPED."];
      const hs = heroStat(c); v.heroKind = hs ? hs.kind : null;
      if (hs) { v.hero = hs.hero + (hs.kind === "fit" && m.verdict === "tight" ? " (tight)" : ""); v.heroSub = hs.heroSub; }
      else { v.hero = fits ? "IT FITS" : "DOESN'T FIT"; v.heroSub = shortModel(m.name) + " on " + c.mac.ramGB + " GB"; }
      v.stats = [["MAC", c.mac.name.replace(/ \(.*\)$/, "") + " · " + c.mac.ramGB + " GB"], ["MODEL", shortModel(m.name)], ["QUANT", shortQuant(m.quant)],
        [fits ? "MEMORY LEFT" : "MEMORY SHORT", gb(Math.abs(m.headroomBytes)) + " GB"], ["BIGGEST YOU CAN RUN", fmtB(c.biggestDense) + " @4-bit"],
        ["CONTEXT", (m.ctx >= 1024 ? m.ctx / 1024 + "K" : m.ctx) + " tokens"], ["RUNTIME", RUNTIME_NAME[c.q.runtime] || "–"], ["MAIN USE", use]];
      v.pills.push(fits ? "FITS" : "DOESN'T FIT");
      if (c.rank) v.pills.push(c.rank.text);
      if (c.zeroLine && fits) v.lines.push(c.zeroLine);
      v.cta = fits ? "Can your Mac beat this?" : "How much RAM do you actually need?";
    } else if (c.path === "cloud") {
      v.title = ["MY " + YEAR + " IN AI,", "WRAPPED."];
      v.hero = c.best ? "Your " + c.mac.name.replace(/ \(.*\)$/, "") + " could run " + shortModel(c.best.model.name) : "Your Mac is waiting";
      v.heroSub = c.best ? "free and offline, at " + shortQuant(c.best.quant.name) : "nothing from the list fits at this context yet";
      v.stats = [["MAC", c.mac.name.replace(/ \(.*\)$/, "") + " · " + c.mac.ramGB + " GB"], ["COULD RUN", c.best ? shortModel(c.best.model.name) : "–"], ["QUANT", c.best ? shortQuant(c.best.quant.name) : "–"],
        ["MEMORY LEFT", c.best ? gb(c.best.est.headroom) + " GB" : "–"], ["BIGGEST YOU CAN RUN", fmtB(c.biggestDense) + " @4-bit"], ["MAIN USE", use],
        ["LOCAL AI", c.q.freq === "never" ? "never (yet)" : "–"], ["CLOUD SPEND", c.q.spend > 0 ? money(+c.q.spend) + "/mo" : "–"]];
      if (c.q.spend > 0) v.lines.push("You pay " + money(+c.q.spend) + "/mo for what your Mac could do.");
      v.cta = "Should you switch to local?";
    } else {
      v.title = ["MY " + YEAR + " IN AI,", "WRAPPED."];
      v.hero = c.cheapest ? c.cheapest.chip.name.replace(/ \(.*\)$/, "") + " · " + c.cheapest.ram + " GB" : "No current Mac fits";
      v.heroSub = "smallest current Mac that runs " + shortModel(c.model.name);
      v.stats = [["WANTS TO RUN", shortModel(c.model.name)], ["SMALLEST MAC", c.cheapest ? c.cheapest.chip.name.replace(/ \(.*\)$/, "") : "–"], ["MEMORY", c.cheapest ? c.cheapest.ram + " GB" : "–"],
        ["QUANT", c.cheapest ? shortQuant(c.cheapest.quant.name) : "–"], ["MEMORY LEFT", c.cheapest ? gb(c.cheapest.est.headroom) + " GB" : "–"], ["CONTEXT", (c.model.ctx >= 1024 ? c.model.ctx / 1024 + "K" : c.model.ctx) + " tokens"],
        ["MAIN USE", use], ["CURRENT SETUP", "No Mac"]];
      v.cta = "Which Mac should you get?";
    }
    if (v.heroKind === "community") v.lines.unshift("Speed: " + plural(c.community.n, "real run") + " on the community leaderboard");
    v.stats = v.stats.filter((s) => s[1] != null && s[1] !== "" && !PLACEHOLDER.test(String(s[1]))); // unanswered stats are hidden, never "not shared"
    if (c.savings && c.savings.total > 0) v.lines.push((c.path === "nomac" ? "A Mac could save ~" : "Could save ~") + money(c.savings.total) + "/mo running " + (c.savings.names && c.savings.names.length ? c.savings.names.join(" + ") : "it") + " locally (estimate)");
    return v;
  }

  const api = { heroStat, HERO_MIN, sizeFromName, hubView, xTextHub, hubFitLine, cardView, LOCAL_AIS, FAMILY_MODELS, isLocalAI, quickMacs, quickFit, communitySpeed, encodeWrapped, decodeWrapped, HASH_KEYS, QUICK_DEFAULTS, YEAR, YEAR_MODELS, MAX_YEAR_MODELS, YEAR_TASKS, YEAR_FREQ, YEAR_WORDS, yearSummary, xLength, X_LIMIT, SPACE_URL, SPACE_SHORT, READ, PRICES, priceFor, TASKS, taskCosts, electricity, savings, choosePath, LABELS, RULES, labelFor, ladder, biggestDense4bit, bestCurated, cheapestMac,
    MIN_BUCKET, rankPill, xText, linkedinText, redditTitle, shareLinks, shortModel, shortQuant, gb, money, RUNTIME_NAME };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.MacFitWrapped = api;
})(typeof window !== "undefined" ? window : globalThis);
