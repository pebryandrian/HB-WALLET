import { Suspense } from "react";
import { redirect } from "next/navigation";

import { AssetsManager } from "@/components/assets/assets-manager";
import { PageHeader } from "@/components/layout/page-header";
import { AssetsSkeleton } from "@/components/layout/page-skeleton";
import { getCurrentUser } from "@/lib/auth/session";
import { getAssetsPageData } from "@/lib/data/assets";

export const metadata = { title: "Aset & kekayaan bersih" };

export default function AsetPage() {
  return (
    <div>
      <PageHeader
        title="Aset & kekayaan bersih"
        subtitle="Catat harta di luar dompet supaya total kekayaan terlihat utuh."
        backHref="/dashboard"
      />
      <Suspense fallback={<AssetsSkeleton />}>
        <AssetsContent />
      </Suspense>
    </div>
  );
}

async function AssetsContent() {
  const { supabase, user } = await getCurrentUser();
  if (!user) redirect("/masuk");

  const data = await getAssetsPageData(supabase, user.id);
  return <AssetsManager data={data} />;
}
