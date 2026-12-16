import { formatDate } from "@/lib/format";
import type { Source } from "@/lib/types";

export function SourceList({ sources }: { sources: Source[] }) {
  if (sources.length === 0) return <p className="muted">出典は登録されていません。</p>;
  return (
    <ol className="source-list">
      {sources.map((s, i) => (
        <li key={`${s.title}-${i}`}>
          <a href={s.url} target="_blank" rel="noopener noreferrer">
            {s.title}
          </a>
          <div className="muted small">
            {s.publisher}
            {s.publishedAt && ` ・ ${formatDate(s.publishedAt)}`}
          </div>
        </li>
      ))}
    </ol>
  );
}
