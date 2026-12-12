import type { Metadata } from "next";
import { Suspense } from "react";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { NavProgress } from "@/components/NavProgress";
import "./globals.css";

// データ駆動サイトのため全ページをリクエスト時に描画（DB導入後にページ単位でキャッシュ戦略を調整）
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: {
    default: "風刺の広場 | 社会問題と風刺作品のデータベース",
    template: "%s | 風刺の広場",
  },
  description: "社会問題と、それに紐づく風刺イラスト・動画を出典付きで検索できるデータベース。",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ja">
      <body>
        {/* useSearchParams を使うため Suspense で囲む */}
        <Suspense fallback={null}>
          <NavProgress />
        </Suspense>
        <Header />
        <main className="site-main">{children}</main>
        <Footer />
      </body>
    </html>
  );
}
