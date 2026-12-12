"use client";

import { useEffect, useState, useTransition } from "react";
import { votePoll } from "@/app/actions";
import { MAJORITY_THRESHOLD } from "@/lib/citizen-interest";
import type { Poll } from "@/lib/types";
import { LoginLink } from "./LoginPrompt";

function remaining(endsAt: string): string {
  const ms = new Date(endsAt).getTime() - Date.now();
  if (ms <= 0) return "終了";
  const h = Math.floor(ms / 3_600_000);
  return h >= 1 ? `残り ${h}時間` : `残り ${Math.ceil(ms / 60_000)}分`;
}

/** 結果は誰でも見られる。投票はログインユーザーのみ・1人1票（サーバー側で検証） */
export function PollWidget({
  initial,
  myVote: initialVote,
  loggedIn,
  large = false,
}: {
  initial: Poll;
  myVote: string | null;
  loggedIn: boolean;
  large?: boolean;
}) {
  const [poll, setPoll] = useState(initial);
  const [choosing, setChoosing] = useState(false);
  const [voted, setVoted] = useState(initialVote);
  const [error, setError] = useState<string | null>(null);
  const [left, setLeft] = useState("");
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    setLeft(remaining(poll.endsAt));
    const t = setInterval(() => setLeft(remaining(poll.endsAt)), 60_000);
    return () => clearInterval(t);
  }, [poll.endsAt]);

  const total = poll.options.reduce((a, o) => a + o.votes, 0);

  const submit = (optionId: string) =>
    startTransition(async () => {
      const res = await votePoll(poll.id, optionId);
      if (res.ok) {
        setPoll(res.poll);
        setVoted(res.myVote);
        setError(null);
      } else setError(res.message);
      setChoosing(false);
    });

  return (
    <section className={`card side-card poll${large ? " poll-large" : ""}`}>
      <div className="side-card-head">
        <h2>{poll.title}</h2>
        <span className="muted small">{left}</span>
      </div>
      <p className="poll-question">{poll.question}</p>

      <ul className="poll-options">
        {poll.options.map((o) => {
          const pct = total ? Math.round((o.votes / total) * 100) : 0;
          return (
            <li key={o.id}>
              {choosing ? (
                <button type="button" className="poll-choice" disabled={pending} onClick={() => submit(o.id)}>
                  {o.label}
                </button>
              ) : (
                <>
                  <div className="poll-row">
                    <span>
                      {o.label}
                      {voted === o.id && <span className="poll-mine">あなたの投票</span>}
                    </span>
                    <strong>{pct}%</strong>
                  </div>
                  <div className="bar">
                    <div className="bar-fill" style={{ width: `${pct}%` }} />
                  </div>
                </>
              )}
            </li>
          );
        })}
      </ul>

      <p className="muted small">投票 {total.toLocaleString("ja-JP")} ・ 投票はログインユーザーのみ</p>
      {large && (
        <p className="muted small">
          締め切り後、「その他」を除く選択肢が全投票数の{MAJORITY_THRESHOLD}%を超えた場合は、関連する社会問題のページに「市民の関心」として表示されます。
        </p>
      )}
      {error && <p className="form-error">{error}</p>}
      {left === "終了" ? (
        <button type="button" className="btn btn-dark btn-block" disabled>
          投票は締め切られました
        </button>
      ) : !loggedIn ? (
        <LoginLink className="btn btn-dark btn-block">ログインして投票する</LoginLink>
      ) : voted ? (
        <button type="button" className="btn btn-dark btn-block" disabled>
          投票済み
        </button>
      ) : choosing ? (
        <button type="button" className="btn btn-outline btn-block" onClick={() => setChoosing(false)}>
          キャンセル
        </button>
      ) : (
        <button type="button" className="btn btn-dark btn-block" onClick={() => setChoosing(true)}>
          投票して議論に参加
        </button>
      )}
    </section>
  );
}
