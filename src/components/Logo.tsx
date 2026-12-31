interface LogoProps {
  tone?: 'light' | 'dark';
  compact?: boolean;
}

export function LogoMark({ className = 'w-7 h-7' }: { className?: string }) {
  return (
    <img
      src="/src/assets/avenja-unity-logo.svg"
      alt="Avenja Unity"
      className={className}
    />
  );
}

export function Logo({ tone = 'light', compact = false }: LogoProps) {
  return (
    <img
      src="/src/assets/avenja-unity-logo.svg"
      alt="Avenja Unity — Grow Together... Prosper Forever..."
      className={compact ? 'h-8 w-auto max-w-[190px] object-contain' : 'h-12 w-auto max-w-[260px] object-contain'}
    />
  );
}
