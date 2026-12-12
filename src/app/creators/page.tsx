import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/Breadcrumb";
import { formatCount } from "@/lib/format";
import { getRepository } from "@/lib/repository";

export const metadata: Metadata = { title: "クリエイター" };

export default async function CreatorsPage() {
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
