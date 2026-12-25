import { useState } from 'react';

export function BrandLogo({
  logoUrl,
  size = 32,
}: {
  logoUrl?: string;
  size?: number;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  if (logoUrl && !imgFailed) {
    return (
      <img
        src={logoUrl}
        alt="Brand logo"
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        style={{ width: size, height: size }}
        className="shrink-0 rounded-lg object-cover"
      />
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect width="64" height="64" rx="16" fill="#141418" />
      <circle cx="32" cy="32" r="19" stroke="#FF6B00" strokeWidth="6.5" />
      <circle cx="37" cy="32" r="8.5" fill="#141418" />
      <circle cx="40.5" cy="27" r="4" fill="#FF6B00" />
    </svg>
  );
}
