// Login-Links zeigen auf die App selbst (/anmelden), nicht auf supabase.co.
// Vorteile: Android öffnet sie in der installierten App, und Link-Prüfer der Mailprogramme
// verbrauchen den Einmal-Link nicht (eingelöst wird erst im Browser bzw. in der App).
export function appLoginLink(ziel: string, tokenHash: string, typ: string): string {
  const u = new URL(ziel);
  const weiter = u.pathname + u.search;
  const link = new URL("/anmelden", u.origin);
  link.searchParams.set("token_hash", tokenHash);
  link.searchParams.set("type", typ);
  if (weiter && weiter !== "/") link.searchParams.set("weiter", weiter);
  return link.toString();
}
