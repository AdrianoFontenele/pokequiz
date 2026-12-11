"use client";

import { useTheme } from "./ThemeCtx";

const N = "#14275e";

/* O Carvalhobot muda de roupa conforme o tema: Super Saiyajin, armadura de Pégaso ou uniforme verde. */
export default function Robot({ cls = "", talk = false }: { cls?: string; talk?: boolean }) {
  const theme = useTheme();
  const body = theme === "yyh" ? "#2e9e4f" : "#fff";
  const collar = theme === "yyh" ? "#1f7a38" : "#dbe6ff";
  return (
    <svg className={`rb ${cls}${talk ? " talk" : ""}`} viewBox="0 0 120 140" role="img" aria-label="Professor Carvalhobot, um robô">
      {theme === "pokemon" && (
        <>
          <line x1="60" y1="8" x2="60" y2="24" stroke={N} strokeWidth="5" />
          <circle className="bulb" cx="60" cy="8" r="7" fill="#ffcb05" stroke={N} strokeWidth="3" />
        </>
      )}
      <rect x="14" y="52" width="9" height="28" rx="4" fill="#9fb4e6" stroke={N} strokeWidth="3" />
      <rect x="97" y="52" width="9" height="28" rx="4" fill="#9fb4e6" stroke={N} strokeWidth="3" />
      {theme === "cdz" && (
        <>
          <path d="M22 40 L2 20 L10 44 L2 56 L22 54z" fill="#f4f7ff" stroke={N} strokeWidth="3" strokeLinejoin="round" />
          <path d="M98 40 L118 20 L110 44 L118 56 L98 54z" fill="#f4f7ff" stroke={N} strokeWidth="3" strokeLinejoin="round" />
        </>
      )}
      <rect x="22" y="24" width="76" height="70" rx="20" fill="#dbe6ff" stroke={N} strokeWidth="4" />
      {theme === "cdz" && <path d="M22 50 Q22 18 60 16 Q98 18 98 50 L98 40 Q98 24 60 24 Q22 24 22 40z" fill="#c9d3e8" stroke={N} strokeWidth="4" strokeLinejoin="round" />}
      <rect x="31" y="40" width="58" height="26" rx="13" fill={N} />
      <circle cx="48" cy="53" r="7" fill="#5ee1ff" />
      <circle cx="72" cy="53" r="7" fill="#5ee1ff" />
      <circle cx="50" cy="51" r="2.2" fill="#fff" />
      <circle cx="74" cy="51" r="2.2" fill="#fff" />
      <rect className="mouth" x="46" y="76" width="28" height="9" rx="4.5" fill={N} />
      {theme === "dbz" && (
        <path d="M22 34 L16 6 L34 20 L40 -4 L52 18 L60 -8 L68 18 L80 -4 L86 20 L104 6 L98 34 Q60 22 22 34z" fill="#ffd21f" stroke={N} strokeWidth="3.5" strokeLinejoin="round" />
      )}
      {theme === "yyh" && <path d="M22 38 Q20 12 44 8 Q60 -2 80 8 Q100 12 98 38 Q98 28 60 26 Q22 28 22 38z" fill="#1b1b2a" stroke={N} strokeWidth="3.5" strokeLinejoin="round" />}
      <path d="M26 100 h68 l10 36 h-88z" fill={body} stroke={N} strokeWidth="4" strokeLinejoin="round" />
      <path d="M50 100 l10 16 l10 -16" fill={collar} stroke={N} strokeWidth="3" strokeLinejoin="round" />
      {theme === "pokemon" && (
        <>
          <path d="M50 108 l10 5 l-10 5z M70 108 l-10 5 l10 5z" fill="#e5383b" stroke={N} strokeWidth="2" strokeLinejoin="round" />
          <circle cx="60" cy="113" r="3.5" fill="#e5383b" stroke={N} strokeWidth="2" />
        </>
      )}
      {theme === "dbz" && <circle cx="60" cy="116" r="5" fill="#ff8a1f" stroke={N} strokeWidth="2.5" />}
      {theme === "cdz" && <path d="M60 106 l6 10 l-6 12 l-6 -12z" fill="#ffcb05" stroke={N} strokeWidth="2.5" strokeLinejoin="round" />}
      {theme === "yyh" && <path d="M60 104 v32" stroke={N} strokeWidth="3" />}
    </svg>
  );
}
