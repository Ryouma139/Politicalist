"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { safeNext, SESSION_COOKIE, siteOrigin } from "@/lib/auth";
import { DISPLAY_NAME_MAX, PASSWORD_MIN } from "@/lib/auth-rules";
import { createSupabaseServerClient, isSupabaseAuthConfigured } from "@/lib/supabase/server";

// Supabase Auth（メールアドレス＋パスワード）のログイン・新規登録・パスワード再設定。
// 画面は useActionState で結果を受け取る（入力した値を消さずにエラーを出すため）。

export type AuthFormState = { error?: string; done?: string } | null;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Supabase Auth のエラーを画面向けの文に直す */
function authErrorMessage(e: { code?: string; message?: string; status?: number }): string {
  switch (e.code) {
    case "invalid_credentials":
      return "メールアドレスまたはパスワードが違います。";
    case "email_not_confirmed":
      return "メールアドレスの確認がまだです。登録時に届いたメールのリンクを開いてください。";
    case "weak_password":
      return `パスワードが弱すぎます。${PASSWORD_MIN}文字以上で、推測されにくいものにしてください。`;
    case "same_password":
      return "今と同じパスワードです。別のパスワードを入力してください。";
    case "email_address_invalid":
      return "このメールアドレスは使えません。";
    case "signup_disabled":
      return "現在、新規登録を受け付けていません。";
    case "over_email_send_rate_limit":
    case "over_request_rate_limit":
      return "短い時間に操作が続いたため、受け付けを一時的に止めています。しばらく待ってからお試しください。";
  }
  if (e.status === 429) return "短い時間に操作が続いたため、受け付けを一時的に止めています。しばらく待ってからお試しください。";
  return "処理できませんでした。時間をおいてもう一度お試しください。";
}

const notConfigured: AuthFormState = {
  error: "ログインの設定（NEXT_PUBLIC_SUPABASE_URL・NEXT_PUBLIC_SUPABASE_ANON_KEY）がありません。",
};

async function clearDemoSession() {
  (await cookies()).delete(SESSION_COOKIE);
}

export async function signIn(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  if (!isSupabaseAuthConfigured()) return notConfigured;
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  if (!email || !password) return { error: "メールアドレスとパスワードを入力してください。" };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { error: authErrorMessage(error) };
  await clearDemoSession();
  revalidatePath("/", "layout");
  redirect(safeNext(formData.get("next")));
}

export async function signUp(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  if (!isSupabaseAuthConfigured()) return notConfigured;
  const displayName = String(formData.get("displayName") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("passwordConfirm") ?? "");
  if (!displayName || displayName.length > DISPLAY_NAME_MAX) return { error: `表示名は1〜${DISPLAY_NAME_MAX}文字で入力してください。` };
  if (!EMAIL_RE.test(email)) return { error: "メールアドレスの形式が正しくありません。" };
  if (password.length < PASSWORD_MIN) return { error: `パスワードは${PASSWORD_MIN}文字以上にしてください。` };
  if (password !== confirm) return { error: "確認用のパスワードが一致しません。" };
  if (formData.get("agree") !== "1") return { error: "プライバシーポリシーと投稿ガイドラインへの同意が必要です。" };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      // サインアップ時のトリガー（handle_new_auth_user）が、これを public.users の表示名にする
      data: { display_name: displayName },
      emailRedirectTo: `${await siteOrigin()}/auth/callback?next=${encodeURIComponent("/account?welcome=1")}`,
    },
  });
  if (error) return { error: authErrorMessage(error) };

  // メールの確認を Supabase 側で無効にしている場合は、そのままログインした状態になる
  if (data.session) {
    await clearDemoSession();
    revalidatePath("/", "layout");
    redirect("/account?welcome=1");
  }
  // 登録済みのメールアドレスでも同じ文を返す（登録の有無を外から調べられないようにするため。Supabase も同じ扱い）
  return {
    done: `${email} に確認メールを送りました。メールのリンクを開くと登録が完了し、ログインした状態になります。メールが届かない場合は、迷惑メールのフォルダも確認してください。`,
  };
}

export async function requestPasswordReset(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  if (!isSupabaseAuthConfigured()) return notConfigured;
  const email = String(formData.get("email") ?? "").trim();
  if (!EMAIL_RE.test(email)) return { error: "メールアドレスの形式が正しくありません。" };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${await siteOrigin()}/auth/callback?next=/account/password`,
  });
  if (error && (error.status === 429 || error.code?.startsWith("over_"))) return { error: authErrorMessage(error) };
  // 登録の有無にかかわらず同じ文を返す
  return {
    done: `${email} が登録されていれば、パスワードを再設定するためのメールを送りました。このブラウザでメールのリンクを開いてください。`,
  };
}

export async function updatePassword(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  if (!isSupabaseAuthConfigured()) return notConfigured;
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("passwordConfirm") ?? "");
  if (password.length < PASSWORD_MIN) return { error: `パスワードは${PASSWORD_MIN}文字以上にしてください。` };
  if (password !== confirm) return { error: "確認用のパスワードが一致しません。" };

  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) {
    return { error: "ログインの有効期限が切れました。もう一度ログインするか、パスワードの再設定をやり直してください。" };
  }
  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { error: authErrorMessage(error) };
  redirect("/account?password=updated");
}

export async function signOut() {
  if (isSupabaseAuthConfigured()) {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut();
  }
  await clearDemoSession();
  revalidatePath("/", "layout");
  redirect("/");
}
