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

(The values above only show the types; they aren't a real result. The file currently holds one row: the maintainer's own measured run, Qwen4-35B-A3B MLX 3-bit on an M5 Max 36 GB, 41.7–55.4 tok/s with 42 listed, peak 25.4 GB.)

## My 2026 in AI, Wrapped (share card)

The Space opens on the Wrapped card. The full fit calculator and the leaderboard sit below it. There are two ways in:

1. **Connect Hugging Face → get your 2026 AI Wrapped** (one tap, the existing HF OAuth sign-in). The card builds itself from your **public** Hub data, fetched in the browser with no backend:
   - `GET /api/users/{user}/overview`: name, avatar, joined date, followers.
   - `GET /api/users/{user}/likes`: each like has its own `createdAt`, so only likes made in 2026 count.
   - `GET /api/models|spaces|datasets?author={user}`: repos whose `createdAt` is in 2026; GGUF/MLX tags mark quantized models.

   All five endpoints are public and send CORS headers for the Space origin; this was checked on 2026-12-07 with no token. They need no OAuth scope, so the existing `openid profile write-discussions` scopes are enough. `/api/whoami-v2` needs a token and isn't used, because the username comes from the sign-in.

   After that there's at most one optional tap (which Mac, or No Mac) to add a fit line. A stat that can't be fetched is hidden, as are zero counts.
2. **No account? Make it in 3 taps:**
   - Your Mac: one tap picks chip and RAM from Apple's current configs. There's also "Older Mac" and "No Mac".
   - Up to 3 AIs you used most in 2026.
   - Your 2026 in one word.

   The card redraws after every tap. Download, copy and share buttons appear right after the third tap, with no scrolling (Playwright checks this at 390x844 and 1280x800).

Everything else is under **Add more stats** (all optional): measured tok/s, local model and quant, local-AI frequency, runtime, main use, top task, how often you used AI, first local model, cloud spend, the savings estimate, and name/handle.

The year comes from one constant, `YEAR` in `wrapped.js`. Change it to roll the page, card, share text and file names to 2027.

**Archetypes (3-tap mode):**

- No Mac → MAC WINDOW SHOPPER.
- Only cloud AIs picked → CLOUD MAXI (LOCAL CURIOUS if you type a spend under $20/mo).
- Any open-weights pick (Qwen, Llama, Gemma, Mistral, gpt-oss, DeepSeek), a measured tok/s or a chosen local model → local path. The local labels then come from the model + quant the card picked:
  - the chosen model;
  - otherwise the largest curated model from a picked family that fits;
  - otherwise the largest curated model that fits.

  An explicit "how often do you run local AI" answer overrides the picks.

**Big hero stat (lime headline), first that applies wins:** (1) tok/s, either your own measurement or a real community run for the exact Mac + model + quant; (2) Hugging Face mode: the biggest 2026 count of Spaces / models / datasets you created, with your archetype's own kind first (e.g. "6 Spaces shipped in 2026"); (3) with a Mac picked and a model that fits: "Runs a 35B model locally" (size taken from the model's name); (4) Hugging Face mode: likes in 2026. Counts under 3 never become the hero; if nothing qualifies, the big stat is dropped and the archetype is the hero. The stat used as the hero isn't repeated in the grid.

**Hugging Face archetypes:** first match wins; the full list is in `hubwrapped.js` and on the page.

1. SPACE BUILDER: ≥ 2 Spaces created this year, at least as many as models + datasets.
2. QUANT SMITH: a GGUF/MLX model published this year.
3. MODEL MAKER: ≥ 2 models created.
4. DATASET DIGGER: ≥ 2 datasets created.
5. LOCAL MAXXER: ≥ 3 liked models, ≥ 30% of them quantized or local-ready.
6. MOE ENJOYER: ≥ 3 liked models, ≥ 30% of them mixture-of-experts.
7. LIKE MACHINE: ≥ 50 likes.
8. FRESH FACE: joined this year.
9. HUB LURKER: no likes and no new repos.
10. HUB EXPLORER: everything else.

If a request fails, no rule fires on a fake zero.

**Community speed:** a local card shows "Community-measured: N tok/s on this exact setup" only when the leaderboard has a real result for the same Mac, model and quant.

**Shared links:** the URL hash (`#w=1&mac=…&ai=…&word=…&hub=…`) opens straight into the card with a **Make yours** button, which resets into the 3-tap flow. A shared Hugging Face card re-reads the same public data.

**Labels:** fixed rules, and the first match wins. The full list with subtitles is in the "How labels work" note on the page and in `wrapped.js` (`RULES`). In order:

1. MAC WINDOW SHOPPER: no Mac.
2. CLOUD MAXI: cloud only and spend ≥ $20/mo.
3. LOCAL CURIOUS: cloud only.
4. QUANT GOBLIN: ≤ 3.5 bpw.
5. CONTEXT HOARDER: ≥ 128K context.
6. VIDEO WIZARD: main use is video or images.
7. RAM MAXXER: ≥ 96 GB.
8. MOE ENJOYER: active params < half the total.
9. TINY MODEL MONK: < 10B.
10. CLOUD REFUGEE: uses local AI daily.
11. LOCAL CURIOUS: everything else.

**Rank pills** ("faster than N% of … users") only appear once a chip+model bucket has at least 10 real leaderboard results.

**Savings estimate:** you choose tasks and how often (per day or per week). The tasks are coding, writing, summaries, video, agents, email triage, Slack drafts, email replies, meeting notes, calendar cleanup, tweets, translation and file renaming.

- **Tokens per task** are editable assumptions. Each default explains itself, based on OpenAI's "1 token ≈ 4 chars ≈ 0.75 words" and Gemini's "263 tokens per second of video".
- **Cloud cost** = tokens × the official API price of a model you pick. Prices come from the official pricing pages, read 2026-12-07; URLs are in `wrapped.js`. Gemini 3.8 Flash's promo price ends 2026-12-31, so the date is handled. You can also type a custom price.
- **Subscription:** your typed subscription spend is added only if you tick the box.
- **Local** costs $0 in API fees. Electricity only counts if you enter a kWh price and watts. There's no default for watts because Apple publishes no AI-load figure.
- **The card line** appears only when the inputs are set, and is always labelled as an estimate.

**Sharing:** download or copy the PNG; X, LinkedIn and Reddit links come prefilled, all framed as "my 2026 in AI, wrapped". There are no hashtags, the X post uses the "> " line format, and the post is kept within X's 280-character count by dropping the least important lines first. You still attach the image yourself, because those sites can't take it from a link. The shared link restores your setup and asks the visitor to make their own card.

## Data sources

- **Memory bandwidth:** only Apple's official tech spec pages (apple.com/*/specs and support.apple.com tech specs). Every URL is listed in `app.js` and in the page footer. Base M1 has no figure on Apple's page, so you enter it yourself.
- **GPU memory share:** Apple documents Metal's `recommendedMaxWorkingSetSize` but no fixed percentage. ~75% is a community approximation and is editable.
- **Models:** Hugging Face model cards, `config.json` files and safetensors parameter totals.
- **Bits per weight:** MLX `quantize` docs (group size 64 → +0.5 bpw) and the GGUF spec (Q4_0 / Q8_0).

## Run locally and test

```sh
python3 -m http.server 8765   # then open http://localhost:8765 (sign-in only works on the live Space)
node tests/unit.test.js        # PR payload, config parsing, best fit, GGUF grouping
node tests/wrapped.test.js     # Wrapped: 3-tap flow, paths, label rules, prices, savings, share texts, share hash
node tests/hubwrapped.test.js  # Hugging Face mode: this-year filtering, archetype rules, endpoints (offline fixtures)
python3 tests/e2e.py           # Playwright: UI, Hub autofill, share/save, leaderboard, mocked OAuth + PR
python3 tests/wrapped_e2e.py   # Playwright: 3 taps to a card on mobile + desktop, all paths, HF mode (real public account), shared links
```

## Licence

Apache-2.0. See [LICENSE](LICENSE). Not affiliated with Apple or any model publisher.
