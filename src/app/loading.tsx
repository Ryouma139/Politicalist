import { LoadingRegion, SkeletonCardGrid, SkeletonPageHeader } from "@/components/Skeleton";

// ページを切り替えたとき、データが届くまでのあいだに出す画面（ヘッダーはそのまま残る）
export default function Loading() {
  return (
    <LoadingRegion>
      <SkeletonPageHeader />
      <div className="container" style={{ marginTop: 24 }}>
        <SkeletonCardGrid />
      </div>
    </LoadingRegion>
  );
}
