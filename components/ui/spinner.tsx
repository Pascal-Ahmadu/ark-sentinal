/** A small circular spinner in the current text colour. Decorative: pair it with visible text or aria-busy. */
export function Spinner({ className = '' }: { className?: string }) {
  return <span className={`inline-block h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent ${className}`} aria-hidden />;
}
