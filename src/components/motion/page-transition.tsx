/**
 * Enter transition for every page. Pure CSS so the header/content from the
 * server or a prefetched App Shell paints immediately and animates without
 * waiting for JavaScript hydration.
 */
export function PageTransition({ children }: { children: React.ReactNode }) {
  return <div className="hb-page-enter">{children}</div>;
}
