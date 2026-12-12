"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { submitWork, type FormState } from "@/app/actions";
import { blockingRule, evaluateBilling, paymentRequiredMessage } from "@/lib/billing";
import { POSTABLE_WORK_TYPES, workTypeLabels } from "@/lib/format";
import type { WorkType } from "@/lib/types";

export function SubmitForm({
  issues,
  defaultIssue,
  counts,
  paidRuleIds,
}: {
  issues: { id: string; title: string }[];
  defaultIssue?: string;
  counts: Record<WorkType, number>;
  paidRuleIds: string[];
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(submitWork, null);
  const [type, setType] = useState<WorkType>("illustration");

  // 選んだ種類が課金の上限に達していて未払いなら、投稿をエラーにする（サーバー側でも同じ判定）
  const blocked = blockingRule(counts, type, paidRuleIds);
  const anyBlocked = evaluateBilling(counts, paidRuleIds).some((s) => s.blocked);

  return (
    <form action={action} className="card form-card">
      <div className="form-field">
        <label htmlFor="title">作品タイトル</label>
        <input id="title" name="title" required maxLength={60} />
      </div>
      <div className="form-field">
        <label htmlFor="type">作品の種類</label>
        <select id="type" name="type" value={type} onChange={(e) => setType(e.target.value as WorkType)}>
          {POSTABLE_WORK_TYPES.map((k) => (
            <option key={k} value={k}>
              {workTypeLabels[k]}
            </option>
          ))}
        </select>
        {blocked && (
          <div className="error-box" role="alert">
            <strong>この種類は投稿できません</strong>
            <p>{paymentRequiredMessage(blocked)}</p>
          </div>
        )}
        {!blocked && anyBlocked && (
          <span className="form-hint">上限に達した種類以外（動画）は投稿できます。</span>
        )}
      </div>
      <div className="form-field">
        <label htmlFor="issue">関連する社会問題</label>
        <select id="issue" name="issue" defaultValue={defaultIssue}>
          {issues.map((i) => (
            <option key={i.id} value={i.id}>
              {i.title}
            </option>
          ))}
        </select>
        <span className="form-hint">作品は必ずいずれかの社会問題に紐づけます。</span>
      </div>
      <div className="form-field">
        <label htmlFor="image">作品画像</label>
        <input id="image" type="file" accept="image/*" disabled />
        <span className="form-hint">画像のアップロードは準備中です（保存先が未定のため）。</span>
      </div>
      <div className="form-field">
        <label htmlFor="description">説明</label>
        <textarea id="description" name="description" maxLength={1000} />
      </div>
      <div className="form-field">
        <label htmlFor="sources">出典URL（1行に1件）</label>
        <textarea id="sources" name="sources" placeholder="https://..." />
        <span className="form-hint">元になった報道・統計・公的資料を記載してください。</span>
      </div>
      <label className="check-row">
        <input type="checkbox" name="ai" value="1" />
        生成AIを使用している
      </label>
      <label className="check-row" style={{ marginBottom: 16 }}>
        <input type="checkbox" name="agree" value="1" required />
        <span>
          <Link href="/guidelines" className="link-more" target="_blank">
            投稿ガイドライン
          </Link>
          に同意します
        </span>
      </label>
      {state && !state.ok && (
        <div className="error-box" role="alert">
          <strong>{state.code === "payment_required" ? "お支払いが必要です" : "投稿できませんでした"}</strong>
          <p>{state.message}</p>
        </div>
      )}
      <button type="submit" className="btn btn-primary" disabled={pending || !!blocked}>
        {pending ? "投稿中…" : blocked ? "お支払いが必要です" : "投稿する"}
      </button>
      <p className="form-hint" style={{ marginTop: 8 }}>
        投稿した作品は、運営が確認して承認すると作品DBに公開されます。結果はマイページの「自分の投稿」で確認できます。
      </p>
    </form>
  );
}
