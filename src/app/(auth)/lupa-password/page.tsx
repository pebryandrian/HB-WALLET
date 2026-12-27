import Link from "next/link";

import { AuthLink } from "@/components/auth/auth-parts";
import { Brand } from "@/components/layout/brand";
import { ResetForm } from "@/components/auth/reset-form";

export const metadata = { title: "Lupa password" };

export default function LupaPasswordPage() {
  return (
    <main className="pt-safe mx-auto flex min-h-dvh w-full max-w-md flex-col px-6">
      <header className="flex justify-center py-8">
        <Link href="/" aria-label="HB Wallet">
          <Brand />
        </Link>
      </header>

      <section className="animate-fade-in rounded-card border-2 border-border bg-surface p-6 shadow-nb-lg">
        <h1 className="font-display text-2xl font-bold text-fg">Lupa password?</h1>
        <p className="mt-2 mb-6 text-sm text-muted">
          Masukkan email akunmu, kami kirim tautan untuk membuat password baru.
        </p>
        <ResetForm />
      </section>

      <div className="py-5 text-center text-sm text-muted">
        Ingat password? <AuthLink href="/masuk">Masuk</AuthLink>
      </div>
    </main>
  );
}
