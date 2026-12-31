import { ORDER_ITEMS } from "@/lib/mypage-config";

/**
 * 베스트 컷 월드컵(/select): 구매 내역 → 고를 사진 수
 * - 예약 때 산 것: bookings.options ('패키지 셀프촬영 1, [무료보정] 리뷰 등록 1, 인화 추가 5x7 인치 (1장) 2')
 * - 촬영 후 산 것: responses(order).items (이름만 있고 수량 없음 → 1개)
 * 사진을 고를 필요가 없는 항목(인원 추가·레터링·고화질 원본 등)은 need 없이 이름만 보여줌
 */
export type NeedKey = "pkg" | "retouch" | "review" | "print" | "idphoto" | "f4" | "f9" | "poster";
export type PurchaseItem = { name: string; qty: number; need: NeedKey | null; from: "booking" | "order" };
export type PurchaseNeed = Record<NeedKey, number>;

/** 패키지 1개 = 보정 2컷 · 인화 2장 (lib/products.ts) */
const PACKAGE_PHOTOS = 2;

function needOf(name: string): NeedKey | null {
  if (/9컷/.test(name)) return "f9";
  if (/4컷/.test(name)) return "f4";
  if (/포스터/.test(name)) return "poster"; // 1세트 = 사진 3장
  if (/무료\s*보정/.test(name)) return "review";
  if (/(증명|프로필).*보정/.test(name)) return "idphoto";
  if (/보정\s*추가/.test(name)) return "retouch";
  if (/인화\s*추가|^인화$/.test(name)) return "print";
  if (/패키지/.test(name)) return "pkg";
  if (/재방문/.test(name)) return "f4"; // 재방문 혜택 = 4컷 프레임 파일 (lib/options.ts FREE_BENEFITS)
  return null;
}

/** '인화 추가 5x7 인치 (1장) 2' → 이름 '인화 추가 5x7 인치 (1장)', 수량 2. 수량이 없으면 1 */
function parseOption(raw: string): { name: string; qty: number } | null {
  const text = raw.trim();
  if (!text) return null;
  const m = text.match(/^(.*?)\s(\d{1,2})\s*(\(.*)?$/);
  if (!m) return { name: text, qty: 1 };
  return { name: [m[1], m[3]].filter(Boolean).join(" ").trim(), qty: Number(m[2]) };
}

export function readPurchase(options: string | null, orderItems: string[]): { items: PurchaseItem[]; need: PurchaseNeed } {
  const items: PurchaseItem[] = [];
  for (const part of (options ?? "").split(/[,\n](?![^(]*\))/)) {
    const o = parseOption(part);
    if (o && o.qty > 0) items.push({ ...o, need: needOf(o.name), from: "booking" });
  }
  const known = new Set<string>([...ORDER_ITEMS.map((o) => o.name), "보정 추가", "인화", "액자"]);
  for (const name of orderItems) if (known.has(name)) items.push({ name, qty: 1, need: needOf(name), from: "order" });

  const need: PurchaseNeed = { pkg: 0, retouch: 0, review: 0, print: 0, idphoto: 0, f4: 0, f9: 0, poster: 0 };
  for (const it of items) if (it.need) need[it.need] += it.need === "pkg" ? it.qty * PACKAGE_PHOTOS : it.qty;
  return { items, need };
}
