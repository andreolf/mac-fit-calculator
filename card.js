/* Canvas renderer for the Local AI Wrapped card. System fonts only, no external assets. */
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
      ctx.fillStyle = C.muted; ctx.font = font(20 * s, 600); ctx.fillText("by @francescoswiss", x, y + 44 * s);
    } else { // not enough room: pill on its own line
      ctx.fillText(lead.trim(), x, y - 40 * s);
      let px = 24 * s; ctx.font = font(px, 800, true); while (ctx.measureText(url).width + px * 1.1 > w && px > 10) { px -= 1; ctx.font = font(px, 800, true); }
      pill(ctx, x, y - 26 * s, url, px, C.lime, C.ink);
      ctx.fillStyle = C.muted; ctx.font = font(20 * s, 600); ctx.fillText("by @francescoswiss", x, y + 40 * s);
    }
  }
  function drawStory(ctx, v, user) {
    const W = 1080, H = 1920, s = 1, M = 70;
    background(ctx, W, H);
    pill(ctx, M, 90, "LOCAL AI · WRAPPED", 30, "rgba(0,0,0,0.6)", C.text);
    ctx.fillStyle = C.text; fit(ctx, v.title[0], W - 2 * M, 112, 900, true); ctx.fillText(v.title[0], M, 300);
    ctx.fillStyle = C.lime; fit(ctx, v.title[1], W - 2 * M, 112, 900, true); ctx.fillText(v.title[1], M, 420);
    const px = 60, py = 500, pw = W - 2 * px, ph = 1320;
    ctx.fillStyle = "rgba(198,255,61,0.9)"; rr(ctx, px + 14, py + 16, pw, ph, 44); ctx.fill();
    ctx.fillStyle = C.panel; rr(ctx, px, py, pw, ph, 44); ctx.fill(); ctx.strokeStyle = C.border; ctx.lineWidth = 2; ctx.stroke();
    const ix = px + 56, iw = pw - 112; let y = py + 60;
    y += header(ctx, ix, y, iw, s, user);
    ctx.fillStyle = C.text; fit(ctx, v.label, iw, 96, 900, true, 40); ctx.fillText(v.label, ix, y + 80); y += 104;
    ctx.fillStyle = C.muted; ctx.font = font(30, 500, true); wrap(ctx, v.subtitle, iw).slice(0, 2).forEach((l) => { ctx.fillText(l, ix, y + 30); y += 40; });
    y += 18;
    ctx.fillStyle = C.lime; ctx.font = font(64, 900, true); const heroLines = wrap(ctx, v.hero, iw);
    if (heroLines.length > 2) fit(ctx, v.hero, iw, 64, 900, true, 34);
    wrap(ctx, v.hero, iw).slice(0, 2).forEach((l) => { ctx.fillText(l, ix, y + 62); y += 74; });
    ctx.fillStyle = C.text; ctx.font = font(28, 600); ctx.fillText(v.heroSub, ix, y + 34); y += 62;
    ctx.strokeStyle = C.border; ctx.beginPath(); ctx.moveTo(ix, y); ctx.lineTo(ix + iw, y); ctx.stroke(); y += 26;
    y += grid(ctx, ix, y, iw, v.stats.slice(0, 8), s, 2, 108);
    let pxp = ix; v.pills.slice(0, 2).forEach((t) => { pxp += pill(ctx, pxp, y + 4, t, 34, C.lime, C.ink) + 16; }); if (v.pills.length) y += 76;
    ctx.fillStyle = C.text; ctx.font = font(28, 700, true);
    v.lines.slice(0, 2).forEach((l) => { wrap(ctx, l, iw).slice(0, 2).forEach((w) => { ctx.fillText(w, ix, y + 30); y += 38; }); y += 6; });
    const fy = py + ph - 110;
    ctx.fillStyle = C.lime; ctx.font = font(30, 800, true); ctx.fillText(v.cta, ix, fy - 40);
    ctx.strokeStyle = C.border; ctx.beginPath(); ctx.moveTo(ix, fy - 16); ctx.lineTo(ix + iw, fy - 16); ctx.stroke();
    footer(ctx, ix, fy + 34, iw, 1);
  }
  function drawWide(ctx, v, user) {
    const W = 1200, H = 675, M = 44;
    background(ctx, W, H);
    // left column
    const lw = 450; let y = 52;
    pill(ctx, M, y, "LOCAL AI · WRAPPED", 20, "rgba(0,0,0,0.6)", C.text); y += 92;
    ctx.fillStyle = C.text; fit(ctx, v.title[0], lw, 62, 900, true); ctx.fillText(v.title[0], M, y);
    ctx.fillStyle = C.lime; fit(ctx, v.title[1], lw, 62, 900, true); ctx.fillText(v.title[1], M, y + 64); y += 110;
    if (user && (user.name || user.handle)) {
      avatar(ctx, M, y, 64, user);
      ctx.fillStyle = C.text; fit(ctx, user.name || user.handle, lw - 84, 28, 700); ctx.fillText(user.name || user.handle, M + 82, y + 30);
      if (user.handle && user.name) { ctx.fillStyle = C.muted; ctx.font = font(21, 500); ctx.fillText(user.handle, M + 82, y + 58); }
      y += 92;
    }
    ctx.fillStyle = C.text; fit(ctx, v.label, lw, 54, 900, true, 26); ctx.fillText(v.label, M, y + 46); y += 64;
    ctx.fillStyle = C.muted; ctx.font = font(21, 500, true); wrap(ctx, v.subtitle, lw).slice(0, 2).forEach((l) => { ctx.fillText(l, M, y + 22); y += 28; });
    footer(ctx, M, H - 62, lw, 0.9);
    // right panel
    const px = 530, py = 40, pw = W - px - 40, ph = H - 80;
    ctx.fillStyle = "rgba(198,255,61,0.9)"; rr(ctx, px + 8, py + 10, pw, ph, 28); ctx.fill();
    ctx.fillStyle = C.panel; rr(ctx, px, py, pw, ph, 28); ctx.fill(); ctx.strokeStyle = C.border; ctx.lineWidth = 2; ctx.stroke();
    const ix = px + 34, iw = pw - 68; let ry = py + 30;
    ctx.fillStyle = C.lime; fit(ctx, v.hero, iw, 46, 900, true, 24); ctx.fillText(v.hero, ix, ry + 42); ry += 56;
    ctx.fillStyle = C.text; fit(ctx, v.heroSub, iw, 20, 600, false, 13); ctx.fillText(v.heroSub, ix, ry + 20); ry += 38;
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
