"use client";

import type { FormHTMLAttributes } from "react";

/**
 * 入力（チェックボックス・ラジオ・セレクト）が変わったら即送信するGETフォーム。
 * JSが無効でも「適用」ボタンで動作する。テキスト入力は Enter で送信。
 */
export function AutoSubmitForm(props: FormHTMLAttributes<HTMLFormElement>) {
  return (
    <form
      {...props}
      onChange={(e) => {
        const target = e.target as HTMLElement;
        if (target instanceof HTMLInputElement && (target.type === "text" || target.type === "search")) return;
        e.currentTarget.requestSubmit();
      }}
    />
  );
}
