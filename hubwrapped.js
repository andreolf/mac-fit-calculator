/* Hugging Face mode for the Wrapped card: builds the card from a user's PUBLIC Hub data, fetched in the browser. No backend.
 *
 * Endpoints (checked 2026-12-07 from the Space origin: all public, no token, CORS allowed):
 *   GET /api/users/{user}/overview   -> fullname, avatarUrl, createdAt (joined), numFollowers, numModels/numSpaces/numDatasets, numLikes
 *   GET /api/users/{user}/likes      -> [{ createdAt (when the like was made), repo: { name, type } }], newest first
 *   GET /api/models?author={user}&limit=1000&full=true    -> repos with createdAt and tags
 *   GET /api/spaces?author={user}&limit=1000              -> repos with createdAt
 *   GET /api/datasets?author={user}&limit=1000            -> repos with createdAt
 * /api/whoami-v2 needs a token and isn't used: the username comes from the OAuth sign-in (or a shared link).
 * None of these need an OAuth scope, so the existing "openid profile write-discussions" scopes are enough.
 */
(function (root) {
  "use strict";
  const HUB = "https://huggingface.co";
  const LIMIT = 1000;
  /* Orgs that mostly publish local-ready quantized weights, and name patterns for quantized / on-device repos. */
  const LOCAL_ORGS = ["mlx-community", "lmstudio-community", "unsloth", "bartowski", "ggml-org", "thebloke", "quantfactory"];
  const LOCAL_RE = /(^|[-_./])(mlx|gguf|awq|gptq|exl2|[2-8]-?bit|q[2-8]_k(_[a-z]+)?|q[2-8]_0|iq[1-4]_[a-z]+)([-_./]|$)/i;
  const MOE_RE = /(^|[-_])a\d+(\.\d+)?b($|[-_])|moe|mixtral/i;
  const isLocalRepo = (name) => LOCAL_ORGS.includes(String(name).split("/")[0].toLowerCase()) || LOCAL_RE.test(String(name));
  const isMoE = (name) => MOE_RE.test(String(name).split("/").pop());
  const yearOf = (iso) => (iso ? +String(iso).slice(0, 4) : null);

  async function fetchHub(fetchFn, user) {
    if (!/^[\w.-]{1,64}$/.test(user || "")) throw new Error("invalid username");
    const get = (path) => fetchFn(HUB + path).then((r) => (r.ok ? r.json() : Promise.reject(new Error(path + " HTTP " + r.status))));
    const u = encodeURIComponent(user), out = { user, errors: [] };
    const tasks = {
      overview: get("/api/users/" + u + "/overview"),
      likes: get("/api/users/" + u + "/likes"),
      models: get("/api/models?author=" + u + "&limit=" + LIMIT + "&full=true"),
      spaces: get("/api/spaces?author=" + u + "&limit=" + LIMIT),
      datasets: get("/api/datasets?author=" + u + "&limit=" + LIMIT),
    };
    await Promise.all(Object.entries(tasks).map(([k, p]) => p.then((v) => (out[k] = v)).catch(() => { out[k] = null; out.errors.push(k); })));
    if (!out.overview) throw new Error("Couldn't load the public profile for @" + user);
    return out;
  }

  const LABELS = {
    "SPACE BUILDER": "Ships demos faster than most people like them.",
    "QUANT SMITH": "Makes big models fit on small Macs.",
    "MODEL MAKER": "Pushes weights, not opinions.",
    "DATASET DIGGER": "Data first, vibes second.",
    "LOCAL MAXXER": "Likes it quantized and on-device.",
    "MOE ENJOYER": "Why use all the parameters when 10% will do?",
    "LIKE MACHINE": "Hearts every trending repo before breakfast.",
    "FRESH FACE": "New on the Hub this year. Already dangerous.",
    "HUB LURKER": "Reads every model card, likes none.",
    "HUB EXPLORER": "A bit of everything, a lot of curiosity.",
  };
  /* Rules, first match wins. "In YEAR" means the repo's createdAt or the like's createdAt falls in YEAR. */
  const RULES = [
    ["SPACE BUILDER", "Created ≥ 2 Spaces this year, at least as many as models + datasets", (s) => s.created.spaces >= 2 && s.created.spaces >= s.created.models + s.created.datasets],
    ["QUANT SMITH", "Published ≥ 1 quantized model (GGUF / MLX tags) this year", (s) => s.created.quantModels >= 1],
    ["MODEL MAKER", "Created ≥ 2 models this year", (s) => s.created.models >= 2],
    ["DATASET DIGGER", "Created ≥ 2 datasets this year", (s) => s.created.datasets >= 2],
    ["LOCAL MAXXER", "≥ 3 models liked this year and ≥ 30% of them quantized / local-ready (MLX, GGUF, mlx-community, unsloth…)", (s) => s.liked.models >= 3 && s.liked.localShare >= 0.3],
    ["MOE ENJOYER", "≥ 3 models liked this year and ≥ 30% of them mixture-of-experts (A3B-style names, MoE, Mixtral)", (s) => s.liked.models >= 3 && s.liked.moeShare >= 0.3],
    ["LIKE MACHINE", "≥ 50 likes this year", (s) => s.liked.total >= 50],
    ["FRESH FACE", "Joined the Hub this year", (s) => s.joinedYear === s.year],
    ["HUB LURKER", "No likes and no new repos this year", (s) => s.liked.total === 0 && s.created.total === 0],
    ["HUB EXPLORER", "Everything else", () => true],
  ];
  function summarize(raw, year) {
    const o = raw.overview || {};
    const inYear = (x) => yearOf(x && x.createdAt) === year;
    const likes = Array.isArray(raw.likes) ? raw.likes : null;
    const yl = likes ? likes.filter(inYear) : [];
    const lm = yl.filter((l) => l.repo && l.repo.type === "model").map((l) => l.repo.name);
    const orgs = {}; lm.forEach((n) => { const org = n.split("/")[0]; orgs[org] = (orgs[org] || 0) + 1; });
    const topOrgs = Object.entries(orgs).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).filter((x) => x[1] >= 2).slice(0, 3).map((x) => x[0]); // only orgs liked at least twice
    const cnt = (arr) => (Array.isArray(arr) ? arr.filter(inYear).length : null);
    const qm = Array.isArray(raw.models) ? raw.models.filter(inYear).filter((m) => (m.tags || []).some((t) => /^(gguf|mlx)$/i.test(t))).length : null;
    const created = { models: cnt(raw.models), spaces: cnt(raw.spaces), datasets: cnt(raw.datasets), quantModels: qm };
    created.total = (created.models || 0) + (created.spaces || 0) + (created.datasets || 0);
    const s = {
      year, user: raw.user, fullname: o.fullname || null, avatar: o.avatarUrl || null, joinedYear: yearOf(o.createdAt), followers: typeof o.numFollowers === "number" ? o.numFollowers : null,
      likesAvailable: !!likes,
      liked: { total: yl.length, models: lm.length, recentModels: lm.slice(0, 3), topOrgs,
        localShare: lm.length ? lm.filter(isLocalRepo).length / lm.length : 0, moeShare: lm.length ? lm.filter(isMoE).length / lm.length : 0, localCount: lm.filter(isLocalRepo).length },
      created, truncated: ["models", "spaces", "datasets"].some((k) => Array.isArray(raw[k]) && raw[k].length >= LIMIT), errors: raw.errors || [],
    };
    // If likes or a repo list couldn't be loaded, don't let a rule fire on a fake zero.
    const safe = Object.assign({}, s, { liked: likes ? s.liked : { total: -1, models: 0, localShare: 0, moeShare: 0 },
      created: Object.assign({}, created, { models: created.models == null ? -1 : created.models, spaces: created.spaces == null ? -1 : created.spaces, datasets: created.datasets == null ? -1 : created.datasets, total: created.models == null || created.spaces == null || created.datasets == null ? -1 : created.total }) });
    const r = RULES.find((x) => x[2](safe));
    s.label = { label: r[0], subtitle: LABELS[r[0]], rule: r[1] };
    return s;
  }
  /* Map liked repos to the calculator's curated models (by their Hugging Face id), newest like first. */
  function likedCurated(M, s, likes) {
    const ids = {}; M.MODELS.filter((m) => m.src).forEach((m) => (ids[m.src.replace(HUB + "/", "").toLowerCase()] = m.id));
    for (const n of (likes || [])) { const id = ids[String(n).toLowerCase()]; if (id) return id; }
    return null;
  }
  const api = { HUB, LIMIT, LOCAL_ORGS, isLocalRepo, isMoE, fetchHub, summarize, LABELS, RULES, likedCurated };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.MacFitHubWrapped = api;
})(typeof window !== "undefined" ? window : globalThis);
