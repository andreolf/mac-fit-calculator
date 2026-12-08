# Run: python3 -m http.server 8765 (repo root), then python3 tests/wrapped_e2e.py
# Checks the Wrapped-first hero: 3 taps to a downloadable card at 390x844, 1280x800 and 1440x900; the share bar (Download, Share on X…) in the viewport with the card, locked before step 3; no placeholder stats like "not shared";
# in the viewport without scrolling, all card paths in both formats, Hugging Face mode with a real public account, shared links.
import sys, time, urllib.parse, os
from playwright.sync_api import sync_playwright
BASE = "http://localhost:8765/"
OUT = "/workspace/mac-fit-space-cards/"
os.makedirs(OUT, exist_ok=True)
errs, report = [], {}
def watch(pg, tag):
    pg.on("pageerror", lambda e: errs.append(f"{tag} pageerror {e}"))
    pg.on("console", lambda m: m.type == "error" and errs.append(f"{tag} console {m.text}"))
def in_view(pg, sel):
    return pg.evaluate("""s => { const r = document.querySelector(s).getBoundingClientRect();
      return r.width > 0 && r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight + 1 && r.right <= innerWidth + 1; }""", sel)
def fmt(pg, f): pg.click(f'input[name="wFmt"][value="{f}"] + span'); pg.wait_for_timeout(150)
def download(pg, path):
    with pg.expect_download() as d: pg.click("#wDownload")
    d.value.save_as(path); assert d.value.suggested_filename.startswith("ai-wrapped-2026-"), d.value.suggested_filename
    return d.value.suggested_filename
def save_both(pg, name):
    for f in ["story", "wide"]:
        fmt(pg, f); w, h = pg.evaluate("[wCanvas.width, wCanvas.height]")
        fn = download(pg, OUT + f"{name}-{f}.png"); print(f"  {name} {f}: {w}x{h} -> {OUT}{name}-{f}.png ({fn})")
    fmt(pg, "story")
def x_text(pg): return pg.text_content("#wXText")
def check_x(pg):
    xt = x_text(pg); href = pg.get_attribute("#wX", "href")
    assert urllib.parse.unquote(href.split("text=", 1)[1]) == xt
    assert xt.startswith("my 2026 in AI, wrapped"), xt
    assert "francesco" not in xt.lower() and "swissintech" not in xt.lower() and "#" not in xt.rsplit("\n", 1)[0], xt
    assert pg.evaluate("MacFitWrapped.xLength(document.getElementById('wXText').textContent)") <= 280
    return xt

with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    # ---- 1. first visit: 3 taps to a downloadable card, mobile + desktop ----
    NO_PLACEHOLDER = "(()=>{const v=MacFitWrapped.cardView(MacFitWrappedUI.current);return JSON.stringify(v)})()"
    for dev, vp in [("mobile", {"width": 390, "height": 844}), ("desktop", {"width": 1280, "height": 800}), ("desktop1440", {"width": 1440, "height": 900})]:
        ctx = b.new_context(viewport=vp, accept_downloads=True, has_touch=dev == "mobile", is_mobile=dev == "mobile")
        pg = ctx.new_page(); watch(pg, dev)
        t0 = time.monotonic()
        pg.goto(BASE, wait_until="domcontentloaded"); pg.wait_for_selector("#macGrid [data-mac]")
        assert in_view(pg, "#hfGo") and in_view(pg, "#wCanvas") and in_view(pg, "#tapGo"), "hero CTA + card preview above the fold"
        assert in_view(pg, '[data-mac="m5max32-36"]'), "step 1 visible without scrolling"
        pg.screenshot(path=OUT + f"flow-{dev}-0-landing.png")
        tap = pg.tap if dev == "mobile" else pg.click
        taps = 0
        tap('[data-mac="m5max32-36"]'); taps += 1; pg.wait_for_timeout(120)
        assert pg.evaluate("MacFitWrappedUI.stage") == "step2"
        assert in_view(pg, '[data-ai="Qwen"]') and in_view(pg, '[data-word="shipped"]'), "step 2 fits the viewport"
        lock = pg.evaluate("[shareBar.dataset.locked, wDownload.disabled, readyLine.textContent]"); print("  before step 3:", lock)
        assert lock[0] == "1" and lock[1] and "Finish the 3 taps to unlock your card" in lock[2], lock
        assert pg.is_visible("#shareBar") and pg.is_visible("#wDownload"), "locked bar is shown, not hidden"
        tap('[data-ai="Qwen"]'); taps += 1; pg.wait_for_timeout(120)
        pg.screenshot(path=OUT + f"flow-{dev}-1-step2.png")
        tap('[data-word="shipped"]'); taps += 1; pg.wait_for_timeout(250)
        assert pg.evaluate("MacFitWrappedUI.stage") == "done"
        scroll_y = pg.evaluate("scrollY")
        visible = {s: in_view(pg, s) for s in ["#wCanvas", "#wDownload", "#wCopyImg", "#wX", "#wLinkedIn", "#wMsg", 'input[name="wFmt"][value="wide"] + span']}
        assert pg.evaluate("shareBar.dataset.locked") == "0" and not pg.is_disabled("#wDownload")
        assert pg.inner_text("#wX") == "Share on X" and "attach it to your post" in pg.inner_text("#wMsg"), pg.inner_text("#wMsg")
        assert "not shared" not in pg.evaluate(NO_PLACEHOLDER).lower()
        pg.evaluate("new Promise(r => wCanvas.toBlob(r, 'image/png'))"); t_ready = time.monotonic()  # PNG ready to download in the page
        fn = download(pg, OUT + f"flow-{dev}-card.png")
        t1 = time.monotonic()
        pg.screenshot(path=OUT + f"flow-{dev}-2-done.png")
        report[dev] = {"taps": taps, "taps_counted_by_page": pg.evaluate("MacFitTaps"), "scrollY_after_step3": scroll_y, "in_viewport": visible, "seconds_load_to_png_ready": round(t_ready - t0, 2), "seconds_incl_playwright_download_capture": round(t1 - t0, 2)}
        print(dev, report[dev])
        assert taps == 3 and pg.evaluate("MacFitTaps") == 3 and all(visible.values()), report[dev]
        print("  label:", pg.evaluate("MacFitWrappedUI.current.label.label"), "| file:", fn)
        print("--- X (3 taps) ---\n" + check_x(pg) + "\n---")
        ctx.close()

    # ---- 2. all paths, both formats (desktop) ----
    ctx = b.new_context(viewport={"width": 1280, "height": 800}, accept_downloads=True, permissions=["clipboard-read", "clipboard-write"])
    pg = ctx.new_page(); watch(pg, "paths")
    pg.goto(BASE, wait_until="networkidle")
    pg.click('[data-mac="m5max32-36"]'); pg.click('[data-ai="Claude"]'); pg.click('[data-ai="Qwen"]'); pg.click('[data-ai="ChatGPT"]')
    assert pg.is_disabled('[data-ai="Gemini"]'), "max 3 AIs"
    pg.click('[data-word="shipped"]'); pg.wait_for_timeout(200)
    # extras refine the card: measured tok/s, runtime, savings
    pg.click("#more > summary"); pg.fill("#xTps", "42"); pg.select_option("#xRuntime", "mlx"); pg.select_option("#xTask", "coding"); pg.fill("#wName", "Your Name · @you")
    pg.click("#savings > summary")
    for tid, n, per in [("coding", "10", "week"), ("summaries", "5", "week"), ("slack", "8", "day")]:
        row = f'#sTasks tr[data-id="{tid}"]'; pg.check(row + " .tOn"); pg.fill(row + " .tN", n); pg.select_option(row + " .tPer", per)
    pg.wait_for_timeout(250)
    c = pg.evaluate("(()=>{const c=MacFitWrappedUI.current;return {path:c.path,label:c.label.label,tps:c.tps,community:c.community,save:c.savings&&+c.savings.total.toFixed(2),models:c.year.models}})()")
    print("local fits:", c); assert c["path"] == "local" and c["tps"] == 42 and c["models"] == ["Claude", "Qwen", "ChatGPT"]
    print("savings:", pg.inner_text("#sSummary"))
    print("--- X (local) ---\n" + check_x(pg) + "\n---")
    print("reddit:", urllib.parse.unquote(pg.get_attribute("#wReddit", "href").split("title=")[1]))
    pg.click("#wCopyImg"); pg.wait_for_function("document.getElementById('wMsg').textContent.startsWith('Image')||document.getElementById('wMsg').textContent.startsWith('Copy')", timeout=15000)
    print("copy image:", pg.text_content("#wMsg"))
    save_both(pg, "local-fits")
    pg.fill("#xTps", ""); pg.select_option("#xModel", "qwen4-35b-a3b"); pg.select_option("#xQuant", "mlx4"); pg.wait_for_timeout(200)
    print("doesn't fit:", x_text(pg).split("\n")[0], "|", pg.evaluate("MacFitWrappedUI.current.label.label")); assert "can't run" in x_text(pg)
    save_both(pg, "local-doesnt-fit")
    pg.select_option("#xModel", ""); pg.select_option("#xQuant", ""); pg.select_option("#xRuntime", ""); pg.fill("#xTps", "")
    # cloud: only cloud AIs + typed spend
    pg.click("#wEdit"); pg.click('[data-ai="Qwen"]'); pg.click('[data-word="skeptical"]'); pg.fill("#wSpend", "40"); pg.check("#sSub"); pg.wait_for_timeout(250)
    c = pg.evaluate("(()=>{const c=MacFitWrappedUI.current;return {path:c.path,label:c.label.label}})()"); print("cloud:", c); assert c == {"path": "cloud", "label": "CLOUD MAXI"}
    pg.fill("#wSpend", ""); pg.wait_for_timeout(150); cv = pg.evaluate(NO_PLACEHOLDER); print("  cloud, no spend:", cv[:200]); assert "not shared" not in cv.lower() and "CLOUD SPEND" not in cv and "LOCAL AI" not in cv
    pg.fill("#wSpend", "40"); pg.wait_for_timeout(150)
    print("--- X (cloud) ---\n" + check_x(pg) + "\n---")
    save_both(pg, "cloud-maxi")
    pg.fill("#wSpend", ""); pg.uncheck("#sSub")
    # no Mac
    pg.click("#wEdit"); pg.click("#stepBack"); pg.click("#noMac"); pg.click('[data-ai="Claude"]'); pg.click('[data-ai="Gemma"]'); pg.click('[data-word="curious"]'); pg.wait_for_timeout(250)
    c = pg.evaluate("(()=>{const c=MacFitWrappedUI.current;return {path:c.path,label:c.label.label,mac:c.cheapest&&c.cheapest.chip.name+' '+c.cheapest.ram}})()"); print("no Mac:", c)
    assert c["path"] == "nomac" and c["label"] == "MAC WINDOW SHOPPER"
    print("--- X (no Mac) ---\n" + check_x(pg) + "\n---")
    save_both(pg, "mac-window-shopper")
    print("rules:", pg.eval_on_selector_all("#wRules li", "e=>e.length"), "+ hub rules:", pg.eval_on_selector_all("#wHubRules li", "e=>e.length"))
    ctx.close()

    # ---- 3. Hugging Face mode with a real public account (same public endpoints the signed-in flow calls; no login) ----
    for dev, vp in [("mobile", {"width": 390, "height": 844}), ("desktop", {"width": 1280, "height": 800})]:
        ctx = b.new_context(viewport=vp, accept_downloads=True); pg = ctx.new_page(); watch(pg, "hub-" + dev)
        pg.goto(BASE, wait_until="networkidle")
        t0 = time.monotonic(); pg.evaluate("MacFitWrappedUI.loadHub('andreolf')"); pg.wait_for_function("MacFitWrappedUI.stage==='hub'", timeout=20000); pg.wait_for_timeout(800)
        hub = pg.evaluate("(()=>{const c=MacFitWrappedUI.current;return {label:c.label.label,likes:c.hub.liked.total,created:c.hub.created,joined:c.hub.joinedYear,errors:c.hub.errors}})()")
        print("hub", dev, hub, "| seconds:", round(time.monotonic() - t0, 2))
        assert in_view(pg, "#wCanvas") and in_view(pg, "#wDownload"), "hub card + download in view"
        pg.screenshot(path=OUT + f"flow-{dev}-hub.png")
        hero0 = pg.evaluate("MacFitWrapped.cardView(MacFitWrappedUI.current).hero"); print("  hero (Hub only):", hero0); assert hero0 == "6 Spaces shipped in 2026", hero0
        pg.click('[data-mac="m5max32-36"]'); pg.wait_for_timeout(300)
        v = pg.evaluate("(()=>{const v=MacFitWrapped.cardView(MacFitWrappedUI.current);return [v.hero,v.heroSub,v.stats.map(s=>s[0]+'='+s[1])]})()")
        print("  hero (Hub + Mac):", v); assert v[0] == "42 tok/s" and "community-measured" in v[1], v
        xt = check_x(pg); print("--- X (hub + Mac) ---\n" + xt + "\n---")
        if dev == "desktop": save_both(pg, "hub-andreolf")
        ctx.close()

    # ---- 4. shared link opens straight into the card, "Make yours" resets ----
    share = "http://localhost:8765/#w=1&mac=m5max32-36&ai=Claude%2CQwen&word=shipped&tps=42"
    for dev, vp in [("mobile", {"width": 390, "height": 844}), ("desktop", {"width": 1280, "height": 800})]:
        ctx = b.new_context(viewport=vp); pg = ctx.new_page(); watch(pg, "shared-" + dev)
        pg.goto(share, wait_until="networkidle"); pg.wait_for_timeout(300)
        st = pg.evaluate("[MacFitWrappedUI.stage, MacFitWrappedUI.current.label.label, MacFitWrappedUI.current.tps, location.hash]")
        print("shared", dev, st); assert st[0] == "shared" and st[2] == 42 and st[3].startswith("#w=1"), st
        assert in_view(pg, "#wCanvas") and in_view(pg, "#makeYours") and not pg.is_visible("#wDownload"), "shared view: card + Make yours, no re-sharing someone else's card"
        pg.screenshot(path=OUT + f"flow-{dev}-shared.png")
        pg.click("#makeYours"); pg.wait_for_timeout(200)
        st = pg.evaluate("[MacFitWrappedUI.stage, location.hash, MacFitWrappedUI.current]"); print("  after Make yours:", st); assert st[0] == "landing" and st[1] == "" and st[2] is None
        assert in_view(pg, '[data-mac="m5max32-36"]')
        ctx.close()

    # ---- 5. calculator still below, mobile overflow ----
    ctx = b.new_context(viewport={"width": 390, "height": 844}); pg = ctx.new_page(); watch(pg, "calc")
    pg.goto(BASE, wait_until="networkidle")
    print("calculator below the hero:", pg.evaluate("document.getElementById('calculator').getBoundingClientRect().top > document.getElementById('wrapped').getBoundingClientRect().bottom - 1"),
          "| verdict:", pg.inner_text("#verdict")[:40].replace("\n", " "), "| leaderboard rows:", pg.eval_on_selector_all("#communityBody tbody tr", "e=>e.length"))
    print("mobile overflow:", pg.evaluate("document.documentElement.scrollWidth>window.innerWidth"))
    b.close()
print("REPORT:", report)
print("ERRORS:", errs)
sys.exit(1 if errs else 0)
