"use client";

import { usePathname } from "next/navigation";

/** ヘッダーの横断検索。作品DBページでは独自の検索欄があるので非表示。 */
export function HeaderSearch() {
  const pathname = usePathname();
  if (pathname.startsWith("/works")) return <div className="header-search-spacer" />;

  return (
    <form className="header-search" action="/search" role="search">
      <select name="scope" aria-label="検索対象" defaultValue="all">
        <option value="all">すべて</option>
        <option value="issues">社会問題</option>
        <option value="works">作品</option>
      </select>
      <input type="search" name="q" placeholder="社会問題・政策名・作品タイトルで検索" aria-label="検索キーワード" />
      <button type="submit" className="btn btn-primary">
        検索
      </button>
    </form>
  );
}
