import { Brand } from "@/components/layout/brand";

export function AuthShell({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <main className="pt-safe mx-auto flex min-h-dvh w-full max-w-md flex-col px-6">
      <header className="hb-pop flex justify-center py-8">
        <Brand size="lg" />
      </header>
      <section
        className="hb-enter rounded-card border-2 border-border bg-surface p-6 shadow-nb-lg"
        style={{ animationDelay: "80ms" }}
      >
        <h1 className="font-display text-2xl font-bold text-fg">{title}</h1>
        {subtitle ? <p className="mt-1.5 mb-6 text-sm text-muted">{subtitle}</p> : <div className="mb-6" />}
        {children}
      </section>
      {footer ? (
        <div className="hb-enter py-5 text-center text-sm text-muted" style={{ animationDelay: "200ms" }}>
          {footer}
        </div>
      ) : null}
    </main>
  );
}
