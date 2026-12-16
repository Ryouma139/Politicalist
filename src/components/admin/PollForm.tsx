"use client";

import { useActionState, useState, startTransition } from "react";
import {
  adminAddPollCandidate,
  adminCreatePoll,
  type PollFormState,
} from "@/app/actions";
import {
  POLL_LABEL_MAX,
  POLL_MAX_DAYS,
  POLL_OPTIONS_MAX,
  POLL_QUESTION_MAX,
  type PollFormValues,
} from "@/lib/polls";

/**
 * 議論テーマ・テーマの候補を作るフォーム（運営画面）。エラーのときに入力が消えないよう、値はここで持つ。
 * mode = "candidate" は候補（日付なし。毎晩、翌日のテーマがなければ上から順にテーマになる）
 */
export function PollForm({
  issues,
  defaultDate,
  mode = "poll",
}: {
  issues: { id: string; title: string }[];
  defaultDate: string;
  mode?: "poll" | "candidate";
}) {
  const isCandidate = mode === "candidate";
  const [state, dispatch, pending] = useActionState<
    PollFormState,
    PollFormValues
  >(isCandidate ? adminAddPollCandidate : adminCreatePoll, null);
  const [v, setV] = useState<PollFormValues>({
    title: "今日の議論テーマ",
    question: "",
    startDate: defaultDate,
    endDate: defaultDate,
    options: [
      { label: "", issueId: "" },
      { label: "", issueId: "" },
      { label: "", issueId: "" },
    ],
    includeOther: true,
  });
  const set = (patch: Partial<PollFormValues>) =>
    setV((cur) => ({ ...cur, ...patch }));
  const setOption = (
    i: number,
    patch: Partial<PollFormValues["options"][number]>,
  ) =>
    setV((cur) => ({
      ...cur,
      options: cur.options.map((o, j) => (j === i ? { ...o, ...patch } : o)),
    }));

  return (
    <form
      className="card form-card"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(() => dispatch(v));
      }}
    >
      <h2 style={{ fontSize: 17, marginBottom: 12 }}>
        {isCandidate ? "候補を足す" : "日付を決めてテーマを作る"}
      </h2>
      {isCandidate && (
        <p className="form-hint" style={{ marginBottom: 12 }}>
          候補は、翌日のテーマがない夜（23:30）に、上から順に翌日のテーマになります。
        </p>
      )}
      <div className="form-field">
        <label htmlFor={`${mode}-title`}>見出し</label>
        <input
          id={`${mode}-title`}
          value={v.title}
          maxLength={50}
          onChange={(e) => set({ title: e.target.value })}
        />
        <span className="form-hint">
          空にすると「今日の議論テーマ」になります。
        </span>
      </div>
      <div className="form-field">
        <label htmlFor={`${mode}-question`}>問い</label>
        <textarea
          id={`${mode}-question`}
          required
          maxLength={POLL_QUESTION_MAX}
          value={v.question}
          onChange={(e) => set({ question: e.target.value })}
          placeholder="例：いま一番、手取りを減らしていると感じるものは？"
        />
      </div>
      {!isCandidate && (
        <div className="form-field">
          <span className="form-label">受付期間（日本時間）</span>
          <div
            style={{
              display: "flex",
              gap: 8,
              alignItems: "center",
              flexWrap: "wrap",
            }}
          >
            <input
              type="date"
              aria-label="開始日"
              required
              value={v.startDate}
              onChange={(e) =>
                set({
                  startDate: e.target.value,
                  endDate:
                    e.target.value > v.endDate ? e.target.value : v.endDate,
                })
              }
            />
            <span>0:00 〜</span>
            <input
              type="date"
              aria-label="最終日"
              required
              value={v.endDate}
              min={v.startDate}
              onChange={(e) => set({ endDate: e.target.value })}
            />
            <span>23:59</span>
          </div>
          <span className="form-hint">
            ふつうは1日1テーマです（最長{POLL_MAX_DAYS}
            日）。ほかのテーマと期間が重ならないようにします。
          </span>
        </div>
      )}

      <fieldset
        className="form-field"
        style={{ border: 0, padding: 0, margin: "0 0 12px" }}
      >
        <legend style={{ fontWeight: 700, marginBottom: 6 }}>
          選択肢と、結び付ける社会問題
        </legend>
        {v.options.map((o, i) => (
          <div
            key={i}
            style={{
              display: "flex",
              gap: 8,
              marginBottom: 6,
              flexWrap: "wrap",
            }}
          >
            <input
              aria-label={`選択肢${i + 1}`}
              placeholder={`選択肢${i + 1}`}
              maxLength={POLL_LABEL_MAX}
              value={o.label}
              onChange={(e) => setOption(i, { label: e.target.value })}
              style={{ flex: "1 1 180px" }}
            />
            <select
              aria-label={`選択肢${i + 1}の社会問題`}
              value={o.issueId}
              onChange={(e) => setOption(i, { issueId: e.target.value })}
              style={{ flex: "1 1 180px" }}
            >
              <option value="">（社会問題に結び付けない）</option>
              {issues.map((is) => (
                <option key={is.id} value={is.id}>
                  {is.title}
                </option>
              ))}
            </select>
            {v.options.length > 2 && (
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                onClick={() =>
                  set({ options: v.options.filter((_, j) => j !== i) })
                }
                aria-label={`選択肢${i + 1}を消す`}
              >
                ✕
              </button>
            )}
          </div>
        ))}
        {v.options.length < POLL_OPTIONS_MAX && (
          <button
            type="button"
            className="btn btn-sm btn-outline"
            onClick={() =>
              set({ options: [...v.options, { label: "", issueId: "" }] })
            }
          >
            選択肢を足す
          </button>
        )}
        <label className="check-row" style={{ marginTop: 8 }}>
          <input
            type="checkbox"
            checked={v.includeOther}
            onChange={(e) => set({ includeOther: e.target.checked })}
          />
          最後に「その他」を付ける（社会問題には結び付けない）
        </label>
        <span className="form-hint">
          締め切った後、ある選択肢が全投票数の50%を超えると、結び付けた社会問題のページに「市民の関心」として出ます。
        </span>
      </fieldset>

      {state && !state.ok && (
        <div className="error-box" role="alert">
          <strong>作成できませんでした</strong>
          <p>{state.message}</p>
        </div>
      )}
      <button type="submit" className="btn btn-primary" disabled={pending}>
        {pending ? "保存中…" : isCandidate ? "候補に足す" : "テーマを作る"}
      </button>
    </form>
  );
}
