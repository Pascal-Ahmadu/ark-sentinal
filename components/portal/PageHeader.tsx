import type { ReactNode } from 'react';
import { Breadcrumbs, type Crumb } from '@/components/ui/breadcrumbs';
import { Container } from '@/components/ui/container';
import { PAGE_TITLE } from './layout';

/** Breadcrumbs, title, supporting text and optional right-hand actions, as every page opens. */
export function PageHeader({ home, crumbs, title, description, actions, children }: { home: { href: string; label: string }; crumbs: Crumb[]; title: ReactNode; description?: ReactNode; actions?: ReactNode; children?: ReactNode }) {
  return (
    <Container>
      <div className="flex flex-col gap-6">
        <Breadcrumbs home={home} items={crumbs} />
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 flex-col gap-1">
            <h1 className={PAGE_TITLE}>{title}</h1>
            {description ? <p className="text-base text-neutral-600">{description}</p> : null}
          </div>
          {actions ? <div className="flex shrink-0 flex-wrap items-center gap-3">{actions}</div> : null}
        </div>
        {children}
      </div>
    </Container>
  );
}
