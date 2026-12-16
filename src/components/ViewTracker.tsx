"use client";

import { useEffect } from "react";

// 開発中の React は表示の処理を2回動かすので、同じページを二重に送らないように覚えておく
const sent = new Set<string>();

/** ページが実際に表示されたときに、閲覧を1回数えてもらう（/api/views）。何も表示しない */
export function ViewTracker({ kind, id }: { kind: "work" | "issue"; id: string }) {
  useEffect(() => {
    const key = `${kind}:${id}`;
    if (sent.has(key)) return;
    sent.add(key);
    // 同じページを後でもう一度開いたら、また送れるようにする（数えるかはサーバーが30分の範囲で判定）。
    // 2回目の処理で取り消されないよう、このタイマーは片付けない
    setTimeout(() => sent.delete(key), 5000);
    fetch("/api/views", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind, id }),
      keepalive: true,
    }).catch(() => {});
  }, [kind, id]);
  return null;
}
