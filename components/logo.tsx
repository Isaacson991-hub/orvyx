import type { CSSProperties } from "react";

/** Brand mark: a broken orbit (O) around a core V. Pure SVG, no external assets. */
export function LogoMark({ size = 34, style }: { size?: number; style?: CSSProperties }) {
  return (
    <svg width={size} height={size} viewBox="0 0 512 512" role="img" aria-label="Símbolo ORVYX" style={style}>
      <rect width="512" height="512" rx="118" fill="#0d0c14" />
      <rect x="3" y="3" width="506" height="506" rx="115" fill="none" stroke="#ffffff" strokeOpacity=".1" strokeWidth="6" />
      <circle cx="256" cy="256" r="124" fill="none" stroke="#b09cff" strokeWidth="30" strokeLinecap="round" strokeDasharray="596 183" transform="rotate(-32 256 256)" />
      <path d="M198 194 L256 338 L314 194" fill="none" stroke="#f8f6fd" strokeWidth="28" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="352" cy="140" r="15" fill="#e9e5f5" />
    </svg>
  );
}

export function Logo({
  size = 34,
  showWord = true,
  subtitle,
  className = "",
  href,
}: {
  size?: number;
  showWord?: boolean;
  subtitle?: string;
  className?: string;
  href?: string;
}) {
  const content = (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <LogoMark size={size} />
      {showWord ? (
        <span className="flex flex-col leading-none">
          <span className="text-[17px] font-extrabold tracking-[0.24em] text-[var(--text)]">ORVYX</span>
          {subtitle ? <span className="mt-1 text-[9.5px] font-semibold uppercase tracking-[0.2em] text-[var(--muted)]">{subtitle}</span> : null}
        </span>
      ) : null}
    </span>
  );
  if (href) {
    return (
      <a href={href} aria-label="ORVYX — página inicial" className="inline-flex rounded-xl">
        {content}
      </a>
    );
  }
  return content;
}
