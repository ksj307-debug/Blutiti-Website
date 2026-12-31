import { getMypageSession } from "@/lib/mypage-session";
import { MSG, fail, json } from "@/lib/mypage-http";
import { readPurchase } from "@/lib/select-purchase";
import { logDbError, supabaseServer } from "@/lib/supabase-server";

/**
 * GET /api/select/purchase?folder=<드라이브 폴더 ID>
 * - 베스트 컷 월드컵 마지막 단계에 구매 내역을 보여주기 위한 조회 (읽기만 함)
 * - 마이페이지 로그인 세션에 있는 예약 중, 사진링크가 이 폴더인 예약만. 로그인 전이면 401
 * - 반환: 구매 항목 이름·수량과 고를 사진 수만 · SNS 활용 동의·리뷰 이벤트 신청 여부만 (이름·연락처·금액은 반환하지 않음)
 */
const FOLDER_RE = /^[\w-]{10,100}$/;
const FOLDER_IN_URL = /\/folders\/([\w-]+)/;

export async function GET(req: Request) {
  const folder = new URL(req.url).searchParams.get("folder") ?? "";
  if (!FOLDER_RE.test(folder)) return fail(400, MSG.badRequest);
  const bookingNos = await getMypageSession();
  if (!bookingNos) return fail(401, MSG.unauthorized);

  const db = supabaseServer();
  const bookings = await db.from("bookings").select("booking_no, options, photo_url").in("booking_no", bookingNos);
  if (bookings.error) {
    logDbError("구매 내역 bookings 조회", bookings.error);
    return fail(500, MSG.server);
  }
  const booking = (bookings.data ?? []).find((b) => (b.photo_url as string | null)?.match(FOLDER_IN_URL)?.[1] === folder);
  if (!booking) return fail(404, MSG.notFound);

  // 종류별 최신 답변 1건: order = 촬영 후 추가 구매, select = 셀렉 탭(SNS 활용 동의 체크)
  const latest = (type: "order" | "select") =>
    db.from("responses").select("content").eq("booking_no", booking.booking_no).eq("type", type).order("created_at", { ascending: false }).limit(1).maybeSingle();
  const [order, select] = await Promise.all([latest("order"), latest("select")]);
  if (order.error || select.error) {
    logDbError("구매 내역 responses 조회", (order.error ?? select.error)!);
    return fail(500, MSG.server);
  }
  const raw = (order.data?.content as { items?: unknown } | undefined)?.items;
  const orderItems = Array.isArray(raw) ? raw.filter((v): v is string => typeof v === "string") : [];
  const purchase = readPurchase(booking.options, orderItems);
  // 예약 때 또는 셀렉 탭에서 SNS 활용에 동의했는지 (아니면 게임에서 무료 고화질 원본 혜택을 안내)
  const picked = select.data?.content as { sns_consent?: unknown; review_event_files?: unknown } | undefined;
  const sns =
    picked?.sns_consent === true ||
    purchase.items.some((it) => /SNS.*동의/.test(it.name) && !/[비미]동의/.test(it.name));
  // 네이버 리뷰 이벤트를 예약 때 또는 셀렉 탭에서 신청했는지
  const review = purchase.need.review > 0 || (typeof picked?.review_event_files === "string" && picked.review_event_files.trim() !== "");
  return json({ ok: true, ...purchase, sns, review });
}
