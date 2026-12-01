// Sign in with Google, for a Husmusikk open to the internet (Docker + Caddy, a real certificate). Off unless
// HM_GOOGLE_CLIENT_ID is set: behind Tailscale (the Pi's first setup) nobody else can reach it anyway.
//
// Without a signed-in session, /api/* and /stream/* answer 401 and the page itself redirects to Google. Signing in
// is the authorization code flow with the client's secret, done here on the server; only accounts in HM_ALLOW get a
// session: a random token in an HttpOnly cookie (a year), kept in state/sessions.json so a restart keeps everyone
// signed in. The page's code, styles, icons and manifest stay open (they are this public repo), so a Home Screen
// app installs and its offline copy starts without the network.
//
//   HM_GOOGLE_CLIENT_ID, HM_GOOGLE_CLIENT_SECRET   an OAuth client of type "Web application" (console.cloud.google.com)
//   HM_PUBLIC_URL    the address people use, e.g. https://music.example.org; its /auth/callback must be an
//                    "Authorized redirect URI" on the client
//   HM_ALLOW         who may sign in: Google accounts, comma separated
//
// Requests from this machine itself (loopback, no proxy header: deploy checks, curl) need no session.

const env = (k, d = "") => Deno.env.get(k) || d;
const COOKIE = "hm_session", STATE_COOKIE = "hm_state";
const YEAR = 365 * 24 * 3600;

let cfg = null; // null: sign-in off
let sessions = {}; // token -> { email, at }
let file = "";

export function setup({ stateDir, log = console.log }) {
  const clientId = env("HM_GOOGLE_CLIENT_ID");
  if (!clientId) return false;
  const publicUrl = env("HM_PUBLIC_URL").replace(/\/+$/, "");
  const allow = env("HM_ALLOW").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (!env("HM_GOOGLE_CLIENT_SECRET") || !publicUrl || !allow.length) {
    throw new Error("sign-in: HM_GOOGLE_CLIENT_ID needs HM_GOOGLE_CLIENT_SECRET, HM_PUBLIC_URL and HM_ALLOW too");
  }
  cfg = { clientId, secret: env("HM_GOOGLE_CLIENT_SECRET"), publicUrl, allow, secure: publicUrl.startsWith("https:"), log };
  file = `${stateDir}/sessions.json`;
  try { sessions = JSON.parse(Deno.readTextFileSync(file)); } catch { sessions = {}; }
  log(`sign-in with Google on, ${allow.length} account${allow.length > 1 ? "s" : ""} allowed, ${Object.keys(sessions).length} sessions kept`);
  return true;
}
export const on = () => !!cfg;

const save = () => Deno.writeTextFile(file, JSON.stringify(sessions)).catch((e) => cfg.log(`sessions: ${e.message}`));
function cookies(req) {
  const out = {};
  for (const part of (req.headers.get("cookie") || "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
const setCookie = (name, value, maxAge) =>
  `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${cfg.secure ? "; Secure" : ""}`;
const local = (req, info) => !req.headers.get("x-forwarded-for") && /^(127\.|::1$|::ffff:127\.)/.test(info?.remoteAddr?.hostname || "");

/** the signed-in account for this request, or "" */
export function who(req) {
  if (!cfg) return "";
  const s = sessions[cookies(req)[COOKIE]];
  return s && cfg.allow.includes(s.email) ? s.email : ""; // taken off HM_ALLOW: out at once
}

const page = (title, body, status = 200, headers = {}) => new Response(
  `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<body style="background:#121212;color:#eee;font:16px system-ui,sans-serif;display:grid;place-items:center;min-height:90vh;text-align:center">
<div><h1 style="font-size:22px">${title}</h1>${body}</div>`,
  { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", ...headers } },
);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const safeNext = (n) => (n && n.startsWith("/") && !n.startsWith("//") ? n : "/");

/**
 * The gate, before anything else: a Response when the request is handled or refused here, null when it may pass.
 * Open: /auth/*, and the page's own files except the page itself (see above).
 */
export async function gate(req, info, u) {
  if (!cfg) return null;
  const p = u.pathname;
  if (p === "/auth/login") return login(u);
  if (p === "/auth/callback") return await callback(req, u);
  if (p === "/auth/logout") return logout(req);
  if (who(req) || local(req, info)) return null;
  if (p.startsWith("/api/") || p.startsWith("/stream/")) {
    return new Response(JSON.stringify({ error: "sign in", login: "/auth/login" }), { status: 401, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
  }
  const isPage = p === "/" || p.endsWith(".html") || !p.includes(".");
  return isPage ? Response.redirect(`${cfg.publicUrl}/auth/login?next=${encodeURIComponent(p + u.search)}`, 302) : null;
}

function login(u) {
  const state = crypto.randomUUID();
  const q = new URLSearchParams({
    client_id: cfg.clientId, redirect_uri: `${cfg.publicUrl}/auth/callback`, response_type: "code",
    scope: "openid email", state, prompt: "select_account",
  });
  return new Response(null, {
    status: 302,
    headers: { Location: `https://accounts.google.com/o/oauth2/v2/auth?${q}`, "Set-Cookie": setCookie(STATE_COOKIE, `${state} ${safeNext(u.searchParams.get("next"))}`, 600), "Cache-Control": "no-store" },
  });
}

async function callback(req, u) {
  const [state, next] = (cookies(req)[STATE_COOKIE] || "").split(" ");
  if (!state || state !== u.searchParams.get("state")) return page("Sign-in expired", `<p><a style="color:#1ed760" href="/auth/login">Try again</a></p>`, 400);
  if (u.searchParams.get("error")) return page("Not signed in", `<p>${esc(u.searchParams.get("error"))}</p><p><a style="color:#1ed760" href="/auth/login">Try again</a></p>`, 400);
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code: u.searchParams.get("code") || "", client_id: cfg.clientId, client_secret: cfg.secret,
      redirect_uri: `${cfg.publicUrl}/auth/callback`, grant_type: "authorization_code",
    }),
    signal: AbortSignal.timeout(15e3),
  });
  const t = await r.json().catch(() => ({}));
  if (!r.ok || !t.id_token) {
    cfg.log(`sign-in: Google answered ${r.status} ${t.error || ""}`);
    return page("Sign-in failed", `<p>Google said: ${esc(t.error_description || t.error || r.status)}</p>`, 502);
  }
  // straight from Google's token endpoint over TLS: its signature needn't be checked again (Google's guidance)
  const id = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(t.id_token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0))));
  const email = String(id.email || "").toLowerCase();
  const fine = id.aud === cfg.clientId && /^(https:\/\/)?accounts\.google\.com$/.test(id.iss) && id.exp * 1000 > Date.now() && id.email_verified;
  if (!fine || !cfg.allow.includes(email)) {
    cfg.log(`sign-in refused: ${email || "?"}`);
    return page("No access", `<p>${esc(email)} isn't on this Husmusikk's list.</p><p><a style="color:#1ed760" href="/auth/login">Another account</a></p>`, 403);
  }
  const token = crypto.randomUUID() + crypto.randomUUID();
  sessions[token] = { email, at: Date.now() };
  save();
  cfg.log(`signed in: ${email}`);
  const h = new Headers({ Location: safeNext(next), "Cache-Control": "no-store" });
  h.append("Set-Cookie", setCookie(COOKIE, token, YEAR));
  h.append("Set-Cookie", setCookie(STATE_COOKIE, "", 0));
  return new Response(null, { status: 302, headers: h });
}

function logout(req) {
  const token = cookies(req)[COOKIE];
  if (sessions[token]) { delete sessions[token]; save(); }
  return page("Signed out", `<p><a style="color:#1ed760" href="/auth/login">Sign in</a></p>`, 200, { "Set-Cookie": setCookie(COOKIE, "", 0) });
}
