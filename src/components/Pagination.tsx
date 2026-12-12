import Link from "next/link";

interface Props {
  page: number;
  totalPages: number;
  hrefFor: (page: number) => string;
}

function pageList(page: number, total: number): (number | "gap")[] {
  const set = new Set([1, total, page - 1, page, page + 1, ...(page <= 3 ? [2, 3] : [])]);
  const pages = [...set].filter((p) => p >= 1 && p <= total).sort((a, b) => a - b);
  const out: (number | "gap")[] = [];
  pages.forEach((p, i) => {
    if (i > 0 && p - pages[i - 1] > 1) out.push("gap");
    out.push(p);
  });
  return out;
}

export function Pagination({ page, totalPages, hrefFor }: Props) {
  if (totalPages <= 1) return null;
  return (
    <nav className="pagination" aria-label="ページ送り">
      {page > 1 ? (
        <Link href={hrefFor(page - 1)} className="page-btn wide">
          前へ
        </Link>
      ) : (
        <span className="page-btn wide disabled">前へ</span>
      )}
      {pageList(page, totalPages).map((p, i) =>
        p === "gap" ? (
          <span key={`gap-${i}`} className="page-gap">
            …
          </span>
        ) : (
          <Link
            key={p}
            href={hrefFor(p)}
            className={`page-btn${p === page ? " current" : ""}`}
            aria-current={p === page ? "page" : undefined}
          >
            {p}
          </Link>
        ),
      )}
      {page < totalPages ? (
        <Link href={hrefFor(page + 1)} className="page-btn wide">
          次へ
        </Link>
      ) : (
        <span className="page-btn wide disabled">次へ</span>
      )}
    </nav>
  );
}
