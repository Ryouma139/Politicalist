// モックデータ（src/lib/repository/mock-data.ts）を DB に入れる。実行は scripts/seed-demo.ts から。
// 画面の表示がモック版と同じになるように入れる。ただし、次の値は実際の行の数と一致しない（サンプルのため）:
//   - 作品のいいね数・クリエイターのフォロワー数：いいね・フォローの行は作らず、件数だけを入れる
//   - 議論テーマの票：ユーザーと結び付かない票（user_id = NULL）として入れる
// そのため、件数のずれを直すバッチ（docs/batch-jobs.md の B3）を動かすと、いいね数とフォロワー数が 0 に戻る。

import type { JSONValue, Sql } from "postgres";
import * as data from "../../src/lib/repository/mock-data";
import type { Role, Source } from "../../src/lib/types";

export interface DemoAuthUser {
  key: string; // モックのユーザーID（u-member など）
  email: string;
  displayName: string;
  demoNote: string;
  demoOrder: number;
}

/** Supabase Auth にユーザーを作り、その ID を返す（作ると public.users もトリガーで作られる） */
export type CreateAuthUser = (u: DemoAuthUser) => Promise<string>;

const DAY_MS = 24 * 60 * 60 * 1000;
const JST_MS = 9 * 60 * 60 * 1000;

/** 日本時間の今日から offset 日後の日付（YYYY-MM-DD） */
function jstDate(offsetDays: number): string {
  return new Date(Date.now() + JST_MS + offsetDays * DAY_MS).toISOString().slice(0, 10);
}

/** モックの日付（YYYY-MM-DD または ISO）を timestamptz に入れられる形にする */
function toTimestamp(s: string): string {
  return s.length === 10 ? `${s}T00:00:00+09:00` : s;
}

export function demoEmail(key: string) {
  return `demo-${key.replace(/^u-/, "")}@example.com`;
}

export async function seedDemoData(sql: Sql, createAuthUser: CreateAuthUser, log: (msg: string) => void = console.log) {
  const [{ n }] = await sql<{ n: number }[]>`select count(*)::int as n from issues`;
  if (n > 0) {
    throw new Error(
      "issues にすでにデータがあります。入れ直す場合は DB を作り直してください（supabase db reset、またはテーブルを空にする）。",
    );
  }

  // 1. ユーザー（Supabase Auth）。トランザクションの外で作る
  const userIds = new Map<string, string>();
  for (const [i, u] of data.users.entries()) {
    const id = await createAuthUser({
      key: u.id,
      email: demoEmail(u.id),
      displayName: u.name,
      demoNote: u.demoNote ?? "",
      demoOrder: i,
    });
    userIds.set(u.id, id);
  }
  log(`ユーザー ${userIds.size}件`);

  await sql.begin(async (tx) => {
    const uid = (key: string) => {
      const id = userIds.get(key);
      if (!id) throw new Error(`unknown user ${key}`);
      return id;
    };

    // ユーザーの役割（サインアップ時は member で作られる）
    for (const u of data.users) {
      await tx`update users set role = ${u.role satisfies Role}::user_role, display_name = ${u.name} where id = ${uid(u.id)}`;
    }

    // 2. カテゴリ（seed.sql と同じ内容。未実行でも入るように）
    for (const [i, c] of data.categories.entries()) {
      await tx`
        insert into categories (id, name, sort_order) values (${c.id}, ${c.name}, ${i + 1})
        on conflict (id) do update set name = excluded.name, sort_order = excluded.sort_order
      `;
    }

    // 3. 出典。同じ内容の出典は1行にまとめ、社会問題と作品で共有する
    const sourceIds = new Map<string, string>();
    const sourceId = async (s: Source) => {
      const key = JSON.stringify([s.title, s.publisher, s.url, s.publishedAt]);
      let id = sourceIds.get(key);
      if (!id) {
        const [r] = await tx<{ id: string }[]>`
          insert into sources (title, publisher, url, published_at)
          values (${s.title}, ${s.publisher || null}, ${s.url}, ${s.publishedAt ? s.publishedAt.slice(0, 10) : null}::date)
          returning id
        `;
        id = r.id;
        sourceIds.set(key, id);
      }
      return id;
    };

    // 4. 社会問題
    const issueIds = new Map<string, string>();
    for (const issue of data.issues) {
      const srcIds: string[] = [];
      for (const s of issue.sources) srcIds.push(await sourceId(s));
      const content = {
        background: issue.background,
        keyStats: issue.keyStats.map(({ sourceIndex, ...st }) =>
          sourceIndex !== undefined && srcIds[sourceIndex] ? { ...st, sourceId: srcIds[sourceIndex] } : st,
        ),
        keyPoints: issue.keyPoints,
        timeline: issue.timeline,
        positions: issue.positions,
      };
      const [r] = await tx<{ id: string }[]>`
        insert into issues (slug, title, summary, description, category_id, content, status, created_at, updated_at)
        values (${issue.slug}, ${issue.title}, ${issue.summary}, ${issue.description}, ${issue.categoryId},
                ${tx.json(content as unknown as JSONValue)}, 'published', ${toTimestamp(issue.createdAt)}, ${toTimestamp(issue.updatedAt)})
        returning id
      `;
      issueIds.set(issue.id, r.id);
      for (const [i, sid] of srcIds.entries()) {
        await tx`insert into issue_sources (issue_id, source_id, sort_order) values (${r.id}, ${sid}, ${i}) on conflict do nothing`;
      }
      for (const tag of issue.tags) {
        const [t] = await tx<{ id: string }[]>`
          insert into tags (name) values (${tag}) on conflict (name) do update set name = excluded.name returning id
        `;
        await tx`insert into issue_tags (issue_id, tag_id) values (${r.id}, ${t.id}) on conflict do nothing`;
      }
      // 注目度の日次データ。リポジトリは「日本時間の昨日までの30日」を読むので、その日付で入れる
      const days = issue.metrics.views.length;
      for (let d = 0; d < days; d++) {
        await tx`
          insert into issue_daily_metrics (issue_id, date, views, posts, comments, mentions)
          values (${r.id}, ${jstDate(d - days)}::date, ${issue.metrics.views[d]}, ${issue.metrics.posts[d]},
                  ${issue.metrics.comments[d]}, ${issue.metrics.mentions[d]})
        `;
      }
    }
    // updated_at のトリガーは更新のときだけ動くので、ここで入れた日付がそのまま残る
    const iid = (key: string) => {
      const id = issueIds.get(key);
      if (!id) throw new Error(`unknown issue ${key}`);
      return id;
    };
    for (const issue of data.issues) {
      for (const [i, rel] of issue.relatedIssueIds.entries()) {
        if (!issueIds.has(rel)) continue;
        await tx`
          insert into issue_relations (issue_id, related_issue_id, sort_order) values (${iid(issue.id)}, ${iid(rel)}, ${i})
          on conflict do nothing
        `;
      }
    }
    log(`社会問題 ${issueIds.size}件`);

    // 5. クリエイターと作成権限
    const creatorIds = new Map<string, string>();
    for (const c of data.creators) {
      const owner = data.users.find((u) => u.creatorId === c.id);
      if (!owner) throw new Error(`creator ${c.id} has no user`);
      const [r] = await tx<{ id: string }[]>`
        insert into creators (user_id, name, initial, bio, follower_count)
        values (${uid(owner.id)}, ${c.name}, ${c.initial}, ${c.bio}, ${c.followers})
        returning id
      `;
      creatorIds.set(c.id, r.id);
      await tx`
        insert into creator_permissions (creator_id, verified_at, review_requested, suspended, note)
        values (${r.id}, ${c.permission.verifiedAt}, ${c.permission.reviewRequested}, ${c.permission.suspended}, ${c.permission.note ?? null})
      `;
    }
    const cid = (key: string) => {
      const id = creatorIds.get(key);
      if (!id) throw new Error(`unknown creator ${key}`);
      return id;
    };
    log(`クリエイター ${creatorIds.size}件`);

    // 6. 作品。コメント数は、後で入れるコメントの分を引いておく（コメントを入れるとトリガーで増えるため）
    const workIds = new Map<string, string>();
    for (const w of data.works) {
      const seeded = data.comments.filter((c) => c.workId === w.id).length;
      const [r] = await tx<{ id: string }[]>`
        insert into works (title, type, description, issue_id, creator_id, status, ai_generated, editors_pick,
                           like_count, comment_count, published_at, created_at)
        values (${w.title}, ${w.type}, ${w.description}, ${iid(w.issueId)}, ${cid(w.creatorId)}, ${w.status}::work_status,
                ${w.aiGenerated}, ${w.editorsPick}, ${w.likes}, ${Math.max(0, w.comments - seeded)},
                ${toTimestamp(w.publishedAt)}, ${toTimestamp(w.publishedAt)})
        returning id
      `;
      workIds.set(w.id, r.id);
      for (const [i, s] of w.sources.entries()) {
        await tx`
          insert into work_sources (work_id, source_id, sort_order) values (${r.id}, ${await sourceId(s)}, ${i})
          on conflict do nothing
        `;
      }
    }
    const wid = (key: string) => {
      const id = workIds.get(key);
      if (!id) throw new Error(`unknown work ${key}`);
      return id;
    };
    log(`作品 ${workIds.size}件、出典 ${sourceIds.size}件`);

    // 7. コメント
    for (const c of data.comments) {
      await tx`
        insert into comments (work_id, user_id, body, created_at)
        values (${wid(c.workId)}, ${uid(c.userId)}, ${c.body}, ${c.createdAt})
      `;
    }

    // 8. 議論テーマ。過去のテーマにも票を入れるため、受付期間のチェックを一時的に止める
    await tx`alter table poll_votes disable trigger poll_votes_check_open`;
    let votes = 0;
    for (const p of data.polls) {
      const [poll] = await tx<{ id: string }[]>`
        insert into polls (title, question, starts_at, ends_at) values (${p.title}, ${p.question}, ${p.startsAt}, ${p.endsAt})
        returning id
      `;
      for (const [i, o] of p.options.entries()) {
        const [opt] = await tx<{ id: string }[]>`
          insert into poll_options (poll_id, label, is_other, sort_order) values (${poll.id}, ${o.label}, ${o.isOther ?? false}, ${i})
          returning id
        `;
        for (const issueKey of o.issueIds) {
          await tx`insert into poll_option_issues (option_id, issue_id) values (${opt.id}, ${iid(issueKey)})`;
        }
        if (o.votes > 0) {
          await tx`
            insert into poll_votes (poll_id, option_id, user_id, created_at)
            select ${poll.id}, ${opt.id}, null, ${p.startsAt}::timestamptz from generate_series(1, ${o.votes}::int)
          `;
          votes += o.votes;
        }
      }
    }
    await tx`alter table poll_votes enable trigger poll_votes_check_open`;
    log(`議論テーマ ${data.polls.length}件、票 ${votes}件`);

    // 9. 特集
    const f = data.feature;
    const featureIssue = data.issues.find((i) => i.slug === f.issueSlug);
    await tx`
      insert into features (label, title_lines, lead, category_ids, issue_id, work_id, published_at)
      values (${f.label}, ${f.title}, ${f.lead}, ${f.categoryIds}, ${featureIssue ? iid(featureIssue.id) : null},
              ${workIds.get(f.workId) ?? null}, ${toTimestamp(f.publishedAt)})
    `;

    // 10. ニュース
    for (const item of data.news) {
      const [r] = await tx<{ id: string }[]>`
        insert into news_items (title, published_at, issue_id, status) values (${item.title}, ${toTimestamp(item.publishedAt)}, ${iid(item.issueId)}, 'approved')
        returning id
      `;
      for (const w of item.relatedWorkIds) {
        await tx`insert into news_item_works (news_id, work_id) values (${r.id}, ${wid(w)})`;
      }
    }

    // 11. 投稿の記録（課金判定用）。作品に紐づかない分は、取り下げ済みの投稿という扱い
    for (const s of data.submissions) {
      await tx`
        insert into submissions (creator_id, work_id, type, submitted_at)
        values (${cid(s.creatorId)}, ${s.workId ? wid(s.workId) : null}, ${s.type}, ${toTimestamp(s.submittedAt)})
      `;
    }
    log(`投稿の記録 ${data.submissions.length}件`);

    // 12. いいねの累計の初期値（サンプルの作品のいいね数の合計）
    const total = data.works.reduce((sum, w) => sum + w.likes, 0);
    await tx`
      insert into site_counters (key, value) values ('cumulative_likes', ${total})
      on conflict (key) do update set value = excluded.value, updated_at = now()
    `;
    log(`いいねの累計 ${total}`);
  });
}
