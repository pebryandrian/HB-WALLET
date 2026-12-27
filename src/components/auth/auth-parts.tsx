import Link from "next/link";

import { cn } from "@/lib/cn";

export function AuthLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="font-bold text-fg underline decoration-2 underline-offset-2 transition hover:decoration-accent"
    >
      {children}
    </Link>
  );
}

export function GoogleIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={cn("size-5", className)} aria-hidden focusable="false">
      <path fill="#EA4335" d="M12 10.2v3.9h5.5a4.7 4.7 0 0 1-2.03 3.05l3.28 2.55c1.91-1.76 3.01-4.36 3.01-7.44 0-.72-.07-1.41-.19-2.06H12z" />
      <path fill="#34A853" d="M12 22c2.7 0 4.96-.89 6.62-2.42l-3.28-2.55c-.9.61-2.05.97-3.34.97-2.57 0-4.74-1.74-5.52-4.07H3.08v2.63A10.01 10.01 0 0 0 12 22z" />
      <path fill="#FBBC05" d="M6.48 13.93a6 6 0 0 1 0-3.86V7.44H3.08a10 10 0 0 0 0 9.12l3.4-2.63z" />
      <path fill="#4285F4" d="M12 5.99c1.4 0 2.66.48 3.65 1.43l3.02-3.02C16.95 2.7 14.7 2 12 2A10.01 10.01 0 0 0 3.08 7.44l3.4 2.63C7.26 7.74 9.43 5.99 12 5.99z" />
    </svg>
  );
}
