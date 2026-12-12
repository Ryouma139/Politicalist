import { formatDate } from "@/lib/format";
import {
  permissionStateLabels,
  permissionStatus,
  REVIEW_INTERVAL_DAYS,
} from "@/lib/creator-permission";
import type { CreatorPermission } from "@/lib/types";
import { ReconfirmForm } from "./ReconfirmForm";

export function PermissionPanel({ permission }: { permission: CreatorPermission }) {
  const st = permissionStatus(permission);
  return (
    <section className="card detail-card" id="permission">
      <div className="section-head">
        <h2 style={{ margin: 0 }}>作成権限</h2>
        <span className={`perm-pill perm-${st.state}`}>{permissionStateLabels[st.state]}</span>
      </div>
      {st.reason && <p className={`notice ${st.canPost ? "" : "notice-warn"}`}>{st.reason}</p>}
      <dl className="kv" style={{ margin: "12px 0" }}>
        <dt>前回の確認</dt>
        <dd>{formatDate(permission.verifiedAt)}</dd>
        <dt>次回の期限</dt>
        <dd>
          {formatDate(st.nextReviewAt.toISOString())}
          {st.daysLeft > 0 ? `（あと${st.daysLeft}日）` : "（期限切れ）"}
        </dd>
        <dt>投稿</dt>
        <dd>{st.canPost ? "できます" : "できません"}</dd>
      </dl>
      <p className="muted small" style={{ marginBottom: 12 }}>
        作成権限は{REVIEW_INTERVAL_DAYS}日ごとに確認が必要です。期限を過ぎるか運営から確認を求められると「要再確認」のフラグが立ち、再確認するまで投稿できません。
      </p>
      {st.state === "suspended" ? (
        <p className="muted small">停止の解除は運営の確認が必要です。訂正・削除依頼の窓口からお問い合わせください。</p>
      ) : (
        (st.needsReview || st.state === "due_soon") && <ReconfirmForm />
      )}
    </section>
  );
}
