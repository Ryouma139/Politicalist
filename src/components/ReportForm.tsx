"use client";

import { startTransition, useActionState, useState } from "react";
import { submitReport, type ReportFormState, type ReportFormValues } from "@/app/actions";
import { REPORT_BODY_MAX, REPORT_CATEGORIES } from "@/lib/reports";

/** 訂正・削除依頼のフォーム。エラーのときに入力が消えないよう、値はここで持つ */
export function ReportForm({ defaultTarget, loggedIn }: { defaultTarget: string; loggedIn: boolean }) {
  const [state, dispatch, pending] = useActionState<ReportFormState, ReportFormValues>(submitReport, null);
  const [v, setV] = useState<ReportFormValues>({ category: "", target: defaultTarget, body: "", email: "", website: "" });
  const set = (patch: Partial<ReportFormValues>) => setV((cur) => ({ ...cur, ...patch }));

  return (
    <form
      className="card form-card"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(() => dispatch(v));
      }}
    >
      <fieldset className="form-field" style={{ border: 0, padding: 0, margin: "0 0 18px" }}>
        <legend style={{ fontWeight: 700, fontSize: 13, marginBottom: 6 }}>依頼の種類</legend>
        {REPORT_CATEGORIES.map((c) => (
          <label key={c.id} className="check-row">
            <input type="radio" name="category" value={c.id} checked={v.category === c.id} onChange={() => set({ category: c.id })} required />
            {c.label}
            {c.hint && <span className="muted small">（{c.hint}）</span>}
          </label>
        ))}
      </fieldset>
      <div className="form-field">
        <label htmlFor="report-target">対象のページの URL</label>
        <input
          id="report-target"
          required
          value={v.target}
          onChange={(e) => set({ target: e.target.value })}
          placeholder="例：https://…/works/…（作品・クリエイター・社会問題のページ）"
        />
        <span className="form-hint">作品やクリエイターのページの「訂正・削除を依頼」から来ると、最初から入っています。</span>
      </div>
      <div className="form-field">
        <label htmlFor="report-body">依頼の内容</label>
        <textarea
          id="report-body"
          required
          maxLength={REPORT_BODY_MAX}
          value={v.body}
          onChange={(e) => set({ body: e.target.value })}
          placeholder="どこが、なぜ問題か。訂正の場合は正しい内容と、その根拠（出典の URL など）を書いてください。"
        />
        <span className="form-hint">
          {[...v.body].length} / {REPORT_BODY_MAX}文字
        </span>
      </div>
      <div className="form-field">
        <label htmlFor="report-email">連絡先のメールアドレス{loggedIn ? "（任意）" : ""}</label>
        <input
          id="report-email"
          type="email"
          required={!loggedIn}
          value={v.email}
          onChange={(e) => set({ email: e.target.value })}
          autoComplete="email"
        />
        <span className="form-hint">
          運営からの確認や結果の連絡に使います。公開しません（
          <a href="/privacy" target="_blank" className="link-more">
            プライバシーポリシー
          </a>
          ）。
        </span>
      </div>
      {/* ボット対策。人には見えない */}
      <div aria-hidden style={{ position: "absolute", left: -10000, width: 1, height: 1, overflow: "hidden" }}>
        <label>
          ウェブサイト
          <input tabIndex={-1} autoComplete="off" value={v.website} onChange={(e) => set({ website: e.target.value })} />
        </label>
      </div>
      {state && !state.ok && (
        <div className="error-box" role="alert">
          <strong>送れませんでした</strong>
          <p>{state.message}</p>
        </div>
      )}
      <button type="submit" className="btn btn-primary" disabled={pending}>
        {pending ? "送信中…" : "依頼を送る"}
      </button>
    </form>
  );
}
