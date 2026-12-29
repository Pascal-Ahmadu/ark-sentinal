'use client';

import { useEffect } from 'react';
import { ErrorButton, ErrorSection } from '@/components/ui/error-section';
import { Logo } from '@/components/ui/logo';

/**
 * Error boundary for anything that throws while rendering, in the same
 * error-section layout as the 404. The message never includes the error text
 * (it could carry internal detail); the digest is shown so a support request
 * can be matched to the server log.
 */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(JSON.stringify({ event: 'page.error', digest: error.digest, message: error.message }));
  }, [error]);

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 bg-white px-4 py-8">
      <Logo height={28} />
      <ErrorSection
        code="500"
        title="Something went wrong"
        text={
          <>
            The page could not be loaded. Nothing you submitted was lost unless you saw a confirmation that it was saved.
            {error.digest ? <span className="mt-1 block text-sm text-[#BDBDBD]">Reference {error.digest}</span> : null}
          </>
        }
        actions={
          <>
            <ErrorButton onClick={reset}>Try again</ErrorButton>
            <ErrorButton href="/">Back to my portal</ErrorButton>
          </>
        }
      />
    </main>
  );
}
