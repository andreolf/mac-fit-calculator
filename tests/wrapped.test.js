// Run: node tests/wrapped.test.js
const assert = require("assert");
const M = require("../app.js"), H = require("../hub.js"), W = require("../wrapped.js");
let n = 0; const t = (name, fn) => { fn(); n++; console.log("ok -", name); };
const base = { path: "local", spend: 0, bpw: 4.5, ctx: 8192, use: "chat", ramGB: 36, total: 31e9, active: 31e9, freq: "daily" };
const L = (o) => W.labelFor(Object.assign({}, base, o)).label;

t("path selection", () => {
  assert.strictEqual(W.choosePath({ mac: "none", freq: "daily" }), "nomac");
  assert.strictEqual(W.choosePath({ mac: "calc", freq: "never" }), "cloud");
  assert.strictEqual(W.choosePath({ mac: "calc", freq: "sometimes" }), "local");
  assert.strictEqual(W.choosePath({ mac: "calc", freq: "daily" }), "local");
  // 3-tap flow: no frequency answer, so the picks decide
  assert.strictEqual(W.choosePath({ mac: "set", local: true }), "local");
  assert.strictEqual(W.choosePath({ mac: "set", local: false }), "cloud");
  assert.strictEqual(W.choosePath({ mac: "set", local: false, freq: "daily" }), "local", "an explicit answer wins");
  assert.strictEqual(W.choosePath({ mac: "none", local: true }), "nomac");
});
t("label rules, in priority order", () => {
  assert.strictEqual(L({ path: "nomac", bpw: 3.5 }), "MAC WINDOW SHOPPER");
  assert.strictEqual(L({ path: "cloud", spend: 20 }), "CLOUD MAXI");
  assert.strictEqual(L({ path: "cloud", spend: 19 }), "LOCAL CURIOUS");
  assert.strictEqual(L({ path: "cloud" }), "CLOUD MAXI", "cloud-only picks with no spend typed");
  assert.strictEqual(L({ bpw: 3.5, ctx: 262144 }), "QUANT GOBLIN");
  assert.strictEqual(L({ bpw: 4.5, ctx: 131072 }), "CONTEXT HOARDER");
  assert.strictEqual(L({ ctx: 65536, use: "video" }), "VIDEO WIZARD");
  assert.strictEqual(L({ ramGB: 96 }), "RAM MAXXER");
  assert.strictEqual(L({ ramGB: 64, total: 35e9, active: 3e9 }), "MOE ENJOYER");
  assert.strictEqual(L({ total: 8e9, active: 8e9 }), "TINY MODEL MONK");
  assert.strictEqual(L({}), "CLOUD REFUGEE");
  assert.strictEqual(L({ freq: "sometimes" }), "LOCAL CURIOUS");
  Object.keys(W.LABELS).forEach((k) => assert.ok(W.LABELS[k].length > 5, k + " subtitle"));
  assert.strictEqual(new Set(W.RULES.map((r) => r[0])).size, 10);
});
t("prices: sourced, dated, custom has no default", () => {
  W.PRICES.filter((p) => p.id !== "custom").forEach((p) => assert.ok(/^https:\/\/(platform\.openai\.com|docs\.claude\.com|ai\.google\.dev)\//.test(p.src)));
  assert.strictEqual(W.priceFor("custom", new Date(), {}), null);
  assert.deepStrictEqual(W.priceFor("custom", new Date(), { in: 1, out: 2 }).in, 1);
  assert.strictEqual(W.priceFor("gemini-3.8-flash", new Date("2026-12-07")).in, 0.75);
  assert.strictEqual(W.priceFor("gemini-3.8-flash", new Date("2027-01-02")).out, 7.5);
  assert.strictEqual(W.priceFor("claude-sonnet-5.5").out, 10);
});
t("savings: only with tasks + price; electricity only with all inputs", () => {
  assert.strictEqual(W.savings({ priceId: "claude-sonnet-5.5", tasks: [] }).total, null);
  assert.strictEqual(W.savings({ priceId: "custom", customPrice: {}, tasks: [{ id: "slack", count: 5, per: "day", in: 300, out: 100 }] }).total, null);
  const s = W.savings({ priceId: "claude-sonnet-5.5", tasks: [{ id: "slack", count: 5, per: "day", in: 300, out: 100 }] });
  const expect = (35 * 52 / 12) * (300 * 2 + 100 * 10) / 1e6; // 35/week × 4.33 weeks × cost per task
  assert.ok(Math.abs(s.total - expect) < 1e-9); assert.deepStrictEqual(s.names, ["slack drafts"]); assert.strictEqual(s.electricity, null);
  const e = W.savings({ priceId: "claude-sonnet-5.5", tasks: [{ id: "coding", count: 10, per: "week", in: 8000, out: 1500 }], electricity: { kwh: 0.2, watts: 100, hoursPerWeek: 5 } });
  assert.ok(Math.abs(e.electricity - 0.1 * 5 * 52 / 12 * 0.2) < 1e-9); assert.ok(e.total < e.api);
  assert.strictEqual(W.savings({ priceId: "claude-sonnet-5.5", tasks: [], spend: 20, includeSub: true }).total, 20);
  assert.strictEqual(W.savings({ priceId: "claude-sonnet-5.5", tasks: [], spend: 20, includeSub: false }).total, null);
});
t("tasks include the everyday ones, each with a reason", () => {
  ["triage", "slack", "reply", "meetings", "calendar", "tweets", "translate", "files", "coding", "summaries", "video", "agents", "writing"].forEach((id) => {
    const k = W.TASKS.find((x) => x.id === id); assert.ok(k && k.in > 0 && k.why && k.zero.includes("$0"), id); });
});
const p36 = { ramGB: 36, bwGBs: 460, usablePct: 75, ctx: 8192, kvBytesPerElem: 2, overheadGB: 0 };
t("best curated model for a 36 GB M5 Max", () => {
  const b = W.bestCurated(M, H, p36);
  assert.strictEqual(b.model.id, "qwen4-35b-a3b"); assert.strictEqual(b.quant.id, "mlx3"); // largest total params that fits
});
t("cheapest current Mac: smallest memory, then chip order; no prices", () => {
  const g = M.MODELS.find((m) => m.id === "gemma-4-31b");
  const c = W.cheapestMac(M, H, { usablePct: 75, ctx: 8192, kvBytesPerElem: 2, overheadGB: 0, total: g.total, active: g.active, attn: g.attn });
  assert.strictEqual(c.ram, 24); assert.strictEqual(c.chip.id, "m6"); assert.strictEqual(c.quant.id, "mlx3");
  const q = M.MODELS[0];
  const c2 = W.cheapestMac(M, H, { usablePct: 75, ctx: 8192, kvBytesPerElem: 2, overheadGB: 0, total: q.total, active: q.active, attn: q.attn });
  assert.strictEqual(c2.ram, 36); assert.strictEqual(c2.chip.id, "m5max32");
});
t("rank pill needs ≥ 10 real entries in the same bucket", () => {
  const rows = Array.from({ length: 9 }, (_, i) => ({ mac: "M5 Max (32-core GPU)", model: "Qwen/Qwen4-35B-A3B", tok_s: 10 + i }));
  assert.strictEqual(W.rankPill(rows, "M5 Max (32-core GPU)", "Qwen/Qwen4-35B-A3B", 50), null);
  rows.push({ mac: "M5 Max (32-core GPU)", model: "Qwen4-35B-A3B", tok_s: 100 });
  const r = W.rankPill(rows, "M5 Max (32-core GPU)", "Qwen/Qwen4-35B-A3B", 50);
  assert.strictEqual(r.n, 10); assert.strictEqual(r.pct, 90);
  assert.strictEqual(W.rankPill(rows.concat([{ mac: "M4", model: "x", tok_s: 1 }]), "M4", "x", 5), null);
  assert.strictEqual(W.rankPill(rows, "M5 Max (32-core GPU)", "Qwen/Qwen4-35B-A3B", null), null);
});
const mk = (over) => Object.assign({ q: { runtime: "mlx", spend: 0, use: "coding" }, path: "local", label: W.labelFor(Object.assign({}, base, { bpw: 3.5 })),
  mac: { name: "M5 Max (32-core GPU)", ramGB: 36 }, model: { name: "Qwen4-35B-A3B (MoE)", quant: "MLX 3-bit (3.5 bpw)", verdict: "fits", headroomBytes: 3.69 * 2 ** 30, needBytes: 23.3 * 2 ** 30, usableBytes: 27 * 2 ** 30, ctx: 8192 },
  tps: 42, biggestDense: 46e9, shareUrl: "https://andreolf-mac-fit-calculator.static.hf.space/#chip=m5max32&card=1" }, over);
const URL0 = "https://andreolf-mac-fit-calculator.static.hf.space/#chip=m5max32&card=1";
const yr = W.yearSummary({ models: ["Claude", "Qwen", "claude", "ChatGPT", "Gemma"], task: "coding", freq: "daily", first: "  Llama 3 8B ", word: "shipped" });
t("yearSummary: user answers only, deduped, max 3, unknown values dropped", () => {
  assert.deepStrictEqual(yr, { models: ["Claude", "Qwen", "ChatGPT"], task: "Coding", freq: "every day", first: "Llama 3 8B", word: "shipped" });
  assert.deepStrictEqual(W.yearSummary({ task: "made-up", freq: "hourly", word: "invented" }), { models: [], task: null, freq: null, first: null, word: null });
  assert.strictEqual(W.YEAR, 2026);
});
t("X text: local fits, year framing, no credit, no hashtags", () => {
  const x = W.xText(mk({ year: yr }));
  assert.ok(x.startsWith("my 2026 in AI, wrapped 🎁\n\n> archetype: QUANT GOBLIN\n> top models: Claude, Qwen, ChatGPT\n"), x);
  ["> M5 Max, 36 GB: Qwen4-35B-A3B (MLX 3-bit) at 42 tok/s", "> runtime: MLX", "> 2026 in one word: shipped"].forEach((l) => assert.ok(x.includes(l), l + "\n" + x));
  const short = W.xText(mk({ year: W.yearSummary({ models: ["Claude"], task: "coding" }) })); assert.ok(short.includes("> top task: coding"));
  assert.ok(x.endsWith("\n\ncan your mac beat this?\n\nget your 2026 AI wrapped on @huggingface\n" + URL0));
  assert.ok(!/#\w/.test(x.split("\n").slice(0, -1).join("\n")), "no hashtags"); assert.ok(!/swissintech|francesco/i.test(x));
  assert.ok(W.xLength(x) <= 280);
  const bare = W.xText(mk()); assert.ok(!bare.includes("top models") && !bare.includes("one word"));
});
t("X text: trimmed to 280 by dropping low-priority lines", () => {
  const long = W.xText(mk({ year: W.yearSummary({ models: ["Perplexity", "DeepSeek", "Meta AI"], task: "brainstorm", word: "hallucinated", first: "a very long first local model nm" }),
    zeroLine: "my mac drafts my slack messages for $0", savings: { total: 123, names: ["coding", "summaries"] } }));
  assert.ok(W.xLength(long) <= 280, W.xLength(long));
  assert.ok(long.includes("> archetype:") && long.includes("Qwen4-35B-A3B (MLX 3-bit)") && long.includes("> top models:"));
  assert.ok(!long.includes("first local model"), "lowest priority dropped first");
  assert.strictEqual(W.xLength("ab 👀 https://example.com/very/long/path"), 3 + 2 + 1 + 23);
});
t("X text: runtime tags only for Ollama / LM Studio", () => {
  assert.ok(W.xText(mk({ q: { runtime: "ollama" } })).includes("> runtime: @ollama"));
  assert.ok(W.xText(mk({ q: { runtime: "lmstudio" } })).includes("> runtime: @lmstudio"));
  assert.ok(!W.xText(mk({ q: { runtime: "llamacpp" } })).includes("@llama"));
  assert.ok(!W.xText(mk({ q: { runtime: "none" } })).includes("runtime"));
});
t("X text: doesn't fit, savings + $0 line", () => {
  const nf = W.xText(mk({ tps: null, model: Object.assign(mk().model, { verdict: "nofit", headroomBytes: -3 * 2 ** 30, needBytes: 30 * 2 ** 30 }) }));
  assert.ok(nf.startsWith("my 2026 in AI, wrapped: my 36 GB mac can't run Qwen4-35B-A3B 💀")); assert.ok(nf.includes("needs 3.0 GB more")); assert.ok(nf.includes("how much ram do you actually need?"));
  assert.ok(W.xText(mk({ tps: null })).includes("fits with 3.7 GB left"));
  const sv = W.xText(mk({ zeroLine: "my mac drafts my slack messages for $0", savings: { total: 12.5, names: ["coding", "summaries"] } }));
  assert.ok(sv.includes("> my mac drafts my slack messages for $0"), sv);
  assert.ok(W.xText(mk({ q: { runtime: "none" }, savings: { total: 12.5, names: ["coding", "summaries"] } })).includes("> could save ~$13/mo on coding + summaries (estimate)"));
});
t("X text: cloud and no-Mac variants", () => {
  const best = W.bestCurated(M, H, p36);
  const cl = W.xText(mk({ path: "cloud", best, label: { label: "CLOUD MAXI" }, q: { runtime: "none", spend: 40 }, year: yr }));
  assert.ok(cl.startsWith("my 2026 in AI, wrapped: I'm a CLOUD MAXI apparently")); assert.ok(!cl.includes("> archetype")); assert.ok(cl.includes("> paying $40/mo for what my mac could do")); assert.ok(cl.includes("should i switch to local?"));
  assert.ok(!W.xText(mk({ path: "cloud", best, label: { label: "LOCAL CURIOUS" }, q: { runtime: "none", spend: 0 } })).includes("paying"));
  const g = M.MODELS.find((m) => m.id === "gemma-4-31b");
  const cheapest = W.cheapestMac(M, H, { usablePct: 75, ctx: 8192, kvBytesPerElem: 2, total: g.total, active: g.active, attn: g.attn });
  const nm = W.xText(mk({ path: "nomac", cheapest, label: { label: "MAC WINDOW SHOPPER" }, model: { name: "Gemma 4 31B (dense)", ctx: 8192 }, q: { runtime: "none" } }));
  assert.ok(nm.startsWith("my 2026 in AI, wrapped: I'm a MAC WINDOW SHOPPER apparently")); assert.ok(nm.includes("> smallest mac for Gemma 4 31B: M6, 24 GB")); assert.ok(nm.includes("which mac should i get?"));
  [cl, nm].forEach((x) => assert.ok(W.xLength(x) <= 280 && !/francesco/i.test(x)));
});
t("Reddit title, LinkedIn text + share links", () => {
  assert.strictEqual(W.redditTitle(mk()), "[2026 wrapped] M5 Max 36GB: Qwen4-35B-A3B 3-bit at 42 tok/s");
  const l = W.shareLinks(mk());
  assert.ok(l.x.startsWith("https://x.com/intent/post?text=my%202026%20in%20AI"));
  assert.ok(l.linkedin.startsWith("https://www.linkedin.com/sharing/share-offsite/?url=https%3A%2F%2Fandreolf"));
  assert.ok(l.reddit.includes("&title=%5B2026%20wrapped%5D%20M5%20Max%2036GB"));
  const li = W.linkedinText(mk({ year: yr }));
  assert.ok(li.startsWith("My 2026 in AI, wrapped. The models I used most: Claude, Qwen, ChatGPT. Top task: coding. 2026 in one word: shipped.\n\nI've been running"), li);
  assert.ok(!/francesco/i.test(li));
});
t("cardView: 2026 title + badge, year rows only when answered, savings line only when set", () => {
  const v = W.cardView(mk());
  assert.deepStrictEqual(v.title, ["MY 2026 IN AI,", "WRAPPED."]); assert.strictEqual(v.badge, "2026"); assert.deepStrictEqual(v.year, []);
  assert.strictEqual(v.stats.length, 8); assert.deepStrictEqual(v.pills, ["FITS"]); assert.strictEqual(v.hero, "42 tok/s"); assert.strictEqual(v.lines.length, 0);
  const vy = W.cardView(mk({ year: yr }));
  assert.deepStrictEqual(vy.year.map((r) => r[0]), ["TOP MODELS OF 2026", "TOP TASK", "2026 IN ONE WORD", "USED AI", "FIRST LOCAL MODEL"]);
  assert.strictEqual(vy.year[0][1], "Claude · Qwen · ChatGPT");
  const v2 = W.cardView(mk({ savings: { total: 5, names: ["coding"] }, rank: { text: "faster than 90% of M5 Max users" } }));
  assert.deepStrictEqual(v2.pills, ["FITS", "faster than 90% of M5 Max users"]); assert.ok(v2.lines[0].includes("(estimate)"));
  ["local", "cloud", "nomac"].forEach((p) => assert.deepStrictEqual(W.cardView(mk({ path: p, best: null, cheapest: null })).title, ["MY 2026 IN AI,", "WRAPPED."]));
});
t("3-tap flow: quick Mac list, fit from picks, community speed, share hash", () => {
  const qm = W.quickMacs(M); assert.ok(qm.length >= 6 && qm.every((c) => c.ram.length));
  assert.deepStrictEqual(qm.find((c) => c.id === "m5max32").ram, [36]);
  const f = W.quickFit(M, H, { chipId: "m5max32", ram: 36, ais: ["Claude", "Qwen"] });
  assert.strictEqual(f.model.id, "qwen4-35b-a3b"); assert.strictEqual(f.quant.id, "mlx3"); assert.strictEqual(f.source, "family"); assert.notStrictEqual(f.est.verdict, "nofit");
  const g = W.quickFit(M, H, { chipId: "m5max32", ram: 36, ais: ["Gemma"] }); assert.ok(g.model.id.startsWith("gemma-4")); assert.strictEqual(g.source, "family");
  const b = W.quickFit(M, H, { chipId: "m5max32", ram: 36, ais: ["ChatGPT"] }); assert.strictEqual(b.source, "best");
  const nf = W.quickFit(M, H, { chipId: "m5max32", ram: 36, ais: [], modelId: "qwen4-35b-a3b", quantId: "mlx4" }); assert.strictEqual(nf.est.verdict, "nofit"); assert.strictEqual(nf.source, "chosen");
  assert.strictEqual(W.quickFit(M, H, { chipId: "nope", ram: 36 }), null);
  assert.ok(W.isLocalAI("qwen") && W.isLocalAI("gpt-oss") && !W.isLocalAI("ChatGPT") && !W.isLocalAI("Claude"));
  const rows = [{ mac: "M5 Max (32-core GPU)", model: "Qwen4-35B-A3B", quant: "MLX 3-bit", tok_s: 42 }, { mac: "M5 Max (32-core GPU)", model: "Qwen4-35B-A3B", quant: "MLX 4-bit", tok_s: 1 }];
  assert.deepStrictEqual(W.communitySpeed(rows, "M5 Max (32-core GPU)", "Qwen4-35B-A3B", "MLX 3-bit (3.5 bpw)"), { tok_s: 42, n: 1 });
  assert.strictEqual(W.communitySpeed(rows, "M6", "Qwen4-35B-A3B", "MLX 3-bit (3.5 bpw)"), null);
  const st = { mac: { chipId: "m5max32", ram: 36 }, ais: ["Claude", "Qwen"], word: "shipped", hub: "someone", extras: { tps: 42, quantId: "mlx3" } };
  const h = W.encodeWrapped(st); assert.ok(h.startsWith("#w=1&mac=m5max32-36&ai=Claude%2CQwen&word=shipped&hub=someone"), h);
  const d = W.decodeWrapped(h); assert.deepStrictEqual([d.mac, d.ais, d.word, d.hub, d.extras.tps, d.extras.quantId], [st.mac, st.ais, "shipped", "someone", 42, "mlx3"]);
  assert.strictEqual(W.decodeWrapped("#chip=m5max32"), null);
  assert.strictEqual(W.decodeWrapped("#w=1&mac=none").mac, "none");
  assert.strictEqual(W.decodeWrapped("#w=1&hub=" + encodeURIComponent("<script>")).hub, null);
});
t("local card hero: own tok/s > community tok/s > 'Runs a 35B model locally'; empty stats hidden", () => {
  const v = W.cardView(mk({ tps: null, community: { tok_s: 42, n: 1 }, q: { runtime: undefined, use: undefined } }));
  assert.strictEqual(v.hero, "42 tok/s"); assert.ok(v.heroSub.startsWith("community-measured on this exact setup · Qwen4-35B-A3B · MLX 3-bit"), v.heroSub);
  assert.ok(v.lines[0].startsWith("Speed: 1 real run")); assert.ok(v.stats.every((s) => s[1] !== "–" && s[1] !== "none"));
  const own = W.cardView(mk({ tps: 50, community: { tok_s: 42, n: 1 } })); assert.strictEqual(own.hero, "50 tok/s"); assert.ok(own.heroSub.startsWith("measured on my Mac"));
  const fitOnly = W.cardView(mk({ tps: null })); assert.strictEqual(fitOnly.hero, "Runs a 35B model locally"); assert.strictEqual(fitOnly.heroKind, "fit");
  const nf = W.cardView(mk({ tps: null, community: { tok_s: 42, n: 1 }, model: Object.assign(mk().model, { verdict: "nofit" }) })); assert.strictEqual(nf.hero, "DOESN'T FIT", "no speed brag when it doesn't fit");
  assert.strictEqual(W.sizeFromName("MiniCPM-V 4.7 35B-A3B (MoE, vision/video)"), "35B"); assert.strictEqual(W.sizeFromName("Gemma 4 31B (dense)"), "31B");
});
const HW = require("../hubwrapped.js");
const hubSum = { year: 2026, user: "someone", fullname: "Some One", avatar: null, joinedYear: 2024, followers: 3, likesAvailable: true,
  liked: { total: 12, models: 5, recentModels: ["Qwen/Qwen4-35B-A3B", "mlx-community/Some-Model-4bit"], topOrgs: ["Qwen"], localShare: 0.4, moeShare: 0.2, localCount: 2 },
  created: { models: 0, spaces: 3, datasets: 1, quantModels: 0, total: 4 }, label: { label: "SPACE BUILDER", subtitle: HW.LABELS["SPACE BUILDER"] }, errors: [] };
t("hub card + share texts: hero priority, only fetched stats, zeros hidden, no credit, ≤ 280", () => {
  const c = { hub: hubSum, q: {}, path: undefined, label: hubSum.label, shareUrl: "https://x.example/#w=1&hub=someone" };
  const v = W.cardView(c);
  assert.strictEqual(v.label, "SPACE BUILDER"); assert.deepStrictEqual(v.title, ["MY 2026 IN AI,", "WRAPPED."]);
  assert.strictEqual(v.hero, "3 Spaces shipped in 2026", "archetype's own count beats likes"); assert.ok(!v.stats.some((s) => s[0] === "SPACES CREATED"), "hero stat not repeated");
  assert.ok(v.stats.some((s) => s[0] === "LIKES IN 2026" && s[1] === "12")); assert.ok(!v.stats.some((s) => s[0] === "MODELS CREATED"), "zero hidden");
  assert.deepStrictEqual(v.year.map((r) => r[0]), ["MODELS I LIKED IN 2026", "TOP ORGS I LIKED", "LOCAL-READY LIKES"]);
  const x = W.xText(c); assert.ok(x.startsWith("my 2026 in AI, wrapped: I'm a SPACE BUILDER")); assert.ok(x.includes("> shipped 3 spaces, 1 dataset in 2026")); assert.ok(W.xLength(x) <= 280); assert.ok(!/francesco|#\w/i.test(x.split("\n").slice(0, -1).join("\n")));
  // Hub + Mac + a real community speed for that exact setup -> tok/s is the hero, Hub stats in the grid
  const f = W.quickFit(M, H, { chipId: "m5max32", ram: 36 });
  const cf = Object.assign({}, c, { path: "cloud", fit: f, mac: { name: f.chip.name, ramGB: 36 }, word: "shipped", community: { tok_s: 42, n: 1 } });
  const vf = W.cardView(cf);
  assert.strictEqual(vf.hero, "42 tok/s"); assert.strictEqual(vf.heroKind, "community");
  assert.deepStrictEqual(vf.stats.slice(0, 3).map((s) => s[0]), ["MAC", "SPACES CREATED", "DATASETS CREATED"]);
  assert.ok(vf.lines.includes("My M5 Max · 36 GB runs Qwen4-35B-A3B at MLX 3-bit"));
  assert.ok(W.xText(cf).includes("> my M5 Max · 36 GB runs Qwen4-35B-A3B at MLX 3-bit at 42 tok/s (community-measured)"), W.xText(cf));
  // Mac but no speed: created count still beats the fit line; with tiny counts the fit line wins; then likes; then nothing
  assert.strictEqual(W.cardView(Object.assign({}, cf, { community: null })).hero, "3 Spaces shipped in 2026");
  const tiny = Object.assign({}, hubSum, { created: { models: 1, spaces: 2, datasets: 0, quantModels: 0, total: 3 }, label: { label: "HUB EXPLORER", subtitle: "x" } });
  assert.strictEqual(W.cardView(Object.assign({}, cf, { hub: tiny, community: null, label: tiny.label })).hero, "Runs a 35B model locally");
  assert.strictEqual(W.cardView({ hub: tiny, q: {}, label: tiny.label }).hero, "12 likes in 2026");
  const none = Object.assign({}, tiny, { liked: Object.assign({}, tiny.liked, { total: 2 }) });
  const vn = W.cardView({ hub: none, q: {}, label: none.label }); assert.strictEqual(vn.hero, undefined, "under 3: no big stat, the archetype is the hero");
  assert.ok(W.cardView(cf).year.some((r) => r[1] === "shipped"));
  assert.ok(W.redditTitle(c).startsWith("[2026 wrapped] 3 Spaces, 1 dataset on Hugging Face"));
  assert.ok(W.linkedinText(c).startsWith("My 2026 in AI, wrapped: apparently I'm a space builder on Hugging Face."));
});
console.log("\n" + n + " passed");
