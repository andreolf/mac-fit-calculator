# Run: python3 -m http.server 8765 (repo root), then python3 tests/wrapped_e2e.py
import sys, urllib.parse
from playwright.sync_api import sync_playwright
BASE = "http://localhost:8765/"
OUT = "/workspace/mac-fit-space-cards/"
errs = []
def watch(pg, tag):
    pg.on("pageerror", lambda e: errs.append(f"{tag} pageerror {e}"))
    pg.on("console", lambda m: m.type == "error" and errs.append(f"{tag} console {m.text}"))
def tap(pg, name, value): pg.click(f'#wrapped input[name="{name}"][value="{value}"] + span')
def save(pg, fname):
    for fmt in ["story", "wide"]:
        tap(pg, "wFmt", fmt); pg.wait_for_timeout(150)
        w, h = pg.evaluate("[document.getElementById('wCanvas').width, document.getElementById('wCanvas').height]")
        with pg.expect_download() as d: pg.click("#wDownload")
        path = OUT + f"{fname}-{fmt}.png"; d.value.save_as(path)
        assert d.value.suggested_filename.startswith("ai-wrapped-2026-"), d.value.suggested_filename
        print(f"  {fname} {fmt}: {w}x{h} -> {path} ({d.value.suggested_filename})")
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 1200, "height": 1000}, accept_downloads=True, permissions=["clipboard-read", "clipboard-write"])
    pg = ctx.new_page(); watch(pg, "main")
    pg.goto(BASE, wait_until="networkidle")
    # YEAR quiz (all user-entered): 3 models max, top task, frequency, one word, first local model
    yr = pg.evaluate("MacFitWrapped.YEAR"); print("year constant:", yr)
    assert pg.text_content("#wrapped h2").startswith(f"My {yr} in AI, Wrapped")
    for m in ["Claude", "Qwen", "ChatGPT"]: tap(pg, "yModel", m)
    pg.wait_for_timeout(200)
    assert pg.is_disabled('input[name="yModel"][value="Gemini"]'), "4th model should be disabled"
    print("models hint:", pg.text_content("#yModelsHint"))
    tap(pg, "yTask", "coding"); tap(pg, "yFreq", "daily"); tap(pg, "yWord", "shipped"); pg.fill("#yFirst", "Llama 3 8B")
    # LOCAL path: demo setup + measured tok/s, MLX, coding; savings with boring tasks
    tap(pg, "wFreq", "daily"); tap(pg, "wUse", "coding"); tap(pg, "wRuntime", "mlx")
    pg.fill("#wTps", "42"); pg.fill("#wName", "Your Name · @you")
    pg.click("#savings summary")
    for tid, n, per in [("coding", "10", "week"), ("summaries", "5", "week"), ("slack", "8", "day")]:
        row = f'#sTasks tr[data-id="{tid}"]'; pg.check(row + " .tOn"); pg.fill(row + " .tN", n); pg.select_option(row + " .tPer", per)
    pg.wait_for_timeout(200)
    print("savings:", pg.inner_text("#sSummary")); print("price src:", pg.inner_text("#sPriceSrc")[:110])
    c = pg.evaluate("(()=>{const c=MacFitWrappedUI.current;return {path:c.path,label:c.label.label,rank:c.rank,zero:c.zeroLine,save:c.savings&&c.savings.total}})()"); print("local:", c)
    xt = pg.text_content("#wXText"); print("--- X text (local) ---\n" + xt + "\n---")
    assert xt.startswith(f"my {yr} in AI, wrapped"), xt
    assert "francesco" not in xt.lower() and "#" not in xt.rsplit("\n", 1)[0], xt
    assert pg.evaluate("MacFitWrapped.xLength(document.getElementById('wXText').textContent)") <= 280
    assert "> top models: Claude, Qwen, ChatGPT" in xt, "pick order kept"
    print("card year rows:", pg.evaluate("MacFitWrapped.cardView(MacFitWrappedUI.current).year"))
    xhref = pg.get_attribute("#wX", "href"); assert xhref.startswith("https://x.com/intent/post?text="); assert urllib.parse.unquote(xhref.split("text=")[1]) == xt
    print("reddit:", urllib.parse.unquote(pg.get_attribute("#wReddit", "href").split("title=")[1]))
    print("linkedin:", pg.get_attribute("#wLinkedIn", "href")[:90])
    pg.click("#wCopyLi"); print("li text:", pg.evaluate("navigator.clipboard.readText()")[:120])
    pg.click("#wCopyImg"); pg.wait_for_timeout(300); print("copy image:", pg.inner_text("#wMsg"))
    save(pg, "local-fits")
    # LOCAL doesn't fit: 4-bit Qwen4
    pg.select_option("#quant", "mlx4"); pg.fill("#wTps", ""); pg.wait_for_timeout(200)
    print("nofit hook:", pg.text_content("#wXText").split("\n")[0], "| label:", pg.evaluate("MacFitWrappedUI.current.label.label"))
    save(pg, "local-doesnt-fit")
    pg.select_option("#quant", "mlx3")
    # CLOUD path with spend
    tap(pg, "wFreq", "never"); tap(pg, "wRuntime", "none"); tap(pg, "wUse", "writing"); pg.fill("#wSpend", "40"); pg.check("#sSub"); pg.wait_for_timeout(200)
    print("cloud:", pg.evaluate("(()=>{const c=MacFitWrappedUI.current;return {path:c.path,label:c.label.label,best:c.best&&c.best.model.name+' '+c.best.quant.name,save:c.savings&&Math.round(c.savings.total)}})()"))
    tap(pg, "yWord", "skeptical"); pg.wait_for_timeout(150)
    print("--- X text (cloud) ---\n" + pg.text_content("#wXText") + "\n---")
    assert pg.text_content("#wXText").startswith(f"my {yr} in AI, wrapped: I'm a CLOUD MAXI")
    save(pg, "cloud-maxi")
    pg.fill("#wSpend", ""); pg.uncheck("#sSub"); pg.wait_for_timeout(150); print("cloud no spend label:", pg.evaluate("MacFitWrappedUI.current.label.label"), "| has 'paying':", "paying" in pg.text_content("#wXText"))
    # NO MAC path: wants Gemma 4 31B
    pg.select_option("#model", "gemma-4-31b"); pg.select_option("#quant", "mlx4")
    tap(pg, "wMac", "none"); pg.wait_for_timeout(200)
    print("nomac:", pg.evaluate("(()=>{const c=MacFitWrappedUI.current;return {path:c.path,label:c.label.label,mac:c.cheapest&&c.cheapest.chip.name+' '+c.cheapest.ram+' GB '+c.cheapest.quant.name}})()"))
    tap(pg, "yWord", "curious"); pg.wait_for_timeout(150)
    print("--- X text (no Mac) ---\n" + pg.text_content("#wXText") + "\n---")
    assert pg.text_content("#wXText").startswith(f"my {yr} in AI, wrapped: I'm a MAC WINDOW SHOPPER")
    print("linkedin (no Mac):", pg.evaluate("MacFitWrapped.linkedinText(MacFitWrappedUI.current)")[:160])
    save(pg, "mac-window-shopper")
    # shared link -> banner + same setup
    share = pg.evaluate("MacFitWrappedUI.current.shareUrl"); print("share url:", share)
    p2 = b.new_context(viewport={"width": 1200, "height": 1000}).new_page(); watch(p2, "shared")
    p2.goto(share, wait_until="networkidle")
    print("shared banner visible:", p2.is_visible("#sharedBanner"), "| model:", p2.input_value("#model"), p2.input_value("#quant"), "| hash cleaned of card=1:", "card=1" not in p2.evaluate("location.hash"))
    # label rules note rendered
    print("rules listed:", pg.eval_on_selector_all("#wRules li", "e=>e.length"))
    # rank pill hidden with empty leaderboard
    print("rank pill (empty leaderboard):", pg.evaluate("MacFitWrappedUI.current.rank"))
    # mobile
    m = b.new_context(viewport={"width": 390, "height": 844}).new_page(); watch(m, "mobile")
    m.goto(BASE, wait_until="networkidle"); m.click("#savings summary")
    print("mobile overflow:", m.evaluate("document.documentElement.scrollWidth>window.innerWidth"))
    m.locator("#wrapped").screenshot(path=OUT + "mobile-wrapped-section.png")
    pg.goto(BASE, wait_until="networkidle"); pg.screenshot(path="/workspace/mac-fit-space-preview.png", full_page=True)
    b.close()
print("ERRORS:", errs)
sys.exit(1 if errs else 0)
