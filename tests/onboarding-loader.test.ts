import { describe, expect, it } from "vitest";

import { createFakeSupabase, type Row } from "./helpers/fake-supabase";
import { getOnboardingTemplateCategories } from "@/lib/data/onboarding";

type Supabase = Parameters<typeof getOnboardingTemplateCategories>[0];
const USER_ID = "11111111-1111-4111-8111-111111111111";

function tables(): Record<string, Row[]> {
  return {
    categories: [
      { id: "a", user_id: USER_ID, name: "Makan", type: "expense", archived: false, bucket: "need", sort_order: 1 },
      { id: "b", user_id: USER_ID, name: "Arsip", type: "expense", archived: true, bucket: "want", sort_order: 2 },
      { id: "c", user_id: USER_ID, name: "Gaji", type: "income", archived: false, bucket: null, sort_order: 3 },
      { id: "d", user_id: USER_ID, name: "Hiburan", type: "expense", archived: false, bucket: null, sort_order: 4 },
    ],
  };
}

describe("getOnboardingTemplateCategories", () => {
  it("returns active expense categories with normalized buckets", async () => {
    const fake = createFakeSupabase(tables());
    const res = await getOnboardingTemplateCategories(fake.supabase as unknown as Supabase, USER_ID);
    expect(res.bucketsAvailable).toBe(true);
    expect(res.categories).toEqual([
      { id: "a", name: "Makan", bucket: "need", archived: false, type: "expense" },
      { id: "d", name: "Hiburan", bucket: null, archived: false, type: "expense" },
    ]);
  });

  it("falls back to null buckets when migration 0014 is not applied yet", async () => {
    const fake = createFakeSupabase(tables(), { missingBucketColumn: true });
    const res = await getOnboardingTemplateCategories(fake.supabase as unknown as Supabase, USER_ID);
    expect(res.bucketsAvailable).toBe(false);
    expect(res.categories.map((c) => c.bucket)).toEqual([null, null]);
  });
});
