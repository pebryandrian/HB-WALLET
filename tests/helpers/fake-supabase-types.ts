/** Loosely-typed Supabase client surface returned by the fake for action tests. */
export type SupabaseClientOfAction = {
  from: (table: string) => unknown;
};
