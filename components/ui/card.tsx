import type { ReactNode } from 'react';

/**
 * Card per the design system's table/card spec: #FDFDFD surface, 1px
 * #DCDCDC border, 16px radius, shadow-lg. The header is 84px with 24px
 * padding, a 20/30 medium #292929 title and optional actions on the right.
 */
export function Card({ children, className = '', id }: { children: ReactNode; className?: string; id?: string }) {
  return (
    <section id={id} className={`scroll-mt-32 overflow-hidden rounded-2xl border border-[#DCDCDC] bg-[#FDFDFD] shadow-[0_12px_16px_-4px_rgba(36,36,36,0.08),0_4px_6px_-2px_rgba(36,36,36,0.03)] ${className}`}>
      {children}
    </section>
  );
}

export function CardHeader({ title, description, action }: { title: ReactNode; description?: ReactNode; action?: ReactNode }) {
  return (
    <header className="flex min-h-[84px] flex-wrap items-center justify-between gap-4 border-b border-[#DCDCDC] px-6 py-5">
      <div className="flex min-w-0 flex-col gap-0.5">
        <h2 className="text-xl font-medium leading-[30px] text-[#292929]">{title}</h2>
        {description ? <p className="text-sm leading-5 text-[#7C7C7C]">{description}</p> : null}
      </div>
      {action ? <div className="flex shrink-0 items-center gap-4">{action}</div> : null}
    </header>
  );
}

export function CardBody({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`px-6 py-5 ${className}`}>{children}</div>;
}

export function Stat({ label, value, hint, tone = 'default' }: { label: string; value: ReactNode; hint?: ReactNode; tone?: 'default' | 'warn' | 'bad' }) {
  const valueColor = tone === 'bad' ? 'text-red-700' : tone === 'warn' ? 'text-amber-700' : 'text-[#292929]';
  return (
    <div className="rounded-2xl border border-[#DCDCDC] bg-[#FDFDFD] p-5">
      <dt className="text-sm text-[#525252]">{label}</dt>
      <dd className={`mt-1 text-2xl font-semibold tracking-tight sm:text-3xl ${valueColor}`}>{value}</dd>
      {hint ? <p className="mt-1 text-xs text-[#7C7C7C]">{hint}</p> : null}
    </div>
  );
}
