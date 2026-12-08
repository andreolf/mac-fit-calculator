---
title: Will This Model Fit On My Mac
emoji: 💻
colorFrom: gray
colorTo: blue
sdk: static
pinned: false
license: apache-2.0
short_description: LLM memory fit and decode-speed estimates for Apple Silicon
---

# Will this model fit on my Mac?

A single static page (vanilla JS, no build step, no backend, no external requests) that estimates whether a model fits in Apple Silicon unified memory.

- **Live:** https://huggingface.co/spaces/andreolf/mac-fit-calculator
- **Code and submissions:** https://github.com/andreolf/mac-fit-calculator

Pick a chip, memory size, model, quantization and context length to see:

- weight footprint (params × bits per weight)
- KV-cache size for the chosen context, using each model's real attention layout (full, sliding-window and linear-attention layers)
- usable GPU memory and headroom (the ~75% share is a community approximation and editable; the page shows how to read your Mac's real value)
- a fit verdict: fits, tight or won't fit
- a bandwidth-bound decode ceiling (bandwidth ÷ active-weight bytes), which counts only active parameters for MoE models

It also lists results observed on a real M5 Max Mac with 36 GB. No tokens/s figures were measured, so none are shown.

## Save and share setups

- **Save setup** stores named setups in your browser (localStorage). Nothing leaves your machine.
- The full setup is always kept in the URL hash. **Copy share link** copies it, and opening the link restores the same setup.

## Submit a real result

Ran a model on your own Mac? Click **Submit your real result** on the page. It opens a prefilled GitHub issue on this repo (label `result`) using [the result form](.github/ISSUE_TEMPLATE/result.yml). Add your runtime, measured tok/s, peak memory and notes. Reviewed results are added to `community.json` and appear in the **Community results** table. Please only report numbers you measured yourself.

### `community.json` schema

An array of objects. Every field is optional except `chip`, `ram_gb`, `model`, `quant` and `source`:

```json
[
  {
    "chip": "M5 Max (32-core GPU)",
    "ram_gb": 36,
    "model": "Qwen4-35B-A3B",
    "quant": "MLX 3-bit",
    "runtime": "mlx-lm 0.30",
    "context": 8192,
    "tok_s": 0,
    "peak_memory_gb": 0,
    "outcome": "Ran fine",
    "notes": "free text",
    "source": "https://github.com/andreolf/mac-fit-calculator/issues/1",
    "date": "YYYY-MM-DD"
  }
]
```

(The values above only show the types; they aren't a real result. The file ships as an empty array.)

## Data sources

- **Memory bandwidth:** only Apple's official tech spec pages (apple.com/*/specs and support.apple.com tech specs). Every URL is listed in `app.js` and in the page footer. Base M1 has no figure on Apple's page, so you enter it yourself.
- **GPU memory share:** Apple documents Metal's `recommendedMaxWorkingSetSize` but no fixed percentage. ~75% is a community approximation and is editable.
- **Models:** Hugging Face model cards, `config.json` files and safetensors parameter totals.
- **Bits per weight:** MLX `quantize` docs (group size 64 → +0.5 bpw) and the GGUF spec (Q4_0 / Q8_0).

## Run locally

```sh
python3 -m http.server 8000   # then open http://localhost:8000
```

## Licence

Apache-2.0. See [LICENSE](LICENSE). Not affiliated with Apple or any model publisher.
