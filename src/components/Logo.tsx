import avenjaUnityLogo from '../assets/avenja-unity-logo.svg';

interface LogoProps {
  tone?: 'light' | 'dark';
  compact?: boolean;
}

export function LogoMark({ className = 'w-7 h-7' }: { className?: string }) {
  return (
    <svg viewBox="0 0 36 36" fill="none" className={className} aria-hidden="true">
      <polygon points="11,2 25,2 34,11 34,25 25,34 11,34 2,25 2,11" stroke="#C89D3C" strokeWidth="2" fill="#0B172A" />
      <path d="M18 8L26.5 25H22.2L18 16.4L13.8 25H9.5L18 8Z" fill="#10B981" />
      <rect x="14.5" y="21" width="7" height="2.4" fill="#E0BF6A" />
    </svg>
  );
}

export function Logo({ compact = false }: LogoProps) {
  return (
    <span className="inline-flex items-center shrink-0">
      <img
        src={avenjaUnityLogo}
        alt="Avenja Unity — Grow Together... Prosper Forever..."
        className={compact ? 'h-8 w-auto max-w-[180px] object-contain' : 'h-10 w-auto max-w-[240px] object-contain'}
      />
    </span>
  );
}
