import Link from 'next/link';
import { Container } from '@/components/ui/container';
import { LogoMark, ORGANISATION, PRODUCT_NAME } from '@/components/ui/logo';

const SUPPORT_EMAIL = 'monitoring@arkcapital.test';

/** Fixed 56px footer: product and organisation, the time-zone convention, and the few links a monitoring officer reaches for. The portal main pads its bottom to match. */
export function PortalFooter({ home, auditHref }: { home: string; auditHref?: string }) {
  return (
    <footer className="fixed inset-x-0 bottom-0 z-20 border-t border-[#DCDCDC] bg-[#FDFDFD]/95 backdrop-blur">
      <Container>
        <div className="flex h-14 items-center justify-between gap-4 text-xs text-[#7C7C7C] sm:text-sm">
          <div className="flex min-w-0 items-center gap-3">
            <LogoMark size={22} className="hidden sm:block" />
            <span className="truncate">
              <span className="font-medium text-[#292929]">{PRODUCT_NAME}</span> · © {new Date().getFullYear()} {ORGANISATION}
            </span>
          </div>
          <nav aria-label="Footer" className="flex shrink-0 items-center gap-x-5">
            <span className="hidden lg:inline">All times West Africa Time (UTC+01:00) · amounts in NGN</span>
            <Link href={home} className="hover:text-[#292929]">
              Home
            </Link>
            {auditHref ? (
              <Link href={auditHref} className="hover:text-[#292929]">
                Audit log
              </Link>
            ) : null}
            <Link href="/settings" className="hover:text-[#292929]">
              Settings
            </Link>
            <a href={`mailto:${SUPPORT_EMAIL}`} className="hover:text-[#292929]">
              Support
            </a>
          </nav>
        </div>
      </Container>
    </footer>
  );
}
