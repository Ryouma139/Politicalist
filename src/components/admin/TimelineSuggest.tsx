"use client";

import { useState, useTransition } from "react";
import { adminSuggestTimeline } from "@/app/actions";
import type { TimelineEntry, TimelineSuggestion } from "@/lib/types";

/** 関連ニュースから、AI が月ごとに選んで書いた「経緯」の候補。「足す」と編集中の経緯に入る（保存するまで公開されない） */
export function TimelineSuggest({
  issueId,
  ready,
  timeline,
  onAdd,
}: {
  issueId: string;
  ready: boolean;
  timeline: TimelineEntry[];
  onAdd: (entry: TimelineEntry) => void;
}) {
  const [list, setList] = useState<TimelineSuggestion[] | null>(null);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  const load = () =>
    start(async () => {
      setError("");
      try {
        const r = await adminSuggestTimeline(issueId, timeline);
        if (r.ok) setList(r.suggestions);
        else setError(r.message);
      } catch {
        setError("候補を作れませんでした。時間をおいてもう一度お試しください。");
      }
    });
  const remove = (id: string) => setList((cur) => cur && cur.filter((s) => s.newsId !== id));
  const months = [...new Set(list?.map((s) => s.date))];

  return (
    <div className="timeline-suggest">
      <button type="button" className="btn btn-sm btn-outline" onClick={load} disabled={pending || !ready}>
        {pending ? "ニュースから作成中…（1分ほどかかることがあります）" : list ? "候補を作り直す" : "関連ニュースから候補を作る（AI）"}
      </button>
      <p className="form-hint">
        {ready
          ? "この社会問題のニュース（表示中・確認待ち）から、AI が月ごとに出来事を選んで文を書きます。誤りがあるかもしれないので、元の記事を確かめてから足してください。"
          : "AI の API キーを設定すると使えるようになります。それまでは「経緯を足す」から手で入力してください。"}
      </p>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div aria-live="polite">
        {list?.length === 0 && <p className="muted small">残っている候補はありません。</p>}
        {months.map((m) => (
          <section key={m}>
            <h4>{m.replace("-", "年")}月</h4>
            {list!
              .filter((s) => s.date === m)
              .map((s) => (
                <div key={s.newsId} className="issue-form-row">
                  <div className="form-field">
                    <input
                      aria-label={`候補の文（${s.newsTitle}）`}
                      value={s.event}
                      onChange={(e) => setList((cur) => cur && cur.map((x) => (x.newsId === s.newsId ? { ...x, event: e.target.value } : x)))}
                    />
                    <span className="form-hint">
                      元の記事：
                      {s.newsUrl ? (
                        <a href={s.newsUrl} target="_blank" rel="noopener noreferrer">
                          {s.newsTitle}
                        </a>
                      ) : (
                        s.newsTitle
                      )}
                      （{[s.publisher, s.newsDate.replaceAll("-", ".")].filter(Boolean).join("・")}）
                    </span>
                  </div>
                  <div className="op-buttons">
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      disabled={!s.event.trim()}
                      onClick={() => {
                        onAdd({ date: s.date, event: s.event.trim() });
                        remove(s.newsId);
                      }}
                    >
                      経緯に足す
                    </button>
                    <button type="button" className="btn btn-sm btn-ghost" onClick={() => remove(s.newsId)}>
                      使わない
                    </button>
                  </div>
                </div>
              ))}
          </section>
        ))}
      </div>
    </div>
  );
}
