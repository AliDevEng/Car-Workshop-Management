import { WorkReceiptDetailPage } from '@/components/admin/work-receipt-detail';

export default async function ArbetsordrarArbetskvittoDetailPage({
  params,
}: {
  readonly params: Promise<{ receiptId: string }>;
}) {
  const { receiptId } = await params;
  return <WorkReceiptDetailPage key={receiptId} workReceiptId={receiptId} />;
}
