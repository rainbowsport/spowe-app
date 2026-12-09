// Versand über Microsoft Graph (Client-Credentials, Anwendungsberechtigung Mail.Send,
// per RBAC for Applications auf die Absender-Mailbox beschränkt).
//
// Secrets: M365_TENANT_ID, M365_CLIENT_ID, M365_CLIENT_SECRET, MAIL_ABSENDER

import type { Mail } from "./mail-vorlagen.ts";

const env = (k: string) => {
  const v = Deno.env.get(k);
  if (!v) throw new Error(`Secret ${k} fehlt`);
  return v;
};

let token: { wert: string; bis: number } | null = null;

async function graphToken(): Promise<string> {
  if (token && token.bis > Date.now() + 60_000) return token.wert;
  const res = await fetch(`https://login.microsoftonline.com/${env("M365_TENANT_ID")}/oauth2/v2.0/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env("M365_CLIENT_ID"),
      client_secret: env("M365_CLIENT_SECRET"),
      scope: "https://graph.microsoft.com/.default",
      grant_type: "client_credentials",
    }),
  });
  if (!res.ok) throw new Error(`Token von Entra: ${res.status} ${(await res.text()).slice(0, 300)}`);
  const j = await res.json();
  token = { wert: j.access_token, bis: Date.now() + Number(j.expires_in ?? 3600) * 1000 };
  return token.wert;
}

export class GraphFehler extends Error {
  constructor(msg: string, public wiederholbar: boolean, public warteSek = 0) { super(msg); }
}

/** Sendet eine Mail aus der Absender-Mailbox; sie landet in deren «Gesendete Elemente». */
export async function sendeMail(an: string, mail: Mail): Promise<void> {
  const absender = env("MAIL_ABSENDER");
  const res = await fetch(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(absender)}/sendMail`, {
    method: "POST",
    headers: { Authorization: `Bearer ${await graphToken()}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      message: {
        subject: mail.betreff,
        body: { contentType: "HTML", content: mail.html },
        toRecipients: [{ emailAddress: { address: an } }],
      },
      saveToSentItems: true,
    }),
  });
  if (res.status === 202) return;
  const text = (await res.text()).slice(0, 500);
  if (res.status === 429 || res.status === 503 || res.status === 504) {
    throw new GraphFehler(`Graph ${res.status}: ${text}`, true, Number(res.headers.get("Retry-After") ?? 30));
  }
  if (res.status === 401) token = null;                  // Token beim nächsten Versuch neu holen
  // 400 (z. B. ungültige Adresse) und 403 (Berechtigung) sind nicht durch Wiederholen lösbar
  throw new GraphFehler(`Graph ${res.status}: ${text}`, res.status >= 500 || res.status === 401);
}
