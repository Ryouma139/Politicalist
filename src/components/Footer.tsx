import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";

export async function Footer() {
  const user = await getCurrentUser();
  return (
    <footer className="site-footer">
      <div className="container footer-grid">
        <div>
          <div className="footer-brand">風刺の広場</div>
          <p>社会を見つめ、笑いで問いかける。</p>
        </div>
        <div>
          <h3>データベース</h3>
          <Link href="/issues">社会問題DB</Link>
          <Link href="/works">作品DB</Link>
          <Link href="/sources">出典一覧</Link>
        </div>
        <div>
          <h3>参加する</h3>
          {/* 投稿はクリエイターだけ、登録の申請はクリエイターでも運営でもない人だけに出す */}
          {user?.role === "creator" && <Link href="/submit">作品を投稿</Link>}
          <Link href="/guidelines">投稿ガイドライン</Link>
          {user?.role !== "creator" && user?.role !== "admin" && <Link href="/creator-apply">クリエイター登録</Link>}
        </div>
        <div>
          <h3>運営</h3>
          <Link href="/about">運営会社</Link>
          <Link href="/privacy">プライバシーポリシー</Link>
          <Link href="/corrections">訂正・削除依頼</Link>
        </div>
      </div>
      <div className="footer-bottom">
        <div className="container">© 2026 風刺の広場</div>
      </div>
    </footer>
  );
}
