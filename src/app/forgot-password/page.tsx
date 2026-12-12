import type { Metadata } from "next";
import Link from "next/link";
import { ForgotPasswordForm } from "@/components/AuthForms";
import { PageHeader } from "@/components/Breadcrumb";

export const metadata: Metadata = { title: "パスワードの再設定" };

export default function ForgotPasswordPage() {
  return (
    <>
      <PageHeader
        crumbs={[{ label: "ホーム", href: "/" }, { label: "ログイン", href: "/login" }, { label: "パスワードの再設定" }]}
        title="パスワードの再設定"
        lead="登録したメールアドレスに、パスワードを再設定するためのリンクを送ります。リンクの有効期限は1時間です。"
      />
      <div className="container" style={{ marginTop: 24 }}>
        <section className="card detail-card form-card">
          <ForgotPasswordForm />
          <p className="small" style={{ marginTop: 18 }}>
            <Link href="/login" className="link-more">
              ログインに戻る
            </Link>
          </p>
        </section>
      </div>
    </>
  );
}
