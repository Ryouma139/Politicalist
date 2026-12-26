"use client";

import Link from "next/link";
import { startTransition, useActionState, useState, type ReactNode } from "react";
import { TimelineSuggest } from "./TimelineSuggest";
import { adminUpdateIssue, type IssueFormState } from "@/app/actions";
import { categoryNames } from "@/lib/format";
import {
  ISSUE_LABEL_MAX,
  ISSUE_ROWS_MAX,
  ISSUE_SUMMARY_MAX,
  ISSUE_TEXT_MAX,
  ISSUE_TITLE_MAX,
  stanceLabels,
  type IssueFormValues,
} from "@/lib/issue-edit";
import type { CategoryId, Stance } from "@/lib/types";

/** 社会問題の編集フォーム（運営画面）。エラーのときに入力が消えないよう、値はここで持つ */
export function IssueForm({
  issueId,
  aiReady,
  updatedAt,
  initial,
  otherIssues,
}: {
  issueId: string;
  /** AI の API キーが設定されているか（なければ「経緯」の候補作りだけが使えない） */
  aiReady: boolean;
  /** 開いたときの最終更新。保存までにほかの運営が直していたら、上書きせずに止める */
  updatedAt: string;
  initial: IssueFormValues;
  otherIssues: { id: string; title: string }[];
}) {
  const [state, dispatch, pending] = useActionState<IssueFormState, IssueFormValues>(
    adminUpdateIssue.bind(null, issueId, updatedAt),
    null,
  );
  const [v, setV] = useState(initial);
  const set = (patch: Partial<IssueFormValues>) => setV((cur) => ({ ...cur, ...patch }));

  return (
    <form
      className="card form-card issue-form"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(() => dispatch(v));
      }}
    >
      <h2>基本</h2>
      <div className="form-field">
        <label htmlFor="issue-title">タイトル</label>
        <input id="issue-title" required maxLength={ISSUE_TITLE_MAX} value={v.title} onChange={(e) => set({ title: e.target.value })} />
      </div>
      <div className="form-field">
        <label htmlFor="issue-summary">短い説明</label>
        <input id="issue-summary" maxLength={ISSUE_SUMMARY_MAX} value={v.summary} onChange={(e) => set({ summary: e.target.value })} />
        <span className="form-hint">タイトルの下と、一覧に出ます。</span>
      </div>
      <div className="form-field">
        <label htmlFor="issue-category">カテゴリ</label>
        <select id="issue-category" value={v.categoryId} onChange={(e) => set({ categoryId: e.target.value as CategoryId })}>
          {Object.entries(categoryNames).map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </div>
      <div className="form-field">
        <label htmlFor="issue-description">概要</label>
        <textarea
          id="issue-description"
          maxLength={ISSUE_TEXT_MAX}
          value={v.description}
          onChange={(e) => set({ description: e.target.value })}
        />
      </div>
      <div className="form-field">
        <label htmlFor="issue-tags">タグ</label>
        <input id="issue-tags" value={v.tags} onChange={(e) => set({ tags: e.target.value })} />
        <span className="form-hint">「、」で区切ります。取り込んだニュースを社会問題に結び付けるときにも使います。</span>
      </div>

      <Rows
        title="主要データ"
        rows={v.keyStats}
        onChange={(keyStats) => set({ keyStats })}
        empty={{ label: "", value: "", note: "", sourceKey: "" }}
        render={(r, update, n) => (
          <>
            <input aria-label={`主要データ${n}の項目名`} placeholder="項目名" maxLength={ISSUE_LABEL_MAX} value={r.label} onChange={(e) => update({ label: e.target.value })} />
            <input aria-label={`主要データ${n}の数値`} placeholder="数値（例：+3.1%）" maxLength={ISSUE_LABEL_MAX} value={r.value} onChange={(e) => update({ value: e.target.value })} />
            <input aria-label={`主要データ${n}の補足`} placeholder="補足（例：前年同月比）" maxLength={ISSUE_LABEL_MAX} value={r.note} onChange={(e) => update({ note: e.target.value })} />
            <select aria-label={`主要データ${n}の出典`} value={r.sourceKey} onChange={(e) => update({ sourceKey: e.target.value })}>
              <option value="">（出典なし）</option>
              {v.sources.map((s, i) => (
                <option key={s.key} value={s.key}>
                  出典[{i + 1}] {s.title}
                </option>
              ))}
            </select>
          </>
        )}
      />

      <Rows
        title="背景"
        hint="1つの欄が1つの段落になります。"
        rows={v.background}
        onChange={(background) => set({ background })}
        empty=""
        render={(r, _update, n, replace) => (
          <textarea aria-label={`背景の段落${n}`} maxLength={ISSUE_TEXT_MAX} value={r} onChange={(e) => replace(e.target.value)} />
        )}
      />

      <Rows
        title="主な論点"
        rows={v.keyPoints}
        onChange={(keyPoints) => set({ keyPoints })}
        empty={{ title: "", body: "" }}
        render={(r, update, n) => (
          <>
            <input aria-label={`論点${n}の見出し`} placeholder="見出し" maxLength={ISSUE_LABEL_MAX} value={r.title} onChange={(e) => update({ title: e.target.value })} />
            <textarea aria-label={`論点${n}の本文`} placeholder="本文" maxLength={ISSUE_TEXT_MAX} value={r.body} onChange={(e) => update({ body: e.target.value })} />
          </>
        )}
      />

      <Rows
        title="経緯"
        hint="時期は「2026-04」か「2026-04-01」の形で入力します。保存すると古い順に並びます。"
        rows={v.timeline}
        onChange={(timeline) => set({ timeline })}
        empty={{ date: "", event: "" }}
        sortable={false}
        footer={
          <TimelineSuggest
            issueId={issueId}
            ready={aiReady}
            timeline={v.timeline}
            onAdd={(entry) => setV((cur) => ({ ...cur, timeline: [...cur.timeline, entry] }))}
          />
        }
        render={(r, update, n) => (
          <>
            <input aria-label={`経緯${n}の時期`} placeholder="2026-04" maxLength={10} value={r.date} onChange={(e) => update({ date: e.target.value })} />
            <input aria-label={`経緯${n}の出来事`} placeholder="出来事" maxLength={ISSUE_TEXT_MAX} value={r.event} onChange={(e) => update({ event: e.target.value })} />
          </>
        )}
      />

      <Rows
        title="主な立場・意見"
        rows={v.positions}
        onChange={(positions) => set({ positions })}
        empty={{ stance: "neutral" as Stance, holder: "", summary: "" }}
        render={(r, update, n) => (
          <>
            <select aria-label={`立場${n}の種類`} value={r.stance} onChange={(e) => update({ stance: e.target.value as Stance })}>
              {Object.entries(stanceLabels).map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
            <input aria-label={`立場${n}の主体`} placeholder="主体（例：政府・与党）" maxLength={ISSUE_LABEL_MAX} value={r.holder} onChange={(e) => update({ holder: e.target.value })} />
            <textarea aria-label={`立場${n}の主張`} placeholder="主張の要約" maxLength={ISSUE_TEXT_MAX} value={r.summary} onChange={(e) => update({ summary: e.target.value })} />
          </>
        )}
      />

      <Rows
        title="出典・資料"
        hint="公表日は、更新され続けるページなら空のままにします。"
        rows={v.sources}
        onChange={(sources) => set({ sources })}
        empty={() => ({ key: crypto.randomUUID(), title: "", publisher: "", url: "", publishedAt: "" })}
        render={(r, update, n) => (
          <>
            <input aria-label={`出典${n}の資料名`} placeholder="資料名" maxLength={ISSUE_LABEL_MAX} value={r.title} onChange={(e) => update({ title: e.target.value })} />
            <input aria-label={`出典${n}の発行元`} placeholder="発行元" maxLength={ISSUE_LABEL_MAX} value={r.publisher} onChange={(e) => update({ publisher: e.target.value })} />
            <input type="url" aria-label={`出典${n}の URL`} placeholder="https://" maxLength={ISSUE_TEXT_MAX} value={r.url} onChange={(e) => update({ url: e.target.value })} />
            <input type="date" aria-label={`出典${n}の公表日`} value={r.publishedAt} onChange={(e) => update({ publishedAt: e.target.value })} />
          </>
        )}
      />

      <fieldset className="issue-form-rows">
        <legend>関連する社会問題</legend>
        <div className="issue-form-related">
          {otherIssues.map((o) => (
            <label key={o.id} className="check-row">
              <input
                type="checkbox"
                checked={v.relatedIssueIds.includes(o.id)}
                onChange={(e) =>
                  set({
                    relatedIssueIds: e.target.checked ? [...v.relatedIssueIds, o.id] : v.relatedIssueIds.filter((id) => id !== o.id),
                  })
                }
              />
              {o.title}
            </label>
          ))}
        </div>
      </fieldset>

      {state && !state.ok && (
        <div className="error-box" role="alert">
          <strong>保存できませんでした</strong>
          <p>{state.message}</p>
        </div>
      )}
      <div className="op-buttons">
        <button type="submit" className="btn btn-primary" disabled={pending}>
          {pending ? "保存中…" : "保存する"}
        </button>
        <Link href="/admin/issues" className="btn btn-outline">
          保存せずに戻る
        </Link>
      </div>
    </form>
  );
}

/** 行を足す・消す・並べ替える入力欄 */
function Rows<T>({
  title,
  hint,
  rows,
  onChange,
  empty,
  sortable = true,
  footer,
  render,
}: {
  title: string;
  hint?: string;
  rows: T[];
  onChange: (rows: T[]) => void;
  empty: T | (() => T);
  sortable?: boolean;
  footer?: ReactNode;
  render: (row: T, update: (patch: Partial<T>) => void, n: number, replace: (row: T) => void) => ReactNode;
}) {
  const replace = (i: number, row: T) => onChange(rows.map((r, j) => (j === i ? row : r)));
  const moveUp = (i: number) => {
    const next = [...rows];
    [next[i - 1], next[i]] = [next[i], next[i - 1]];
    onChange(next);
  };
  return (
    <fieldset className="issue-form-rows">
      <legend>{title}</legend>
      {hint && <p className="form-hint">{hint}</p>}
      {rows.map((r, i) => (
        <div key={i} className="issue-form-row">
          <div className="form-field">{render(r, (patch) => replace(i, { ...r, ...patch }), i + 1, (row) => replace(i, row))}</div>
          <div className="op-buttons">
            {sortable && (
              <button type="button" className="btn btn-sm btn-outline" disabled={i === 0} onClick={() => moveUp(i)} aria-label={`${title}${i + 1}を上へ`}>
                ↑
              </button>
            )}
            <button type="button" className="btn btn-sm btn-danger" onClick={() => onChange(rows.filter((_, j) => j !== i))} aria-label={`${title}${i + 1}を消す`}>
              削除
            </button>
          </div>
        </div>
      ))}
      {rows.length < ISSUE_ROWS_MAX && (
        <button
          type="button"
          className="btn btn-sm btn-outline"
          onClick={() => onChange([...rows, typeof empty === "function" ? (empty as () => T)() : empty])}
        >
          {title}を足す
        </button>
      )}
      {footer}
    </fieldset>
  );
}
