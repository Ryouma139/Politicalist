// 読み込み中に出す仮の枠（loading.tsx から使う）。中身が届くまでのあいだ、ページの形だけを先に見せる

function Bar({ width = "100%", height = 14, style }: { width?: string | number; height?: number; style?: React.CSSProperties }) {
  return <span className="skeleton" style={{ width, height, ...style }} />;
}

export function SkeletonPageHeader() {
  return (
    <div className="page-header">
      <div className="container">
        <Bar width={160} height={12} />
        <Bar width="45%" height={28} style={{ marginTop: 12 }} />
        <Bar width="70%" height={14} style={{ marginTop: 12 }} />
      </div>
    </div>
  );
}

export function SkeletonCardGrid({ count = 8 }: { count?: number }) {
  return (
    <div className="works-grid">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="card skeleton-card">
          <Bar height={140} style={{ borderRadius: 0 }} />
          <div style={{ padding: 12 }}>
            <Bar width="80%" />
            <Bar width="50%" height={12} style={{ marginTop: 8 }} />
          </div>
        </div>
      ))}
    </div>
  );
}

export function SkeletonDetail() {
  return (
    <div className="container detail-grid">
      <div>
        <div className="card detail-card">
          <Bar height={260} />
          <Bar width="90%" style={{ marginTop: 16 }} />
          <Bar width="75%" style={{ marginTop: 8 }} />
          <Bar width="60%" style={{ marginTop: 8 }} />
        </div>
        <div className="card detail-card">
          <Bar width={120} height={18} />
          <Bar width="85%" style={{ marginTop: 12 }} />
          <Bar width="65%" style={{ marginTop: 8 }} />
        </div>
      </div>
      <aside>
        <div className="card detail-card">
          <Bar width={120} height={18} />
          <Bar style={{ marginTop: 12 }} />
          <Bar width="70%" style={{ marginTop: 8 }} />
        </div>
      </aside>
    </div>
  );
}

/** 読み込み中であることを支援技術にも伝える */
export function LoadingRegion({ children }: { children: React.ReactNode }) {
  return (
    <div role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">読み込み中…</span>
      {children}
    </div>
  );
}
