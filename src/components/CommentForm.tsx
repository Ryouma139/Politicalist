"use client";

import { useActionState, useEffect, useRef } from "react";
import { addComment, type FormState } from "@/app/actions";

export function CommentForm({ workId }: { workId: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(addComment, null);
  const ref = useRef<HTMLFormElement>(null);
  const prevPending = useRef(false);

  // 送信が成功したら入力欄を空にする
  useEffect(() => {
    if (prevPending.current && !pending && state === null) ref.current?.reset();
    prevPending.current = pending;
  }, [pending, state]);

  return (
    <form ref={ref} action={action} className="comment-form">
      <input type="hidden" name="workId" value={workId} />
      <textarea name="body" maxLength={500} required placeholder="作品や社会問題についての意見を書く（500文字以内）" aria-label="コメント" />
      <div className="comment-form-foot">
        {state && !state.ok ? <span className="form-error">{state.message}</span> : <span />}
        <button type="submit" className="btn btn-primary btn-sm" disabled={pending}>
          {pending ? "投稿中…" : "コメントする"}
        </button>
      </div>
    </form>
  );
}
