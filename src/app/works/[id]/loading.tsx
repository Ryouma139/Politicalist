import { LoadingRegion, SkeletonDetail, SkeletonPageHeader } from "@/components/Skeleton";

// 詳細ページの読み込み中の画面
export default function Loading() {
  return (
    <LoadingRegion>
      <SkeletonPageHeader />
      <SkeletonDetail />
    </LoadingRegion>
  );
}
