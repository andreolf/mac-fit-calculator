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
});
t("label rules, in priority order", () => {
  assert.strictEqual(L({ path: "nomac", bpw: 3.5 }), "MAC WINDOW SHOPPER");
  assert.strictEqual(L({ path: "cloud", spend: 20 }), "CLOUD MAXI");
  assert.strictEqual(L({ path: "cloud", spend: 19 }), "LOCAL CURIOUS");
  assert.strictEqual(L({ path: "cloud" }), "LOCAL CURIOUS");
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
t("X text: local fits", () => {
  const x = W.xText(mk());
  assert.ok(x.startsWith("my mac just ran Qwen4-35B-A3B locally at 42 tok/s 👀\n\n> mac: M5 Max (32-core GPU), 36 GB\n> model: Qwen4-35B-A3B (MLX 3-bit)\n> fits: yes, 3.7 GB left\n> runtime: MLX\n> no cloud, no api bill"), x);
  assert.ok(x.includes("\n\ncan your mac beat this?\n\nchecked with @francescoswiss's mac fit calculator on @huggingface\nhttps://andreolf-mac-fit-calculator.static.hf.space/#chip=m5max32&card=1"));
  assert.ok(!/#\w/.test(x.split("\n").slice(0, -1).join("\n")), "no hashtags"); assert.ok(!/swissintech/i.test(x));
});
t("X text: runtime tags only for Ollama / LM Studio", () => {
  assert.ok(W.xText(mk({ q: { runtime: "ollama" } })).includes("> runtime: @ollama"));
  assert.ok(W.xText(mk({ q: { runtime: "lmstudio" } })).includes("> runtime: @lmstudio"));
  assert.ok(!W.xText(mk({ q: { runtime: "llamacpp" } })).includes("@llama"));
  assert.ok(!W.xText(mk({ q: { runtime: "none" } })).includes("runtime"));
});
t("X text: doesn't fit, no tok/s, savings + $0 line", () => {
  const nf = W.xText(mk({ tps: null, model: Object.assign(mk().model, { verdict: "nofit", headroomBytes: -3 * 2 ** 30, needBytes: 30 * 2 ** 30 }) }));
  assert.ok(nf.startsWith("my 36 GB mac can't run Qwen4-35B-A3B 💀")); assert.ok(nf.includes("> fits: no, needs 3.0 GB more")); assert.ok(nf.includes("how much ram do you actually need?"));
  assert.ok(!nf.includes("no api bill"));
  assert.ok(W.xText(mk({ tps: null })).startsWith("my mac can run Qwen4-35B-A3B locally 👀"));
  const sv = W.xText(mk({ zeroLine: "my mac drafts my slack messages for $0", savings: { total: 12.5, names: ["coding", "summaries"] } }));
  assert.ok(sv.includes("> my mac drafts my slack messages for $0\n> could save ~$13/mo on coding + summaries (estimate)"), sv);
});
t("X text: cloud and no-Mac variants", () => {
  const best = W.bestCurated(M, H, p36);
  const cl = W.xText(mk({ path: "cloud", best, label: { label: "CLOUD MAXI" }, q: { runtime: "none", spend: 40 } }));
  assert.ok(cl.startsWith("I'm a CLOUD MAXI apparently")); assert.ok(cl.includes("> paying $40/mo for what my mac could do")); assert.ok(cl.includes("should i switch to local?"));
  assert.ok(!W.xText(mk({ path: "cloud", best, label: { label: "LOCAL CURIOUS" }, q: { runtime: "none", spend: 0 } })).includes("paying"));
  const g = M.MODELS.find((m) => m.id === "gemma-4-31b");
  const cheapest = W.cheapestMac(M, H, { usablePct: 75, ctx: 8192, kvBytesPerElem: 2, total: g.total, active: g.active, attn: g.attn });
  const nm = W.xText(mk({ path: "nomac", cheapest, label: { label: "MAC WINDOW SHOPPER" }, model: { name: "Gemma 4 31B (dense)", ctx: 8192 }, q: { runtime: "none" } }));
  assert.ok(nm.startsWith("I'm a MAC WINDOW SHOPPER apparently")); assert.ok(nm.includes("> smallest mac that fits: M6, 24 GB")); assert.ok(nm.includes("which mac should i get?"));
});
t("Reddit title + share links", () => {
  assert.strictEqual(W.redditTitle(mk()), "M5 Max 36GB: Qwen4-35B-A3B 3-bit at 42 tok/s");
  const l = W.shareLinks(mk());
  assert.ok(l.x.startsWith("https://x.com/intent/post?text=my%20mac"));
  assert.ok(l.linkedin.startsWith("https://www.linkedin.com/sharing/share-offsite/?url=https%3A%2F%2Fandreolf"));
  assert.ok(l.reddit.includes("&title=M5%20Max%2036GB"));
  assert.ok(/^I've been running/.test(W.linkedinText(mk())));
});
t("cardView: 8 stats, pills, savings line only when set", () => {
  const v = W.cardView(mk());
  assert.strictEqual(v.stats.length, 8); assert.deepStrictEqual(v.pills, ["FITS"]); assert.strictEqual(v.hero, "42 tok/s"); assert.strictEqual(v.lines.length, 0);
  const v2 = W.cardView(mk({ savings: { total: 5, names: ["coding"] }, rank: { text: "faster than 90% of M5 Max users" } }));
  assert.deepStrictEqual(v2.pills, ["FITS", "faster than 90% of M5 Max users"]); assert.ok(v2.lines[0].includes("(estimate)"));
});
console.log("\n" + n + " passed");
