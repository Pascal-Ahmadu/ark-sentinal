import Image from 'next/image';

/**
 * Ark Sentinel brand lockups supplied as PNGs: the black wordmark with the
 * gold arc and shield for light backgrounds (`dark`), the white wordmark for
 * the dark header (`light`). Served unoptimised because the Cloudflare
 * deployment has no image-optimisation binding.
 */

export const PRODUCT_NAME = 'Ark Sentinel';
export const ORGANISATION = 'Ark Capital';

const LOCKUP = {
  dark: { src: '/images/ark-sentinel-dark.png', width: 1917, height: 526 },
  light: { src: '/images/ark-sentinel-light.png', width: 2036, height: 589 },
} as const;

const MARK = {
  dark: { src: '/images/ark-sentinel-mark-dark.png', width: 751, height: 526 },
  light: { src: '/images/ark-sentinel-mark-light.png', width: 814, height: 589 },
} as const;

export function Logo({ tone = 'dark', height = 40, className = '' }: { tone?: 'dark' | 'light'; height?: number; className?: string }) {
  const asset = LOCKUP[tone];
  const width = Math.round((asset.width / asset.height) * height);
  return <Image src={asset.src} alt={`${PRODUCT_NAME} by ${ORGANISATION}`} width={width} height={height} unoptimized priority className={className} style={{ height, width: 'auto' }} />;
}

/** The arch-and-shield mark alone, for compact placements. */
export function LogoMark({ tone = 'dark', size = 32, className = '' }: { tone?: 'dark' | 'light'; size?: number; className?: string }) {
  const asset = MARK[tone];
  const width = Math.round((asset.width / asset.height) * size);
  return <Image src={asset.src} alt="" aria-hidden width={width} height={size} unoptimized className={className} style={{ height: size, width: 'auto' }} />;
}
