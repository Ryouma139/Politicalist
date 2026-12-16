// 自動処理の記録（system_events）を、運営画面の「最近の操作」に出す形にする。docs/moderation.md

import type { SystemEvent, SystemEventKind } from "./types";

export const systemEventLabels: Record<SystemEventKind, string> = {
  purge: "削除済みの完全削除",
  news_ingest: "ニュースの取り込み",
  poll_schedule: "議論テーマの準備",
};

/** 誰が動かしたか */
export function sourceLabel(kind: SystemEventKind, source: string | null): string {
  switch (source) {
    case "pg_cron":
      return kind === "purge" ? "自動（毎日 3:15）" : kind === "poll_schedule" ? "自動（毎晩 23:30）" : "自動（pg_cron）";
    case "github_actions":
      return "自動（毎朝 6:00）";
    case "admin":
      return kind === "poll_schedule" ? "運営（今すぐ準備）" : "運営（今すぐ取得）";
    case "manual":
      return "手動";
    default:
      return "自動";
  }
}

/** 「最近の操作」の1行。ニュースの取り込みは、取得元ごとの記録を1回の取得にまとめる */
export interface SystemActivity {
  id: string;
  kind: SystemEventKind;
  createdAt: string;
  failed: boolean;
  /** 何が起きたか */
  detail: string;
  by: string;
}

const n = (v: unknown) => (typeof v === "number" ? v : Number(v) || 0);

const md = (date: string) => `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;
const until = (e: SystemEvent) => (e.summary.until ? `〜${md(String(e.summary.until))}` : "");

/** 議論テーマの準備の結果（schedule_next_poll() の summary.action） */
function pollScheduleDetail(e: SystemEvent): string {
  const date = String(e.summary.date ?? "");
  const day = date ? md(date) : "翌日";
  const q = e.summary.question ? `「${e.summary.question}」` : "";
  switch (e.summary.action) {
    case "created":
      return `${day}${until(e)}のテーマを候補から作りました：${q}（残りの候補 ${n(e.summary.remaining)}件）`;
    case "extended":
      return `候補がないため、受付中のテーマ${q}を${day}まで延ばしました`;
    case "exists":
      return `${day}も受付中のテーマがあります：${q}`;
    default:
      return e.message ?? `${day}のテーマを用意できませんでした`;
  }
}

/** 同じ人（source）が続けて動かしたニュースの取り込みは、この間隔の中なら1回の取得とみなす */
const NEWS_RUN_GAP_MS = 10 * 60 * 1000;

/** events は新しい順で渡す */
export function toActivities(events: SystemEvent[]): SystemActivity[] {
  const out: SystemActivity[] = [];
  let i = 0;
  while (i < events.length) {
    const e = events[i];
    if (e.kind === "poll_schedule") {
      out.push({
        id: e.id,
        kind: e.kind,
        createdAt: e.createdAt,
        failed: e.status === "failure",
        detail: pollScheduleDetail(e),
        by: sourceLabel(e.kind, e.source),
      });
      i += 1;
      continue;
    }
    if (e.kind === "purge") {
      out.push({
        id: e.id,
        kind: e.kind,
        createdAt: e.createdAt,
        failed: e.status === "failure",
        detail:
          e.status === "failure"
            ? `失敗しました${e.message ? `：${e.message}` : ""}`
            : `作品 ${n(e.summary.works)}件・コメント ${n(e.summary.comments)}件・ニュース ${n(e.summary.news)}件・使われなくなった出典 ${n(e.summary.sources)}件を完全に消しました`,
        by: sourceLabel(e.kind, e.source),
      });
      i += 1;
      continue;
    }
    // ニュース：同じ source で、間隔が10分以内の記録をまとめる
    const run = [e];
    let j = i + 1;
    while (
      j < events.length &&
      events[j].kind === "news_ingest" &&
      events[j].source === e.source &&
      new Date(run[run.length - 1].createdAt).getTime() - new Date(events[j].createdAt).getTime() <= NEWS_RUN_GAP_MS
    ) {
      run.push(events[j]);
      j += 1;
    }
    const ok = run.filter((r) => r.status === "success");
    const failed = run.filter((r) => r.status === "failure");
    const sum = (k: string) => ok.reduce((s, r) => s + n(r.summary[k]), 0);
    const parts = [`取得元 ${ok.length}件から 登録 ${sum("inserted")}件（確認待ち）・登録済み ${sum("duplicates")}件・該当なし ${sum("unmatched")}件`];
    if (failed.length > 0) {
      parts.push(`読めなかった取得元：${failed.map((r) => String(r.summary.feed ?? "不明")).join("、")}`);
    }
    out.push({
      id: e.id,
      kind: e.kind,
      createdAt: run[run.length - 1].createdAt,
      failed: failed.length > 0,
      detail: ok.length === 0 ? `失敗しました。${parts[1] ?? ""}${failed[0]?.message ? `（${failed[0].message}）` : ""}` : parts.join("。"),
      by: sourceLabel(e.kind, e.source),
    });
    i = j;
  }
  return out;
}
