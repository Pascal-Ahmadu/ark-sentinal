import type { ReactNode, TdHTMLAttributes, ThHTMLAttributes } from 'react';

/**
 * Plain table per the design system's "table" spec, for cards that list a
 * handful of rows without sorting or paging: 60px header cells on #F6F6F6
 * with 14px #525252 text; 60px body rows on #FDFDFD with a #DCDCDC divider,
 * 10/16 padding and 14px #525252 text. Wrap it in <Card> for the border,
 * radius and shadow.
 */
export function Table({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div className={`overflow-x-auto ${className}`}>
      <table className="w-full min-w-[640px] border-collapse text-sm leading-5 text-[#525252]">{children}</table>
    </div>
  );
}

export function THead({ children }: { children: ReactNode }) {
  return <thead className="h-[60px] border-b border-[#DCDCDC] bg-[#F6F6F6] text-left text-sm font-normal leading-5 text-[#525252]">{children}</thead>;
}

export function TBody({ children }: { children: ReactNode }) {
  return <tbody className="divide-y divide-[#DCDCDC]">{children}</tbody>;
}

export function Th({ className = '', ...rest }: ThHTMLAttributes<HTMLTableCellElement>) {
  return <th scope="col" className={`px-4 py-2.5 font-normal ${className}`} {...rest} />;
}

export function Td({ className = '', ...rest }: TdHTMLAttributes<HTMLTableCellElement>) {
  return <td className={`px-4 py-2.5 align-middle text-[#525252] ${className}`} {...rest} />;
}

export function Tr({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <tr className={`h-[60px] bg-[#FDFDFD] hover:bg-[#F6F6F6]/60 ${className}`}>{children}</tr>;
}
