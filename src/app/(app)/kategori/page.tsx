import { Suspense } from "react";

import { CategoryManager } from "@/components/category/category-manager";
import { PageHeader } from "@/components/layout/page-header";
import { getCurrentUser } from "@/lib/auth/session";
import { getCategories } from "@/lib/data/finance";

export const metadata = { title: "Kategori" };

export default function KategoriPage() {
  return (
    <div>
      <PageHeader
        title="Kategori"
        subtitle="Kelompokkan pengeluaran supaya kebocoran kelihatan."
        backHref="/dashboard"
      />
      <Suspense fallback={<CategorySkeleton />}>
        <CategoryContent />
      </Suspense>
    </div>
  );
}

async function CategoryContent() {
  const { supabase, user } = await getCurrentUser();
  if (!user) return null;

  const categories = await getCategories(supabase, user.id);

  return (
    <CategoryManager
      categories={categories.map((c) => ({
        id: c.id,
        name: c.name,
        icon: c.icon,
        type: c.type,
        archived: c.archived,
        bucket: c.bucket,
      }))}
    />
  );
}

function CategorySkeleton() {
  return (
    <div className="space-y-4" aria-hidden>
      <div className="h-6 w-40 animate-pulse rounded bg-surface-2" />
      <div className="h-14 animate-pulse rounded-xl bg-surface-2" />
      <div className="h-16 animate-pulse rounded-card bg-surface" />
      <div className="h-16 animate-pulse rounded-card bg-surface" />
    </div>
  );
}
