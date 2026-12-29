import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

interface QrCodeDisplayProps {
  address: string;
  customQrDataUrl?: string | null;
  size?: number;
}

export function QrCodeDisplay({ address, customQrDataUrl, size = 180 }: QrCodeDisplayProps) {
  const [generatedUrl, setGeneratedUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (customQrDataUrl) {
      setGeneratedUrl(null);
      return;
    }
    if (!address || !address.trim()) {
      setGeneratedUrl(null);
      return;
    }
    QRCode.toDataURL(address.trim(), {
      width: size * 2,
      margin: 2,
      color: {
        dark: '#0B172A',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (active) setGeneratedUrl(url);
      })
      .catch(() => {
        if (active) setGeneratedUrl(null);
      });
    return () => {
      active = false;
    };
  }, [address, customQrDataUrl, size]);

  const src = customQrDataUrl || generatedUrl;

  if (!src) {
    return (
      <div
        style={{ width: size, height: size }}
        className="flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 px-4 text-center text-xs text-slate-500"
      >
        <span>BEP20 wallet address not configured yet.</span>
        <span className="mt-1 text-[11px] text-slate-400">Admin can set it in BEP20 Settings.</span>
      </div>
    );
  }

  return (
    <div className="inline-flex flex-col items-center rounded-lg border border-slate-200 bg-white p-2.5">
      <img
        src={src}
        alt="BEP20 wallet payment QR code"
        width={size}
        height={size}
        referrerPolicy="no-referrer"
        className="rounded-sm object-contain"
        style={{ width: size, height: size }}
      />
    </div>
  );
}
