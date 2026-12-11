export default function Robot({ cls = "", talk = false }: { cls?: string; talk?: boolean }) {
  return (
    <svg
      className={`rb ${cls}${talk ? " talk" : ""}`}
      viewBox="0 0 120 140"
      role="img"
      aria-label="Professor Carvalhobot, um robô"
    >
      <line x1="60" y1="8" x2="60" y2="24" stroke="#14275e" strokeWidth="5" />
      <circle className="bulb" cx="60" cy="8" r="7" fill="#ffcb05" stroke="#14275e" strokeWidth="3" />
      <rect x="14" y="52" width="9" height="28" rx="4" fill="#9fb4e6" stroke="#14275e" strokeWidth="3" />
      <rect x="97" y="52" width="9" height="28" rx="4" fill="#9fb4e6" stroke="#14275e" strokeWidth="3" />
      <rect x="22" y="24" width="76" height="70" rx="20" fill="#dbe6ff" stroke="#14275e" strokeWidth="4" />
      <rect x="31" y="40" width="58" height="26" rx="13" fill="#14275e" />
      <circle cx="48" cy="53" r="7" fill="#5ee1ff" />
      <circle cx="72" cy="53" r="7" fill="#5ee1ff" />
      <circle cx="50" cy="51" r="2.2" fill="#fff" />
      <circle cx="74" cy="51" r="2.2" fill="#fff" />
      <rect className="mouth" x="46" y="76" width="28" height="9" rx="4.5" fill="#14275e" />
      <path d="M26 100 h68 l10 36 h-88z" fill="#fff" stroke="#14275e" strokeWidth="4" strokeLinejoin="round" />
      <path d="M50 100 l10 16 l10 -16" fill="#dbe6ff" stroke="#14275e" strokeWidth="3" strokeLinejoin="round" />
      <path d="M50 108 l10 5 l-10 5z M70 108 l-10 5 l10 5z" fill="#e5383b" stroke="#14275e" strokeWidth="2" strokeLinejoin="round" />
      <circle cx="60" cy="113" r="3.5" fill="#e5383b" stroke="#14275e" strokeWidth="2" />
    </svg>
  );
}
