import { NextResponse, type NextRequest } from "next/server";
import { getRepository } from "@/lib/repository";

/**
 * 作品・社会問題のページの閲覧を数える（docs/trends.md 2章）。
 * ページを表示したブラウザが1回だけ呼ぶ（components/ViewTracker.tsx）。リンクの先読みでは呼ばれないので数えない。
 * 数えないもの:
 *   - 同じブラウザで、同じページを30分以内にもう一度開いたもの（Cookie で覚える）
 *   - 検索エンジンなどのボット（User-Agent で判定）
 */
const COOKIE = "recent_views";
const WINDOW_MS = 30 * 60 * 1000;
const MAX_ENTRIES = 50;
const BOT_RE = /bot|crawl|spider|slurp|facebookexternalhit|preview|headless|lighthouse|curl|wget|python-requests/i;

type Entry = { k: string; t: number };

function readRecent(req: NextRequest, now: number): Entry[] {
  try {
    const raw = req.cookies.get(COOKIE)?.value;
    const list = raw ? (JSON.parse(raw) as Entry[]) : [];
    return Array.isArray(list) ? list.filter((e) => typeof e?.k === "string" && now - e.t < WINDOW_MS) : [];
  } catch {
    return [];
  }
}

export async function POST(req: NextRequest) {
  let body: { kind?: unknown; id?: unknown };
  try {
    body = await req.json();
  } catch {
    return new NextResponse(null, { status: 400 });
  }
  const kind = body.kind === "work" || body.kind === "issue" ? body.kind : null;
  const id = typeof body.id === "string" && body.id.length <= 64 ? body.id : null;
  if (!kind || !id) return new NextResponse(null, { status: 400 });

  if (BOT_RE.test(req.headers.get("user-agent") ?? "")) return new NextResponse(null, { status: 204 });

  const now = Date.now();
  const key = `${kind}:${id}`;
  const recent = readRecent(req, now);
  if (recent.some((e) => e.k === key)) return new NextResponse(null, { status: 204 });

  try {
    await getRepository().recordView(kind, id);
  } catch (e) {
    // 閲覧数を数えられなくても、ページの表示には影響させない
    console.warn("[views] 閲覧数を記録できませんでした", e);
    return new NextResponse(null, { status: 204 });
  }

  const res = new NextResponse(null, { status: 204 });
  res.cookies.set(COOKIE, JSON.stringify([...recent, { k: key, t: now }].slice(-MAX_ENTRIES)), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: WINDOW_MS / 1000,
  });
  return res;
}
