import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";

import { TransactionDetail } from "@/components/transaction/transaction-detail";
import { getCurrentUser } from "@/lib/auth/session";
import { getTransactionById } from "@/lib/data/transactions";
import { createReceiptSignedUrl } from "@/lib/imports/receipt-storage";

export const metadata = { title: "Detail transaksi" };

export default function TransactionDetailPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<DetailSkeleton />}>
      <DetailContent params={params} />
    </Suspense>
  );
}

async function DetailContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, user } = await getCurrentUser();
  if (!user) redirect("/masuk");

  const transaction = await getTransactionById(supabase, user.id, id);
  if (!transaction) notFound();

  // Bucket foto struk privat: tampilkan lewat signed URL berumur pendek.
  const receiptUrl = transaction.receiptPath
    ? await createReceiptSignedUrl(supabase, user.id, transaction.receiptPath)
    : null;

  return <TransactionDetail transaction={transaction} userId={user.id} receiptUrl={receiptUrl} />;
}

function DetailSkeleton() {
  return (
    <div className="space-y-3 py-6" aria-hidden>
      <div className="mx-auto h-6 w-32 animate-pulse rounded bg-surface-2" />
      <div className="mx-auto h-10 w-48 animate-pulse rounded bg-surface-2" />
      <div className="h-14 animate-pulse rounded-lg bg-surface-2" />
      <div className="h-28 animate-pulse rounded-card bg-surface" />
    </div>
  );
}
