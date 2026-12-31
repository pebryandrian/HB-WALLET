import { Suspense } from "react";

import { ShellChrome } from "@/components/layout/shell-chrome";

/** Kerangka aplikasi: konten + bottom nav + FAB. Chrome mengikuti pathname. */
export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <div data-app-shell className="relative min-h-dvh">
      <main className="pt-safe mx-auto w-full max-w-lg px-4 pb-[calc(10.25rem+env(safe-area-inset-bottom))] lg:max-w-2xl lg:px-6">
        {children}
      </main>
      {/*
        ShellChrome reads usePathname(). Under Cache Components it must sit in
        its own Suspense boundary so dynamic routes can still prerender the shell.
      */}
      <Suspense fallback={null}>
        <ShellChrome />
      </Suspense>
    </div>
  );
}
