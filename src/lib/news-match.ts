// ニュースを社会問題に結び付けるルール（モック版用）。DB 版は ingest_news()（supabase/migrations/20261216000000_news.sql）が同じことをする。
//   見出しと概要に、社会問題のタグがいくつ含まれるかを数え、いちばん多い社会問題に結び付ける。
//   同じ数なら、最近更新された社会問題を選ぶ。1つも含まれなければ結び付けない（登録しない）。

export interface MatchTarget {
  id: string;
  tags: string[];
  updatedAt: string;
}

export function matchIssue(text: string, issues: MatchTarget[]): { issueId: string; keywords: string[] } | null {
  let best: { issueId: string; keywords: string[]; updatedAt: string } | null = null;
  for (const issue of issues) {
    const keywords = issue.tags.filter((t) => t && text.includes(t)).sort();
    if (keywords.length === 0) continue;
    if (
      !best ||
      keywords.length > best.keywords.length ||
      (keywords.length === best.keywords.length && issue.updatedAt > best.updatedAt)
    ) {
      best = { issueId: issue.id, keywords, updatedAt: issue.updatedAt };
    }
  }
  return best && { issueId: best.issueId, keywords: best.keywords };
}
