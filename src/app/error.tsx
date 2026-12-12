"use client";

import Link from "next/link";
import { useEffect } from "react";

/** ページの表示中に予期しないエラーが起きたとき（DB に一時的につながらない など）の画面 */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="container" style={{ padding: "64px 0", maxWidth: 640 }}>
      <h1 className="page-title">ページを表示できませんでした</h1>
      <p className="prose" style={{ margin: "16px 0 24px" }}>
        一時的にデータを読み込めませんでした。少し待ってから、もう一度お試しください。続く場合は、時間をおいてアクセスしてください。
      </p>
      <div style={{ display: "flex", gap: 8 }}>
        <button type="button" className="btn btn-primary" onClick={() => reset()}>
          再読み込み
        </button>
        <Link href="/" className="btn btn-outline">
          トップへ
        </Link>
      </div>
      {error.digest && <p className="muted small" style={{ marginTop: 24 }}>エラーID: {error.digest}</p>}
    </div>
  );
}
