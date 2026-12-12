import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

/** Supabase Auth を使える設定があるか（NEXT_PUBLIC_SUPABASE_URL と公開キー） */
export function isSupabaseAuthConfigured(): boolean {
  return !!(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}

/**
 * サーバー（Server Components・Server Actions・Route Handlers）で使う Supabase クライアント。
 * ログイン状態は Cookie に入る。公開キー（anon / publishable）で動き、DB のデータは読めない（RLS ですべて拒否）。
 * DB の読み書きは今までどおり DATABASE_URL 経由のリポジトリで行い、ここでは認証だけを扱う。
 */
export async function createSupabaseServerClient() {
  const cookieStore = await cookies();
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) cookieStore.set(name, value, options);
        } catch {
          // Server Components からは Cookie を書けない。トークンの更新は middleware.ts が行うので無視してよい
        }
      },
    },
  });
}
