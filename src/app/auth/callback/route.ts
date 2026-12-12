import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { safeNext } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * 確認メール・パスワード再設定メールのリンクの戻り先。
 * - ?code=…: Supabase の標準のメール（{{ .ConfirmationURL }}）。メールを送ったのと同じブラウザで開く必要がある
 * - ?token_hash=…&type=…: メールの文面を token_hash 形式に変えた場合（別のブラウザで開いても使える）
 * ログインした状態にしてから next に移る。
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const next = safeNext(searchParams.get("next"));
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;

  const supabase = await createSupabaseServerClient();
  let ok = false;
  if (code) {
    ok = !(await supabase.auth.exchangeCodeForSession(code)).error;
  } else if (tokenHash && type) {
    ok = !(await supabase.auth.verifyOtp({ type, token_hash: tokenHash })).error;
  }
  if (!ok) {
    // 期限切れ（標準で1時間）、使用済み、別のブラウザで開いた、など
    return NextResponse.redirect(new URL("/login?error=link", origin));
  }
  return NextResponse.redirect(new URL(next, origin));
}
