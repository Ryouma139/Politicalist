"use client";

import { useActionState } from "react";
import { reconfirmPermission, type FormState } from "@/app/actions";
import { REVIEW_CHECKLIST } from "@/lib/creator-permission";

export function ReconfirmForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(reconfirmPermission, null);
  return (
    <form action={action} className="reconfirm-form">
      <h3>作成権限を再確認する</h3>
      {REVIEW_CHECKLIST.map((item) => (
        <label key={item.id} className="check-row">
          <input type="checkbox" name={item.id} value="1" required />
          {item.label}
        </label>
      ))}
      {state && !state.ok && <p className="form-error">{state.message}</p>}
      <button type="submit" className="btn btn-primary" disabled={pending} style={{ marginTop: 8 }}>
        {pending ? "確認中…" : "確認して作成権限を更新"}
      </button>
    </form>
  );
}
