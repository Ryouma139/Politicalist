"use client";

import Link from "next/link";
import { useActionState } from "react";
import { requestPasswordReset, signIn, signUp, updatePassword, type AuthFormState } from "@/app/auth-actions";
import { DISPLAY_NAME_MAX, PASSWORD_MIN } from "@/lib/auth-rules";

function Result({ state }: { state: AuthFormState }) {
  if (!state) return null;
  if (state.error) {
    return (
      <p className="form-error" role="alert">
        {state.error}
      </p>
    );
  }
  return (
    <p className="notice notice-success" role="status">
      {state.done}
    </p>
  );
}

export function SignInForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(signIn, null);
  return (
    <form action={action}>
      <input type="hidden" name="next" value={next} />
      <div className="form-field">
        <label htmlFor="email">メールアドレス</label>
        <input id="email" name="email" type="email" autoComplete="email" required />
      </div>
      <div className="form-field">
        <label htmlFor="password">パスワード</label>
        <input id="password" name="password" type="password" autoComplete="current-password" required />
      </div>
      <Result state={state} />
      <button type="submit" className="btn btn-primary" disabled={pending}>
        {pending ? "ログイン中…" : "ログイン"}
      </button>
      <p className="small" style={{ marginTop: 14 }}>
        <Link href="/forgot-password" className="link-more">
          パスワードを忘れた場合
        </Link>
      </p>
    </form>
  );
}

export function SignUpForm() {
  const [state, action, pending] = useActionState(signUp, null);
  if (state?.done) return <Result state={state} />;
  return (
    <form action={action}>
      <div className="form-field">
        <label htmlFor="displayName">表示名</label>
        <input id="displayName" name="displayName" maxLength={DISPLAY_NAME_MAX} required />
        <span className="form-hint">コメントなどに表示される名前です。あとから変えられます（準備中）。</span>
      </div>
      <div className="form-field">
        <label htmlFor="email">メールアドレス</label>
        <input id="email" name="email" type="email" autoComplete="email" required />
      </div>
      <div className="form-field">
        <label htmlFor="password">パスワード</label>
        <input id="password" name="password" type="password" autoComplete="new-password" minLength={PASSWORD_MIN} required />
        <span className="form-hint">{PASSWORD_MIN}文字以上</span>
      </div>
      <div className="form-field">
        <label htmlFor="passwordConfirm">パスワード（確認）</label>
        <input id="passwordConfirm" name="passwordConfirm" type="password" autoComplete="new-password" minLength={PASSWORD_MIN} required />
      </div>
      <label className="check-row" style={{ marginBottom: 16 }}>
        <input type="checkbox" name="agree" value="1" required /> <Link href="/privacy">プライバシーポリシー</Link>と
        <Link href="/guidelines">投稿ガイドライン</Link>に同意します
      </label>
      <Result state={state} />
      <button type="submit" className="btn btn-primary" disabled={pending}>
        {pending ? "登録中…" : "登録する"}
      </button>
    </form>
  );
}

export function ForgotPasswordForm() {
  const [state, action, pending] = useActionState(requestPasswordReset, null);
  if (state?.done) return <Result state={state} />;
  return (
    <form action={action}>
      <div className="form-field">
        <label htmlFor="email">登録したメールアドレス</label>
        <input id="email" name="email" type="email" autoComplete="email" required />
      </div>
      <Result state={state} />
      <button type="submit" className="btn btn-primary" disabled={pending}>
        {pending ? "送信中…" : "再設定のメールを送る"}
      </button>
    </form>
  );
}

export function NewPasswordForm() {
  const [state, action, pending] = useActionState(updatePassword, null);
  return (
    <form action={action}>
      <div className="form-field">
        <label htmlFor="password">新しいパスワード</label>
        <input id="password" name="password" type="password" autoComplete="new-password" minLength={PASSWORD_MIN} required />
        <span className="form-hint">{PASSWORD_MIN}文字以上</span>
      </div>
      <div className="form-field">
        <label htmlFor="passwordConfirm">新しいパスワード（確認）</label>
        <input id="passwordConfirm" name="passwordConfirm" type="password" autoComplete="new-password" minLength={PASSWORD_MIN} required />
      </div>
      <Result state={state} />
      <button type="submit" className="btn btn-primary" disabled={pending}>
        {pending ? "変更中…" : "パスワードを変更する"}
      </button>
    </form>
  );
}
