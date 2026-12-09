import { useCallback, useEffect, useRef, useState, type ReactNode, type ButtonHTMLAttributes,
         type InputHTMLAttributes, type TextareaHTMLAttributes, type SelectHTMLAttributes } from "react";
import { Link, useNavigate } from "react-router-dom";
import { fehlertext } from "../lib/supabase";

/** Daten laden mit Ladezustand, Fehler und «neu laden» */
export function useLaden<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [daten, setDaten] = useState<T | null>(null);
  const [fehler, setFehler] = useState<string | null>(null);
  const [laedt, setLaedt] = useState(true);
  const lauf = useRef(0);
  const laden = useCallback(async () => {
    const id = ++lauf.current;
    setLaedt(true);
    try {
      const d = await fn();
      if (id === lauf.current) { setDaten(d); setFehler(null); }
    } catch (e) {
      if (id === lauf.current) setFehler(fehlertext(e));
    } finally {
      if (id === lauf.current) setLaedt(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => { laden(); }, [laden]);
  return { daten, fehler, laedt, laden, setDaten };
}

/** Aktion mit «arbeitet …» und Fehlermeldung */
export function useAktion() {
  const [laeuft, setLaeuft] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);
  const los = useCallback(async (fn: () => Promise<unknown>) => {
    setLaeuft(true); setFehler(null);
    try { await fn(); return true; }
    catch (e) { setFehler(fehlertext(e)); return false; }
    finally { setLaeuft(false); }
  }, []);
  return { laeuft, fehler, setFehler, los };
}

export function Page({ title, back, children, actions, wide }:
  { title?: ReactNode; back?: string | true; children: ReactNode; actions?: ReactNode; wide?: boolean }) {
  const nav = useNavigate();
  return (
    <div className={`page${wide ? " page-wide" : ""}`}>
      {(title || back) && (
        <header className="page-head">
          {back && (
            <button className="back" aria-label="Zurück"
              onClick={() => (back === true ? nav(-1) : nav(back))}>‹</button>
          )}
          <h1>{title}</h1>
          {actions && <div className="page-actions">{actions}</div>}
        </header>
      )}
      {children}
    </div>
  );
}

export function Card({ children, className = "", onClick, to }:
  { children: ReactNode; className?: string; onClick?: () => void; to?: string }) {
  if (to) return <Link to={to} className={`card card-link ${className}`}>{children}</Link>;
  return <div className={`card ${className}${onClick ? " card-link" : ""}`} onClick={onClick}>{children}</div>;
}

export function Btn({ variant = "primary", small, block, children, ...p }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "ghost" | "danger" | "soft"; small?: boolean; block?: boolean }) {
  return (
    <button {...p} className={`btn btn-${variant}${small ? " btn-sm" : ""}${block ? " btn-block" : ""} ${p.className ?? ""}`}>
      {children}
    </button>
  );
}

export function Field({ label, hint, children }: { label: ReactNode; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}
export const Input = (p: InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={`input ${p.className ?? ""}`} />;
export const Textarea = (p: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea {...p} className={`input ${p.className ?? ""}`} />;
export const Select = (p: SelectHTMLAttributes<HTMLSelectElement>) => <select {...p} className={`input ${p.className ?? ""}`} />;

export function Toggle({ checked, onChange, label, hint, disabled }:
  { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; hint?: ReactNode; disabled?: boolean }) {
  return (
    <label className={`toggle${disabled ? " disabled" : ""}`}>
      <span className="toggle-text"><span>{label}</span>{hint && <small>{hint}</small>}</span>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="toggle-ui" aria-hidden />
    </label>
  );
}

export function Chips<T extends string>({ options, value, onChange, multi }:
  { options: { value: T; label: string }[]; value: T | T[] | null; onChange: (v: any) => void; multi?: boolean }) {
  const aktiv = (v: T) => (multi ? (value as T[] ?? []).includes(v) : value === v);
  return (
    <div className="chips">
      {options.map((o) => (
        <button type="button" key={o.value} className={`chip${aktiv(o.value) ? " on" : ""}`}
          onClick={() => {
            if (!multi) return onChange(value === o.value ? null : o.value);
            const a = (value as T[]) ?? [];
            onChange(a.includes(o.value) ? a.filter((x) => x !== o.value) : [...a, o.value]);
          }}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Segment<T extends string>({ options, value, onChange }:
  { options: { value: T; label: ReactNode }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="segment" role="tablist">
      {options.map((o) => (
        <button key={o.value} role="tab" aria-selected={value === o.value}
          className={value === o.value ? "on" : ""} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  );
}

export const Laden = () => <div className="laden" aria-label="Lädt"><span /><span /><span /></div>;
export const Fehler = ({ text, retry }: { text?: string | null; retry?: () => void }) =>
  text ? <div className="note note-err" role="alert">{text}{retry && <button className="link" onClick={retry}> Nochmals</button>}</div> : null;
export const Hinweis = ({ children, tone = "info" }: { children: ReactNode; tone?: "info" | "ok" | "warn" }) =>
  <div className={`note note-${tone}`}>{children}</div>;
export const Leer = ({ children }: { children: ReactNode }) => <div className="leer">{children}</div>;
export const Badge = ({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "ok" | "warn" | "err" | "accent" }) =>
  <span className={`badge badge-${tone}`}>{children}</span>;

export function Sheet({ offen, onClose, title, children }:
  { offen: boolean; onClose: () => void; title?: ReactNode; children: ReactNode }) {
  useEffect(() => {
    if (!offen) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [offen, onClose]);
  if (!offen) return null;
  return (
    <div className="sheet-bg" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head"><h2>{title}</h2><button className="x" onClick={onClose} aria-label="Schliessen">×</button></div>
        <div className="sheet-body">{children}</div>
      </div>
    </div>
  );
}

let toastSetter: ((t: string | null) => void) | null = null;
export function toast(text: string) { toastSetter?.(text); }
export function ToastHost() {
  const [t, setT] = useState<string | null>(null);
  useEffect(() => { toastSetter = setT; return () => { toastSetter = null; }; }, []);
  useEffect(() => { if (t) { const id = setTimeout(() => setT(null), 2600); return () => clearTimeout(id); } }, [t]);
  return t ? <div className="toast" role="status">{t}</div> : null;
}

export const Stripe = () => <div className="stripe" aria-hidden><i /><i /><i /><i /><i /><i /></div>;

/** Einfacher Text mit Absätzen und Zeilenumbrüchen (ohne HTML) */
export function Absaetze({ text }: { text?: string | null }) {
  if (!text) return null;
  return <>{text.split(/\n{2,}/).map((p, i) => <p key={i}>{p.split("\n").map((z, j) => <span key={j}>{j > 0 && <br />}{z}</span>)}</p>)}</>;
}
