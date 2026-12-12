import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { loginAs } from "@/app/actions";
import { AccessTable } from "@/components/AccessTable";
import { PageHeader } from "@/components/Breadcrumb";
import { getCurrentUser, safeNext } from "@/lib/auth";
import { getRepository } from "@/lib/repository";
import type { Role } from "@/lib/types";

export const metadata: Metadata = { title: "ログイン" };

const roleLabels: Record<Role, string> = { member: "一般ユーザー", creator: "クリエイター", admin: "運営" };

// TODO: 認証方式（Auth.js / Clerk / Supabase Auth など）決定後、デモアカウント選択を本物のログインに置き換える
export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const sp = await searchParams;
  const next = safeNext(sp.next);
  if (await getCurrentUser()) redirect(next);
  const users = await getRepository().listDemoUsers();

  return (
    <>
      <PageHeader
        crumbs={[{ label: "ホーム", href: "/" }, { label: "ログイン" }]}
        title="ログイン"
        lead="閲覧・検索はログインなしで利用できます。いいね・コメント・投票・フォロー・作品投稿にはログインが必要です。ログインは無料です。"
      />
      <div className="container detail-grid">
        <section className="card detail-card">
          <h2>デモアカウントでログイン</h2>
          <p className="notice" style={{ marginBottom: 16 }}>
            認証機能は準備中のため、テスト用アカウントを選んでログインします（パスワード不要）。
          </p>
          {sp.error && <p className="form-error">アカウントが見つかりませんでした。</p>}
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
        </section>
        <aside>
          <section className="card detail-card">
            <h2>アカウントでできること</h2>
            <AccessTable />
            <p className="muted small" style={{ marginTop: 10 }}>
              クリエイターの作品投稿は、漫画・イラストの月間投稿数が多い場合に有料になります。詳しくはマイページで確認できます。
            </p>
          </section>
        </aside>
      </div>
    </>
  );
}
