import { useEffect, useRef, useState } from "react";
import jsQR from "jsqr";

/** Kamera-Scanner (funktioniert auch auf iPhones, ohne BarcodeDetector). Meldet jeden Code nur einmal pro 3 s. */
export default function QrScanner({ onCode, aktiv = true }: { onCode: (text: string) => void; aktiv?: boolean }) {
  const video = useRef<HTMLVideoElement>(null);
  const [fehler, setFehler] = useState<string | null>(null);
  const letzter = useRef<{ text: string; zeit: number }>({ text: "", zeit: 0 });
  const cb = useRef(onCode);
  cb.current = onCode;

  useEffect(() => {
    if (!aktiv) return;
    let stream: MediaStream | null = null;
    let raf = 0;
    let weiter = true;
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;

    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 } }, audio: false });
        const v = video.current!;
        v.srcObject = stream;
        v.setAttribute("playsinline", "true");
        await v.play();
        const tick = () => {
          if (!weiter) return;
          if (v.readyState === v.HAVE_ENOUGH_DATA) {
            const w = 480, h = Math.round((v.videoHeight / v.videoWidth) * 480) || 480;
            canvas.width = w; canvas.height = h;
            ctx.drawImage(v, 0, 0, w, h);
            const code = jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: "dontInvert" });
            if (code?.data) {
              const jetzt = Date.now();
              if (code.data !== letzter.current.text || jetzt - letzter.current.zeit > 3000) {
                letzter.current = { text: code.data, zeit: jetzt };
                navigator.vibrate?.(60);
                cb.current(code.data);
              }
            }
          }
          raf = requestAnimationFrame(tick);
        };
        tick();
      } catch {
        setFehler("Kamera nicht verfügbar. Erlaube den Kamerazugriff oder gib die Ticketnummer von Hand ein.");
      }
    })();
    return () => { weiter = false; cancelAnimationFrame(raf); stream?.getTracks().forEach((t) => t.stop()); };
  }, [aktiv]);

  if (fehler) return <div className="note note-warn">{fehler}</div>;
  return <div className="scanner"><video ref={video} muted playsInline /></div>;
}

/**
 * Ticketnummer aus dem gescannten Inhalt lesen.
 * Die App zeigt die reine Ticketnummer. Eventfrog-QR-Codes können mehr enthalten (z. B. eine URL);
 * sobald das Format bekannt ist (Testticket scannen), hier anpassen.
 */
export function ticketAusScan(text: string): string {
  const s = text.trim();
  try {
    const u = new URL(s);
    return u.searchParams.get("ticket") ?? u.searchParams.get("t") ?? u.pathname.split("/").filter(Boolean).pop() ?? s;
  } catch {
    return s;
  }
}
