// 社会問題の「議論 ○件」の数え方（2026-12 決定）。モック版と DB 版のリポジトリの両方がこれを使う。
//
//   議論の件数 = 関連する公開中の作品のコメント数の合計 ＋ その社会問題に結び付いた選択肢への投票数
//
// - コメント：表示中のコメントだけ（非表示・削除したもの、公開されていない作品のものは数えない）
// - 投票：議論テーマの選択肢のうち、その社会問題に結び付いたもの（「市民の関心」と同じ結び付き）への票。
//   受付中のテーマの票も数える。「その他」など、どの社会問題にも結び付いていない選択肢の票は数えない。
//   1つの選択肢が複数の社会問題に結び付いている場合は、それぞれの社会問題に数える。

import type { Poll } from "./types";

/** 社会問題ごとの、結び付いた選択肢への投票数 */
export function votesByIssue(polls: Poll[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const poll of polls) {
    for (const option of poll.options) {
      for (const issueId of option.issueIds) map.set(issueId, (map.get(issueId) ?? 0) + option.votes);
    }
  }
  return map;
}

export function discussionCount(commentCount: number, votes: number): number {
  return commentCount + votes;
}
