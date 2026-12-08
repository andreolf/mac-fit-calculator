/* Will this model fit on my Mac? — all logic and data, vanilla JS, no dependencies.
 *
 * SOURCES (read 2026-12-07)
 * Memory bandwidth — Apple official tech spec pages only:
 *   M6, M5 Pro, M5 Max ........ https://www.apple.com/macbook-pro/specs/  (M5 Max 32-core GPU = 460GB/s, sold only with 36GB;
 *                                 40-core GPU = 614GB/s; M6 16GB = 153GB/s, M6 24/32GB = 170GB/s; M5 Pro = 307GB/s)
 *   M5 ........................ https://www.apple.com/macbook-air/specs/ , https://support.apple.com/en-us/125405
 *   M5 Ultra .................. https://www.apple.com/mac-studio/specs/  (1.2TB/s)
 *   M4, M4 Pro ................ https://support.apple.com/en-us/121555  (Mac mini 2024: 120 / 273GB/s)
 *   M4 Max .................... https://support.apple.com/en-us/121553  (14-core CPU/32-core GPU 410GB/s; 16/40 546GB/s)
 *   M3 Ultra .................. https://support.apple.com/en-us/122211  (Mac Studio 2025: 819GB/s)
 *   M3 ........................ https://support.apple.com/en-us/117735  (100GB/s)
 *   M3 Pro, M3 Max ............ https://support.apple.com/en-us/117736  (150; 300 for 30-core GPU, 400 for 40-core GPU)
 *   M2 ........................ https://support.apple.com/en-us/111867  (100GB/s)
 *   M2 Pro, M2 Max ............ https://support.apple.com/en-us/111838  (200 / 400GB/s)
 *   M2 Ultra .................. https://support.apple.com/en-us/111835  (800GB/s)
 *   M1 Pro, M1 Max ............ https://support.apple.com/en-us/111901  (200 / 400GB/s)
 *   M1 Ultra .................. https://support.apple.com/en-us/111900  (800GB/s)
 *   M1 (base) — Apple's spec page lists no bandwidth, so it is not prefilled: use "Other / custom".
 * GPU memory ceiling — Apple documents Metal's recommendedMaxWorkingSetSize but no fixed percentage:
 *   https://developer.apple.com/documentation/metal/mtldevice/recommendedmaxworkingsetsize
 *   ~75% is a community approximation; it's an editable field. Read your real value with MLX:
 *   python -c "import mlx.core as mx; print(mx.device_info()['max_recommended_working_set_size']/2**30)"
 *   https://ml-explore.github.io/mlx/build/html/python/_autosummary/mlx.core.set_wired_limit.html
 * Models — Hugging Face model cards + config.json (parameter totals from the HF safetensors metadata):
 *   https://huggingface.co/Qwen/Qwen4-35B-A3B , https://huggingface.co/google/gemma-4-31B-it ,
 *   https://huggingface.co/google/gemma-4-26B-A4B-it , https://huggingface.co/openbmb/MiniCPM-V-4.7-35B-A3B
 * Quant bits per weight: MLX affine quantization with group_size 64 stores an fp16 scale + bias per group
 *   (+32 bits / 64 weights = +0.5 bpw) — https://ml-explore.github.io/mlx/build/html/python/_autosummary/mlx.core.quantize.html
 *   GGUF Q8_0 / Q4_0: blocks of 32 weights + one fp16 scale (8.5 / 4.5 bpw) — https://github.com/ggml-org/ggml/blob/master/docs/gguf.md
 */
(function (root) {
  "use strict";
  const A = "https://www.apple.com/macbook-pro/specs/";
  const CHIPS = [
    { id: "m6", name: "M6", bw: (ram) => (ram <= 16 ? 153 : 170), bwNote: "153GB/s with 16GB, 170GB/s with 24/32GB", src: A, ram: [16, 24, 32] },
    { id: "m5", name: "M5", bw: 153, src: "https://www.apple.com/macbook-air/specs/", ram: [16, 24, 32] },
    { id: "m5pro", name: "M5 Pro", bw: 307, src: A, ram: [24, 48, 64] },
    { id: "m5max32", name: "M5 Max (32-core GPU)", bw: 460, src: A, ram: [36] },
    { id: "m5max40", name: "M5 Max (40-core GPU)", bw: 614, src: A, ram: [48, 64, 128] },
    { id: "m5ultra", name: "M5 Ultra", bw: 1200, src: "https://www.apple.com/mac-studio/specs/", ram: [96, 256, 512] },
    { id: "m4", name: "M4", bw: 120, src: "https://support.apple.com/en-us/121555" },
    { id: "m4pro", name: "M4 Pro", bw: 273, src: "https://support.apple.com/en-us/121555" },
    { id: "m4max32", name: "M4 Max (32-core GPU)", bw: 410, src: "https://support.apple.com/en-us/121553" },
    { id: "m4max40", name: "M4 Max (40-core GPU)", bw: 546, src: "https://support.apple.com/en-us/121553" },
    { id: "m3", name: "M3", bw: 100, src: "https://support.apple.com/en-us/117735" },
    { id: "m3pro", name: "M3 Pro", bw: 150, src: "https://support.apple.com/en-us/117736" },
    { id: "m3max30", name: "M3 Max (30-core GPU)", bw: 300, src: "https://support.apple.com/en-us/117736" },
    { id: "m3max40", name: "M3 Max (40-core GPU)", bw: 400, src: "https://support.apple.com/en-us/117736" },
    { id: "m3ultra", name: "M3 Ultra", bw: 819, src: "https://support.apple.com/en-us/122211" },
    { id: "m2", name: "M2", bw: 100, src: "https://support.apple.com/en-us/111867" },
    { id: "m2pro", name: "M2 Pro", bw: 200, src: "https://support.apple.com/en-us/111838" },
    { id: "m2max", name: "M2 Max", bw: 400, src: "https://support.apple.com/en-us/111838" },
    { id: "m2ultra", name: "M2 Ultra", bw: 800, src: "https://support.apple.com/en-us/111835" },
    { id: "m1pro", name: "M1 Pro", bw: 200, src: "https://support.apple.com/en-us/111901" },
    { id: "m1max", name: "M1 Max", bw: 400, src: "https://support.apple.com/en-us/111901" },
    { id: "m1ultra", name: "M1 Ultra", bw: 800, src: "https://support.apple.com/en-us/111900" },
    { id: "custom", name: "Other / custom (enter bandwidth)", bw: null, src: null },
  ];
  const RAM_SIZES = [8, 16, 18, 24, 32, 36, 48, 64, 96, 128, 192, 256, 512];

  /* attn: list of attention-layer groups that keep a KV cache.
   *  layers, kvHeads, headDim, kvFactor (2 = separate K and V, 1 = unified K=V), window (null = full context).
   * Linear-attention (recurrent) layers keep a small fixed-size state and are not counted. */
  const MODELS = [
    { id: "qwen4-35b-a3b", name: "Qwen4-35B-A3B (MoE)", total: 56.823e9, active: 3e9,
      paramNote: "Card: 35B with 3B activated, plus 20B n-gram embedding and 2B MTP; 56.8B stored (HF safetensors). Active ≈ 3B.",
      attn: [{ layers: 10, kvHeads: 2, headDim: 256, kvFactor: 2, window: null }],
      kvNote: "40 layers: 10 full attention (2 KV heads × 256) + 30 linear attention (fixed state, not counted). Sparse-attention indexer cache not counted.",
      src: "https://huggingface.co/Qwen/Qwen4-35B-A3B", maxCtx: 1048576 },
    { id: "minicpm-v-4.7", name: "MiniCPM-V 4.7 35B-A3B (MoE, vision/video)", total: 35.213e9, active: 3e9,
      paramNote: "35.2B stored (HF safetensors, incl. vision encoder). Active ≈ 3B per the '35B-A3B' name.",
      attn: [{ layers: 10, kvHeads: 2, headDim: 256, kvFactor: 2, window: null }],
      kvNote: "40 layers: 10 full attention (2 KV heads × 256) + 30 linear attention (not counted). Visual tokens count toward context.",
      src: "https://huggingface.co/openbmb/MiniCPM-V-4.7-35B-A3B", maxCtx: 262144 },
    { id: "gemma-4-31b", name: "Gemma 4 31B (dense)", total: 31.273e9, active: 30.7e9,
      paramNote: "Card: 30.7B text + ~550M vision encoder; 31.3B stored. Dense: every weight is read per token.",
      attn: [
        { layers: 10, kvHeads: 4, headDim: 512, kvFactor: 1, window: null },
        { layers: 50, kvHeads: 16, headDim: 256, kvFactor: 2, window: 1024 },
      ],
      kvNote: "60 layers: 10 global (4 KV heads × 512, unified K=V) + 50 sliding-window (16 × 256, window 1024).",
      src: "https://huggingface.co/google/gemma-4-31B-it", maxCtx: 262144 },
    { id: "gemma-4-26b-a4b", name: "Gemma 4 26B A4B (MoE)", total: 25.806e9, active: 3.8e9,
      paramNote: "Card: 25.2B total, 3.8B active; 25.8B stored (incl. vision).",
      attn: [
        { layers: 5, kvHeads: 2, headDim: 512, kvFactor: 1, window: null },
        { layers: 25, kvHeads: 8, headDim: 256, kvFactor: 2, window: 1024 },
      ],
      kvNote: "30 layers: 5 global (2 KV heads × 512, unified K=V) + 25 sliding-window (8 × 256, window 1024).",
      src: "https://huggingface.co/google/gemma-4-26B-A4B-it", maxCtx: 262144 },
    { id: "custom", name: "Custom model…", custom: true, src: null },
  ];

  const QUANTS = [
    { id: "mlx3", name: "MLX 3-bit (3.5 bpw)", bpw: 3.5 },
    { id: "mlx4", name: "MLX 4-bit (4.5 bpw)", bpw: 4.5 },
    { id: "mlx6", name: "MLX 6-bit (6.5 bpw)", bpw: 6.5 },
    { id: "mlx8", name: "MLX 8-bit (8.5 bpw)", bpw: 8.5 },
    { id: "q4_0", name: "GGUF Q4_0 (4.5 bpw)", bpw: 4.5 },
    { id: "q8_0", name: "GGUF Q8_0 (8.5 bpw)", bpw: 8.5 },
    { id: "bf16", name: "BF16 (16 bpw)", bpw: 16 },
    { id: "custom", name: "Custom bpw…", bpw: null },
  ];

  const GIB = 2 ** 30;
  const TIGHT_FRACTION = 0.9; // this tool's own rule of thumb, not an Apple number

  function chipBandwidth(chip, ramGB) {
    if (!chip || chip.bw == null) return null;
    return typeof chip.bw === "function" ? chip.bw(ramGB) : chip.bw;
  }

  function kvBytes(attn, ctx, kvBytesPerElem) {
    let b = 0;
    for (const g of attn || []) {
      const tokens = g.window ? Math.min(ctx, g.window) : ctx;
      b += g.layers * g.kvHeads * g.headDim * g.kvFactor * tokens * kvBytesPerElem;
    }
    return b;
  }

  /* p: {ramGB, bwGBs, usablePct, total, active, bpw, attn, ctx, kvBytesPerElem, overheadGB} */
  function estimate(p) {
    const weights = (p.total * p.bpw) / 8;
    const activeW = (p.active * p.bpw) / 8;
    const kv = kvBytes(p.attn, p.ctx, p.kvBytesPerElem);
    const overhead = (p.overheadGB || 0) * GIB;
    const need = weights + kv + overhead;
    const usable = p.ramGB * GIB * (p.usablePct / 100);
    const ratio = need / usable;
    const verdict = !(usable > 0) ? "unknown" : ratio <= TIGHT_FRACTION ? "fits" : ratio <= 1 ? "tight" : "nofit";
    // Decode is memory-bandwidth bound: each new token reads the active weights plus the KV cache once.
    const tps = p.bwGBs > 0 ? (p.bwGBs * 1e9) / (activeW + kv) : null;
    return { weights, activeW, kv, overhead, need, usable, headroom: usable - need, ratio, verdict, tps };
  }

  const api = { CHIPS, MODELS, QUANTS, RAM_SIZES, GIB, TIGHT_FRACTION, chipBandwidth, kvBytes, estimate };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.MacFit = api;
})(typeof window !== "undefined" ? window : globalThis);
