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
  const YEAR_MODELS = ["ChatGPT", "Claude", "Gemini", "Grok", "Copilot", "Cursor", "Perplexity", "Meta AI", "Le Chat", "DeepSeek", "Qwen", "Llama", "Gemma", "gpt-oss"];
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
  function choosePath(q) { return q.mac === "none" ? "nomac" : q.freq === "never" ? "cloud" : "local"; }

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
    ["CLOUD MAXI", "Cloud only, and typed ≥ $20/mo cloud AI spend", (c) => c.path === "cloud" && c.spend >= 20],
    ["LOCAL CURIOUS", "Cloud only (spend not typed or < $20), or runs local AI only sometimes with no other match", (c) => c.path === "cloud"],
    ["QUANT GOBLIN", "Runs a ≤ 3-bit quant (≤ 3.5 bits per weight)", (c) => c.bpw > 0 && c.bpw <= 3.5],
    ["CONTEXT HOARDER", "Context ≥ 128K tokens", (c) => c.ctx >= 131072],
    ["VIDEO WIZARD", "Main use is video / image", (c) => c.use === "video"],
    ["RAM MAXXER", "Mac with ≥ 96 GB of memory", (c) => c.ramGB >= 96],
    ["MOE ENJOYER", "Model is a mixture-of-experts (active < half of total params)", (c) => c.total > 0 && c.active < c.total * 0.5],
    ["TINY MODEL MONK", "Model under 10B params", (c) => c.total > 0 && c.total < 10e9],
    ["CLOUD REFUGEE", "Runs local AI daily (no other match)", (c) => c.freq === "daily"],
    ["LOCAL CURIOUS", "Runs local AI sometimes (no other match)", () => true],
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
  function linkedinText(c) {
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
  function cardView(c) {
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
      v.hero = c.tps > 0 ? c.tps + " tok/s" : fits ? (m.verdict === "tight" ? "FITS (TIGHT)" : "IT FITS") : "DOESN'T FIT";
      v.heroSub = c.tps > 0 ? "measured locally on " + shortModel(m.name) : shortModel(m.name) + " on " + c.mac.ramGB + " GB";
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
        ["LOCAL AI", "never (yet)"], ["CLOUD SPEND", c.q.spend > 0 ? money(+c.q.spend) + "/mo" : "not shared"]];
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
    if (c.savings && c.savings.total > 0) v.lines.push((c.path === "nomac" ? "A Mac could save ~" : "Could save ~") + money(c.savings.total) + "/mo running " + (c.savings.names && c.savings.names.length ? c.savings.names.join(" + ") : "it") + " locally (estimate)");
    return v;
  }

  const api = { cardView, YEAR, YEAR_MODELS, MAX_YEAR_MODELS, YEAR_TASKS, YEAR_FREQ, YEAR_WORDS, yearSummary, xLength, X_LIMIT, SPACE_URL, SPACE_SHORT, READ, PRICES, priceFor, TASKS, taskCosts, electricity, savings, choosePath, LABELS, RULES, labelFor, ladder, biggestDense4bit, bestCurated, cheapestMac,
    MIN_BUCKET, rankPill, xText, linkedinText, redditTitle, shareLinks, shortModel, shortQuant, gb, money, RUNTIME_NAME };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.MacFitWrapped = api;
})(typeof window !== "undefined" ? window : globalThis);
