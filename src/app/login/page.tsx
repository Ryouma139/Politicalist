import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { loginAs } from "@/app/actions";
import { AccessTable } from "@/components/AccessTable";
import { SignInForm } from "@/components/AuthForms";
import { PageHeader } from "@/components/Breadcrumb";
import { demoLoginEnabled, getCurrentUser, safeNext } from "@/lib/auth";
import { getRepository } from "@/lib/repository";
import { isSupabaseAuthConfigured } from "@/lib/supabase/server";
import type { Role } from "@/lib/types";

export const metadata: Metadata = { title: "ログイン" };

const roleLabels: Record<Role, string> = { member: "一般ユーザー", creator: "クリエイター", admin: "運営" };

const errors: Record<string, string> = {
  "1": "アカウントが見つかりませんでした。",
  link: "メールのリンクが無効です。期限切れ（1時間）か使用済みの可能性があります。また、リンクはメールを送ったのと同じブラウザで開いてください。",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const sp = await searchParams;
  const next = safeNext(sp.next);
  if (await getCurrentUser()) redirect(next);

  const authReady = isSupabaseAuthConfigured();
  // DATA_SOURCE=mock では Supabase のユーザーがモックのデータにいないため、メールでのログインは使えない
  const dbReady = process.env.DATA_SOURCE === "postgres";
  const demo = demoLoginEnabled();
  const users = demo ? await getRepository().listDemoUsers() : [];

  return (
    <>
      <PageHeader
        crumbs={[{ label: "ホーム", href: "/" }, { label: "ログイン" }]}
        title="ログイン"
        lead="閲覧・検索はログインなしで利用できます。いいね・コメント・投票・フォロー・作品投稿にはログインが必要です。ログインは無料です。"
      />
      <div className="container detail-grid">
        <div>
          <section className="card detail-card form-card">
            <h2>メールアドレスでログイン</h2>
            {sp.error && errors[sp.error] && <p className="form-error">{errors[sp.error]}</p>}
            {!authReady ? (
              <p className="notice notice-warn">
                ログインの設定（NEXT_PUBLIC_SUPABASE_URL・NEXT_PUBLIC_SUPABASE_ANON_KEY）がないため、メールアドレスでのログインは使えません。
              </p>
            ) : !dbReady ? (
              <p className="notice notice-warn">
                データがモック（DATA_SOURCE=mock）のため、メールアドレスでのログインは使えません。下のデモアカウントを使ってください。
              </p>
            ) : (
              <>
                <SignInForm next={next} />
                <p className="small" style={{ marginTop: 18, paddingTop: 14, borderTop: "1px solid var(--border)" }}>
                  アカウントをお持ちでない方は{" "}
                  <Link href={`/signup${next !== "/" ? `?next=${encodeURIComponent(next)}` : ""}`} className="link-more">
                    新規登録（無料）
                  </Link>
                </p>
              </>
            )}
          </section>

          {demo && (
            <section className="card detail-card">
              <h2>デモアカウントでログイン（開発用）</h2>
              <p className="notice" style={{ marginBottom: 16 }}>
                開発中（npm run dev）だけ表示しています。パスワードなしで、役割の違うアカウントを切り替えて動作を確かめられます。本番では使えません。
              </p>
              {users.length === 0 ? (
                <p className="muted small">デモアカウントがありません（npm run db:seed-demo で作れます）。</p>
              ) : (
                <ul className="demo-users">
                  {users.map((u) => (
                    <li key={u.id}>
                      <form action={loginAs}>
                        <input type="hidden" name="userId" value={u.id} />
                        <input type="hidden" name="next" value={next} />
                        <button type="submit" className="demo-user">
                          <span className={`role-tag role-${u.role}`}>{roleLabels[u.role]}</span>
                          <strong>{u.name}</strong>
                          <span className="muted small">{u.demoNote}</span>
                        </button>
                      </form>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>
        <aside>
          <section className="card detail-card">
            <h2>アカウントでできること</h2>
            <AccessTable />
            <p className="muted small" style={{ marginTop: 10 }}>
              作品の投稿には、ログイン後に<Link href="/creator-apply">クリエイター登録</Link>の申請が必要です（運営が承認）。クリエイターのイラストの投稿は、月間の投稿数が多い場合に有料になります。
            </p>
          </section>
        </aside>
      </div>
    </>
  );
}
