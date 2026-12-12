import "server-only";
import { cookies } from "next/headers";
import { getRepository } from "@/lib/repository";
import type { Creator, User } from "@/lib/types";

/**
 * デモ用のセッション。Cookie にユーザーIDをそのまま入れているだけで、改ざんを防げない。
 * 本番では認証サービス（Auth.js / Clerk / Supabase Auth など）のセッションに置き換え、
 * getCurrentUser() の中身だけを差し替える。
 */
export const SESSION_COOKIE = "demo_session";

export async function getCurrentUser(): Promise<User | null> {
  const id = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!id) return null;
  return getRepository().getUser(id);
}

/** ログイン中のユーザーと、クリエイターならそのクリエイター情報 */
export async function getCurrentAccount(): Promise<{ user: User | null; creator: Creator | null }> {
  const user = await getCurrentUser();
  const creator = user?.creatorId ? await getRepository().getCreator(user.creatorId) : null;
  return { user, creator };
}

/** ログイン後に戻る先。外部サイトへのリダイレクトを防ぐ */
export function safeNext(next: unknown): string {
  return typeof next === "string" && next.startsWith("/") && !next.startsWith("//") ? next : "/";
}
