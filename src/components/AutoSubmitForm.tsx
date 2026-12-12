"use client";

import Form from "next/form";
import type { ComponentProps } from "react";

type Props = Omit<ComponentProps<typeof Form>, "action" | "method"> & { action: string; method?: "get" };

/**
 * 入力（チェックボックス・ラジオ・セレクト）が変わったら即送信するGETフォーム。
 * JSが無効でも「適用」ボタンで動作する。テキスト入力は Enter で送信。
 * next/form を使うので、送信してもページ全体を読み込み直さず、変わった部分だけを読み込む（ヘッダーなどはそのまま）。
 * 絞り込みのたびにページの先頭へ戻らないよう、スクロール位置は保つ。
 */
export function AutoSubmitForm({ method: _method, ...props }: Props) {
  return (
    <Form
      scroll={false}
      {...props}
      onChange={(e) => {
        const target = e.target as HTMLElement;
        if (target instanceof HTMLInputElement && (target.type === "text" || target.type === "search")) return;
        e.currentTarget.requestSubmit();
      }}
    />
  );
}
