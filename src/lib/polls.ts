// 運営が議論テーマを作るときのルール（/admin/polls。docs/debate.md 5章）。

import type { NewPollCandidateInput, NewPollInput, Poll } from "./types";

export const POLL_OPTIONS_MIN = 2;
export const POLL_OPTIONS_MAX = 6;
export const POLL_QUESTION_MAX = 200;
export const POLL_TITLE_MAX = 50;
export const POLL_LABEL_MAX = 50;
/** 1つのテーマの受付期間の上限（日） */
export const POLL_MAX_DAYS = 14;

const DAY_MS = 24 * 60 * 60 * 1000;

/** 日本時間の日付 "YYYY-MM-DD" */
export function jstDate(d: Date | string = new Date()): string {
  return new Date(new Date(d).getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** 日本時間のその日の 0:00（ISO、UTC） */
export function jstDayStart(date: string): string {
  return new Date(`${date}T00:00:00+09:00`).toISOString();
}

export function addDays(date: string, days: number): string {
  return jstDate(new Date(new Date(`${date}T12:00:00+09:00`).getTime() + days * DAY_MS));
}

/** 新しいテーマの初期の日付：いちばん遅いテーマの翌日（今日より前なら今日） */
export function nextFreeDate(polls: Poll[], now = new Date()): string {
  const today = jstDate(now);
  const lastEnd = polls.reduce((max, p) => (p.endsAt > max ? p.endsAt : max), "");
  if (!lastEnd) return today;
  // 締め切りの直前が属する日の翌日。締め切りが翌日 0:00 のテーマ（ここで作るもの）も、
  // 23:59 のテーマ（デモデータ）も、同じ計算で次の日になる
  const free = addDays(jstDate(new Date(new Date(lastEnd).getTime() - 1)), 1);
  return free > today ? free : today;
}

export type PollStatus = "upcoming" | "open" | "closed";

export function pollStatus(p: Poll, now = Date.now()): PollStatus {
  if (now < new Date(p.startsAt).getTime()) return "upcoming";
  if (now < new Date(p.endsAt).getTime()) return "open";
  return "closed";
}

export const pollStatusLabels: Record<PollStatus, string> = { upcoming: "予定", open: "受付中", closed: "締め切り" };

export interface PollFormValues {
  title: string;
  question: string;
  startDate: string;
  endDate: string;
  options: { label: string; issueId: string }[];
  includeOther: boolean;
}

type Fail = { ok: false; message: string };

/** 見出し・問い・選択肢を確かめる（テーマと候補で共通） */
export function parsePollBody(v: Omit<PollFormValues, "startDate" | "endDate">): { ok: true; input: NewPollCandidateInput } | Fail {
  const title = v.title.trim() || "今日の議論テーマ";
  const question = v.question.trim();
  if (!question) return { ok: false, message: "問いを入力してください。" };
  if ([...question].length > POLL_QUESTION_MAX) return { ok: false, message: `問いは${POLL_QUESTION_MAX}文字以内で入力してください。` };
  if ([...title].length > POLL_TITLE_MAX) return { ok: false, message: `見出しは${POLL_TITLE_MAX}文字以内で入力してください。` };

  const options = v.options
    .map((o) => ({ label: o.label.trim(), issueIds: o.issueId ? [o.issueId] : [] }))
    .filter((o) => o.label);
  if (options.length < POLL_OPTIONS_MIN) return { ok: false, message: `選択肢を${POLL_OPTIONS_MIN}つ以上入力してください（「その他」を除く）。` };
  if (options.length > POLL_OPTIONS_MAX) return { ok: false, message: `選択肢は${POLL_OPTIONS_MAX}つまでです。` };
  if (options.some((o) => [...o.label].length > POLL_LABEL_MAX)) return { ok: false, message: `選択肢は${POLL_LABEL_MAX}文字以内で入力してください。` };
  const labels = options.map((o) => o.label);
  if (v.includeOther) labels.push("その他");
  if (new Set(labels).size !== labels.length) return { ok: false, message: "同じ選択肢が2つあります（「その他」を付けるときは、選択肢に「その他」を入れないでください）。" };
  return { ok: true, input: { title, question, options, includeOther: v.includeOther } };
}

/** 入力を確かめて、保存する形にする。問題があればメッセージを返す */
export function parsePollForm(v: PollFormValues, now = new Date()): { ok: true; input: NewPollInput } | Fail {
  const body = parsePollBody(v);
  if (!body.ok) return body;

  const dateRe = /^\d{4}-\d{2}-\d{2}$/;
  if (!dateRe.test(v.startDate) || !dateRe.test(v.endDate)) return { ok: false, message: "受付期間の日付を入力してください。" };
  if (v.endDate < v.startDate) return { ok: false, message: "受付の最終日は、開始日と同じか後の日にしてください。" };
  if (v.startDate < jstDate(now)) return { ok: false, message: "開始日は今日以降にしてください。" };
  const days = Math.round((new Date(`${v.endDate}T00:00:00Z`).getTime() - new Date(`${v.startDate}T00:00:00Z`).getTime()) / DAY_MS) + 1;
  if (days > POLL_MAX_DAYS) return { ok: false, message: `受付期間は${POLL_MAX_DAYS}日以内にしてください。` };

  return {
    ok: true,
    input: { ...body.input, startsAt: jstDayStart(v.startDate), endsAt: jstDayStart(addDays(v.endDate, 1)) },
  };
}

/** 候補の残りがこの件数以下になったら、運営画面で知らせる */
export const CANDIDATE_LOW = 3;
