import avenjaUnityLogo from '../assets/avenja-unity-logo.svg';

interface LogoProps {
  tone?: 'light' | 'dark';
  compact?: boolean;
}

export function LogoMark({ className = 'w-7 h-7' }: { className?: string }) {
  return (
    <img
      src={avenjaUnityLogo}
      alt="Avenja Unity"
      className={`object-contain object-left ${className}`}
      aria-hidden="true"
    />
  );
}

export function Logo({ tone = 'light', compact = false }: LogoProps) {
  return (
    <span className="inline-flex items-center shrink-0">
      <img
        src={avenjaUnityLogo}
        alt="Avenja Unity — Grow Together... Prosper Forever..."
        className={compact ? 'h-8 w-auto max-w-[180px] object-contain' : 'h-10 w-auto max-w-[240px] object-contain'}
        data-tone={tone}
      />
    </span>
  );
}
