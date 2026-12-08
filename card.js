/* Canvas renderer for the "My <YEAR> in AI, Wrapped" card. System fonts only, no external assets. */
(function (root) {
  "use strict";
  const FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", Inter, Roboto, "Helvetica Neue", Arial, sans-serif';
  const C = { bg: "#07090c", panel: "#10141b", border: "#232a36", text: "#f2f5f7", muted: "#8b95a7", lime: "#c6ff3d", limeDim: "#9bd61f", ink: "#0a0d10" };
  const SIZES = { story: [1080, 1920], wide: [1200, 675] };

  function font(px, weight, italic) { return (italic ? "italic " : "") + (weight || 700) + " " + px + "px " + FONT; }
  function fit(ctx, text, maxW, px, weight, italic, min) {
    let p = px; ctx.font = font(p, weight, italic);
    while (ctx.measureText(text).width > maxW && p > (min || 10)) { p -= 2; ctx.font = font(p, weight, italic); }
    return p;
  }
  function wrap(ctx, text, maxW) {
    const words = String(text).split(" "), lines = []; let cur = "";
    for (const w of words) { const t = cur ? cur + " " + w : w; if (ctx.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t; }
    if (cur) lines.push(cur); return lines;
  }
  function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function pill(ctx, x, y, text, px, fill, color) {
    ctx.font = font(px, 800, true); const w = ctx.measureText(text).width + px * 1.1, h = px * 1.55;
    ctx.fillStyle = fill; rr(ctx, x, y, w, h, h / 2.6); ctx.fill();
    ctx.fillStyle = color; ctx.textBaseline = "middle"; ctx.fillText(text, x + px * 0.55, y + h / 2 + 1); ctx.textBaseline = "alphabetic";
    return w;
  }
  function background(ctx, W, H) {
    ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
    const blob = (x, y, r, col) => { const g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, col); g.addColorStop(1, "rgba(0,0,0,0)"); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); };
    blob(W * 0.9, H * 0.05, Math.max(W, H) * 0.55, "rgba(198,255,61,0.16)");
    blob(W * 0.05, H * 0.95, Math.max(W, H) * 0.5, "rgba(56,189,248,0.10)");
    ctx.strokeStyle = "rgba(198,255,61,0.06)"; ctx.lineWidth = 1;
    const step = Math.round(Math.min(W, H) / 18);
    for (let x = 0; x < W; x += step) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 0; y < H; y += step) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
  }
  function avatar(ctx, x, y, d, user) {
    ctx.save(); ctx.beginPath(); ctx.arc(x + d / 2, y + d / 2, d / 2, 0, Math.PI * 2); ctx.closePath(); ctx.clip();
    if (user.img) { try { ctx.drawImage(user.img, x, y, d, d); } catch (e) { user.img = null; } }
    if (!user.img) {
      const g = ctx.createLinearGradient(x, y, x + d, y + d); g.addColorStop(0, C.lime); g.addColorStop(1, "#38bdf8"); ctx.fillStyle = g; ctx.fillRect(x, y, d, d);
      ctx.fillStyle = C.ink; ctx.font = font(d * 0.42, 800); ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(((user.name || user.handle || "?").replace(/^@/, "")[0] || "?").toUpperCase(), x + d / 2, y + d / 2 + 2); ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
    }
    ctx.restore(); ctx.strokeStyle = C.lime; ctx.lineWidth = Math.max(2, d / 22); ctx.beginPath(); ctx.arc(x + d / 2, y + d / 2, d / 2, 0, Math.PI * 2); ctx.stroke();
  }
  function header(ctx, x, y, w, s, user) {
    const hasUser = user && (user.name || user.handle);
    if (!hasUser) return 0;
    const d = 96 * s; avatar(ctx, x, y, d, user);
    ctx.fillStyle = C.text; fit(ctx, user.name || user.handle, w - d - 30 * s, 40 * s, 700); ctx.fillText(user.name || user.handle, x + d + 26 * s, y + 44 * s);
    if (user.handle && user.name) { ctx.fillStyle = C.muted; fit(ctx, user.handle, w - d - 30 * s, 30 * s, 500); ctx.fillText(user.handle, x + d + 26 * s, y + 84 * s); }
    return d + 34 * s;
  }
  function grid(ctx, x, y, w, stats, s, cols, rowH) {
    const cw = w / cols;
    stats.forEach(([lab, val], i) => {
      const cx = x + (i % cols) * cw, cy = y + Math.floor(i / cols) * rowH;
      ctx.fillStyle = C.muted; ctx.font = font(22 * s, 700); ctx.fillText(lab, cx, cy + 24 * s);
      ctx.fillStyle = C.text; fit(ctx, val, cw - 24 * s, 40 * s, 800, true, 16 * s); ctx.fillText(val, cx, cy + 70 * s);
    });
    return Math.ceil(stats.length / cols) * rowH;
  }
  function footer(ctx, x, y, w, s) {
    const url = root.MacFitWrapped.SPACE_SHORT, lead = "Get yours: ";
    ctx.font = font(24 * s, 600); const lw = ctx.measureText(lead).width;
    ctx.font = font(24 * s, 800, true); const pw = ctx.measureText(url).width + 24 * s * 1.1;
    ctx.fillStyle = C.text; ctx.font = font(24 * s, 600);
    if (lw + pw <= w) {
      ctx.fillText(lead, x, y); pill(ctx, x + lw, y - 24 * s * 1.12, url, 24 * s, C.lime, C.ink);
    } else { // not enough room: pill on its own line
      ctx.fillText(lead.trim(), x, y - 40 * s);
      let px = 24 * s; ctx.font = font(px, 800, true); while (ctx.measureText(url).width + px * 1.1 > w && px > 10) { px -= 1; ctx.font = font(px, 800, true); }
      pill(ctx, x, y - 26 * s, url, px, C.lime, C.ink);
    }
  }
  function badgeRow(ctx, x, y, v, px) {
    const w = pill(ctx, x, y, v.badge || "", px * 1.25, C.lime, C.ink);
    pill(ctx, x + w + px * 0.5, y + px * 0.12, "AI · WRAPPED", px, "rgba(0,0,0,0.6)", C.text);
  }
  function watermark(ctx, text, x, y, px) {
    ctx.save(); ctx.font = font(px, 900, true); ctx.textAlign = "right"; ctx.strokeStyle = "rgba(198,255,61,0.10)"; ctx.lineWidth = Math.max(2, px / 90);
    ctx.strokeText(text, x, y); ctx.restore();
  }
  /* "Your year" block: a tinted box with the user's own year answers. First row (top models) is full width. */
  function yearBox(ctx, x, y, w, rows, s, rowH) {
    if (!rows.length) return 0;
    const pad = 26 * s, full = /MODELS/.test(rows[0][0]) ? [rows[0]] : [], rest = full.length ? rows.slice(1) : rows;
    const h = pad * 2 + full.length * rowH + Math.ceil(rest.length / 2) * rowH - 10 * s;
    ctx.fillStyle = "rgba(198,255,61,0.07)"; rr(ctx, x, y, w, h, 26 * s); ctx.fill(); ctx.strokeStyle = "rgba(198,255,61,0.35)"; ctx.lineWidth = 2; ctx.stroke();
    let yy = y + pad - 6 * s;
    if (full.length) {
      ctx.fillStyle = C.limeDim; ctx.font = font(22 * s, 800); ctx.fillText(full[0][0], x + pad, yy + 24 * s);
      ctx.fillStyle = C.lime; fit(ctx, full[0][1], w - 2 * pad, 44 * s, 900, true, 18 * s); ctx.fillText(full[0][1], x + pad, yy + 72 * s); yy += rowH;
    }
    grid(ctx, x + pad, yy, w - 2 * pad, rest, s, 2, rowH);
    return h;
  }
  /* Story: the panel is sized to its content (no big empty gap before the footer when a card has few stats),
   * then the title + panel block is centred vertically. Pass 1 lays out at full height to measure; pass 2 draws. */
  const STORY_MAX_PH = 1420;
  function drawStory(ctx, v, user) {
    const W = 1080, H = 1920, py = 436;
    const end = storyBody(ctx, v, user, STORY_MAX_PH, 0); // measure (painted over below)
    const ph = Math.min(STORY_MAX_PH, Math.max(900, end - py + 200));
    const dy = Math.round(Math.max(0, H - 70 - (py + ph + 16)) / 2);
    background(ctx, W, H);
    watermark(ctx, v.badge || "", W - 30, 400 + dy, 330);
    storyBody(ctx, v, user, ph, dy);
  }
  function storyBody(ctx, v, user, ph, dy) {
    const W = 1080, s = 1, M = 70;
    ctx.save(); ctx.translate(0, dy);
    badgeRow(ctx, M, 70, v, 30);
    ctx.fillStyle = C.text; fit(ctx, v.title[0], W - 2 * M, 108, 900, true); ctx.fillText(v.title[0], M, 262);
    ctx.fillStyle = C.lime; fit(ctx, v.title[1], W - 2 * M, 108, 900, true); ctx.fillText(v.title[1], M, 376);
    const px = 60, py = 436, pw = W - 2 * px;
    ctx.fillStyle = "rgba(198,255,61,0.9)"; rr(ctx, px + 14, py + 16, pw, ph, 44); ctx.fill();
    ctx.fillStyle = C.panel; rr(ctx, px, py, pw, ph, 44); ctx.fill(); ctx.strokeStyle = C.border; ctx.lineWidth = 2; ctx.stroke();
    const ix = px + 56, iw = pw - 112; let y = py + 52;
    y += header(ctx, ix, y, iw, s, user);
    ctx.fillStyle = C.text; fit(ctx, v.label, iw, 96, 900, true, 40); ctx.fillText(v.label, ix, y + 80); y += 100;
    ctx.fillStyle = C.muted; ctx.font = font(30, 500, true); wrap(ctx, v.subtitle, iw).slice(0, 2).forEach((l) => { ctx.fillText(l, ix, y + 30); y += 40; });
    y += 22;
    y += yearBox(ctx, ix, y, iw, v.year || [], s, 92); if ((v.year || []).length) y += 30;
    if (v.hero) { // no hero stat (nothing ≥ 3 to brag about): the archetype above is the hero
      ctx.fillStyle = C.lime; ctx.font = font(60, 900, true);
      if (wrap(ctx, v.hero, iw).length > 2) fit(ctx, v.hero, iw, 60, 900, true, 34);
      wrap(ctx, v.hero, iw).slice(0, 2).forEach((l) => { ctx.fillText(l, ix, y + 58); y += 68; });
      if (v.heroSub) { ctx.fillStyle = C.text; fit(ctx, v.heroSub, iw, 28, 600, false, 18); ctx.fillText(v.heroSub, ix, y + 30); y += 54; }
    }
    ctx.strokeStyle = C.border; ctx.beginPath(); ctx.moveTo(ix, y); ctx.lineTo(ix + iw, y); ctx.stroke(); y += 22;
    // measure the bottom lines first so the stats grid only uses the room that's left
    const fy = py + ph - 110;
    ctx.font = font(28, 700, true);
    const lines = []; v.lines.slice(0, 2).forEach((l) => wrap(ctx, l, iw).slice(0, 2).forEach((w, i, arr) => lines.push([w, i === arr.length - 1])));
    const linesH = lines.length * 38 + Math.min(2, v.lines.length) * 6 + (v.pills.length ? 76 : 0);
    const rowH = 100, maxRows = Math.max(1, Math.floor((fy - 70 - linesH - y) / rowH));
    y += grid(ctx, ix, y, iw, v.stats.slice(0, Math.min(8, maxRows * 2)), s, 2, rowH);
    let pxp = ix; v.pills.slice(0, 2).forEach((t) => { pxp += pill(ctx, pxp, y + 4, t, 34, C.lime, C.ink) + 16; }); if (v.pills.length) y += 76;
    ctx.fillStyle = C.text; ctx.font = font(28, 700, true);
    lines.forEach(([l, last]) => { ctx.fillText(l, ix, y + 30); y += 38 + (last ? 6 : 0); });
    const end = y;
    ctx.fillStyle = C.lime; ctx.font = font(30, 800, true); ctx.fillText(v.cta, ix, fy - 40);
    ctx.strokeStyle = C.border; ctx.beginPath(); ctx.moveTo(ix, fy - 16); ctx.lineTo(ix + iw, fy - 16); ctx.stroke();
    footer(ctx, ix, fy + 34, iw, 1);
    ctx.restore();
    return end;
  }
  function drawWide(ctx, v, user) {
    const W = 1200, H = 675, M = 44;
    background(ctx, W, H);
    watermark(ctx, v.badge || "", 520, 250, 200);
    // left column
    const lw = 450; let y = 44;
    badgeRow(ctx, M, y, v, 18); y += 96;
    ctx.fillStyle = C.text; fit(ctx, v.title[0], lw, 56, 900, true); ctx.fillText(v.title[0], M, y);
    ctx.fillStyle = C.lime; fit(ctx, v.title[1], lw, 56, 900, true); ctx.fillText(v.title[1], M, y + 58); y += 92;
    if (user && (user.name || user.handle)) {
      avatar(ctx, M, y, 56, user);
      ctx.fillStyle = C.text; fit(ctx, user.name || user.handle, lw - 76, 26, 700); ctx.fillText(user.name || user.handle, M + 72, y + 26);
      if (user.handle && user.name) { ctx.fillStyle = C.muted; ctx.font = font(19, 500); ctx.fillText(user.handle, M + 72, y + 50); }
      y += 74;
    }
    ctx.fillStyle = C.text; fit(ctx, v.label, lw, 48, 900, true, 24); ctx.fillText(v.label, M, y + 42); y += 56;
    const yr = v.year || [];
    ctx.fillStyle = C.muted; ctx.font = font(19, 500, true); wrap(ctx, v.subtitle, lw).slice(0, yr.length ? 1 : 2).forEach((l) => { ctx.fillText(l, M, y + 20); y += 26; });
    // the user's year answers: top models, then task + one word
    const rows = [];
    const get = (k) => (yr.find((r) => r[0].includes(k)) || [])[1];
    const mrow = yr.find((r) => r[0].includes("MODELS")); if (mrow) rows.push([mrow[0].replace(/ OF \d{4}$/, ""), mrow[1]]);
    const tw = [get("TOP TASK"), get("ONE WORD") ? "“" + get("ONE WORD") + "”" : null].filter(Boolean).join(" · ");
    if (tw) rows.push([get("TOP TASK") && get("ONE WORD") ? "TOP TASK · YEAR IN ONE WORD" : get("TOP TASK") ? "TOP TASK" : "YEAR IN ONE WORD", tw]);
    y += 12;
    rows.forEach(([lab, val]) => {
      if (y + 50 > H - 112) return;
      ctx.fillStyle = C.limeDim; ctx.font = font(15, 800); ctx.fillText(lab, M, y + 16);
      ctx.fillStyle = C.lime; fit(ctx, val, lw, 24, 900, true, 14); ctx.fillText(val, M, y + 44); y += 54;
    });
    footer(ctx, M, H - 40, lw, 0.9);
    // right panel
    const px = 530, py = 40, pw = W - px - 40, ph = H - 80;
    ctx.fillStyle = "rgba(198,255,61,0.9)"; rr(ctx, px + 8, py + 10, pw, ph, 28); ctx.fill();
    ctx.fillStyle = C.panel; rr(ctx, px, py, pw, ph, 28); ctx.fill(); ctx.strokeStyle = C.border; ctx.lineWidth = 2; ctx.stroke();
    const ix = px + 34, iw = pw - 68; let ry = py + 30;
    if (v.hero) {
      ctx.fillStyle = C.lime; fit(ctx, v.hero, iw, 46, 900, true, 24); ctx.fillText(v.hero, ix, ry + 42); ry += 56;
      if (v.heroSub) { ctx.fillStyle = C.text; fit(ctx, v.heroSub, iw, 20, 600, false, 13); ctx.fillText(v.heroSub, ix, ry + 20); ry += 38; }
    } else { ctx.fillStyle = C.text; fit(ctx, v.label, iw, 46, 900, true, 24); ctx.fillText(v.label, ix, ry + 42); ry += 64; } // archetype as the hero
    ctx.strokeStyle = C.border; ctx.beginPath(); ctx.moveTo(ix, ry); ctx.lineTo(ix + iw, ry); ctx.stroke(); ry += 12;
    ry += grid(ctx, ix, ry, iw, v.stats.slice(0, 8), 0.62, 2, 66);
    let pxp = ix; v.pills.slice(0, 2).forEach((t) => { pxp += pill(ctx, pxp, ry + 4, t, 21, C.lime, C.ink) + 10; }); if (v.pills.length) ry += 46;
    ctx.fillStyle = C.text; ctx.font = font(19, 700, true);
    v.lines.slice(0, 2).forEach((l) => { fit(ctx, l, iw, 19, 700, true, 12); ctx.fillText(l, ix, ry + 20); ry += 28; });
    ctx.fillStyle = C.lime; ctx.font = font(21, 800, true); ctx.fillText(v.cta, ix, py + ph - 24);
  }
  function draw(canvas, v, user, format) {
    const [W, H] = SIZES[format] || SIZES.story; canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext("2d"); ctx.textAlign = "left";
    (format === "wide" ? drawWide : drawStory)(ctx, v, user || {});
  }
  root.MacFitCard = { draw, SIZES, COLORS: C };
})(typeof window !== "undefined" ? window : globalThis);
