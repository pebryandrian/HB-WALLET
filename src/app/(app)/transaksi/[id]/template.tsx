import { PageTransition } from "@/components/motion/page-transition";

/** Transition between /transaksi/[id] and /transaksi/[id]/edit. */
export default function TransactionIdTemplate({ children }: { children: React.ReactNode }) {
  return <PageTransition>{children}</PageTransition>;
}
