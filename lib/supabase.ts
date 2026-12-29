import { createClient, type PostgrestError } from "@supabase/supabase-js";
export const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
);

export async function readAll<T = unknown>(table: string, order: string, filter?: {
  column: string;
  value: string;
}): Promise<{ data: T[]; error: null } | { data: null; error: PostgrestError }> {
  const rows: T[] = [];
  for (let start = 0; ; start += 500) {
    const query = supabase.from(table).select("*").order(order).range(start, start + 499);
    if (filter) query.eq(filter.column, filter.value);
    const result = await query;
    if (result.error) return { data: null, error: result.error };
    rows.push(...result.data as T[]);
    if (result.data.length < 500) return { data: rows, error: null };
  }
}
