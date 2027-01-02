import { useEffect, useRef, useState } from 'react';

const SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY?.trim() || '0x4AAAAAAHMT3yZddAql6s07';

declare global {
  interface Window {
    turnstile?: {
      render: (container: HTMLElement, options: {
        sitekey: string;
        theme?: 'light' | 'dark' | 'auto';
        callback: (token: string) => void;
        'expired-callback'?: () => void;
        'error-callback'?: () => void;
      }) => string;
      remove: (widgetId: string) => void;
      reset: (widgetId: string) => void;
    };
  }
}

interface TurnstileWidgetProps {
  onVerify: (token: string) => void;
}

export function TurnstileWidget({ onVerify }: TurnstileWidgetProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const callbackRef = useRef(onVerify);
  const [loadError, setLoadError] = useState('');
  const [widgetId, setWidgetId] = useState<string | null>(null);
  callbackRef.current = onVerify;

  useEffect(() => {
    let widgetId: string | undefined;
    let cancelled = false;
    let attempts = 0;

    const renderWidget = () => {
      if (cancelled || !containerRef.current || !window.turnstile || widgetId) return;
      try {
        widgetId = window.turnstile.render(containerRef.current, {
          sitekey: SITE_KEY,
          theme: 'light',
          callback: (token) => {
            setLoadError('');
            callbackRef.current(token);
          },
          'expired-callback': () => callbackRef.current(''),
          'error-callback': () => {
            callbackRef.current('');
            setLoadError('Cloudflare verification could not complete. Check that this domain is allowed in Cloudflare Turnstile, then retry.');
          },
        });
        setWidgetId(widgetId);
      } catch {
        setLoadError('Cloudflare verification could not load. Please check the Turnstile site configuration.');
      }
    };

    let script = document.querySelector<HTMLScriptElement>('script[data-avenja-turnstile]');
    if (!window.turnstile && !script) {
      script = document.createElement('script');
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      script.async = true;
      script.defer = true;
      script.dataset.avenjaTurnstile = 'true';
      script.onerror = () => setLoadError('Could not connect to Cloudflare verification. Check your connection or content blockers.');
      document.head.appendChild(script);
    }

    if (window.turnstile) {
      renderWidget();
    } else {
      const pollId = window.setInterval(() => {
        attempts += 1;
        if (window.turnstile) {
          window.clearInterval(pollId);
          renderWidget();
        } else if (attempts >= 100) {
          window.clearInterval(pollId);
          if (!cancelled) setLoadError('Cloudflare verification did not load. Please allow challenges.cloudflare.com and refresh.');
        }
      }, 100);

      return () => {
        cancelled = true;
        window.clearInterval(pollId);
        if (widgetId && window.turnstile) window.turnstile.remove(widgetId);
      };
    }

    return () => {
      cancelled = true;
      if (widgetId && window.turnstile) window.turnstile.remove(widgetId);
    };
  }, []);

  return (
    <div className="min-h-[65px]" aria-label="Human verification">
      <div ref={containerRef} className="flex min-h-[65px] items-center" />
      {loadError && (
        <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
          <p role="alert" className="text-xs font-medium text-red-700">{loadError}</p>
          {widgetId && <button type="button" onClick={() => { if (window.turnstile && widgetId) window.turnstile.reset(widgetId); setLoadError(''); callbackRef.current(''); }} className="text-xs font-semibold text-emerald-700 underline">Try again</button>}
        </div>
      )}
    </div>
  );
}
