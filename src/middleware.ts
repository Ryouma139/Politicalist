import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/**
 * ページを開くたびに Supabase Auth のログイン状態（Cookie のトークン）を確かめ、期限が近ければ更新する。
 * Server Components は Cookie を書けないため、ここで更新した Cookie をブラウザとページの両方に渡す。
 */
export async function middleware(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  // 設定がない、または Supabase のログイン Cookie がないなら何もしない（未ログインの閲覧を速くするため）
  if (!url || !key || !request.cookies.getAll().some((c) => c.name.startsWith("sb-"))) {
    return NextResponse.next({ request });
  }

  let response = NextResponse.next({ request });
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
        for (const [k, v] of Object.entries(headers ?? {})) response.headers.set(k, v);
      },
    },
  });
  // トークンを検証し、必要なら更新する（この呼び出しと setAll の間に処理を挟まない）
  await supabase.auth.getClaims();
  return response;
}

export const config = {
  // 画像・CSS・JS などの静的ファイルでは動かさない
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
