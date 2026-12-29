import type { Metadata } from 'next';
import { TransactionDetailView } from '@/components/portal/TransactionDetailView';
import { loadTransaction } from '@/lib/server/pages';

export const metadata: Metadata = { title: 'Transaction' };

export default async function Page({ params }: PageProps<'/manager/transactions/[transactionId]'>) {
  const { transactionId } = await params;
  const d = await loadTransaction('manager', transactionId);
  return <TransactionDetailView detail={d.detail} paths={d.paths} />;
}
