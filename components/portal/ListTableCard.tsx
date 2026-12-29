import Link from 'next/link';
import type { ComponentType, ReactNode, SVGProps } from 'react';
import { ArrowDownTrayIcon, EllipsisVerticalIcon } from '@heroicons/react/20/solid';
import { SortHeader } from './SortHeader';
import type { SortValue } from './sort';

export interface ListColumn {
  key: string;
  header: ReactNode;
  align?: 'left' | 'right';
  /** Fixed width class for the column, e.g. 'w-[230px]'. */
  className?: string;
  /** Every column sorts by default (clickable arrows); set false for columns with nothing to sort on. */
  sortable?: boolean;
  /** Hide the column below this breakpoint so the table fits the viewport instead of scrolling sideways. The row's detail page always has the full set. */
  hideBelow?: 'md' | 'lg' | 'xl' | '2xl';
}

const HIDE: Record<NonNullable<ListColumn['hideBelow']>, string> = { md: 'hidden md:table-cell', lg: 'hidden lg:table-cell', xl: 'hidden xl:table-cell', '2xl': 'hidden 2xl:table-cell' };

/** Rows under one heading when the table is grouped; the heading row spans every column. */
export interface ListGroup {
  key: string;
  label: ReactNode;
  rows: ListRow[];
  /** Right-aligned figures for the group, e.g. count and subtotal. */
  summary?: ReactNode;
}

export interface ListRow {
  id: string;
  /** Accessible name used by the row's overflow link. */
  name: string;
  /** Where the trailing more-vertical button goes. */
  href: string;
  cells: ReactNode[];
  /** Per-column values the page sorts on (see components/portal/sort.ts). */
  sortValues?: Record<string, SortValue>;
}

/**
 * Table card per the design system's "table" spec: #FDFDFD card with a
 * #DCDCDC border, 16px radius and shadow-lg. An 84px header (24px padding)
 * holds the 20/30 medium title and the action buttons. Header cells are 60px
 * on #F6F6F6 with 14px #525252 text and a sort arrow; body rows are 60px on
 * #FDFDFD with a #DCDCDC divider, 10/16 padding, 14px text and 12px #BDBDBD
 * supporting text. No row checkboxes. A 64px footer carries the pagination.
 */
export function ListTableCard({
  title,
  columns,
  rows,
  empty,
  page,
  pageCount,
  total,
  totalLabel,
  hrefForPage,
  actions,
  rowMenu = true,
  groups,
}: {
  title: string;
  columns: ListColumn[];
  rows: ListRow[];
  /** When present, rows render under these headings and `rows` is ignored. */
  groups?: ListGroup[];
  empty: ReactNode;
  page: number;
  pageCount: number;
  total: number;
  /** Singular noun for the footer count, e.g. "transaction", or [singular, plural] for irregular ones. */
  totalLabel: string | [string, string];
  hrefForPage: (page: number) => string;
  /** Buttons on the right of the header (TablePrimaryButton / TableSecondaryButton). */
  actions?: ReactNode;
  /** Trailing per-row overflow link; off when rows carry their own controls. */
  rowMenu?: boolean;
}) {
  const alignClass = (c: ListColumn) => (c.align === 'right' ? 'text-right' : 'text-left');
  const visibility = (c: ListColumn) => (c.hideBelow ? HIDE[c.hideBelow] : '');

  return (
    <section className="relative -mx-4 overflow-hidden border-y border-[#DCDCDC] bg-[#FDFDFD] shadow-[0_12px_16px_-4px_rgba(36,36,36,0.08),0_4px_6px_-2px_rgba(36,36,36,0.03)] sm:mx-0 sm:rounded-2xl sm:border">
      <header className="flex min-h-[84px] items-center justify-between gap-4 border-b border-[#DCDCDC] px-6 py-6">
        <h2 className="truncate text-xl font-medium leading-[30px] text-[#292929]">{title}</h2>
        {actions ? <div className="flex shrink-0 items-center gap-4">{actions}</div> : null}
      </header>

      {/* relative: sr-only descendants are positioned absolutely and must be clipped by the scroll area, not the page. */}
      <div className="relative overflow-x-auto">
        <table className="w-full border-collapse">
          <thead>
            <tr className="h-[60px] border-b border-[#DCDCDC] bg-[#F6F6F6] text-sm font-normal leading-5 text-[#525252]">
              {columns.map((c) => (
                <th key={c.key} scope="col" className={`px-4 py-2.5 font-normal ${alignClass(c)} ${visibility(c)} ${c.className ?? ''}`}>
                  <span className={`flex items-center gap-2 ${c.align === 'right' ? 'justify-end' : ''}`}>
                    {c.sortable === false ? (
                      <span className="flex items-center gap-1">{c.header}</span>
                    ) : (
                      <SortHeader columnKey={c.key} align={c.align}>
                        {c.header}
                      </SortHeader>
                    )}
                  </span>
                </th>
              ))}
              {rowMenu ? (
                <th scope="col" className="w-[56px] px-4 py-2.5">
                  <span className="sr-only">Actions</span>
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {(groups ? groups.every((g) => g.rows.length === 0) : rows.length === 0) ? (
              <tr>
                <td colSpan={columns.length + (rowMenu ? 1 : 0)} className="px-4 py-4">
                  {empty}
                </td>
              </tr>
            ) : (
              (groups ? groups.flatMap((g) => [{ header: g }, ...g.rows.map((r) => ({ row: r }))]) : rows.map((r) => ({ row: r }))).map((item) =>
                'header' in item ? (
                  <tr key={`group-${item.header.key}`} className="border-b border-[#DCDCDC] bg-[#F6F6F6]">
                    <td colSpan={columns.length + (rowMenu ? 1 : 0)} className="px-4 py-2 text-sm">
                      <span className="flex flex-wrap items-center justify-between gap-3">
                        <span className="font-medium text-[#292929]">{item.header.label}</span>
                        {item.header.summary ? <span className="whitespace-nowrap tabular-nums text-[#525252]">{item.header.summary}</span> : null}
                      </span>
                    </td>
                  </tr>
                ) : (
                  <RowView key={item.row.id} r={item.row} columns={columns} rowMenu={rowMenu} alignClass={alignClass} visibility={visibility} />
                ),
              )
            )}
          </tbody>
        </table>
      </div>

      <nav aria-label="Pagination" className="flex h-16 items-center justify-between border-t border-[#DCDCDC] px-6">
        <PageLink href={hrefForPage(page - 1)} disabled={page <= 1}>
          Previous
        </PageLink>
        <span className="text-sm text-[#525252]">
          Page {page} of {Math.max(1, pageCount)}
          <span className="text-[#BDBDBD]">
            {' '}
            · {total} {Array.isArray(totalLabel) ? (total === 1 ? totalLabel[0] : totalLabel[1]) : `${totalLabel}${total === 1 ? '' : 's'}`}
          </span>
        </span>
        <PageLink href={hrefForPage(page + 1)} disabled={page >= pageCount}>
          Next
        </PageLink>
      </nav>
    </section>
  );
}

/** Two-line cell per spec: 14/20 #525252 over 12/18 #BDBDBD. */
export function TextWithSupport({ text, support, href }: { text: ReactNode; support?: ReactNode; href?: string }) {
  return (
    <span className="flex min-w-0 flex-col">
      {href ? (
        <Link href={href} className="truncate text-sm leading-5 text-[#292929] hover:underline">
          {text}
        </Link>
      ) : (
        <span className="truncate text-sm leading-5 text-[#292929]">{text}</span>
      )}
      {support !== undefined ? <span className="truncate text-xs leading-[18px] text-[#BDBDBD]">{support}</span> : null}
    </span>
  );
}

type IconType = ComponentType<SVGProps<SVGSVGElement>>;

const BTN = 'inline-flex h-9 items-center justify-center gap-2 rounded px-3 text-sm leading-5 whitespace-nowrap focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-100';

/** Filled 36px button for the table header (spec: 8/12 padding, 4px radius, 14px bold). */
export function TablePrimaryButton({ href, icon: Icon, children }: { href: string; icon?: IconType; children: ReactNode }) {
  return (
    <Link href={href} className={`${BTN} bg-brand-600 font-bold text-[#FDFDFD] hover:bg-brand-700`}>
      {Icon ? <Icon className="h-4 w-4" aria-hidden /> : null}
      {children}
    </Link>
  );
}

/** Grey 36px button for the table header (spec: #F1F1F1, 14px regular #292929). */
export function TableSecondaryButton({ href, icon: Icon, children, download }: { href: string; icon?: IconType; children: ReactNode; download?: boolean }) {
  return (
    <a href={href} download={download} className={`${BTN} bg-[#F1F1F1] font-normal text-[#292929] hover:bg-[#E5E5E5]`}>
      {Icon ? <Icon className="h-4 w-4" aria-hidden /> : null}
      {children}
    </a>
  );
}

/** The spec's "Export" button: a download of the current view as CSV. */
export function ExportButton({ href }: { href: string }) {
  return (
    <TableSecondaryButton href={href} icon={ArrowDownTrayIcon} download>
      Export
    </TableSecondaryButton>
  );
}

function PageLink({ href, disabled, children }: { href: string; disabled: boolean; children: string }) {
  const cls = 'inline-flex h-9 items-center rounded bg-[#F1F1F1] px-3 text-sm text-[#292929]';
  if (disabled) {
    return (
      <span aria-disabled className={`${cls} cursor-not-allowed opacity-50`}>
        {children}
      </span>
    );
  }
  return (
    <Link href={href} className={`${cls} hover:bg-[#E5E5E5]`}>
      {children}
    </Link>
  );
}

function RowView({ r, columns, rowMenu, alignClass, visibility }: { r: ListRow; columns: ListColumn[]; rowMenu: boolean; alignClass: (c: ListColumn) => string; visibility: (c: ListColumn) => string }) {
  return (
    <tr className="h-[60px] border-b border-[#DCDCDC] bg-[#FDFDFD] last:border-b-0 hover:bg-[#F6F6F6]/60">
                  {r.cells.map((cell, i) => {
                    const c = columns[i];
                    return (
                      <td key={c?.key ?? i} className={`px-4 py-2.5 text-sm leading-5 text-[#525252] ${c ? `${alignClass(c)} ${visibility(c)}` : ''}`}>
                        {cell}
                      </td>
                    );
                  })}
                  {rowMenu ? (
                    <td className="px-4 py-2.5 text-right">
                      <Link href={r.href} aria-label={`Open ${r.name}`} className="inline-grid h-8 w-8 place-items-center rounded text-[#525252] hover:bg-[#F1F1F1] hover:text-[#292929]">
                        <EllipsisVerticalIcon className="h-5 w-5" aria-hidden />
                      </Link>
                    </td>
                  ) : null}
                </tr>
  );
}
