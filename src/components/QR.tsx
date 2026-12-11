"use client";

import { useMemo } from "react";
import QRCode from "qrcode";

/* QR Code desenhado como SVG, sem canvas: módulos azul-marinho sobre branco. */
export default function QR({ text, label }: { text: string; label: string }) {
  const { n, d } = useMemo(() => {
    const qr = QRCode.create(text, { errorCorrectionLevel: "M" });
    const n = qr.modules.size;
    let d = "";
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.modules.get(y, x)) d += `M${x + 4} ${y + 4}h1v1h-1z`;
    return { n, d };
  }, [text]);
  return (
    <svg className="roomqr" viewBox={`0 0 ${n + 8} ${n + 8}`} role="img" aria-label={label} shapeRendering="crispEdges">
      <rect width={n + 8} height={n + 8} fill="#fff" />
      <path d={d} fill="#14275e" />
    </svg>
  );
}
