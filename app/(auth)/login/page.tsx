import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Logo, LogoMark, ORGANISATION, PRODUCT_NAME } from '@/components/ui/logo';
import { getSession, homeFor } from '@/lib/server/session';
import { LoginForm } from './_components/LoginForm';

export const metadata: Metadata = { title: 'Sign in' };

const SUPPORT_EMAIL = 'monitoring@arkcapital.test';

/**
 * Sign-in, centred: a 360px column on white. Header = logomark, title and
 * supporting text; then the form (hidden labels, 44px inputs, full-width
 * button), a divider and a text row. Spacing is kept tight so the whole
 * screen, including an error message, fits a laptop viewport.
 */
export default async function LoginPage() {
  const session = await getSession();
  if (session) redirect(homeFor(session.role));

  return (
    <main className="flex min-h-screen w-full flex-col items-center justify-center bg-white px-4 py-6 sm:px-8">
      <div className="flex w-full max-w-[360px] flex-col items-center gap-6">
        <header className="flex w-full flex-col items-center gap-4">
          <span className="grid h-10 w-10 place-items-center rounded-lg border border-black/10 bg-white shadow-sm" aria-hidden>
            <LogoMark size={24} />
          </span>
          <div className="flex w-full flex-col gap-1.5 text-center">
            <h1 className="text-2xl font-semibold leading-8 text-neutral-900">Sign in to {PRODUCT_NAME}</h1>
            <p className="text-sm leading-5 text-neutral-600">{ORGANISATION}&rsquo;s transaction monitoring and financial intelligence platform.</p>
          </div>
        </header>

        <div className="flex w-full flex-col items-center gap-4">
          <LoginForm />
          <div className="flex w-full items-center gap-2" aria-hidden>
            <span className="h-px flex-1 bg-neutral-200" />
            <span className="text-xs text-neutral-500">OR</span>
            <span className="h-px flex-1 bg-neutral-200" />
          </div>
          <p className="flex items-start justify-center gap-1 text-sm text-neutral-600">
            Need access?
            <a href={`mailto:${SUPPORT_EMAIL}`} className="font-semibold text-brand-700 hover:text-brand-800">
              Contact {ORGANISATION}
            </a>
          </p>
        </div>

        <footer className="pt-1">
          <Logo height={20} className="opacity-70" />
        </footer>
      </div>
    </main>
  );
}
