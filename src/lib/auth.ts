import "server-only";
import { cookies, headers } from "next/headers";
import { cache } from "react";
import { getRepository } from "@/lib/repository";
import { createSupabaseServerClient, isSupabaseAuthConfigured } from "@/lib/supabase/server";
import type { Creator, User } from "@/lib/types";

/**
 * ログインは Supabase Auth（メールアドレス＋パスワード）。ログイン状態は Supabase が Cookie で管理する。
 * Supabase Auth のユーザー ID と public.users の ID は同じなので、そのままリポジトリでユーザーを引く。
 *
 * デモログイン（アカウントを選ぶだけでログインできる）は、開発中だけ使える。
 * Cookie にユーザー ID をそのまま入れているだけで改ざんを防げないため、本番では無効にする。
 */
export const SESSION_COOKIE = "demo_session";

/** デモログインを使えるか。npm run dev のときだけ。本番で使う場合は ENABLE_DEMO_LOGIN=1（非推奨） */
export function demoLoginEnabled(): boolean {
  return process.env.NODE_ENV !== "production" || process.env.ENABLE_DEMO_LOGIN === "1";
}

/** Supabase Auth のログイン中のユーザー ID（未ログインなら null） */
async function supabaseUserId(): Promise<string | null> {
  if (!isSupabaseAuthConfigured()) return null;
  const store = await cookies();
  if (!store.getAll().some((c) => c.name.startsWith("sb-"))) return null;
  const supabase = await createSupabaseServerClient();
  // getClaims はトークンの署名を検証する（Cookie の中身をそのまま信用しない）
  const { data } = await supabase.auth.getClaims();
  return typeof data?.claims?.sub === "string" ? data.claims.sub : null;
}

/** ログイン中のユーザー。1回の表示の中では結果を使い回す（ヘッダーとページで何度も呼ばれるため） */
export const getCurrentUser = cache(async (): Promise<User | null> => {
  const id = await supabaseUserId();
  if (id) {
    const user = await getRepository().getUser(id);
    if (user) return user;
    // DATA_SOURCE=mock のときは、Supabase のユーザーがモックのデータにいないので未ログイン扱いになる
  }
  if (demoLoginEnabled()) {
    const demoId = (await cookies()).get(SESSION_COOKIE)?.value;
    if (demoId) return getRepository().getUser(demoId);
  }
  return null;
});

/** ログイン中のユーザーと、クリエイターならそのクリエイター情報 */
export const getCurrentAccount = cache(async (): Promise<{ user: User | null; creator: Creator | null }> => {
  const user = await getCurrentUser();
  const creator = user?.creatorId ? await getRepository().getCreator(user.creatorId) : null;
  return { user, creator };
});

/** ログイン後に戻る先。外部サイトへのリダイレクトを防ぐ */
export function safeNext(next: unknown): string {
  return typeof next === "string" && next.startsWith("/") && !next.startsWith("//") ? next : "/";
}

/**
 * 確認メール・パスワード再設定のリンクに使う、このサイトの URL。
 * NEXT_PUBLIC_SITE_URL があればそれを、なければリクエストのホスト名から作る。
 * どちらの場合も、Supabase の Authentication → URL Configuration に登録しておく必要がある。
 */
export async function siteOrigin(): Promise<string> {
  const fixed = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "");
  if (fixed) return fixed;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}
