-- =============================================================================
-- 基本データ（本番・開発の両方で必要）
-- supabase db reset ではマイグレーションの後に自動で実行される。
-- 本番（リモート）には SQL Editor で一度実行する。何度実行しても同じ結果になる。
-- =============================================================================


-- 社会問題カテゴリ（src/lib/format.ts の categoryNames と同じ）
insert into categories (id, name, sort_order) values
  ('politics',        '政治・行政',       1),
  ('economy',         '経済・税',         2),
  ('labor',           '労働・働き方',     3),
  ('social-security', '社会保障',         4),
  ('education',       '教育・子育て',     5),
  ('environment',     '環境・エネルギー', 6),
  ('technology',      'テクノロジー・AI', 7),
  ('international',   '国際情勢',         8),
  ('media',           'メディア',         9)
on conflict (id) do update set name = excluded.name, sort_order = excluded.sort_order;

-- いいねの累計の初期値。本番を空から始める場合は 0 のまま。
-- サンプルデータの作品を入れる場合は、そのいいね数の合計（現在 181,289）を設定する:
--   update site_counters set value = 181289 where key = 'cumulative_likes';
insert into site_counters (key, value) values ('cumulative_likes', 0)
on conflict (key) do nothing;

