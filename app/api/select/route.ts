/**
 * 베스트 컷 월드컵 (베타, 2026-12) — /select 페이지가 부르는 API
 * - 사진 목록·보정 요청은 사장님 구글 계정의 Apps Script 웹앱(PhotoSelect.gs)이 처리하고, 여기서는 그대로 전달만 함
 * - Vercel 환경변수 PHOTO_SELECT_API_URL = Apps Script 웹앱 주소(https://script.google.com/macros/s/.../exec)
 * GET  /api/select?folder=<드라이브 폴더 ID>  → { ok, files:[{ id, name, th, t, w, h }] }
 * POST /api/select  { action: 'request', data }  → { ok }
 */
const FOLDER_RE = /^[\w-]{10,100}$/;
const MAX_BODY = 200_000;

function upstream() {
  const u = process.env.PHOTO_SELECT_API_URL;
  return u && u.startsWith("https://script.google.com/") ? u : null;
}

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function GET(req: Request) {
  const base = upstream();
  if (!base) return json({ ok: false, error: "아직 준비 중이에요" }, 503);
  const folder = new URL(req.url).searchParams.get("folder") ?? "";
  if (!FOLDER_RE.test(folder)) return json({ ok: false, error: "폴더 링크가 올바르지 않아요" }, 400);
  try {
    const r = await fetch(`${base}?action=list&folder=${encodeURIComponent(folder)}`, { cache: "no-store", redirect: "follow" });
    const data = await r.json();
    return json(data, data?.ok ? 200 : 400);
  } catch {
    return json({ ok: false, error: "사진 목록을 가져오지 못했어요" }, 502);
  }
}

export async function POST(req: Request) {
  const base = upstream();
  if (!base) return json({ ok: false, error: "아직 준비 중이에요" }, 503);
  const text = await req.text();
  if (text.length > MAX_BODY) return json({ ok: false, error: "요청이 너무 커요" }, 413);
  let body: { action?: string; data?: unknown };
  try { body = JSON.parse(text); } catch { return json({ ok: false, error: "잘못된 요청이에요" }, 400); }
  if (body?.action !== "request" || typeof body.data !== "object") return json({ ok: false, error: "잘못된 요청이에요" }, 400);
  try {
    // Apps Script 웹앱은 POST 후 302 로 결과 주소를 돌려줌 → fetch 가 따라가서 JSON 을 받음
    const r = await fetch(base, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ action: "request", data: body.data }),
      redirect: "follow",
      cache: "no-store",
    });
    const data = await r.json();
    return json(data, data?.ok ? 200 : 400);
  } catch {
    return json({ ok: false, error: "요청을 보내지 못했어요" }, 502);
  }
}
