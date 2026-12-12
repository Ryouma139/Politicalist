import Link from "next/link";

export default function NotFound() {
  return (
    <div className="container" style={{ padding: "64px 24px", textAlign: "center" }}>
      <h1 className="page-title">ページが見つかりません</h1>
      <p className="muted" style={{ marginBottom: 24 }}>
        お探しのページは削除されたか、URLが変更された可能性があります。
      </p>
      <Link href="/" className="btn btn-primary">
        ホームへ戻る
      </Link>
    </div>
  );
}
