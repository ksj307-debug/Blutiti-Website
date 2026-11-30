import { loginSchema, emailsInCell } from "@/lib/mypage-schemas";
import { ipHash, setMypageSession } from "@/lib/mypage-session";
import { MSG, fail, json, readJson } from "@/lib/mypage-http";
import { logDbError, supabaseServer } from "@/lib/supabase-server";

/**
 * POST /api/mypage/login  { email, phone4 }
 * - 촬영 파일 받을 이메일(bookings.email_files, 시트 F열. 대소문자·앞뒤 공백 무시) + 전화번호 뒷 4자리(D열)가 같고,
 *   취소되지 않은 예약 (기간 제한 없음)
 * - 2026-11-28 네이버 예약에서 이름을 받지 못해 바꿈. 예전: 이름 + 뒷 4자리
 * - 찾으면 세션 쿠키(예약번호 목록, 2시간) 발급
 * - 못 찾으면 무엇이 틀렸는지 구분하지 않고 한 가지 메시지
 * - 시도 제한: IP 해시 기준 10분 안에 5회 실패하면 429. 하루 지난 기록은 정리
 */
const WINDOW_MS = 10 * 60 * 1000;
const MAX_FAILS = 5;
const KEEP_MS = 24 * 60 * 60 * 1000;

export async function POST(request: Request) {
  const parsed = loginSchema.safeParse(await readJson(request));
  if (!parsed.success) return fail(400, "이메일과 휴대폰 번호 뒷 4자리를 확인해 주세요");
  const { email, phone4 } = parsed.data;

  const db = supabaseServer();
  const now = Date.now();
  const hash = ipHash(request);

  // 하루 지난 시도 기록 정리 → 최근 10분 실패 횟수 확인
  const cleanup = await db.from("login_attempts").delete().lt("attempted_at", new Date(now - KEEP_MS).toISOString());
  if (cleanup.error) logDbError("login_attempts 정리", cleanup.error);

  const recent = await db
    .from("login_attempts")
    .select("id", { count: "exact", head: true })
    .eq("ip_hash", hash)
    .gte("attempted_at", new Date(now - WINDOW_MS).toISOString());
  if (recent.error) {
    logDbError("login_attempts 조회", recent.error);
    return fail(500, MSG.server);
  }
  if ((recent.count ?? 0) >= MAX_FAILS) return fail(429, MSG.tooMany);

  // expires_at(사진 다운로드 마감일)은 로그인 판단에 쓰지 않음 → 조회하지 않음
  // 뒷 4자리로 먼저 좁히고 이메일은 서버에서 같은지 비교 (이메일의 '_'·'%' 가 검색 기호로 해석되지 않게 DB 검색에 넣지 않음)
  const found = await db.from("bookings").select("booking_no, naver_status, email_files").eq("phone_last4", phone4);
  if (found.error) {
    logDbError("bookings 조회", found.error);
    return fail(500, MSG.server);
  }

  // 취소된 예약만 제외. 오래된 예약(사진 다운로드 마감이 지난 예약)도 로그인·조회 가능 (기간 제한 없음)
  // (사진 링크는 /api/mypage/bookings 에서 빼고 보냄). 예전: 보관 기간이 지난 예약은 로그인 대상에서 제외
  const bookingNos = (found.data ?? [])
    // email_files('촬영파일 이메일(입력)' 열)만 비교. '이메일(예약자정보)'은 시간이 지나면 가려져서 쓰지 않음
    // 한 칸에 여러 개('a@x.com / b@x.com')면 하나만 같아도 됨 (2026-11-30. 예전: normalizeEmail(b.email_files) === email)
    .filter((b) => emailsInCell(b.email_files).includes(email))
    .filter((b) => !(b.naver_status ?? "").includes("취소"))
    .map((b) => b.booking_no as string);

  if (bookingNos.length === 0) {
    const logged = await db.from("login_attempts").insert({ ip_hash: hash });
    if (logged.error) logDbError("login_attempts 기록", logged.error);
    return fail(401, MSG.notFound);
  }

  await setMypageSession(bookingNos);
  return json({ ok: true, count: bookingNos.length });
}
