import { PageTransition } from "@/components/motion/page-transition";

/** Transitions between the history list and /transaksi/baru, /transaksi/[id]. */
export default function TransaksiTemplate({ children }: { children: React.ReactNode }) {
  return <PageTransition>{children}</PageTransition>;
}
