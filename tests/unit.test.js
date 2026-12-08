// Run: node tests/unit.test.js  (no dependencies)
const assert = require("assert");
const H = require("../hub.js"), M = require("../app.js");
let n = 0; const t = (name, fn) => { fn(); n++; console.log("ok -", name); };
const setup = { chip: "m5max32", ram: "36", bw: "460", pct: "75", model: "qwen4-35b-a3b", quant: "mlx3", ctx: "8192", kvq: "2", ovh: "0" };
const base = { id: "ab12cd34", now: "2026-12-08T01:30:00.000Z", hfUser: "someone", setup, chipName: "M5 Max (32-core GPU)", ramGB: 36, modelId: "Qwen/Qwen4-35B-A3B",
  modelName: "Qwen4-35B-A3B (MoE)", quantName: "MLX 3-bit (3.5 bpw)", bpw: 3.5, runtime: " mlx-lm 0.30 ", tokS: "41.5", peakGB: "", ran: true, notes: "8K ctx", measuredMyself: true };

t("buildEntry requires sign-in, confirmation, runtime and ran", () => {
  assert.throws(() => H.buildEntry({ ...base, hfUser: null }), /Sign in/);
  assert.throws(() => H.buildEntry({ ...base, measuredMyself: false }), /measured this myself/);
  assert.throws(() => H.buildEntry({ ...base, runtime: "  " }), /Runtime/);
  assert.throws(() => H.buildEntry({ ...base, ran: null }), /ran/);
});
t("buildEntry shapes the dataset row", () => {
  const e = H.buildEntry(base);
  assert.deepStrictEqual(Object.keys(e), ["id", "submitted_at", "hf_user", "chip", "chip_name", "ram_gb", "bandwidth_gbs", "model_id", "model_name", "quant", "bpw", "context", "runtime", "tok_s", "peak_memory_gb", "ran", "notes", "measured_myself", "setup"]);
  assert.strictEqual(e.hf_user, "someone"); assert.strictEqual(e.tok_s, 41.5); assert.strictEqual(e.peak_memory_gb, null);
  assert.strictEqual(e.runtime, "mlx-lm 0.30"); assert.strictEqual(e.bandwidth_gbs, 460); assert.strictEqual(e.context, 8192); assert.strictEqual(e.measured_myself, true);
});
t("buildPrRequest = NDJSON commit with create_pr=1 on the dataset", () => {
  const e = H.buildEntry({ ...base, notes: "ünïcødé ✓" });
  const r = H.buildPrRequest(e, "hf_oauth_mock");
  assert.strictEqual(r.url, "https://huggingface.co/api/datasets/andreolf/mac-fit-results/commit/main?create_pr=1");
  assert.strictEqual(r.init.method, "POST");
  assert.strictEqual(r.init.headers.Authorization, "Bearer hf_oauth_mock");
  assert.strictEqual(r.init.headers["Content-Type"], "application/x-ndjson");
  const lines = r.init.body.split("\n").map((l) => JSON.parse(l));
  assert.strictEqual(lines.length, 2);
  assert.strictEqual(lines[0].key, "header"); assert.ok(lines[0].value.summary.startsWith("Result: Qwen/Qwen4-35B-A3B"));
  assert.ok(lines[0].value.description.includes("@someone"));
  assert.strictEqual(lines[1].key, "file"); assert.strictEqual(lines[1].value.encoding, "base64");
  assert.strictEqual(lines[1].value.path, "submissions/2026-12-08-someone-ab12cd34.jsonl");
  const decoded = Buffer.from(lines[1].value.content, "base64").toString("utf8");
  assert.ok(decoded.endsWith("\n")); assert.deepStrictEqual(JSON.parse(decoded), e);
});
(async () => {
  const e = H.buildEntry(base); let seen;
  const ok = await H.openResultPr(async (u, i) => { seen = { u, i }; return { ok: true, status: 200, json: async () => ({ pullRequestUrl: "https://huggingface.co/datasets/andreolf/mac-fit-results/discussions/1", commitOid: "abc" }) }; }, e, "tok");
  assert.strictEqual(ok.url, "https://huggingface.co/datasets/andreolf/mac-fit-results/discussions/1"); assert.ok(seen.u.endsWith("create_pr=1"));
  await assert.rejects(H.openResultPr(async () => ({ ok: false, status: 403, json: async () => ({ error: "insufficient scope" }) }), e, "tok"), /refused.*insufficient scope/);
  console.log("ok - openResultPr (mocked fetch)"); n++;
  t("parseConfig: Gemma-style hybrid with unified K=V", () => {
    const p = H.parseConfig({ text_config: { num_hidden_layers: 6, num_attention_heads: 8, num_key_value_heads: 4, head_dim: 64, global_head_dim: 128, num_global_key_value_heads: 2, attention_k_eq_v: true, sliding_window: 512,
      layer_types: ["sliding_attention", "sliding_attention", "full_attention", "sliding_attention", "sliding_attention", "full_attention"] } });
    assert.deepStrictEqual(p.attn, [{ layers: 2, kvHeads: 2, headDim: 128, kvFactor: 1, window: null }, { layers: 4, kvHeads: 4, headDim: 64, kvFactor: 2, window: 512 }]);
  });
  t("parseConfig: plain dense, linear layers skipped", () => {
    assert.deepStrictEqual(H.parseConfig({ num_hidden_layers: 32, num_attention_heads: 32, num_key_value_heads: 8, hidden_size: 4096 }).attn, [{ layers: 32, kvHeads: 8, headDim: 128, kvFactor: 2, window: null }]);
    const q = H.parseConfig({ num_hidden_layers: 4, num_attention_heads: 16, num_key_value_heads: 2, head_dim: 256, layer_types: ["linear_attention", "linear_attention", "linear_attention", "full_attention"] });
    assert.deepStrictEqual(q.attn, [{ layers: 1, kvHeads: 2, headDim: 256, kvFactor: 2, window: null }]);
  });
  t("ggufQuants groups split files, skips mmproj/MTP", () => {
    const g = H.ggufQuants([{ rfilename: "Q8_0/X-Q8_0-00001-of-00002.gguf", size: 10 }, { rfilename: "Q8_0/X-Q8_0-00002-of-00002.gguf", size: 5 }, { rfilename: "X-UD-Q4_K_XL.gguf", size: 7 },
      { rfilename: "mmproj-F16.gguf", size: 99 }, { rfilename: "MTP/mtp-X-Q8_0.gguf", size: 99 }]);
    assert.deepStrictEqual(g, [{ tag: "Q8_0", bytes: 15 }, { tag: "UD-Q4_K_XL", bytes: 7 }]);
  });
  t("bestQuant picks highest precision under 90%", () => {
    const q = M.MODELS[0];
    const b = H.bestQuant(M, { ramGB: 36, usablePct: 75, total: q.total, active: q.active, attn: q.attn, ctx: 8192, kvBytesPerElem: 2, bwGBs: 460 }, M.QUANTS, 0.9);
    assert.strictEqual(b.quant.bpw, 3.5);
  });
  t("commands only for real repos", () => {
    assert.deepStrictEqual(H.commands({}), []);
    assert.strictEqual(H.commands({ mlxRepo: "mlx-community/X-4bit" })[0].cmd, 'mlx_lm.generate --model mlx-community/X-4bit --prompt "Hello" --max-tokens 256');
    assert.deepStrictEqual(H.commands({ ggufRepo: "u/X-GGUF", ggufTag: "Q4_K_M" }).map((c) => c.cmd), ["llama-cli -hf u/X-GGUF:Q4_K_M", "ollama run hf.co/u/X-GGUF:Q4_K_M"]);
  });
  t("leaderboard rows normalize both sources", () => {
    const rows = H.parseJsonl('{"chip_name":"M5","ram_gb":24,"model_id":"a/b","tok_s":"12.5","ran":true,"hf_user":"x"}\nnot json\n\n');
    assert.strictEqual(rows.length, 1); const r = H.normalizeRow(rows[0], "hf");
    assert.strictEqual(r.tok_s, 12.5); assert.strictEqual(r.mac, "M5"); assert.strictEqual(r.ran, true);
    assert.strictEqual(H.normalizeRow({ chip: "M4", outcome: "Did not fit / failed to load" }, "github").ran, false);
  });
  console.log("\n" + n + " passed");
})().catch((e) => { console.error("FAIL", e); process.exit(1); });
