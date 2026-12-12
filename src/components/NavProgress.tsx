"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

/**
 * 画面上部の細い進行バー。リンクや検索フォームで移動を始めたらすぐに出し、移動が終わったら消す。
 * 作品DBの絞り込みのように、同じページのまま URL の条件だけが変わる移動では
 * loading.tsx の画面が出ないので、これで「反応している」ことを伝える。
 */
export function NavProgress() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [state, setState] = useState<"idle" | "loading" | "done">("idle");
  const safety = useRef<ReturnType<typeof setTimeout> | null>(null);

  // URL が変わったら（移動が終わったら）バーを伸ばし切って消す
  useEffect(() => {
    setState((s) => (s === "loading" ? "done" : s));
  }, [pathname, searchParams]);

  useEffect(() => {
    if (state !== "done") return;
    const t = setTimeout(() => setState("idle"), 300);
    return () => clearTimeout(t);
  }, [state]);

  useEffect(() => {
    const start = (url: URL) => {
      if (url.origin !== location.origin) return;
      // 同じ URL、または同じページ内のアンカー（#…）への移動では出さない
      if (url.pathname === location.pathname && url.search === location.search) return;
      setState("loading");
      if (safety.current) clearTimeout(safety.current);
      // 移動が取り消された場合などに、出たままにならないようにする
      safety.current = setTimeout(() => setState("idle"), 15000);
    };

    const onClick = (e: MouseEvent) => {
      // Next.js の Link はクリックの既定の動作を取り消して画面を切り替えるので、defaultPrevented は見ない
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a");
      if (!a || !a.href || a.target === "_blank" || a.hasAttribute("download")) return;
      start(new URL(a.href, location.href));
    };

    // 検索・絞り込みのフォーム（GET）。Server Actions のフォーム（POST）は対象外
    const onSubmit = (e: SubmitEvent) => {
      const form = e.target as HTMLFormElement | null;
      if (!form || e.defaultPrevented || (form.method || "get").toLowerCase() !== "get") return;
      const url = new URL(form.action || location.href, location.href);
      url.search = new URLSearchParams(new FormData(form) as unknown as Record<string, string>).toString();
      start(url);
    };

    document.addEventListener("click", onClick);
    document.addEventListener("submit", onSubmit);
    return () => {
      document.removeEventListener("click", onClick);
      document.removeEventListener("submit", onSubmit);
      if (safety.current) clearTimeout(safety.current);
    };
  }, []);

  if (state === "idle") return null;
  return <div className={`nav-progress nav-progress-${state}`} role="progressbar" aria-label="ページを読み込み中" />;
}
