// 運営が社会問題を編集するときのルール（/admin/issues。docs/database.md の issues）。

import { categoryNames } from "./format";
import type { CategoryId, Issue, IssueEditInput, KeyPoint, Position, Stance, TimelineEntry } from "./types";

export const ISSUE_TITLE_MAX = 100; // DB の制約と同じ
export const ISSUE_SUMMARY_MAX = 200;
export const ISSUE_TEXT_MAX = 2000;
export const ISSUE_LABEL_MAX = 200;
export const ISSUE_TAG_MAX = 50; // DB の制約と同じ
export const ISSUE_ROWS_MAX = 30;

export const stanceLabels: Record<Stance, string> = { pro: "推進・賛成", con: "反対・慎重", neutral: "中立・専門家" };

export interface IssueFormValues {
  title: string;
  summary: string;
  description: string;
  categoryId: CategoryId;
  /** 「、」「,」・改行で区切る */
  tags: string;
  background: string[];
  /** sourceKey は sources の key（空なら出典なし）。出典を消したり並べ替えたりしても結び付きがずれないようにする */
  keyStats: { label: string; value: string; note: string; sourceKey: string }[];
  keyPoints: KeyPoint[];
  timeline: TimelineEntry[];
  positions: Position[];
  sources: { key: string; title: string; publisher: string; url: string; publishedAt: string }[];
  relatedIssueIds: string[];
}

export function toIssueFormValues(issue: Issue): IssueFormValues {
  return {
    title: issue.title,
    summary: issue.summary,
    description: issue.description,
    categoryId: issue.categoryId,
    tags: issue.tags.join("、"),
    background: issue.background,
    keyStats: issue.keyStats.map(({ sourceIndex, ...st }) => ({
      ...st,
      sourceKey: sourceIndex !== undefined && issue.sources[sourceIndex] ? `s${sourceIndex}` : "",
    })),
    keyPoints: issue.keyPoints,
    timeline: issue.timeline,
    positions: issue.positions,
    sources: issue.sources.map((s, i) => ({ ...s, key: `s${i}`, publishedAt: s.publishedAt.slice(0, 10) })),
    relatedIssueIds: issue.relatedIssueIds,
  };
}

type Fail = { ok: false; message: string };
const fail = (message: string): Fail => ({ ok: false, message });
const tooLong = (s: string, max: number) => [...s].length > max;

/** 実在する日付か（2026-02-31 などを除く） */
function isDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

function isHttpUrl(s: string): boolean {
  try {
    return /^https?:\/\//.test(s) && !!new URL(s).hostname;
  } catch {
    return false;
  }
}

/** 入力を確かめて、保存する形にする。何も入力していない行は除く。問題があればメッセージを返す */
export function parseIssueForm(v: IssueFormValues): { ok: true; input: IssueEditInput } | Fail {
  const title = v.title.trim();
  const summary = v.summary.trim();
  const description = v.description.trim();
  if (!title) return fail("タイトルを入力してください。");
  if (tooLong(title, ISSUE_TITLE_MAX)) return fail(`タイトルは${ISSUE_TITLE_MAX}文字以内で入力してください。`);
  if (tooLong(summary, ISSUE_SUMMARY_MAX)) return fail(`短い説明は${ISSUE_SUMMARY_MAX}文字以内で入力してください。`);
  if (tooLong(description, ISSUE_TEXT_MAX)) return fail(`概要は${ISSUE_TEXT_MAX}文字以内で入力してください。`);
  if (!Object.hasOwn(categoryNames, v.categoryId)) return fail("カテゴリを選んでください。");

  const tags = [...new Set(v.tags.split(/[,、，\n]/).map((t) => t.trim().replace(/^[#＃]/, "").trim()).filter(Boolean))];
  if (tags.some((t) => tooLong(t, ISSUE_TAG_MAX))) return fail(`タグは1つ${ISSUE_TAG_MAX}文字以内で入力してください。`);

  const background = v.background.map((p) => p.trim()).filter(Boolean);

  const sourceRows = v.sources
    .map((s) => ({ key: s.key, title: s.title.trim(), publisher: s.publisher.trim(), url: s.url.trim(), publishedAt: s.publishedAt.trim() }))
    .filter((s) => s.title || s.publisher || s.url || s.publishedAt);
  const seen = new Set<string>();
  for (const [i, s] of sourceRows.entries()) {
    if (!s.title) return fail(`出典${i + 1}の資料名を入力してください。`);
    if (!isHttpUrl(s.url)) return fail(`出典${i + 1}の URL は http:// か https:// で始まる形で入力してください。`);
    if (s.publishedAt && !isDate(s.publishedAt)) return fail(`出典${i + 1}の公表日が正しくありません。`);
    const id = JSON.stringify([s.title, s.publisher, s.url, s.publishedAt]);
    if (seen.has(id)) return fail(`出典${i + 1}と同じ出典がほかにもあります。片方を消してください。`);
    seen.add(id);
  }

  const keyStats: IssueEditInput["keyStats"] = [];
  for (const st of v.keyStats) {
    const row = { label: st.label.trim(), value: st.value.trim(), note: st.note.trim() };
    if (!row.label && !row.value && !row.note) continue;
    if (!row.label || !row.value) return fail("主要データは、項目名と数値の両方を入力してください。");
    const sourceIndex = sourceRows.findIndex((s) => s.key === st.sourceKey);
    keyStats.push(sourceIndex >= 0 ? { ...row, sourceIndex } : row);
  }

  const keyPoints = v.keyPoints.map((k) => ({ title: k.title.trim(), body: k.body.trim() })).filter((k) => k.title || k.body);
  if (keyPoints.some((k) => !k.title)) return fail("主な論点の見出しを入力してください。");

  const timeline = v.timeline.map((t) => ({ date: t.date.trim(), event: t.event.trim() })).filter((t) => t.date || t.event);
  for (const t of timeline) {
    if (!isDate(t.date) && !(/^\d{4}-\d{2}$/.test(t.date) && isDate(`${t.date}-01`))) {
      return fail("経緯の時期は「2026-04」か「2026-04-01」の形で入力してください。");
    }
    if (!t.event) return fail("経緯の出来事を入力してください。");
  }
  timeline.sort((a, b) => a.date.localeCompare(b.date));

  const positions = v.positions
    .map((p) => ({ stance: p.stance, holder: p.holder.trim(), summary: p.summary.trim() }))
    .filter((p) => p.holder || p.summary);
  if (positions.some((p) => !Object.hasOwn(stanceLabels, p.stance) || !p.holder || !p.summary)) {
    return fail("主な立場は、立場・主体・主張をすべて入力してください。");
  }

  const lists = [tags, background, sourceRows, keyStats, keyPoints, timeline, positions, v.relatedIssueIds];
  if (lists.some((l) => l.length > ISSUE_ROWS_MAX)) return fail(`各項目は${ISSUE_ROWS_MAX}件までです。`);
  const labels = [
    ...keyStats.flatMap((s) => [s.label, s.value, s.note]),
    ...keyPoints.map((k) => k.title),
    ...positions.map((p) => p.holder),
    ...sourceRows.flatMap((s) => [s.title, s.publisher]),
  ];
  if (labels.some((s) => tooLong(s, ISSUE_LABEL_MAX))) return fail(`見出し・項目名・資料名などは${ISSUE_LABEL_MAX}文字以内で入力してください。`);
  const texts = [
    ...background,
    ...keyPoints.map((k) => k.body),
    ...timeline.map((t) => t.event),
    ...positions.map((p) => p.summary),
    ...sourceRows.map((s) => s.url),
  ];
  if (texts.some((s) => tooLong(s, ISSUE_TEXT_MAX))) return fail(`本文は1つ${ISSUE_TEXT_MAX}文字以内で入力してください。`);

  return {
    ok: true,
    input: {
      title,
      summary,
      description,
      categoryId: v.categoryId,
      tags,
      background,
      keyStats,
      keyPoints,
      timeline,
      positions,
      sources: sourceRows.map(({ key: _key, ...s }) => s),
      relatedIssueIds: [...new Set(v.relatedIssueIds)],
    },
  };
}
