import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/Breadcrumb";
import { getCurrentUser } from "@/lib/auth";
import { formatCount } from "@/lib/format";
import { getRepository } from "@/lib/repository";

export const metadata: Metadata = { title: "クリエイター" };

/** クリエイターの一覧。クリエイターと運営だけが見られる（個々のクリエイターのページは誰でも見られる） */
export default async function CreatorsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/creators");
  if (user.role !== "creator" && user.role !== "admin") {
    return (
      <>
        <PageHeader crumbs={[{ label: "ホーム", href: "/" }, { label: "クリエイター" }]} title="クリエイター" />
        <div className="container" style={{ marginTop: 24 }}>
          <section className="card form-card">
            <p className="notice notice-warn" style={{ marginBottom: 16 }}>
              クリエイターの一覧は、クリエイターだけが見られます。
            </p>
            {user.role === "member" && (
              <Link href="/creator-apply" className="btn btn-primary">
                クリエイター登録を申請する
              </Link>
            )}
          </section>
        </div>
      </>
    );
  }
  const creators = await getRepository().listCreators();
  return (
    <>
      <PageHeader
        crumbs={[{ label: "ホーム", href: "/" }, { label: "クリエイター" }]}
        title="クリエイター"
        lead="風刺作品を投稿しているクリエイターの一覧です。"
      />
      <div className="container creator-grid" style={{ marginTop: 24 }}>
        {creators.map((c) => (
          <Link key={c.id} href={`/creators/${c.id}`} className="card creator-card">
            <span className="avatar">{c.initial}</span>
            <div>
              <h3>{c.name}</h3>
              <p>{c.bio}</p>
              <span className="muted small">
                作品 {c.workCount} ・ フォロワー {formatCount(c.followers)} ・ 累計いいね {formatCount(c.totalLikes)}
              </span>
            </div>
          </Link>
        ))}
      </div>
    </>
  );
}
