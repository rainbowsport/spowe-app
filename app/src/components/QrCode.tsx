import { useEffect, useState } from "react";
import QRCode from "qrcode";

export default function QrCode({ text, label }: { text: string; label?: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    QRCode.toDataURL(text, { margin: 0, width: 320, errorCorrectionLevel: "M", color: { dark: "#16131F", light: "#FFFFFF" } })
      .then(setUrl).catch(() => setUrl(null));
  }, [text]);
  return <div className="qr-box">{url && <img src={url} alt={label ?? "QR-Code"} />}</div>;
}
