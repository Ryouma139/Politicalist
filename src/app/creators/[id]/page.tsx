import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/Breadcrumb";
import { FollowButton } from "@/components/FollowButton";
import { WorkCard } from "@/components/WorkCard";
import { formatCount } from "@/lib/format";
import { getCurrentUser } from "@/lib/auth";
import { getRepository } from "@/lib/repository";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const c = await getRepository().getCreator((await params).id);
  return { title: c ? c.name : "クリエイターが見つかりません" };
}

export default async function CreatorPage({ params }: Props) {
  const { id } = await params;
  const repo = getRepository();
  const creator = await repo.getCreator(id);
  if (!creator) notFound();
  const [works, user] = await Promise.all([
    repo.searchWorks({ creatorId: id, sort: "newest", perPage: 24 }),
    getCurrentUser(),
  ]);
  const following = user ? (await repo.listFollowing(user.id)).includes(creator.id) : false;

  return (
    <>
      <PageHeader
        crumbs={[
          { label: "ホーム", href: "/" },
          // 一覧はクリエイターと運営だけが見られるので、それ以外の人にはリンクにしない
          { label: "クリエイター", href: user?.role === "creator" || user?.role === "admin" ? "/creators" : undefined },
          { label: creator.name },
        ]}
        title={creator.name}
        lead={creator.bio}
      >
        <FollowButton creatorId={creator.id} initialFollowing={following} loggedIn={!!user} />
        <Link href={`/corrections?creator=${creator.id}`} className="btn btn-ghost btn-sm">
          訂正・削除を依頼
        </Link>
      </PageHeader>
      <div className="container" style={{ marginTop: 24 }}>
        <dl className="stat-row">
          <div>
            <dt>作品</dt>
            <dd>{creator.workCount}</dd>
          </div>
          <div>
            <dt>フォロワー</dt>
            <dd>{formatCount(creator.followers)}</dd>
          </div>
          <div>
            <dt>累計いいね</dt>
            <dd>{formatCount(creator.totalLikes)}</dd>
          </div>
        </dl>
        <div className="works-grid">
          {works.items.map((w) => (
            <WorkCard key={w.id} work={w} />
          ))}
        </div>
      </div>
    </>
  );
}
