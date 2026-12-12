"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** 未ログイン時に、ログイン後に今のページへ戻るリンクを出す */
export function LoginLink({ children, className }: { children: React.ReactNode; className?: string }) {
  const pathname = usePathname();
  return (
    <Link href={`/login?next=${encodeURIComponent(pathname)}`} className={className}>
      {children}
    </Link>
  );
}
