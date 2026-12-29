import { Logo } from '@/components/ui/logo';
import { ErrorButton, ErrorSection } from '@/components/ui/error-section';
import { getSession, homeFor } from '@/lib/server/session';

/**
 * 404 per the error-section spec. Out-of-scope reads deliberately land here
 * (a company user never learns whether another company's record exists), so
 * the copy stays neutral: it neither confirms nor denies the thing existed.
 * The search box sends the viewer to their transaction register.
 */
export default async function NotFound() {
  const session = await getSession();
  const home = session ? homeFor(session.role) : '/login';
  return (
    <main className={`flex flex-col items-center justify-center gap-4 bg-white px-4 py-8 ${session ? 'min-h-[60vh]' : 'min-h-screen'}`}>
      {session ? null : <Logo height={28} />}
      <ErrorSection
        code="404"
        title="Page not found"
        text="The page does not exist or is not part of what your account can see. Check the link, search the register, or go back to your portal."
        searchAction={session ? `${home}/transactions` : undefined}
        searchPlaceholder="Search transactions by reference, description or counterparty"
        actions={
          <>
            <ErrorButton href={home}>{session ? 'Back to my portal' : 'Sign in'}</ErrorButton>
            {session ? <ErrorButton href="/settings">Settings</ErrorButton> : null}
          </>
        }
      />
    </main>
  );
}
