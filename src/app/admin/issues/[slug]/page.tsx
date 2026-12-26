import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AdminNav, requireAdmin } from "@/components/admin/AdminParts";
import { IssueForm } from "@/components/admin/IssueForm";
import { PageHeader } from "@/components/Breadcrumb";
import { toIssueFormValues } from "@/lib/issue-edit";
import { getRepository } from "@/lib/repository";

export const metadata: Metadata = { title: "社会問題の編集" };

type Props = { params: Promise<{ slug: string }> };

export default async function AdminIssueEditPage({ params }: Props) {
  const { slug } = await params;
  await requireAdmin(`/admin/issues/${slug}`);
  const repo = getRepository();
  const [issue, issues] = await Promise.all([repo.getIssueBySlug(slug), repo.listIssues({ sort: "attention" })]);
  if (!issue) notFound();

  return (
    <>
      <PageHeader
        crumbs={[
          { label: "ホーム", href: "/" },
          { label: "運営管理", href: "/admin" },
          { label: "社会問題", href: "/admin/issues" },
          { label: issue.title },
        ]}
        title={`「${issue.title}」を編集`}
        lead="保存すると、すぐに公開ページに反映されます。"
      >
        <Link href={`/issues/${issue.slug}`} className="btn btn-outline">
          公開ページを見る
        </Link>
      </PageHeader>
      <AdminNav current="issues" />
      <div className="container" style={{ marginTop: 24 }}>
        <IssueForm
          key={issue.updatedAt}
          issueId={issue.id}
          aiReady={!!process.env.ANTHROPIC_API_KEY}
          updatedAt={issue.updatedAt}
          initial={toIssueFormValues(issue)}
          otherIssues={issues.filter((i) => i.id !== issue.id).map((i) => ({ id: i.id, title: i.title }))}
        />
      </div>
    </>
  );
}
