import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AccessTable } from "@/components/AccessTable";
import { BillingPanel } from "@/components/BillingPanel";
import { PageHeader } from "@/components/Breadcrumb";
import { PermissionPanel } from "@/components/PermissionPanel";
import { getCurrentAccount } from "@/lib/auth";
import { evaluateBilling, monthKey } from "@/lib/billing";
import { formatDate, workTypeLabels } from "@/lib/format";
import { workStatusLabels } from "@/lib/moderation";
import { getRepository } from "@/lib/repository";
import type { Role } from "@/lib/types";

export const metadata: Metadata = { title: "マイページ" };

const roleLabels: Record<Role, string> = { member: "一般ユーザー", creator: "クリエイター", admin: "運営" };

export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<{ welcome?: string; password?: string }>;
}) {
  const sp = await searchParams;
  const { user, creator } = await getCurrentAccount();
  if (!user) redirect("/login?next=/account");

  const month = monthKey(new Date());
  const [counts, paid, myWorks] = creator
    ? await Promise.all([
        getRepository().countSubmissions(creator.id, month),
        getRepository().listPaidBillingRules(creator.id, month),
        getRepository().listCreatorWorks(creator.id),
      ])
    : [null, [], []];
  const waiting = myWorks.filter((w) => w.status !== "published");
  const application = user.role === "member" ? await getRepository().getLatestCreatorApplication(user.id) : null;

  return (
    <>
      <PageHeader
        crumbs={[{ label: "ホーム", href: "/" }, { label: "マイページ" }]}
        title="マイページ"
        lead={`${user.name}（${roleLabels[user.role]}）`}
      >
        {creator && (
          <Link href={`/creators/${creator.id}`} className="btn btn-outline">
            公開プロフィール
          </Link>
        )}
      </PageHeader>
      <div className="container detail-grid">
        <div>
          {sp.welcome === "1" && <p className="notice notice-success">登録が完了しました。ようこそ、{user.name}さん。</p>}
          {sp.password === "updated" && <p className="notice notice-success">パスワードを変更しました。</p>}
          {creator && counts ? (
            <>
              <PermissionPanel permission={creator.permission} />
              <BillingPanel month={month} statuses={evaluateBilling(counts, paid)} />
              <section className="card detail-card">
                <h2>自分の投稿</h2>
                <p className="muted small" style={{ marginBottom: 12 }}>
                  投稿した作品は、運営が承認すると作品DBに公開されます。差し戻し・非公開になった作品には理由が表示されます。
                </p>
                {myWorks.length === 0 ? (
                  <p className="muted small">まだ投稿はありません。</p>
                ) : (
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>作品</th>
                        <th>状態</th>
                        <th>日付</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...waiting, ...myWorks.filter((w) => w.status === "published")].slice(0, 20).map((w) => (
                        <tr key={w.id}>
                          <td>
                            <Link href={`/works/${w.id}`} className="issue-name">
                              {w.title}
                            </Link>
                            <span className="issue-sum">{workTypeLabels[w.type]}</span>
                            {w.moderationNote && <div className="mod-note">理由：{w.moderationNote}</div>}
                          </td>
                          <td>
                            <span className={`st-pill st-${w.status}`}>{workStatusLabels[w.status]}</span>
                          </td>
                          <td className="small">{formatDate(w.publishedAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </section>
            </>
          ) : user.role === "admin" ? (
            <section className="card detail-card">
              <h2>運営メニュー</h2>
              <ul className="plain-list">
                <li>
                  <Link href="/admin/works" className="link-more">
                    作品の承認・非公開・削除 →
                  </Link>
                </li>
                <li>
                  <Link href="/admin/comments" className="link-more">
                    コメントの非表示・削除 →
                  </Link>
                </li>
                <li>
                  <Link href="/admin/polls" className="link-more">
                    議論テーマを作る →
                  </Link>
                </li>
                <li>
                  <Link href="/admin/creators" className="link-more">
                    クリエイター登録の審査・作成権限の管理 →
                  </Link>
                </li>
              </ul>
            </section>
          ) : (
            <section className="card detail-card">
              <h2>作品を投稿するには</h2>
              {application?.status === "pending" ? (
                <p className="notice">
                  クリエイター登録を申請済みです（{formatDate(application.createdAt)}）。運営の審査が終わるまでお待ちください。
                </p>
              ) : (
                <>
                  {application?.status === "rejected" && (
                    <p className="notice notice-warn">
                      前回のクリエイター登録の申請は承認されませんでした。理由を確認して、もう一度申請できます。
                    </p>
                  )}
                  <p className="prose" style={{ marginBottom: 12 }}>
                    作品の投稿にはクリエイター登録が必要です。いいね・コメント・投票・フォローは今のアカウントで利用できます。
                  </p>
                </>
              )}
              <Link href="/creator-apply" className="btn btn-primary">
                {application?.status === "pending" ? "申請の内容を見る" : "クリエイター登録を申請する"}
              </Link>
            </section>
          )}
        </div>
        <aside>
          <section className="card detail-card">
            <h2>アカウント</h2>
            <p className="small" style={{ marginBottom: 16 }}>
              <Link href="/account/password" className="link-more">
                パスワードを変更する →
              </Link>
            </p>
            <h2>アカウントでできること</h2>
            <AccessTable />
          </section>
        </aside>
      </div>
    </>
  );
}
