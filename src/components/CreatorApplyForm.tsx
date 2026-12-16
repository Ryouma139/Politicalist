"use client";

import Link from "next/link";
import { useActionState } from "react";
import { applyCreator, type FormState } from "@/app/actions";
import { REVIEW_CHECKLIST } from "@/lib/creator-permission";
import type { CreatorApplicationInput } from "@/lib/types";

/** クリエイター登録の申請フォーム。却下された申請があれば、その内容を最初から入れておく */
export function CreatorApplyForm({ defaults }: { defaults?: CreatorApplicationInput }) {
  const [state, action, pending] = useActionState<FormState, FormData>(applyCreator, null);
  return (
    <form action={action} className="card form-card">
      <div className="form-field">
        <label htmlFor="name">クリエイター名</label>
        <input id="name" name="name" required maxLength={50} defaultValue={defaults?.name} />
        <span className="form-hint">作品やクリエイター一覧に表示される名前です（50文字まで）。</span>
      </div>
      <div className="form-field">
        <label htmlFor="initial">アイコンの文字（1文字）</label>
        <input id="initial" name="initial" maxLength={2} style={{ width: 80 }} defaultValue={defaults?.initial} />
        <span className="form-hint">空のままにすると、クリエイター名の最初の1文字になります。</span>
      </div>
      <div className="form-field">
        <label htmlFor="bio">紹介文</label>
        <textarea id="bio" name="bio" maxLength={300} defaultValue={defaults?.bio} />
        <span className="form-hint">扱いたいテーマや作風など（300文字まで。あとから運営に変更を依頼できます）。</span>
      </div>
      <fieldset className="form-field" style={{ border: 0, padding: 0, margin: "0 0 16px" }}>
        <legend style={{ fontWeight: 700, marginBottom: 6 }}>確認事項</legend>
        {REVIEW_CHECKLIST.map((item) => (
          <label key={item.id} className="check-row">
            <input type="checkbox" name={item.id} value="1" required />
            {item.label}
          </label>
        ))}
        <span className="form-hint">
          <Link href="/guidelines" className="link-more" target="_blank">
            投稿ガイドライン
          </Link>
          {" ・ "}
          <Link href="/privacy" className="link-more" target="_blank">
            プライバシーポリシー
          </Link>
        </span>
      </fieldset>
      {state && !state.ok && (
        <div className="error-box" role="alert">
          <strong>申請できませんでした</strong>
          <p>{state.message}</p>
        </div>
      )}
      <button type="submit" className="btn btn-primary" disabled={pending}>
        {pending ? "送信中…" : "申請する"}
      </button>
      <p className="form-hint" style={{ marginTop: 8 }}>
        運営が内容を確認して承認すると、作品を投稿できるようになります。結果はこのページとマイページに表示されます。
      </p>
    </form>
  );
}
