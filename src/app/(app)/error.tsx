"use client";

import AppError from "@/components/layout/route-error";

export default function ErrorPage({
  error,
  retry,
  reset,
}: {
  error: unknown;
  retry?: () => void;
  reset?: () => void;
}) {
  return (
    <div className="pt-safe mx-auto w-full max-w-lg px-4 py-10">
      <AppError error={error} retry={retry} reset={reset} />
    </div>
  );
}
