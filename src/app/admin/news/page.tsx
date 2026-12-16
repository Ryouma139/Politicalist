import type { Metadata } from "next";
import Link from "next/link";
import { adminAddNewsFeed, adminFetchNewsNow, adminReviewNews, adminSetNewsFeedActive } from "@/app/actions";
import { AdminNav, AdminNotice, requireAdmin, StatusTabs } from "@/components/admin/AdminParts";
import { PageHeader } from "@/components/Breadcrumb";
import { Pagination } from "@/components/Pagination";
import { formatDate } from "@/lib/format";
import { daysUntilPurge, NEWS_PURGE_AFTER_DAYS } from "@/lib/moderation";
import { getRepository } from "@/lib/repository";
import type { AdminNewsItem, NewsStatus } from "@/lib/types";

export const metadata: Metadata = { title: "ニュースの管理" };

const STATUSES: NewsStatus[] = ["pending", "approved", "rejected", "deleted"];
const statusLabels: Record<NewsStatus, string> = { pending: "確認待ち", approved: "表示中", rejected: "表示しない", deleted: "削除済み" };

type Props = { searchParams: Promise<{ status?: string; page?: string; msg?: string }> };

function hrefFor(p: { status: NewsStatus; page?: number }) {
  const sp = new URLSearchParams({ status: p.status });
  if (p.page && p.page > 1) sp.set("page", String(p.page));
  return `/admin/news?${sp}`;
}

function ReviewForm({
  news,
  issues,
  back,
}: {
  news: AdminNewsItem;
  issues: { id: string; title: string }[];
  back: string;
}) {
  // 削除済み：「表示しない」に戻すだけ（2週間たつと完全に消える）
  if (news.status === "deleted") {
    const days = news.deletedAt ? daysUntilPurge(news.deletedAt, new Date(), NEWS_PURGE_AFTER_DAYS) : NEWS_PURGE_AFTER_DAYS;
    return (
      <form action={adminReviewNews} className="mod-form">
        <input type="hidden" name="newsId" value={news.id} />
        <input type="hidden" name="back" value={back} />
        <span className="muted small">{days > 0 ? `あと${days}日で完全に消えます` : "次の自動削除で完全に消えます"}</span>
        <button type="submit" name="status" value="rejected" className="btn btn-sm btn-outline">
          元に戻す（表示しない）
        </button>
      </form>
    );
  }
  return (
    <form action={adminReviewNews} className="mod-form">
      <input type="hidden" name="newsId" value={news.id} />
      <input type="hidden" name="back" value={back} />
      <select name="issueId" defaultValue={news.issueId} aria-label="結び付ける社会問題" style={{ height: 32, maxWidth: 220 }}>
        {issues.map((i) => (
          <option key={i.id} value={i.id}>
            {i.title}
          </option>
        ))}
      </select>
      {news.status !== "approved" && (
        <button type="submit" name="status" value="approved" className="btn btn-sm btn-primary">
          表示する
        </button>
      )}
      {news.status === "approved" && (
        <button type="submit" name="status" value="approved" className="btn btn-sm btn-outline">
          社会問題を変更
        </button>
      )}
      {news.status !== "rejected" && (
        <button type="submit" name="status" value="rejected" className="btn btn-sm btn-outline">
          表示しない
        </button>
      )}
      {news.status !== "pending" && (
        <button type="submit" name="status" value="pending" className="btn btn-sm btn-ghost">
          確認待ちに戻す
        </button>
      )}
      {news.status === "rejected" && (
        <button type="submit" name="status" value="deleted" className="btn btn-sm btn-danger">
          削除
        </button>
      )}
    </form>
  );
}

export default async function AdminNewsPage({ searchParams }: Props) {
  await requireAdmin("/admin/news");
  const sp = await searchParams;
  const status: NewsStatus = STATUSES.includes(sp.status as NewsStatus) ? (sp.status as NewsStatus) : "pending";
  const page = Math.max(1, Number(sp.page) || 1);

  const repo = getRepository();
  const [counts, result, feeds, issues] = await Promise.all([
    repo.countNewsByStatus(),
    repo.listNewsForAdmin({ status, page }),
    repo.listNewsFeeds(),
    repo.listIssues({ sort: "newest" }),
  ]);
  const back = hrefFor({ status, page: result.page });
  const issueOptions = issues.map((i) => ({ id: i.id, title: i.title }));
  const lastFetched = feeds
    .map((f) => f.lastFetchedAt)
    .filter((d): d is string => !!d)
    .sort()
    .at(-1);

  return (
    <>
      <PageHeader
        crumbs={[{ label: "ホーム", href: "/" }, { label: "運営管理", href: "/admin" }, { label: "ニュース" }]}
        title="ニュースの管理"
        lead="毎朝取り込んだニュースを確認し、表示するかを決めます。表示すると、結び付けた社会問題の作品ページに「関連ニュース」として出ます。"
      >
        <form action={adminFetchNewsNow}>
          <input type="hidden" name="back" value={back} />
          <button type="submit" className="btn btn-outline">
            今すぐ取得
          </button>
        </form>
      </PageHeader>
      <AdminNav current="news" />
      <div className="container" style={{ marginTop: 24 }}>
        <AdminNotice msg={sp.msg} />
        <p className="muted small" style={{ marginBottom: 12 }}>
          最後の取得：{lastFetched ? formatDate(lastFetched) : "まだ取得していません"}
          。見出しに社会問題のタグが含まれるニュースだけを、確認待ちとして登録します。
        </p>
        <StatusTabs
          statuses={STATUSES}
          labels={statusLabels}
          counts={counts}
          current={status}
          hrefFor={(s) => hrefFor({ status: s })}
        />

        <section className="card issue-table-card">
          {result.items.length === 0 ? (
            <p className="muted" style={{ padding: 24 }}>
              {statusLabels[status]}のニュースはありません。
            </p>
          ) : (
            <table className="data-table admin-table">
              <thead>
                <tr>
                  <th>ニュース</th>
                  <th>日時</th>
                  <th>結び付けた社会問題</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {result.items.map((n) => (
                  <tr key={n.id}>
                    <td>
                      {n.url ? (
                        <a href={n.url} target="_blank" rel="noopener noreferrer" className="issue-name">
                          {n.title} ↗
                        </a>
                      ) : (
                        <span className="issue-name">{n.title}</span>
                      )}
                      <span className="issue-sum">
                        {n.publisher ?? "発行元不明"}
                        {n.feedName && ` ・ 取得元：${n.feedName}`}
                      </span>
                    </td>
                    <td className="small">{formatDate(n.publishedAt)}</td>
                    <td className="small">
                      <Link href={`/works?issue=${n.issueId}`}>{n.issueTitle}</Link>
                      <div className="muted">関連作品 {n.relatedWorkIds.length}件</div>
                      {n.matchedKeywords.length > 0 && (
                        <div className="muted">一致したタグ：{n.matchedKeywords.join("・")}</div>
                      )}
                    </td>
                    <td>
                      <ReviewForm news={n} issues={issueOptions} back={back} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
        <Pagination page={result.page} totalPages={result.totalPages} hrefFor={(p) => hrefFor({ status, page: p })} />

        <section className="card detail-card" style={{ marginTop: 32 }}>
          <h2>取得元（RSS）</h2>
          <p className="muted small" style={{ marginBottom: 12 }}>
            毎朝の取得は、有効な取得元だけを読みます。記事の本文は保存せず、見出し・リンク・発行元・日時だけを保存します。
            取得元の利用規約（商用利用の可否など）を確認してから追加してください。
          </p>
          <table className="data-table">
            <thead>
              <tr>
                <th>名前</th>
                <th>最後の取得</th>
                <th>状態</th>
              </tr>
            </thead>
            <tbody>
              {feeds.map((f) => (
                <tr key={f.id}>
                  <td>
                    <strong>{f.name}</strong>
                    <span className="issue-sum">
                      発行元：{f.publisher} ・{" "}
                      <a href={f.url} target="_blank" rel="noopener noreferrer">
                        {f.url}
                      </a>
                    </span>
                  </td>
                  <td className="small">
                    {f.lastFetchedAt ? formatDate(f.lastFetchedAt) : "—"}
                    {f.lastResult && (
                      <div className="muted">
                        登録 {f.lastResult.inserted}・登録済み {f.lastResult.duplicates}・該当なし {f.lastResult.unmatched}
                      </div>
                    )}
                  </td>
                  <td>
                    <form action={adminSetNewsFeedActive} className="mod-form">
                      <input type="hidden" name="feedId" value={f.id} />
                      <input type="hidden" name="active" value={f.active ? "0" : "1"} />
                      <input type="hidden" name="back" value={back} />
                      <span className={`st-pill ${f.active ? "st-published" : "st-deleted"}`}>{f.active ? "有効" : "停止中"}</span>
                      <button type="submit" className="btn btn-sm btn-ghost">
                        {f.active ? "停止する" : "有効にする"}
                      </button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <form action={adminAddNewsFeed} className="mod-form" style={{ marginTop: 16 }}>
            <input type="hidden" name="back" value={back} />
            <input type="text" name="name" required maxLength={50} placeholder="名前（例：NHK 暮らし）" aria-label="取得元の名前" />
            <input type="text" name="publisher" required maxLength={50} placeholder="発行元（例：NHK）" aria-label="発行元" />
            <input type="text" name="url" required placeholder="RSS の URL" aria-label="RSS の URL" style={{ minWidth: 320 }} />
            <button type="submit" className="btn btn-sm btn-outline">
              取得元を追加
            </button>
          </form>
        </section>
      </div>
    </>
  );
}
