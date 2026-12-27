import { Suspense } from "react";

import { AuthForm } from "@/components/auth/auth-form";

export const metadata = { title: "Daftar" };

export default function DaftarPage() {
  return (
    <Suspense>
      <AuthForm mode="daftar" />
    </Suspense>
  );
}
