// サイトの稼働期間（運営方針）。
// サイト全体のいいねの累計がこの数を「超えた」時点で運営を終了する。
// 由来：日本で年間の出生数が最も多かった1949年（昭和24年）の出生数 2,696,638人。

export const OPERATION_LIKE_LIMIT = 2_696_638;

export interface OperationStatus {
  /** いいねの累計（減らない） */
  total: number;
  limit: number;
  /** 上限（2,696,638）までの残り */
  remaining: number;
  /** 進捗（%、小数1桁） */
  percent: number;
  /** 上限を超えた＝稼働終了 */
  ended: boolean;
}

export function operationStatus(total: number): OperationStatus {
  return {
    total,
    limit: OPERATION_LIKE_LIMIT,
    remaining: Math.max(0, OPERATION_LIKE_LIMIT - total),
    percent: Math.min(100, Math.floor((total / OPERATION_LIKE_LIMIT) * 1000) / 10),
    ended: total > OPERATION_LIKE_LIMIT,
  };
}
