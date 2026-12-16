"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const items = [
  { href: "/", label: "ホーム" },
  { href: "/issues", label: "社会問題DB" },
  { href: "/works", label: "作品DB" },
  { href: "/news", label: "ニュース" },
  { href: "/ranking", label: "ランキング" },
  { href: "/trends", label: "トレンド分析" },
  { href: "/creators", label: "クリエイター" },
  { href: "/debate", label: "議論" },
];

export function MainNav() {
  const pathname = usePathname();
  return (
    <nav className="main-nav" aria-label="メインナビゲーション">
      {items.map((item) => {
        const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={active ? "active" : undefined}
            aria-current={active ? "page" : undefined}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
