// Mail to the owner when something needs a human: today, the first sign of a YouTube bot wall. By nodemailer over
// SMTP, configured by environment and kept out of the repo (on the Pi: /etc/husmusikk.env, root-only; in Docker:
// .env):
//
//   HM_SMTP_USER   the account, e.g. you@gmail.com
//   HM_SMTP_PASS   for Gmail an app password (myaccount.google.com/apppasswords; needs 2-step verification)
//   HM_SMTP_HOST   default smtp.gmail.com (Brevo: smtp-relay.brevo.com)     HM_SMTP_PORT  default 465; 587 = STARTTLS
//   HM_ALERT_TO    where the mail goes (default: HM_SMTP_USER)
//   HM_ALERT_FROM  the sender (default: HM_SMTP_USER; Gmail sends as the account anyway)
//
//   deno task alert-test     sends one test mail (with the same environment)
import nodemailer from "nodemailer";

const env = (k, d = "") => Deno.env.get(k) || d;
let warned = false;

export const configured = () => !!(env("HM_SMTP_USER") && env("HM_SMTP_PASS"));

/** send one mail; resolves true when the server accepted it, false otherwise (never throws) */
export async function alert(subject, text, log = console.log) {
  subject = `Husmusikk: ${subject}`;
  if (!configured()) {
    if (!warned) log(`mail: not configured (HM_SMTP_USER/HM_SMTP_PASS), not sent: ${subject}`);
    warned = true;
    return false;
  }
  const host = env("HM_SMTP_HOST", "smtp.gmail.com"), port = Number(env("HM_SMTP_PORT", "465"));
  const to = env("HM_ALERT_TO", env("HM_SMTP_USER")), from = env("HM_ALERT_FROM", env("HM_SMTP_USER"));
  try {
    const t = nodemailer.createTransport({
      host, port, secure: port === 465, auth: { user: env("HM_SMTP_USER"), pass: env("HM_SMTP_PASS") },
      connectionTimeout: 15e3, socketTimeout: 30e3,
    });
    await t.sendMail({ from: `Husmusikk <${from}>`, to, subject, text });
    log(`mail: sent "${subject}" to ${to} via ${host}`);
    return true;
  } catch (e) {
    log(`mail: ${e.message}`);
    return false;
  }
}

if (import.meta.main) {
  const host = (() => { try { return Deno.hostname(); } catch { return "?"; } })();
  const ok = await alert("test", `A test from ${host}, ${new Date().toISOString()}.\n\nIf this arrived, a YouTube wall will be mailed too.`);
  Deno.exit(ok ? 0 : 1);
}
