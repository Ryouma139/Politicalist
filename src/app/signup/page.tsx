import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SignUpForm } from "@/components/AuthForms";
import { PageHeader } from "@/components/Breadcrumb";
import { getCurrentUser } from "@/lib/auth";
import { isSupabaseAuthConfigured } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "新規登録" };

export default async function SignUpPage() {
  if (await getCurrentUser()) redirect("/account");
  const ready = isSupabaseAuthConfigured() && process.env.DATA_SOURCE === "postgres";

  return (
    <>
      <PageHeader
        crumbs={[{ label: "ホーム", href: "/" }, { label: "ログイン", href: "/login" }, { label: "新規登録" }]}
        title="新規登録"
        lead="登録は無料です。登録すると、いいね・コメント・投票・フォローができるようになります。"
      />
      <div className="container" style={{ marginTop: 24 }}>
        <section className="card detail-card form-card">
          {ready ? (
            <SignUpForm />
          ) : (
            <p className="notice notice-warn">
              新規登録には Supabase の設定と DATA_SOURCE=postgres が必要です（docs/auth.md）。
            </p>
          )}
          <p className="small" style={{ marginTop: 18 }}>
            すでにアカウントをお持ちの方は{" "}
            <Link href="/login" className="link-more">
              ログイン
            </Link>
          </p>
        </section>
      </div>
    </>
  );
}
