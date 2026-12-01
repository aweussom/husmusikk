// Mail to the owner when something needs a human: today, the first sign of a YouTube bot wall.
// Brevo's transactional API (https://developers.brevo.com/reference/sendtransacemail): one fetch, no dependencies.
// Configured by environment, kept out of the repo (on the Pi: /etc/husmusikk.env, root-only, read by systemd):
//   HM_BREVO_KEY   the API key (Brevo → SMTP & API → API keys)
//   HM_ALERT_TO    where the mail goes
//   HM_ALERT_FROM  the sender; must be a sender verified in Brevo
// Without them nothing is sent; the log says so once.
//
//   deno task alert-test     sends one test mail (on the Pi, with the same environment)

const env = (k) => Deno.env.get(k) || "";
let warned = false;

export const configured = () => !!(env("HM_BREVO_KEY") && env("HM_ALERT_TO") && env("HM_ALERT_FROM"));

/** send one mail; resolves true when Brevo accepted it, false otherwise (never throws) */
export async function alert(subject, text, log = console.log) {
  if (!configured()) {
    if (!warned) log("mail: not configured (HM_BREVO_KEY, HM_ALERT_TO, HM_ALERT_FROM), not sent: " + subject);
    warned = true;
    return false;
  }
  const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
  try {
    const r = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": env("HM_BREVO_KEY"), "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        sender: { name: "Husmusikk", email: env("HM_ALERT_FROM") },
        to: [{ email: env("HM_ALERT_TO") }],
        subject: `Husmusikk: ${subject}`,
        textContent: text,
        htmlContent: `<pre style="font-family:sans-serif;white-space:pre-wrap">${esc(text)}</pre>`,
      }),
      signal: AbortSignal.timeout(15e3),
    });
    const body = await r.text();
    if (!r.ok) { log(`mail: Brevo answered ${r.status}: ${body.slice(0, 200)}`); return false; }
    log(`mail: sent "${subject}" (${body.slice(0, 80)})`);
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
