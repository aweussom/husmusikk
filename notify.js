// Mail to the owner when something needs a human: today, the first sign of a YouTube bot wall.
// Two ways, no dependencies, configured by environment and kept out of the repo (on the Pi: /etc/husmusikk.env,
// root-only, read by systemd). The first one configured is used:
//
//   SMTP (Gmail by default; also Brevo's SMTP relay or any other server):
//     HM_SMTP_USER   the account, e.g. you@gmail.com
//     HM_SMTP_PASS   for Gmail an app password (myaccount.google.com/apppasswords; needs 2-step verification)
//     HM_SMTP_HOST   default smtp.gmail.com      HM_SMTP_PORT  default 465 (TLS); 587 = STARTTLS
//   Brevo's HTTP API:
//     HM_BREVO_KEY   an API key (xkeysib-…), enabled in Brevo, with HM_ALERT_FROM a sender verified there
//
//   HM_ALERT_TO    where the mail goes (default: HM_SMTP_USER)
//   HM_ALERT_FROM  the sender (default: HM_SMTP_USER; Gmail sends as the account anyway)
//
//   deno task alert-test     sends one test mail (on the Pi, with the same environment)

const env = (k, d = "") => Deno.env.get(k) || d;
let warned = false;

const smtpOn = () => !!(env("HM_SMTP_USER") && env("HM_SMTP_PASS"));
const brevoOn = () => !!(env("HM_BREVO_KEY") && env("HM_ALERT_TO") && env("HM_ALERT_FROM"));
export const configured = () => smtpOn() || brevoOn();
const to = () => env("HM_ALERT_TO", env("HM_SMTP_USER"));
const from = () => env("HM_ALERT_FROM", env("HM_SMTP_USER"));

/** send one mail; resolves true when the server accepted it, false otherwise (never throws) */
export async function alert(subject, text, log = console.log) {
  subject = `Husmusikk: ${subject}`;
  if (!configured()) {
    if (!warned) log(`mail: not configured (HM_SMTP_USER/HM_SMTP_PASS or HM_BREVO_KEY), not sent: ${subject}`);
    warned = true;
    return false;
  }
  try {
    if (smtpOn()) await smtp(subject, text);
    else await brevo(subject, text);
    log(`mail: sent "${subject}" to ${to()} via ${smtpOn() ? env("HM_SMTP_HOST", "smtp.gmail.com") : "Brevo"}`);
    return true;
  } catch (e) {
    log(`mail: ${e.message}`);
    return false;
  }
}

async function brevo(subject, text) {
  const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
  const r = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": env("HM_BREVO_KEY"), "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      sender: { name: "Husmusikk", email: from() }, to: [{ email: to() }], subject, textContent: text,
      htmlContent: `<pre style="font-family:sans-serif;white-space:pre-wrap">${esc(text)}</pre>`,
    }),
    signal: AbortSignal.timeout(15e3),
  });
  const body = await r.text();
  if (!r.ok) throw new Error(`Brevo answered ${r.status}: ${body.slice(0, 200)}`);
}

// ---------------------------------------------------------------- SMTP, the minimum: TLS, AUTH PLAIN, one message
const b64 = (s) => btoa(String.fromCharCode(...new TextEncoder().encode(s)));

async function smtp(subject, text) {
  const host = env("HM_SMTP_HOST", "smtp.gmail.com"), port = Number(env("HM_SMTP_PORT", "465"));
  const enc = new TextEncoder(), dec = new TextDecoder();
  let conn = port === 465 ? await Deno.connectTls({ hostname: host, port }) : await Deno.connect({ hostname: host, port });
  let buf = "";
  const timer = setTimeout(() => { try { conn.close(); } catch { /* closed */ } }, 30e3);
  /** the next complete reply (a multi-line reply ends with "ddd text") */
  const reply = async () => {
    for (;;) {
      const lines = buf.split("\r\n");
      for (let i = 0; i < lines.length - 1; i++) {
        if (/^\d{3} /.test(lines[i])) {
          buf = lines.slice(i + 1).join("\r\n");
          return { code: Number(lines[i].slice(0, 3)), text: lines.slice(0, i + 1).join(" | ") };
        }
      }
      const b = new Uint8Array(4096);
      const n = await conn.read(b);
      if (n === null) throw new Error("SMTP: the server closed the connection");
      buf += dec.decode(b.subarray(0, n));
    }
  };
  /** send a line (none for the greeting), expect a code; the password line is never echoed in errors */
  const step = async (line, want, quiet = false) => {
    if (line !== null) await conn.write(enc.encode(line + "\r\n"));
    const r = await reply();
    if (r.code !== want) throw new Error(`SMTP ${quiet ? "AUTH" : (line || "greeting").split(" ")[0]}: ${r.text.slice(0, 200)}`);
    return r;
  };
  try {
    await step(null, 220);
    await step("EHLO husmusikk", 250);
    if (port !== 465) {
      await step("STARTTLS", 220);
      conn = await Deno.startTls(conn, { hostname: host });
      buf = "";
      await step("EHLO husmusikk", 250);
    }
    await step(`AUTH PLAIN ${b64(`\0${env("HM_SMTP_USER")}\0${env("HM_SMTP_PASS")}`)}`, 235, true);
    await step(`MAIL FROM:<${from()}>`, 250);
    await step(`RCPT TO:<${to()}>`, 250);
    await step("DATA", 354);
    const body = text.replace(/\r?\n/g, "\r\n").replace(/^\./gm, ".."); // dot-stuffing
    const msg = [
      `From: Husmusikk <${from()}>`, `To: <${to()}>`, `Subject: =?UTF-8?B?${b64(subject)}?=`,
      `Date: ${new Date().toUTCString()}`, `Message-ID: <${crypto.randomUUID()}@husmusikk>`,
      "MIME-Version: 1.0", "Content-Type: text/plain; charset=utf-8", "Content-Transfer-Encoding: 8bit", "", body, ".",
    ].join("\r\n");
    await step(msg, 250);
    await conn.write(enc.encode("QUIT\r\n")).catch(() => {});
  } finally {
    clearTimeout(timer);
    try { conn.close(); } catch { /* closed */ }
  }
}

if (import.meta.main) {
  const host = (() => { try { return Deno.hostname(); } catch { return "?"; } })();
  const ok = await alert("test", `A test from ${host}, ${new Date().toISOString()}.\n\nIf this arrived, a YouTube wall will be mailed too.`);
  Deno.exit(ok ? 0 : 1);
}
