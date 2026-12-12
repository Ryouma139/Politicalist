import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { NewPasswordForm } from "@/components/AuthForms";
import { PageHeader } from "@/components/Breadcrumb";
import { getCurrentUser } from "@/lib/auth";

export const metadata: Metadata = { title: "パスワードの変更" };

export default async function ChangePasswordPage() {
  if (!(await getCurrentUser())) redirect("/login?next=/account/password");
  return (
    <>
      <PageHeader
        crumbs={[{ label: "ホーム", href: "/" }, { label: "マイページ", href: "/account" }, { label: "パスワードの変更" }]}
        title="パスワードの変更"
        lead="新しいパスワードを入力してください。デモアカウントにはパスワードがないため、変更できません。"
      />
      <div className="container" style={{ marginTop: 24 }}>
        <section className="card detail-card form-card">
          <NewPasswordForm />
        </section>
      </div>
    </>
  );
}
