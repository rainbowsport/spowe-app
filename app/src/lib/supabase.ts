import { createClient } from "@supabase/supabase-js";

export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string;
const ANON = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

if (!SUPABASE_URL || !ANON) {
  // Sichtbar im Browser, falls die .env beim Build fehlt
  console.error("VITE_SUPABASE_URL oder VITE_SUPABASE_ANON_KEY fehlt");
}

// «implicit»: Login-Links werden auf dem Server erzeugt (Willkommens-Mail, Einladung),
// darum gibt es keinen PKCE-Code-Verifier im Browser. Die Tokens kommen im #hash zurück.
export const db = createClient(SUPABASE_URL, ANON, {
  auth: { flowType: "implicit", detectSessionInUrl: true, persistSession: true, autoRefreshToken: true },
});

export type Row = Record<string, any>;

/** Fehlertext aus Postgres lesbar machen (raise exception '…' kommt als message) */
export function fehlertext(e: unknown): string {
  const m = (e as { message?: string })?.message ?? String(e);
  if (m.includes("JWT expired")) return "Deine Sitzung ist abgelaufen. Bitte melde dich neu an.";
  if (m.includes("Failed to fetch")) return "Keine Verbindung. Prüfe dein Internet und versuche es nochmals.";
  return m;
}

/** RPC aufrufen und Fehler als Exception werfen */
export async function rpc<T = any>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.rpc(fn, args);
  if (error) throw error;
  return data as T;
}

/** Abfrage ausführen und Fehler als Exception werfen */
export async function q<T = Row[]>(p: PromiseLike<{ data: unknown; error: unknown }>): Promise<T> {
  const { data, error } = await p;
  if (error) throw error;
  return data as T;
}
