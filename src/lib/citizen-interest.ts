// 議論テーマの結果を社会問題に結び付ける「市民の関心」のルール。
//
// - 判定するのは締め切ったテーマだけ（投票中は結果が動くため）
// - 「その他」は判定の対象外
// - 割合の分母は全投票数（その他を含む）。画面の得票率と同じ数字で判定する
//   （その他を分母から除くと、全体のごく一部しか選んでいない選択肢が「過半数」になりうるため）
// - 全投票数の 50% を「超えた」選択肢だけが該当（ちょうど 50% は該当しない）

import type { CitizenInterest, Poll, PollOption } from "./types";

export const MAJORITY_THRESHOLD = 50; // %

export function isPollClosed(poll: Poll, now = Date.now()): boolean {
  return now >= new Date(poll.endsAt).getTime();
}

export function isPollOpen(poll: Poll, now = Date.now()): boolean {
  return now >= new Date(poll.startsAt).getTime() && !isPollClosed(poll, now);
}

export function totalVotes(poll: Poll): number {
  return poll.options.reduce((sum, o) => sum + o.votes, 0);
}

export function percentOf(votes: number, total: number): number {
  return total === 0 ? 0 : Math.round((votes / total) * 1000) / 10;
}

export type PollOutcome =
  | { kind: "open" }
  | { kind: "majority"; option: PollOption; percent: number; total: number }
  | { kind: "no_majority"; top: PollOption | null; percent: number; total: number };

/** テーマの判定結果 */
export function pollOutcome(poll: Poll, now = Date.now()): PollOutcome {
  if (!isPollClosed(poll, now)) return { kind: "open" };
  const total = totalVotes(poll);
  const candidates = poll.options.filter((o) => !o.isOther);
  const top = [...candidates].sort((a, b) => b.votes - a.votes)[0] ?? null;
  // 50% を超えたか（丸め誤差を避けるため票数で比較）
  if (top && total > 0 && top.votes * 100 > total * MAJORITY_THRESHOLD) {
    return { kind: "majority", option: top, percent: percentOf(top.votes, total), total };
  }
  return { kind: "no_majority", top, percent: top ? percentOf(top.votes, total) : 0, total };
}

/** 締め切ったテーマから、社会問題ごとの「市民の関心」を作る */
export function citizenInterests(polls: Poll[], now = Date.now()): CitizenInterest[] {
  return polls.flatMap((poll) => {
    const outcome = pollOutcome(poll, now);
    if (outcome.kind !== "majority") return [];
    return outcome.option.issueIds.map((issueId) => ({
      pollId: poll.id,
      question: poll.question,
      endsAt: poll.endsAt,
      optionLabel: outcome.option.label,
      votes: outcome.option.votes,
      totalVotes: outcome.total,
      percent: outcome.percent,
      issueId,
    }));
  });
}
