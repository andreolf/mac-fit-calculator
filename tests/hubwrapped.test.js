// Run: node tests/hubwrapped.test.js  (offline: fixtures shaped like the real public API responses checked on 2026-12-07)
const assert = require("assert");
const HW = require("../hubwrapped.js"), M = require("../app.js");
let n = 0; const t = (name, fn) => Promise.resolve(fn()).then(() => { n++; console.log("ok -", name); });
const like = (d, name, type) => ({ createdAt: d + "T10:00:00.000Z", repo: { name, type: type || "model" } });
const repo = (id, d, tags) => ({ id, createdAt: d + "T10:00:00.000Z", tags: tags || [] });
const raw = (o) => Object.assign({ user: "u", overview: { fullname: "U", avatarUrl: "https://a/x.png", createdAt: "2023-05-01T00:00:00.000Z", numFollowers: 2 },
  likes: [], models: [], spaces: [], datasets: [], errors: [] }, o);
const L = (o) => HW.summarize(raw(o), 2026).label.label;
(async () => {
  await t("only this year's likes and repos count", () => {
    const s = HW.summarize(raw({ likes: [like("2026-03-01", "Qwen/A"), like("2026-02-01", "Qwen/B"), like("2025-12-31", "old/C"), like("2026-01-05", "x/space", "space")],
      spaces: [repo("u/s1", "2026-01-01"), repo("u/s0", "2025-01-01")] }), 2026);
    assert.strictEqual(s.liked.total, 3); assert.strictEqual(s.liked.models, 2); assert.deepStrictEqual(s.liked.topOrgs, ["Qwen"]);
    assert.deepStrictEqual(s.liked.recentModels, ["Qwen/A", "Qwen/B"]); assert.strictEqual(s.created.spaces, 1); assert.strictEqual(s.joinedYear, 2023);
  });
  await t("archetype rules, first match wins", () => {
    assert.strictEqual(L({ spaces: [repo("u/a", "2026-01-01"), repo("u/b", "2026-02-01")], models: [repo("u/m", "2026-01-01", ["gguf"])] }), "SPACE BUILDER");
    assert.strictEqual(L({ models: [repo("u/m", "2026-01-01", ["gguf"])] }), "QUANT SMITH");
    assert.strictEqual(L({ models: [repo("u/m", "2026-01-01"), repo("u/n", "2026-02-01")] }), "MODEL MAKER");
    assert.strictEqual(L({ datasets: [repo("u/d", "2026-01-01"), repo("u/e", "2026-02-01")] }), "DATASET DIGGER");
    assert.strictEqual(L({ likes: [like("2026-01-01", "mlx-community/X-4bit"), like("2026-01-02", "a/B-GGUF"), like("2026-01-03", "c/D")] }), "LOCAL MAXXER");
    assert.strictEqual(L({ likes: [like("2026-01-01", "a/X-30B-A3B"), like("2026-01-02", "b/Mixtral-8x7B"), like("2026-01-03", "c/D")] }), "MOE ENJOYER");
    assert.strictEqual(L({ likes: Array.from({ length: 50 }, (_, i) => like("2026-01-01", "o" + i + "/space" + i, "space")) }), "LIKE MACHINE");
    assert.strictEqual(L({ overview: { createdAt: "2026-02-01T00:00:00.000Z" }, likes: [like("2026-03-01", "x/y", "space")] }), "FRESH FACE");
    assert.strictEqual(L({}), "HUB LURKER");
    assert.strictEqual(L({ likes: [like("2026-03-01", "x/y")] }), "HUB EXPLORER");
    assert.strictEqual(new Set(HW.RULES.map((r) => r[0])).size, HW.RULES.length);
    HW.RULES.forEach((r) => assert.ok(HW.LABELS[r[0]] && r[1].length > 5));
  });
  await t("missing data never fires a rule on a fake zero", () => {
    assert.strictEqual(L({ likes: null, models: null, errors: ["likes", "models"] }), "HUB EXPLORER", "not HUB LURKER when likes/repos failed to load");
  });
  await t("local / MoE detection", () => {
    ["mlx-community/Qwen4-4bit", "bartowski/X-GGUF", "a/b-Q4_K_M", "unsloth/whatever"].forEach((x) => assert.ok(HW.isLocalRepo(x), x));
    ["Qwen/Qwen4-35B-A3B", "moonshotai/Kimi-K3"].forEach((x) => assert.ok(!HW.isLocalRepo(x), x));
    assert.ok(HW.isMoE("Qwen/Qwen4-35B-A3B") && !HW.isMoE("google/gemma-4-31B-it"));
  });
  await t("liked curated model maps to the calculator by HF id", () => {
    assert.strictEqual(HW.likedCurated(M, {}, ["x/y", "Qwen/Qwen4-35B-A3B"]), "qwen4-35b-a3b");
    assert.strictEqual(HW.likedCurated(M, {}, ["x/y"]), null);
  });
  await t("fetchHub: public endpoints only, no token; profile required", async () => {
    const seen = [];
    const ok = (body) => Promise.resolve({ ok: true, json: () => Promise.resolve(body) });
    const f = (url, init) => { seen.push([url, init]); return url.includes("/overview") ? ok({ fullname: "U" }) : url.includes("/likes") ? Promise.resolve({ ok: false, status: 500 }) : ok([]); };
    const r = await HW.fetchHub(f, "someone");
    assert.deepStrictEqual(r.errors, ["likes"]); assert.strictEqual(r.likes, null);
    assert.ok(seen.every(([u, init]) => u.startsWith("https://huggingface.co/api/") && init === undefined), "no auth header");
    assert.deepStrictEqual(seen.map(([u]) => u.replace("https://huggingface.co", "")).sort(), ["/api/datasets?author=someone&limit=1000", "/api/models?author=someone&limit=1000&full=true", "/api/spaces?author=someone&limit=1000", "/api/users/someone/likes", "/api/users/someone/overview"]);
    await assert.rejects(() => HW.fetchHub(f, "bad name!"));
    await assert.rejects(() => HW.fetchHub(() => Promise.resolve({ ok: false, status: 404 }), "nobody"));
  });
  console.log("\n" + n + " passed");
})().catch((e) => { console.error(e); process.exit(1); });
