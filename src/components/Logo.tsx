/** Original geometric mark: a rounded ledger tile carrying an X; one stroke in accent orange. */
export function LogoMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false" className="logo-mark">
      <rect width="32" height="32" rx="9" className="logo-tile" />
      <path d="M10 10l12 12" className="logo-x1" strokeWidth="3.4" strokeLinecap="round" />
      <path d="M22 10L10 22" stroke="#FF7A1A" strokeWidth="3.4" strokeLinecap="round" />
    </svg>
  );
}

export function Logo({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="logo" onClick={onClick} aria-label="LedgerX, go to Dashboard">
      <LogoMark />
      <span className="logo-word">LedgerX</span>
    </button>
  );
}
