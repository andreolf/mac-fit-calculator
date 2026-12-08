---
title: Will This Model Fit On My Mac
emoji: 💻
colorFrom: gray
colorTo: blue
sdk: static
pinned: false
license: apache-2.0
short_description: LLM memory fit and decode-speed estimates for Apple Silicon
hf_oauth: true
# "openid profile" are always included. write-discussions = open Pull Requests on behalf of the user (used only for the
# result PR on the public andreolf/mac-fit-results dataset). See https://huggingface.co/docs/hub/spaces-oauth#scopes
hf_oauth_scopes:
  - write-discussions
---

# Will this model fit on my Mac?

A single static page (vanilla JS, no build step, no backend, no CDNs) that estimates whether a model fits in Apple Silicon unified memory. The only network calls go to huggingface.co (public Hub API, and OAuth if you sign in).

- **Live:** https://huggingface.co/spaces/andreolf/mac-fit-calculator
- **Code and issues:** https://github.com/andreolf/mac-fit-calculator
- **Results dataset:** https://huggingface.co/datasets/andreolf/mac-fit-results (CC0, self-reported)

Pick a chip, memory size, model, quantization and context length to see:

- weight footprint (params × bits per weight)
- KV-cache size for the chosen context, using each model's real attention layout (full, sliding-window and linear-attention layers)
- usable GPU memory and headroom (the ~75% share is a community approximation and editable; the page shows how to read your Mac's real value)
- a fit verdict: fits, tight or won't fit
- a bandwidth-bound decode ceiling (bandwidth ÷ active-weight bytes), which counts only active parameters for MoE models

Plus:

- **Any Hugging Face model:** paste a repo id (e.g. `google/gemma-4-31B-it` or `mlx-community/Qwen4-35B-A3B-3bit`). The page reads `/api/models/{id}` (safetensors parameter count, base model) and `config.json` (layers, KV heads, head dim, sliding window, MoE experts) in your browser. For quantized MLX repos it takes the parameter count from the base model. Gated repos show a clear message and let you enter the architecture yourself.
- **Best fit and run commands:** the highest-precision quant (BF16, MLX 8/6/4/3-bit) that stays under 90% of usable memory, with an `mlx_lm.generate` command for the matching `mlx-community` repo (found through the Hub search API; if there's none, it says so and offers `mlx_lm.convert`). If a GGUF repo exists, it picks the largest quant that fits from the repo's actual file sizes and shows `llama-cli -hf` and `ollama run hf.co/…` commands. It never invents repo names.
- **Speed leaderboard:** merged results from the dataset plus `community.json`, sortable and filterable.

It also lists results observed on a real M5 Max Mac with 36 GB. No tokens/s figures were measured, so none are shown.

## Save and share setups

- **Save setup** stores named setups in your browser (localStorage). Nothing leaves your machine.
- The full setup is always kept in the URL hash. **Copy share link** copies it, and opening the link restores the same setup.

## Sign in with Hugging Face

The Space uses Hugging Face OAuth (`hf_oauth: true`) with the authorization-code + PKCE flow from the [Spaces OAuth docs](https://huggingface.co/docs/hub/spaces-oauth), implemented in `auth.js` (no SDK, no CDN). It requests only `write-discussions` on top of the always-included `openid profile`: per the docs, that scope lets the app "open discussions and Pull Requests on behalf of the user", which is all the result submission needs on a public dataset. It can't write to your repos. The access token stays in your browser's localStorage and is removed when you sign out. Saved setups always stay in localStorage too; nothing is written to your account.

## Submit a real result

Ran a model on your own Mac? Click **Submit your real result** and fill in runtime, measured tok/s, peak memory, whether it ran, notes, and tick "I measured this myself".

- **Signed in with Hugging Face:** **Open pull request** commits one file, `submissions/<date>-<user>-<id>.jsonl`, to a new pull request on [andreolf/mac-fit-results](https://huggingface.co/datasets/andreolf/mac-fit-results), recording your HF username. The maintainer reviews and merges it. The dataset card documents the schema.
- **Not signed in:** the GitHub fallback opens a prefilled GitHub issue on this repo (label `result`) using [the result form](.github/ISSUE_TEMPLATE/result.yml). Add your runtime, measured tok/s, peak memory and notes. Reviewed results are added to `community.json` and appear in the **speed leaderboard**. Please only report numbers you measured yourself.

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

## Run locally and test

```sh
python3 -m http.server 8765   # then open http://localhost:8765 (sign-in only works on the live Space)
node tests/unit.test.js        # PR payload, config parsing, best fit, GGUF grouping
python3 tests/e2e.py           # Playwright: UI, Hub autofill, share/save, leaderboard, mocked OAuth + PR
```

## Licence

Apache-2.0. See [LICENSE](LICENSE). Not affiliated with Apple or any model publisher.
