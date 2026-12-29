import Link from 'next/link';
import type { ReactNode } from 'react';
import { MagnifyingGlassIcon } from '@heroicons/react/20/solid';

/**
 * "Error section" per the design system: a centred 480px column (24px
 * padding, 16px gaps) holding a 230×250 illustration, a Display-2 title
 * (60/72 semibold, -0.02em, #292929), 18/28 #7C7C7C supporting text, an
 * optional 52px search input and a 48px bordered button.
 */
export function ErrorSection({ code, title, text, searchAction, searchPlaceholder, actions }: { code: string; title: string; text: ReactNode; searchAction?: string; searchPlaceholder?: string; actions: ReactNode }) {
  return (
    <section className="flex w-full max-w-[480px] flex-col items-center justify-center gap-3 p-4 sm:p-6">
      <ErrorIllustration code={code} height={184} />
      <h1 className="w-full text-center text-[32px] font-semibold leading-10 tracking-[-0.02em] text-[#292929] sm:text-[40px] sm:leading-[48px]">{title}</h1>
      <p className="w-full text-center text-base leading-6 text-[#7C7C7C]">{text}</p>
      {searchAction ? (
        <form method="get" action={searchAction} role="search" className="flex w-full flex-col gap-1">
          <label className="relative block">
            <span className="sr-only">{searchPlaceholder}</span>
            <MagnifyingGlassIcon className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-[#525252]" aria-hidden />
            <input
              type="search"
              name="q"
              placeholder={searchPlaceholder}
              className="h-12 w-full rounded-lg border border-[#BDBDBD] bg-[#FDFDFD] py-4 pl-11 pr-4 text-sm leading-5 text-[#292929] shadow-xs placeholder:text-[#BDBDBD] focus:border-brand-300 focus:outline-none focus:ring-4 focus:ring-brand-100"
            />
          </label>
        </form>
      ) : null}
      <div className="flex flex-wrap items-center justify-center gap-3">{actions}</div>
    </section>
  );
}

/** The spec's 48px bordered button (8/20 padding, 4px radius, 18/28 text). */
export function ErrorButton({ href, children, onClick }: { href?: string; children: ReactNode; onClick?: () => void }) {
  const cls = 'inline-flex h-11 items-center justify-center gap-2 rounded border border-[#DCDCDC] bg-white px-5 text-base leading-6 text-[#292929] hover:bg-[#F6F6F6] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-100';
  if (href) {
    return (
      <Link href={href} className={cls}>
        {children}
      </Link>
    );
  }
  return (
    <button type="button" onClick={onClick} className={cls}>
      {children}
    </button>
  );
}

/**
 * 230×250 illustration: the Ark arch and shield in the logo's gold, with the
 * status code set 60px black at the spec's position (lower 40% of the frame).
 */
export function ErrorIllustration({ code, height = 250 }: { code: string; height?: number }) {
  return (
    <svg width={Math.round((height * 230) / 250)} height={height} viewBox="0 0 230 250" role="img" aria-label={`Error ${code}`} className="shrink-0">
      <defs>
        <linearGradient id="err-gold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#E6C777" />
          <stop offset="1" stopColor="#C9A227" />
        </linearGradient>
      </defs>
      <rect x="0" y="0" width="230" height="250" rx="24" fill="#FBF6E6" />
      <path d="M115 22 48 132h22l45-72 45 72h22L115 22Z" fill="url(#err-gold)" />
      <path d="M18 128c34-26 68-39 97-39s63 13 97 39c-33-14-65-21-97-21s-64 7-97 21Z" fill="url(#err-gold)" />
      <path d="M115 96c-12 8-22 12-32 14 0 30 12 48 32 56 20-8 32-26 32-56-10-2-20-6-32-14Z" fill="none" stroke="#C9A227" strokeWidth="4" />
      <text x="115" y="222" textAnchor="middle" fontFamily="Inter, ui-sans-serif, system-ui, sans-serif" fontWeight="900" fontSize="60" fill="#292929">
        {code}
      </text>
    </svg>
  );
}
