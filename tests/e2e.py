# Run: python3 -m http.server 8765 (in repo root) then python3 tests/e2e.py
import re, json, urllib.parse, sys
from playwright.sync_api import sync_playwright
BASE = "http://localhost:8765/"
errs = []
def watch(pg, tag):
    pg.on("pageerror", lambda e: errs.append(f"{tag} pageerror {e}"))
    pg.on("console", lambda m: m.type == "error" and errs.append(f"{tag} console {m.text}"))
def kpis(pg): return {k: pg.inner_text("#" + k).replace("\n", " | ") for k in ["verdict", "kW", "kKv", "kU", "kH", "kT"]}
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 1100, "height": 900}, permissions=["clipboard-read", "clipboard-write"])
    pg = ctx.new_page(); watch(pg, "main")
    pg.goto(BASE, wait_until="networkidle")
    base_q = kpis(pg); print("default:", base_q)
    pg.wait_for_selector("#cmdBody .cmd", timeout=15000); pg.wait_for_timeout(500)
    print("best fit:", pg.inner_text("#bestBody"))
    print("commands:", [x for x in pg.eval_on_selector_all("#cmdBody pre", "els=>els.map(e=>e.textContent)")])
    print("leaderboard:", pg.inner_text("#communityBody"))
    print("signin disabled locally:", pg.is_disabled("#signinBtn"), "| pr btn:", pg.inner_text("#prBtn") if pg.is_visible("#prBtn") else "(panel closed)")
    # builtin gemma numbers
    pg.select_option("#model", "gemma-4-31b"); pg.select_option("#quant", "mlx4"); base_g = kpis(pg)
    # hub autofill: same numbers as curated
    pg.select_option("#model", "hub")
    for mid, ref, q in [("Qwen/Qwen4-35B-A3B", base_q, "mlx3"), ("google/gemma-4-31B-it", base_g, "mlx4")]:
        pg.fill("#hubId", mid); pg.select_option("#quant", q); pg.click("#hubLoad"); pg.wait_for_function("document.getElementById('hubMsg').textContent.startsWith('Loaded')", timeout=15000)
        print("hub", mid, "same as curated:", kpis(pg) == ref, "|", pg.inner_text("#modelNote")[:120])
    pg.fill("#hubId", "mlx-community/Qwen4-35B-A3B-3bit"); pg.select_option("#quant", "mlx8"); pg.click("#hubLoad"); pg.wait_for_function("document.getElementById('hubMsg').textContent.startsWith('Loaded')", timeout=15000)
    print("mlx repo -> quant auto:", pg.input_value("#quant"), "| same as curated:", kpis(pg) == base_q, "|", pg.inner_text("#hubMsg"))
    pg.fill("#hubId", "Qwen/Qwen3-8B"); pg.click("#hubLoad"); pg.wait_for_function("document.getElementById('hubMsg').textContent.startsWith('Loaded')", timeout=15000)
    print("Qwen3-8B:", kpis(pg)["kW"], kpis(pg)["kKv"], "|", pg.inner_text("#kvNote"))
    pg.wait_for_function("!document.getElementById('cmdBody').textContent.includes('Looking up')", timeout=20000)
    print("Qwen3-8B best:", pg.inner_text("#bestBody")[:110], "| cmds:", pg.eval_on_selector_all("#cmdBody pre", "els=>els.map(e=>e.textContent)"))
    pg.fill("#hubId", "meta-llama/Llama-3.1-8B-Instruct"); pg.click("#hubLoad"); pg.wait_for_function("document.getElementById('hubMsg').textContent.startsWith('Loaded')", timeout=15000)
    print("gated:", pg.inner_text("#modelNote")[:200], "| manual fields shown:", pg.is_visible("#cLayers"), "| verdict:", kpis(pg)["verdict"][:20])
    pg.fill("#cLayers", "32"); pg.fill("#cKv", "8"); pg.fill("#cHd", "128"); print("gated after manual:", kpis(pg)["kKv"])
    pg.fill("#hubId", "nope-zz/does-not-exist"); pg.click("#hubLoad"); pg.wait_for_function("document.getElementById('hubMsg').className.includes('err')", timeout=15000)
    print("missing:", pg.inner_text("#hubMsg"))
    # share link with hub model restores in a fresh context
    pg.fill("#hubId", "google/gemma-4-31B-it"); pg.select_option("#quant", "mlx4"); pg.click("#hubLoad"); pg.wait_for_function("document.getElementById('hubMsg').textContent.startsWith('Loaded')", timeout=15000)
    pg.click("#shareBtn"); share = pg.evaluate("navigator.clipboard.readText()"); hubk = kpis(pg); print("share:", share)
    c2 = b.new_context(viewport={"width": 1100, "height": 900}); p2 = c2.new_page(); watch(p2, "share")
    p2.goto(share, wait_until="networkidle"); p2.wait_for_function("document.getElementById('hubMsg').textContent.startsWith('Loaded')", timeout=15000)
    print("share restore (hub model) matches:", kpis(p2) == hubk, p2.input_value("#hubId"))
    # save / load / delete
    pg.fill("#setupName", "Gemma hub"); pg.click("#saveBtn"); pg.select_option("#model", "qwen4-35b-a3b")
    pg.click("#savedList li >> text=Load"); pg.wait_for_function("document.getElementById('hubMsg').textContent.startsWith('Loaded')", timeout=15000)
    print("saved load:", pg.input_value("#model"), pg.input_value("#hubId"), kpis(pg) == hubk)
    pg.click("#savedList li >> text=Delete"); print("deleted:", pg.is_hidden("#savedWrap"))
    # submit panel signed-out: GitHub fallback URL
    pg.click("#submitBtn"); print("pr btn signed out:", pg.inner_text("#prBtn"), "disabled:", pg.is_disabled("#prBtn"))
    pg.fill("#sRuntime", "mlx-lm 0.30"); pg.fill("#sTok", "21.4")
    with pg.expect_popup() as pop: pg.click("#ghBtn")
    q = urllib.parse.parse_qs(urllib.parse.urlparse(pop.value.url).query); pop.value.close()
    if "return_to" in q: q = urllib.parse.parse_qs(urllib.parse.urlparse(q["return_to"][0]).query)
    print("gh issue params:", {k: v[0][:60] for k, v in q.items()})
    # leaderboard with mocked data (sort + filter)
    c3 = b.new_context(viewport={"width": 1100, "height": 900}); p3 = c3.new_page(); watch(p3, "lb")
    rows = [{"chip_name": "M5 Max (32-core GPU)", "ram_gb": 36, "model_id": "a/one", "quant": "MLX 3-bit", "runtime": "mlx-lm", "tok_s": 10, "ran": True, "hf_user": "u1"},
            {"chip_name": "M4 Pro", "ram_gb": 48, "model_id": "b/two", "quant": "MLX 4-bit", "runtime": "mlx-lm", "tok_s": 30, "ran": True, "hf_user": "u2"}]
    p3.route("**/datasets/andreolf/mac-fit-results/resolve/main/results.jsonl", lambda r: r.fulfill(status=200, body="\n".join(json.dumps(x) for x in rows)))
    p3.route("**/community.json", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps([{"chip": "<img src=x onerror=alert(1)>", "ram_gb": 16, "model": "c/three", "quant": "Q4", "tok_s": 20, "source": "javascript:alert(1)"}])))
    p3.goto(BASE, wait_until="networkidle")
    col = lambda: p3.eval_on_selector_all("#communityBody tbody tr td:nth-child(5)", "els=>els.map(e=>e.textContent)")
    print("lb default sort (tok/s desc):", col())
    p3.click("#communityBody th[data-k=tok_s]"); print("lb asc:", col())
    p3.fill("#lbFilter", "two"); print("lb filter 'two':", col()); p3.fill("#lbFilter", "")
    p3.select_option("#lbChip", "M5 Max (32-core GPU)"); print("lb chip filter:", col())
    print("lb xss-safe:", p3.eval_on_selector_all("#communityBody img", "e=>e.length") == 0 and "javascript:" not in p3.inner_html("#communityBody"))
    # OAuth flow with mocked Space variables + mocked token/userinfo/commit endpoints
    c4 = b.new_context(viewport={"width": 1100, "height": 900}); p4 = c4.new_page(); watch(p4, "oauth")
    c4.add_init_script("window.huggingface={variables:{OAUTH_CLIENT_ID:'mock-client-id',OAUTH_SCOPES:'openid profile write-discussions'}}")
    auth = {}
    def authorize(route):
        auth["url"] = route.request.url; route.fulfill(status=200, body="<html>mock authorize</html>", content_type="text/html")
    p4.route("https://huggingface.co/oauth/authorize**", authorize)
    def token(route):
        auth["token_body"] = route.request.post_data
        route.fulfill(status=200, content_type="application/json", headers={"access-control-allow-origin": "*"}, body=json.dumps({"access_token": "hf_oauth_MOCK", "expires_in": 28800, "scope": "openid profile write-discussions", "token_type": "bearer", "id_token": "x"}))
    p4.route("https://huggingface.co/oauth/token", token)
    p4.route("https://huggingface.co/oauth/userinfo", lambda r: r.fulfill(status=200, content_type="application/json", headers={"access-control-allow-origin": "*"},
        body=json.dumps({"sub": "1", "name": "Test User", "preferred_username": "testuser", "picture": "http://localhost:8765/avatar.png", "profile": "https://huggingface.co/testuser"})))
    # public Hub data for the auto-built Wrapped card (mocked so the test doesn't depend on a real "testuser")
    hubj = lambda body: (lambda r: r.fulfill(status=200, content_type="application/json", headers={"access-control-allow-origin": "*"}, body=json.dumps(body)))
    p4.route("https://huggingface.co/api/users/testuser/overview", hubj({"fullname": "Test User", "avatarUrl": "http://localhost:8765/avatar.png", "createdAt": "2024-01-01T00:00:00.000Z", "numFollowers": 1}))
    p4.route("https://huggingface.co/api/users/testuser/likes", hubj([{"createdAt": "2026-05-01T00:00:00.000Z", "repo": {"name": "Qwen/Qwen4-35B-A3B", "type": "model"}}]))
    p4.route(re.compile(r"https://huggingface\.co/api/(models|spaces|datasets)\?author=testuser.*"), hubj([]))
    p4.route("**/avatar.png", lambda r: r.fulfill(status=200, content_type="image/png", body=bytes.fromhex("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082")))
    commit = {}
    def commit_route(route):
        if route.request.method == "OPTIONS":
            return route.fulfill(status=204, headers={"access-control-allow-origin": "*", "access-control-allow-headers": "authorization,content-type", "access-control-allow-methods": "POST"})
        commit["url"] = route.request.url; commit["headers"] = route.request.headers; commit["body"] = route.request.post_data
        route.fulfill(status=200, content_type="application/json", headers={"access-control-allow-origin": "*"}, body=json.dumps({"pullRequestUrl": "https://huggingface.co/datasets/andreolf/mac-fit-results/discussions/99", "commitOid": "deadbeef"}))
    p4.route("https://huggingface.co/api/datasets/andreolf/mac-fit-results/commit/**", commit_route)
    p4.goto(BASE + "#chip=m5max32&ram=36&bw=460&pct=75&model=gemma-4-31b&quant=mlx4&ctx=8192&kvq=2&ovh=0", wait_until="networkidle")
    p4.click("#signinBtn"); p4.wait_for_function("document.body.textContent.includes('mock authorize')", timeout=10000)
    u = urllib.parse.urlparse(auth["url"]); qa = urllib.parse.parse_qs(u.query); state = json.loads(qa["state"][0])
    print("authorize:", u.netloc + u.path, {k: qa[k][0] for k in ["client_id", "scope", "response_type", "redirect_uri", "code_challenge_method"]}, "challenge len", len(qa["code_challenge"][0]), "state keys", sorted(state))
    p4.goto(BASE + "?code=mockcode&state=" + urllib.parse.quote(qa["state"][0]), wait_until="networkidle")
    p4.wait_for_selector("#userBox:not(.hidden)", timeout=10000)
    tb = urllib.parse.parse_qs(auth["token_body"])
    print("token request:", {k: tb[k][0][:20] for k in tb}, "| verifier len", len(tb["code_verifier"][0]))
    print("signed in:", p4.inner_text("#userName"), "| avatar:", p4.get_attribute("#userPic", "src"), "| url cleaned:", p4.url, "| model restored:", p4.input_value("#model"))
    p4.click("#submitBtn"); print("pr btn:", p4.inner_text("#prBtn"))
    p4.click("#prBtn"); print("validation:", p4.inner_text("#submitMsg"))
    p4.fill("#sRuntime", "mlx-lm 0.30"); p4.fill("#sTok", "21.4"); p4.fill("#sPeak", "18.2"); p4.check("input[name=sRan][value=yes]"); p4.fill("#sNotes", "test note")
    p4.click("#prBtn"); print("validation 2:", p4.inner_text("#submitMsg"))
    p4.check("#sMine"); p4.click("#prBtn"); p4.wait_for_function("document.getElementById('submitMsg').textContent.includes('opened')", timeout=10000)
    print("pr result:", p4.inner_text("#submitMsg"))
    lines = [json.loads(l) for l in commit["body"].split("\n")]
    import base64
    entry = json.loads(base64.b64decode(lines[1]["value"]["content"]).decode())
    print("commit url:", commit["url"], "| auth header:", commit["headers"].get("authorization"), "| ctype:", commit["headers"].get("content-type"))
    print("commit header:", lines[0]["value"]["summary"], "| path:", lines[1]["value"]["path"])
    print("entry:", {k: entry[k] for k in ["hf_user", "chip_name", "ram_gb", "model_id", "quant", "tok_s", "peak_memory_gb", "ran", "runtime", "notes", "measured_myself"]})
    p4.click("#signoutBtn"); print("signed out:", p4.is_hidden("#userBox"), "| token removed:", p4.evaluate("localStorage.getItem('macfit.oauth.v1')") is None)
    # screenshots + mobile
    pg.goto(BASE, wait_until="networkidle"); pg.wait_for_selector("#cmdBody .cmd", timeout=15000)
    pg.screenshot(path="/workspace/mac-fit-space-preview.png", full_page=True)
    m = b.new_page(viewport={"width": 390, "height": 844}); watch(m, "mobile"); m.goto(BASE, wait_until="networkidle"); m.wait_for_selector("#cmdBody .cmd", timeout=15000)
    m.click("#submitBtn")
    print("mobile overflow:", m.evaluate("document.documentElement.scrollWidth>window.innerWidth"))
    m.screenshot(path="/workspace/mac-fit-space-preview-mobile.png", full_page=True)
    b.close()
print("ERRORS:", errs)
sys.exit(1 if errs else 0)
