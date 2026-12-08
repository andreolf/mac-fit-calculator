/* Sign in with Hugging Face — OAuth 2.0 authorization code flow with PKCE, implemented as documented in
 *   https://huggingface.co/docs/hub/spaces-oauth  and  https://huggingface.co/docs/hub/oauth
 * and mirroring @huggingface/hub's oauthLoginUrl / oauthHandleRedirectIfPresent (packages/hub/src/lib/oauth-*.ts):
 *   - client id and scopes come from window.huggingface.variables (OAUTH_CLIENT_ID / OAUTH_SCOPES), which the Hub
 *     injects into static Spaces that set `hf_oauth: true`;
 *   - endpoints come from https://huggingface.co/.well-known/openid-configuration;
 *   - state = JSON {nonce, redirectUri, state}; code_verifier = two random UUIDs; challenge = base64url(SHA-256(verifier)).
 * The access token is kept in this browser's localStorage only and removed on sign-out.
 */
(function (root) {
  "use strict";
  const HUB = "https://huggingface.co";
  const K = { nonce: "huggingface.co:oauth:nonce", verifier: "huggingface.co:oauth:code_verifier", session: "macfit.oauth.v1" };

  const vars = () => (root.huggingface && root.huggingface.variables) || null;
  const available = () => !!(vars() && vars().OAUTH_CLIENT_ID);
  const inIframe = () => { try { return root.self !== root.top; } catch (e) { return true; } };

  async function openid() {
    const r = await fetch(HUB + "/.well-known/openid-configuration", { headers: { Accept: "application/json" } });
    if (!r.ok) throw new Error("OpenID config HTTP " + r.status);
    return r.json();
  }
  const b64url = (bytes) => btoa(String.fromCharCode.apply(null, bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

  async function loginUrl(appState) {
    const v = vars(); if (!v || !v.OAUTH_CLIENT_ID) throw new Error("Sign-in only works on the live Space (hf_oauth: true).");
    const cfg = await openid();
    const nonce = crypto.randomUUID(), verifier = crypto.randomUUID() + crypto.randomUUID();
    localStorage.setItem(K.nonce, nonce); localStorage.setItem(K.verifier, verifier);
    const redirectUri = location.origin + location.pathname; // no query or fragment in the redirect URI
    const challenge = b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
    return cfg.authorization_endpoint + "?" + new URLSearchParams({
      client_id: v.OAUTH_CLIENT_ID, scope: v.OAUTH_SCOPES || "openid profile", response_type: "code", redirect_uri: redirectUri,
      state: JSON.stringify({ nonce, redirectUri, state: appState || "" }), code_challenge: challenge, code_challenge_method: "S256",
    }).toString();
  }

  /* Returns {session, appState} after a redirect, null if none, throws on an OAuth error. */
  async function handleRedirect() {
    const sp = new URLSearchParams(location.search);
    if (!sp.has("code") && !sp.has("error")) return null;
    const clean = () => history.replaceState(null, "", location.pathname + location.hash);
    if (sp.has("error")) { clean(); throw new Error(sp.get("error") + ": " + (sp.get("error_description") || "")); }
    const nonce = localStorage.getItem(K.nonce), verifier = localStorage.getItem(K.verifier);
    if (!nonce || !verifier) { clean(); return null; } // e.g. page refreshed after login
    let st; try { st = JSON.parse(sp.get("state") || ""); } catch (e) { clean(); throw new Error("Invalid OAuth state."); }
    if (!st || st.nonce !== nonce) { clean(); throw new Error("OAuth state mismatch; please sign in again."); }
    const cfg = await openid();
    const tok = await fetch(cfg.token_endpoint, {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "authorization_code", code: sp.get("code"), redirect_uri: st.redirectUri, code_verifier: verifier, client_id: vars() ? vars().OAUTH_CLIENT_ID : "" }).toString(),
    });
    localStorage.removeItem(K.nonce); localStorage.removeItem(K.verifier);
    clean();
    if (!tok.ok) throw new Error("Token exchange failed (HTTP " + tok.status + ").");
    const t = await tok.json();
    const ui = await fetch(cfg.userinfo_endpoint, { headers: { Authorization: "Bearer " + t.access_token } });
    if (!ui.ok) throw new Error("Couldn't read your profile (HTTP " + ui.status + ").");
    const u = await ui.json();
    const session = { accessToken: t.access_token, expiresAt: Date.now() + (t.expires_in || 0) * 1000, scope: t.scope || "",
      user: { name: u.name || u.preferred_username, username: u.preferred_username, picture: u.picture, profile: u.profile } };
    localStorage.setItem(K.session, JSON.stringify(session));
    return { session, appState: st.state || "" };
  }

  function getSession() {
    try {
      const s = JSON.parse(localStorage.getItem(K.session) || "null");
      if (!s || !s.accessToken || !s.user) return null;
      if (s.expiresAt && Date.now() > s.expiresAt - 60000) { localStorage.removeItem(K.session); return null; }
      return s;
    } catch (e) { return null; }
  }
  function signOut() { localStorage.removeItem(K.session); }

  /* Inside the huggingface.co iframe the docs recommend opening sign-in in a new tab; we open this Space's own
   * URL top-level with ?signin=1, which starts the redirect there (first-party storage, no iframe cookie issues). */
  async function signIn(appHash) {
    if (inIframe()) { root.open(location.origin + location.pathname + "?signin=1" + (appHash || ""), "_blank", "noopener"); return "newtab"; }
    location.href = await loginUrl(appHash || "");
    return "redirect";
  }

  root.MacFitAuth = { available, inIframe, loginUrl, handleRedirect, getSession, signOut, signIn, KEYS: K };
})(typeof window !== "undefined" ? window : globalThis);
