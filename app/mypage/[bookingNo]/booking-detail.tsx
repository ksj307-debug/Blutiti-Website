"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  AFTER_APPROVE_STAGE,
  PROGRESS_STAGES,
  RESPONSE_MAX_CHARS,
  SECOND_REVIEW_STAGE,
  isReviewStage,
  type ResponseType,
} from "@/lib/mypage-schemas";
import { ORDER_ITEMS, ORDER_NOTICE, PHOTO_KEEP_DAYS, REVIEW_TEXT, SELECT_QUESTIONS, SELECT_SUBMIT_NOTE, won } from "@/lib/mypage-config";
import { planKind, productLabel } from "@/lib/mypage-labels";
import {
  FALLBACK_ERROR,
  Head,
  StatusView,
  readError,
  stageIndex,
  submittedAt,
  useMypageBookings,
  visitDate,
  visitTime,
  type Booking,
  type InquiryContent,
  type Latest,
  type LegacySelectContent,
  type OrderContent,
  type SelectContent,
} from "../mypage-shared";
import { PhotoGuide } from "./photo-guide";

/**
 * 예약 상세 (/mypage/[예약번호])
 * - 위: '← 목록으로' / 날짜·상품·옵션
 * - 진행 상태 7단계 (번호 + 이름) + 주석 '가성비 고객은 1, 2, 7만 제공'
 * - 사진 다운로드 (구글 드라이브 로고). 없으면 비활성 + 준비 중 안내 + 보관 기간
 * - 탭: [보정본 확인] / 셀렉(질문 6개) / 추가 구매(예전: 촬영 후 추가 구매) (코발트 = 열린 탭의 제출·완료 버튼 한 곳)
 *   보정본 확인 탭은 진행상태가 '보정본 확인'일 때만 맨 왼쪽에 보이고 처음 열림 (2026-11-20)
 *   이때 사진 버튼 이름도 '보정본 다운로드' (링크는 같은 사진링크)
 *   문의 탭은 화면에서 뺌 (API·DB 의 inquiry 타입과 기존 문의 데이터는 그대로, InquiryForm 코드 보관)
 */
type TabId = "review" | Exclude<ResponseType, "inquiry" | "approve" | "revision">;
const TABS: { id: TabId; label: string }[] = [
  { id: "select", label: "셀렉" },
  { id: "order", label: "추가 구매" }, // 예전 이름: 추가 주문 → 촬영 후 추가 구매 → 2026-11-29 추가 구매 (저장 type 'order' 그대로)
  // 예전: { id: "inquiry", label: "문의" } → 2026-11 화면에서 뺌
];
/** 진행상태가 '보정본 확인'일 때만 맨 앞에 붙는 탭 */
const REVIEW_TAB: { id: TabId; label: string } = { id: "review", label: "보정본 확인" };

export function BookingDetail() {
  const params = useParams<{ bookingNo: string }>();
  const bookingNo = decodeURIComponent(params.bookingNo ?? "");
  const router = useRouter();
  const { state, load } = useMypageBookings();
  const booking = state.kind === "ready" ? state.bookings.find((b) => b.booking_no === bookingNo) : undefined;

  // 로그인 전이거나, 세션에 없는 예약번호면 목록(/mypage)으로
  const leave = state.kind === "login" || (state.kind === "ready" && !booking);
  useEffect(() => {
    if (leave) router.replace("/mypage");
  }, [leave, router]);

  if (state.kind === "checking" || state.kind === "error") return <StatusView state={state} onRetry={() => load()} />;
  if (!booking) {
    return (
      <div className="mp-narrow">
        <Head title="My Page" />
        <p className="muted" role="status">
          예약 목록으로 이동하고 있어요.
        </p>
      </div>
    );
  }
  return <Detail booking={booking} onExpired={() => router.replace("/mypage")} />;
}

function Detail({ booking: b, onExpired }: { booking: Booking; onExpired: () => void }) {
  // 진행상태: 완료·수정 요청을 보내면 서버가 바꾼 값으로 화면도 바로 바꿈 (2026-11-30)
  const [progress, setProgress] = useState(b.progress);
  // 보정본 확인 탭: '보정본 확인'·'보정본 2차 전달' 단계, 또는 완료 직후('인화·발송' + 완료 기록)에도 보여 완료 안내를 남김
  // 한 번 보이면 이 화면에서는 계속 보임 (완료·수정 요청 뒤에도 결과 확인). 예전: progress === '보정본 확인'일 때만
  const [isReview] = useState(isReviewStage(b.progress) || (!!b.responses.approve && b.progress === AFTER_APPROVE_STAGE));
  const tabs = isReview ? [REVIEW_TAB, ...TABS] : TABS;
  const [tab, setTab] = useState<TabId>(isReview ? "review" : "select");
  const [responses, setResponses] = useState(b.responses);
  const photo = safeUrl(b.photo_url);
  const id = `mp-b-${b.booking_no}`;

  return (
    <div className="mp-list">
      <Link className="btn mp-back" href="/mypage">
        <span aria-hidden="true">←</span> 목록으로
      </Link>

      <article className="mp-card" aria-labelledby="mp-h">
        <header className="mp-card-head">
          <p className="eyebrow">MY PAGE</p>
          <h1 id="mp-h" className="t-kr num">
            {b.visit_at ? visitDate(b.visit_at) : "이용일 확인 중"}
            {b.visit_at && <span className="mp-time"> {visitTime(b.visit_at)}</span>}
          </h1>
          {/* '베이직 컬러 · 패키지' (lib/mypage-labels.ts, 목록과 같은 함수). 예전: product 원문 */}
          {productLabel(b.product, b.options) && <p className="mp-product">{productLabel(b.product, b.options)}</p>}
          {b.options && <p className="muted mp-options">{b.options}</p>}
          <p className="index">예약번호 {b.booking_no}</p>
        </header>

        <section className="mp-block" aria-label="진행 상태">
          <p className="sub-h">진행 상태</p>
          <Steps progress={progress} />
          {/* 예전: 가성비 고객은 1, 2, 7만 제공 → ※가성비 상품 이용 시 1·2·7 단계만 해당됩니다. (3~6단계 생략) */}
          <p className="cap muted mp-steps-note">※상품 선택 및 이벤트 참여에 따라 위 단계는 달라질 수 있습니다.</p>
        </section>

        <PhotoBlock
          id={id}
          photo={photo}
          downloadExpired={!!b.download_expired}
          label={isReview ? "보정본 다운로드" : "사진 다운로드"}
        />

        <section className="mp-block" aria-label={isReview ? "보정본 확인·셀렉·추가 구매" : "셀렉·추가 구매"}>
          <div className="mp-tabs" role="tablist" aria-label="보내실 내용">
            {tabs.map((t) => (
              <button
                key={t.id}
                id={`${id}-tab-${t.id}`}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                aria-controls={`${id}-panel`}
                className="mp-tab"
                onClick={() => setTab(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-tab-${tab}`} className="mp-panel">
            {tab === "review" ? (
              <ReviewForm
                key="review"
                bookingNo={b.booking_no}
                progress={progress}
                approve={responses.approve ?? null}
                revision={responses.revision ?? null}
                onApproved={(v, next) => {
                  setResponses((r) => ({ ...r, approve: v }));
                  if (next) setProgress(next);
                }}
                onRevised={(v, next) => {
                  setResponses((r) => ({ ...r, revision: v }));
                  if (next) setProgress(next);
                }}
                onExpired={onExpired}
              />
            ) : tab === "select" ? (
              <SelectForm
                key="select"
                bookingNo={b.booking_no}
                isPackage={planKind(b.options) === "패키지"}
                latest={responses.select}
                onSaved={(v) => setResponses((r) => ({ ...r, select: v }))}
                onExpired={onExpired}
              />
            ) : (
              <OrderForm
                key="order"
                bookingNo={b.booking_no}
                latest={responses.order}
                onSaved={(v) => setResponses((r) => ({ ...r, order: v }))}
                onExpired={onExpired}
              />
            )}
          </div>
        </section>
      </article>
    </div>
  );
}

/**
 * 사진 다운로드 (상세 화면에서만. 목록 행에는 기간 표시 없음)
 * - 버튼 바로 아래 같은 자리에 항상: '※사진은 촬영일 기준 30일간 보관해요.'
 * - 준비 중: 비활성 버튼 + '사진을 준비 중이에요.'
 * - 다운로드 가능: 구글 드라이브 링크 (새 창)
 * - 마감 지남: 비활성 모양 버튼(누를 수는 있음). 누르면 아래에 '파일 다운로드 기간이 지났어요.' (서버가 링크를 보내지 않음)
 * 예전: 마감 지나면 버튼 없이 '사진 보관 기간(30일)이 지나…' 문구 / 준비 중에 '사진 파일은 최대 30일 간 보관합니다.' 주석 → 위 주석으로 합침
 */
/** 드라이브 폴더 링크에서 폴더 ID 꺼내기 (https://drive.google.com/drive/folders/<ID>?usp=...) */
function driveFolderId(url: string | null): string | null {
  const m = url?.match(/drive\.google\.com\/drive\/(?:u\/\d+\/)?folders\/([\w-]{10,})/);
  return m ? m[1] : null;
}

function PhotoBlock({
  id,
  photo,
  downloadExpired,
  label,
}: {
  id: string;
  photo: string | null;
  downloadExpired: boolean;
  /** '사진 다운로드' / 진행상태 '보정본 확인'이면 '보정본 다운로드' (2026-11-20) */
  label: string;
}) {
  const [tried, setTried] = useState(false);
  const [shared, setShared] = useState("");
  const noteId = `${id}-photo`;
  return (
    <section className="mp-block mp-photo" aria-label="사진">
      <div className="mp-photo-main">
        {downloadExpired ? (
          <button
            className="btn mp-wide mp-drive is-off"
            type="button"
            aria-disabled="true"
            aria-describedby={noteId}
            onClick={() => setTried(true)}
          >
            <DriveLogo />
            {label}
          </button>
        ) : photo ? (
          <a className="btn mp-wide mp-drive" href={photo} target="_blank" rel="noopener noreferrer" aria-describedby={noteId}>
            <DriveLogo />
            {label}
          </a>
        ) : (
          <button className="btn mp-wide mp-drive" type="button" disabled aria-describedby={noteId}>
            <DriveLogo />
            {label}
          </button>
        )}
        {/* 다운로드 방법 팝업 (2026-12-31): 버튼 바로 아래. 마감이 지나면 숨김 */}
        {!downloadExpired && <PhotoGuide />}
      </div>
      {/* 링크 공유 (2026-12-04): 사진 링크가 있고 기간 안일 때만 누를 수 있음 */}
      <ShareButton url={downloadExpired ? null : photo} onResult={setShared} />
      {/* 베스트 컷 월드컵 (베타, 2026-12): 사진 링크가 드라이브 폴더이고 기간 안일 때만 */}
      {!downloadExpired && driveFolderId(photo) && (
        <a className="btn mp-wide mp-cup" href={`/select?f=${driveFolderId(photo)}`}>
          <TrophyIcon />
          베스트 컷 월드컵
          <span className="mp-cup-beta">BETA</span>
        </a>
      )}
      <div id={noteId} className="mp-photo-notes">
        <p className="cap muted">※사진은 촬영일 기준 {PHOTO_KEEP_DAYS}일간 보관해요.</p>
        {!downloadExpired && photo && <p className="cap muted">※링크를 받은 분은 누구나 사진을 볼 수 있어요.</p>}
        <p className={`cap mp-share-msg${shared === "링크를 복사했어요." ? " mp-sr" : ""}`} role="status">
          {shared}
        </p>
        {!downloadExpired && !photo && <p className="cap muted">사진을 준비 중이에요.</p>}
        {downloadExpired && (
          <p className="cap mp-expired" role="status">
            {tried ? "파일 다운로드 기간이 지났어요." : ""}
          </p>
        )}
      </div>
    </section>
  );
}

/**
 * [링크 공유하기] (2026-12-04)
 * - 휴대폰(터치 화면)이고 공유 창을 쓸 수 있으면: 기본 공유 창 (카카오톡·문자·링크 복사 등)
 * - PC 등: 링크를 클립보드에 복사하고 '링크를 복사했어요.' 안내 (3초)
 * - 공유 창을 닫으면(취소) 아무것도 하지 않음. 링크 값은 로그에 남기지 않음
 */
function ShareButton({ url, onResult }: { url: string | null; onResult: (msg: string) => void }) {
  // 복사 성공: 버튼 자체가 2.5초 동안 '✓ 링크를 복사했어요'로 바뀜 (2026-12-04. 예전: 아래 주석 줄에 작은 글씨만)
  const [copied, setCopied] = useState(false);
  const [animate, setAnimate] = useState(false); // 처음 화면에서는 움직이지 않고, 복사한 뒤부터 바뀔 때만 효과
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      if (copiedTimer.current) clearTimeout(copiedTimer.current);
    },
    [],
  );
  const say = (msg: string) => {
    onResult(msg);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => onResult(""), 3000);
  };
  const share = async () => {
    if (!url) return;
    const touch = typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
    if (touch && typeof navigator.share === "function") {
      try {
        await navigator.share({ title: "블루티티 촬영 사진", url });
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return; // 공유 창을 닫음
        // 공유 창을 못 열면 아래 복사로
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      say("링크를 복사했어요."); // 화면 읽기 프로그램용 (화면에는 버튼이 바뀌어 보임)
      setAnimate(true);
      setCopied(true);
      if (copiedTimer.current) clearTimeout(copiedTimer.current);
      copiedTimer.current = setTimeout(() => setCopied(false), 2500);
    } catch {
      say("링크를 복사하지 못했어요. 사진 다운로드 버튼을 길게 눌러 링크를 복사해 주세요.");
    }
  };
  return (
    <button className={`btn mp-wide mp-share${copied ? " is-copied" : ""}`} type="button" disabled={!url} onClick={() => void share()}>
      {/* key 가 바뀌면 내용이 살짝 떠오르며 바뀜 (CSS mp-share-in) */}
      <span key={copied ? "done" : "idle"} className={`mp-share-face${animate ? " is-anim" : ""}`}>
        {copied ? <CheckIcon /> : <ShareIcon />}
        {copied ? "링크를 복사했어요" : "링크 공유하기"}
      </span>
    </button>
  );
}

/** 복사 완료 체크 (단색 1.5px 선, 18px) */
function CheckIcon() {
  return (
    <svg className="mp-share-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M5 12.5 10 17.5 19 7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** 공유 아이콘 (점 3개 + 선, 단색 1.5px 선, 18px. 드라이브 로고와 같은 크기·간격) */
function ShareIcon() {
  return (
    <svg className="mp-share-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="18" cy="5.5" r="2.75" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="6" cy="12" r="2.75" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="18" cy="18.5" r="2.75" stroke="currentColor" strokeWidth="1.5" />
      <path d="M8.45 10.7 15.55 6.8M8.45 13.3l7.1 3.9" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

/** 트로피 (베스트 컷 월드컵 버튼. 단색 1.5px 선, 20px) */
function TrophyIcon() {
  return (
    <svg className="mp-share-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M7 3.5h10v6a5 5 0 0 1-10 0z" />
      <path d="M7 5.5H3.75v1.25A3.75 3.75 0 0 0 7.4 10.5M17 5.5h3.25v1.25a3.75 3.75 0 0 1-3.65 3.75" />
      <path d="M12 14.5v3M9 17.5h6l.75 3h-7.5z" />
    </svg>
  );
}

/** 시트에서 온 사진 링크는 http(s) 만 열기 (javascript: 같은 주소 차단) */
function safeUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url.trim());
    return u.protocol === "https:" || u.protocol === "http:" ? u.href : null;
  } catch {
    return null;
  }
}

/** 구글 드라이브 로고 (공식 6색 삼각형 모양 그대로, 18px) */
function DriveLogo() {
  return (
    <svg className="mp-drive-logo" width="18" height="16" viewBox="0 0 87.3 78" aria-hidden="true">
      <path d="m6.6 66.85 3.85 6.65c.8 1.4 1.95 2.5 3.3 3.3l13.75-23.8h-27.5c0 1.55.4 3.1 1.2 4.5z" fill="#0066da" />
      <path d="m43.65 25-13.75-23.8c-1.35.8-2.5 1.9-3.3 3.3l-25.4 44a9.06 9.06 0 0 0 -1.2 4.5h27.5z" fill="#00ac47" />
      <path d="m73.55 76.8c1.35-.8 2.5-1.9 3.3-3.3l1.6-2.75 7.65-13.25c.8-1.4 1.2-2.95 1.2-4.5h-27.502l5.852 11.5z" fill="#ea4335" />
      <path d="m43.65 25 13.75-23.8c-1.35-.8-2.9-1.2-4.5-1.2h-18.5c-1.6 0-3.15.45-4.5 1.2z" fill="#00832d" />
      <path d="m59.8 53h-32.3l-13.75 23.8c1.35.8 2.9 1.2 4.5 1.2h50.8c1.6 0 3.15-.45 4.5-1.2z" fill="#2684fc" />
      <path d="m73.4 26.5-12.7-22c-.8-1.4-1.95-2.5-3.3-3.3l-13.75 23.8 16.15 28h27.45c0-1.55-.4-3.1-1.2-4.5z" fill="#ffba00" />
    </svg>
  );
}

/* ------------------------------------------------------------------
 * 진행 상태 7단계 (가로 스텝, 모바일은 가로 스크롤). 이름 앞에 번호 (1 촬영 완료 ~ 7 완료)
 * ------------------------------------------------------------------ */
function Steps({ progress }: { progress: string | null }) {
  const current = stageIndex(progress);
  const second = progress === SECOND_REVIEW_STAGE;
  const listRef = useRef<HTMLOListElement>(null);

  // 모바일에서 현재 단계가 보이게 가로 스크롤 위치 맞춤 (페이지 세로 스크롤은 건드리지 않음)
  useEffect(() => {
    const list = listRef.current;
    const now = list?.querySelector<HTMLElement>("[aria-current]");
    if (!list || !now || list.scrollWidth <= list.clientWidth) return;
    list.scrollLeft = now.offsetLeft - (list.clientWidth - now.offsetWidth) / 2;
  }, [current]);

  return (
    <ol ref={listRef} className="mp-steps" tabIndex={0} aria-label={`진행 상태: ${current + 1} ${PROGRESS_STAGES[current]}${second ? " 2차" : ""}`}>
      {PROGRESS_STAGES.map((s, i) => (
        <li
          key={s}
          className={i < current ? "is-done" : i === current ? "is-now" : undefined}
          aria-current={i === current ? "step" : undefined}
        >
          <span className="mp-dot" aria-hidden="true" />
          <span className="mp-step-label">
            <span className="mp-step-no num">{i + 1}</span> {s}
            {/* '보정본 2차 전달'은 새 번호 없이 5번 옆에 작게 '2차' (2026-11-30) */}
            {second && i === current && <span className="mp-step-sub">2차</span>}
          </span>
        </li>
      ))}
    </ol>
  );
}

/* ------------------------------------------------------------------
 * 답변 저장 (공통)
 * ------------------------------------------------------------------ */
type Status = { kind: "idle" } | { kind: "pending" } | { kind: "done" } | { kind: "error"; message: string };

/** onSaved 두 번째 값: 서버가 바꾼 진행상태 (완료·수정 요청일 때만, 없으면 null) */
function useSubmit<T>(
  bookingNo: string,
  type: ResponseType,
  onSaved: (v: Latest<T>, progress?: string | null) => void,
  onExpired: () => void,
) {
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const submit = async (content: T) => {
    setStatus({ kind: "pending" });
    try {
      const res = await fetch("/api/mypage/responses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ booking_no: bookingNo, type, content }),
      });
      if (res.status === 401) return onExpired();
      if (!res.ok) return setStatus({ kind: "error", message: await readError(res) });
      const data = (await res.json()) as { created_at: string; progress?: string | null };
      onSaved({ content, created_at: data.created_at }, data.progress ?? null);
      setStatus({ kind: "done" });
    } catch {
      setStatus({ kind: "error", message: FALLBACK_ERROR });
    }
  };
  /** 입력을 고치면 '제출했어요' 문구를 지움 */
  const touch = () => setStatus((s) => (s.kind === "done" || s.kind === "error" ? { kind: "idle" } : s));
  return { status, submit, touch, setStatus };
}

/** 제출 버튼 + 상태 문구 (열린 탭의 제출 버튼 = 화면의 유일한 코발트) */
function SubmitRow({ status, hasPrevious, note }: { status: Status; hasPrevious: boolean; note?: string }) {
  const pending = status.kind === "pending";
  return (
    <div className="mp-submit">
      {/* note: 제출 버튼 옆 안내 (PC 는 버튼 오른쪽, 모바일은 버튼 아래) */}
      <div className="mp-submit-row">
        <button className="btn btn-primary mp-wide" type="submit" disabled={pending}>
          {pending ? "보내는 중이에요" : hasPrevious ? "수정해서 다시 제출하기" : "제출하기"}
        </button>
        {note && <p className="cap muted mp-submit-note">{note}</p>}
      </div>
      <p className={status.kind === "error" ? "err" : "cap muted"} role={status.kind === "error" ? "alert" : "status"}>
        {status.kind === "error" ? status.message : status.kind === "done" ? "제출했어요." : ""}
      </p>
    </div>
  );
}

function PreviousNote({ latest }: { latest: Latest<unknown> }) {
  if (!latest) return null;
  return (
    <p className="mp-prev cap">
      {submittedAt(latest.created_at)}에 제출했어요. 아래 내용을 고쳐서 다시 제출할 수 있어요.
    </p>
  );
}

function CharCount({ used }: { used: number }) {
  return (
    <span className={`index mp-count${used > RESPONSE_MAX_CHARS ? " is-over" : ""}`}>
      {used.toLocaleString("ko-KR")} / {RESPONSE_MAX_CHARS.toLocaleString("ko-KR")}자
    </span>
  );
}

type FormProps<T> = { bookingNo: string; latest: Latest<T>; onSaved: (v: Latest<T>) => void; onExpired: () => void };

/* ------------------------------------------------------------------
 * 셀렉: 질문 6개를 한 번에 제출 (문구는 lib/mypage-config.ts SELECT_QUESTIONS)
 * - 1번(retouch_files)은 패키지 예약만 필수(필수 표시 * 없음), 나머지는 선택. 빈 칸은 저장하지 않음 (2026-11-20)
 * - 가성비 등: 아무것도 적지 않고 체크도 안 했으면 '한 가지 이상' 안내
 * - 예전 형식 { cuts } 답변은 지우거나 바꾸지 않고 위에 '이전 답변'으로 원문 표시 (폼은 빈 상태로 시작)
 * 예전(2026-11 첫 버전): '셀렉한 컷 파일명' 한 칸 → content.cuts
 * ------------------------------------------------------------------ */
type SelectText = Exclude<keyof SelectContent, "sns_consent" | "retouch_files" | "retouch_file_list">;
// 1번(retouch_files)은 사진 한 장 = 한 칸 목록으로 따로 관리 (2026-11-29). 예전: 여기 함께 있던 한 칸 입력
const SELECT_TEXT_KEYS: SelectText[] = ["review_event_files", "option_files", "lettering_request", "retouch_request"];
const FILES_Q = SELECT_QUESTIONS.find((q) => q.kind === "files");
const FILES_MIN = FILES_Q?.kind === "files" ? FILES_Q.minRows : 2;
/** 1번 칸 수 상한 (서버 zod 와 같음) */
const FILES_MAX = 50;
/** 이전 답변 → 칸 목록. 새 형식은 목록 그대로, 예전 '12, 35' 한 줄은 쉼표·줄바꿈으로 나눔. 최소 칸 수는 채움 */
function initialFiles(prev: SelectContent | undefined): string[] {
  const list = prev?.retouch_file_list?.length
    ? prev.retouch_file_list
    : (prev?.retouch_files ?? "").split(/[,\n]/).map((v) => v.trim()).filter(Boolean);
  return [...list, ...Array<string>(Math.max(0, FILES_MIN - list.length)).fill("")];
}
const isNewSelect = (c: unknown): c is SelectContent => !!c && typeof c === "object" && "retouch_files" in c;
const isLegacySelect = (c: unknown): c is LegacySelectContent => !!c && typeof c === "object" && "cuts" in c;

function SelectForm({
  bookingNo,
  isPackage,
  latest,
  onSaved,
  onExpired,
}: {
  bookingNo: string;
  /** 예약 옵션에 '패키지 셀프촬영'이 있으면 true → 1번 필수 */
  isPackage: boolean;
  latest: Latest<SelectContent | LegacySelectContent>;
  onSaved: (v: Latest<SelectContent>) => void;
  onExpired: () => void;
}) {
  const prev = latest && isNewSelect(latest.content) ? (latest as Latest<SelectContent>) : null;
  const legacy = latest && isLegacySelect(latest.content) ? latest : null;
  const [files, setFiles] = useState<string[]>(() => initialFiles(prev?.content));
  const [text, setText] = useState<Record<SelectText, string>>(() => ({
    review_event_files: prev?.content.review_event_files ?? "",
    option_files: prev?.content.option_files ?? "",
    lettering_request: prev?.content.lettering_request ?? "",
    retouch_request: prev?.content.retouch_request ?? "",
  }));
  const [sns, setSns] = useState(prev?.content.sns_consent ?? false);
  const { status, submit, touch, setStatus } = useSubmit<SelectContent>(bookingNo, "select", onSaved, onExpired);
  const fileList = files.map((v) => v.trim()).filter(Boolean);
  const used = SELECT_TEXT_KEYS.reduce((sum, k) => sum + text[k].trim().length, 0) + fileList.join("").length;
  const setFile = (i: number, v: string) => {
    setFiles((f) => f.map((x, j) => (j === i ? v : x)));
    touch();
  };
  /** [추가하기]: 빈 칸 하나 더 + 새 칸으로 포커스 */
  const addFile = () => {
    if (files.length >= FILES_MAX) return;
    setFiles((f) => [...f, ""]);
    touch();
    setTimeout(() => document.getElementById(`${qid("retouch_files")}-${files.length}`)?.focus());
  };
  /** 기본 칸(2장) 다음에 늘린 칸만 뺄 수 있음 */
  const removeFile = (i: number) => {
    setFiles((f) => f.filter((_, j) => j !== i));
    touch();
  };
  const set = (k: SelectText, v: string) => {
    setText((t) => ({ ...t, [k]: v }));
    touch();
  };
  const qid = (k: string) => `mp-q-${k}-${bookingNo}`;

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (isPackage && fileList.length === 0) return setStatus({ kind: "error", message: "1번 질문은 꼭 적어 주세요" });
        if (!sns && fileList.length === 0 && SELECT_TEXT_KEYS.every((k) => !text[k].trim())) {
          return setStatus({ kind: "error", message: "적은 내용이 없어요. 한 가지 이상 적어 주세요" });
        }
        if (used > RESPONSE_MAX_CHARS) return setStatus({ kind: "error", message: "내용은 2,000자 이내로 적어 주세요" });
        // retouch_files: 예전 화면·데이터와 맞추려고 파일명을 한 줄에 하나씩 이어 붙인 글도 함께 저장 (쉼표 없음)
        const content: SelectContent = { retouch_files: fileList.join("\n"), sns_consent: sns };
        if (fileList.length) content.retouch_file_list = fileList;
        for (const k of SELECT_TEXT_KEYS) {
          const v = text[k].trim();
          if (v) content[k] = v;
        }
        void submit(content);
      }}
    >
      <PreviousNote latest={prev} />
      {legacy && (
        <div className="mp-legacy">
          <p className="cap muted">이전 답변 · {submittedAt(legacy.created_at)}</p>
          <p className="mp-legacy-text">{(legacy.content as LegacySelectContent).cuts}</p>
        </div>
      )}
      <ol className="mp-questions">
        {SELECT_QUESTIONS.map((q, i) => (
          <li key={q.key} className="mp-q">
            <p className="mp-q-title" id={`${qid(q.key)}-t`}>
              <span className="mp-q-no num">{i + 1}</span>
              {/* 예전: 1번 제목 뒤 필수 표시 <span className="req">*</span> → 2026-11-20 뺌 (1번은 패키지 예약만 필수) */}
              <span>{q.title}</span>
            </p>
            {q.desc && (
              <p className="mp-q-desc" id={`${qid(q.key)}-d`}>
                {q.desc}
              </p>
            )}
            {q.kind === "check" ? (
              <label className="agree mp-check mp-q-check">
                <input
                  type="checkbox"
                  checked={sns}
                  onChange={(e) => {
                    setSns(e.target.checked);
                    touch();
                  }}
                  aria-describedby={q.desc ? `${qid(q.key)}-d` : undefined}
                />
                <span>{q.checkLabel}</span>
              </label>
            ) : q.kind === "files" ? (
              // 사진 한 장 = 한 칸 (2026-11-29). 칸 이름: '1번째 사진 파일명' …
              <div className="mp-files">
                {files.map((v, fi) => (
                  <div className="mp-file-row" key={fi}>
                    <span className="mp-file-no num" aria-hidden="true">
                      {fi + 1}
                    </span>
                    <input
                      className="mp-input"
                      id={`${qid(q.key)}-${fi}`}
                      aria-label={`${fi + 1}번째 사진 파일명`}
                      aria-describedby={q.desc ? `${qid(q.key)}-d` : undefined}
                      aria-required={(q.required && isPackage && fi === 0) || undefined}
                      inputMode="text"
                      autoComplete="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      placeholder={q.placeholder}
                      maxLength={200}
                      value={v}
                      onChange={(e) => setFile(fi, e.target.value)}
                    />
                    {fi >= q.minRows ? (
                      <button className="mp-file-del" type="button" onClick={() => removeFile(fi)} aria-label={`${fi + 1}번째 칸 빼기`}>
                        빼기
                      </button>
                    ) : (
                      <span className="mp-file-del" aria-hidden="true" />
                    )}
                  </div>
                ))}
                {files.length < FILES_MAX && (
                  <button className="btn-secondary mp-file-add" type="button" onClick={addFile}>
                    + {q.addLabel}
                  </button>
                )}
              </div>
            ) : q.kind === "line" ? (
              <input
                className="mp-input"
                id={qid(q.key)}
                aria-labelledby={`${qid(q.key)}-t`}
                aria-describedby={q.desc ? `${qid(q.key)}-d` : undefined}
                inputMode="text"
                autoComplete="off"
                placeholder={q.placeholder}
                maxLength={RESPONSE_MAX_CHARS}
                value={text[q.key]}
                onChange={(e) => set(q.key, e.target.value)}
              />
            ) : (
              <textarea
                className="mp-textarea"
                id={qid(q.key)}
                aria-labelledby={`${qid(q.key)}-t`}
                aria-describedby={q.desc ? `${qid(q.key)}-d` : undefined}
                rows={3}
                placeholder={q.placeholder}
                value={text[q.key]}
                onChange={(e) => set(q.key, e.target.value)}
              />
            )}
          </li>
        ))}
      </ol>
      <p className="mp-q-count">
        <CharCount used={used} />
      </p>
      <SubmitRow status={status} hasPrevious={!!prev} note={SELECT_SUBMIT_NOTE} />
    </form>
  );
}

/* ------------------------------------------------------------------
 * 보정본 확인 (진행상태 '보정본 확인'·'보정본 2차 전달'일 때 탭이 보임, 2026-11-20 / 2026-11-30)
 * 1. 이상이 없으면 [완료] → 확인 창 → responses type 'approve' + 진행상태 '인화·발송'
 * 2. 수정은 1회까지 → 내용 적고 [제출] → 확인 창 → type 'revision' + 진행상태 '보정 중'
 * - 진행상태가 보정본 확인 단계가 아니면 [완료]는 비활성 (서버도 409)
 * - 완료 뒤에는 두 버튼 모두 숨기고 완료 시각만. 수정 요청을 이미 보냈으면 요청 내용만 보이고 다시 보낼 수 없음
 *   (서버도 같은 규칙으로 막음: app/api/mypage/responses)
 * - 코발트는 [완료] 한 곳, [제출]은 보조 버튼
 * ------------------------------------------------------------------ */
function ReviewForm({
  bookingNo,
  progress,
  approve,
  revision,
  onApproved,
  onRevised,
  onExpired,
}: {
  bookingNo: string;
  progress: string | null;
  approve: Latest<Record<string, never>>;
  revision: Latest<{ message: string }>;
  onApproved: (v: Latest<Record<string, never>>, progress?: string | null) => void;
  onRevised: (v: Latest<{ message: string }>, progress?: string | null) => void;
  onExpired: () => void;
}) {
  const canAct = isReviewStage(progress);
  const [message, setMessage] = useState("");
  const ok = useSubmit<Record<string, never>>(bookingNo, "approve", onApproved, onExpired);
  const fix = useSubmit<{ message: string }>(bookingNo, "revision", onRevised, onExpired);
  const id = `mp-rev-${bookingNo}`;

  if (approve) {
    return (
      <div className="mp-review">
        {/* 예전: '{시각}에 보정본 확인을 완료했어요. 감사합니다.' 한 줄 */}
        <div className="mp-prev">
          <p className="mp-done-title">보정본 확인을 완료했어요.</p>
          <p className="cap muted">완료 시각 {submittedAt(approve.created_at)}</p>
        </div>
        {revision && <RevisionSent revision={revision} />}
      </div>
    );
  }

  return (
    <div className="mp-review">
      <section className="mp-q" aria-labelledby={`${id}-1`}>
        <p className="mp-q-title" id={`${id}-1`}>
          <span className="mp-q-no num">1</span>
          <span>{REVIEW_TEXT.approve}</span>
        </p>
        <div className="mp-submit">
          <button
            className="btn btn-primary mp-wide"
            type="button"
            disabled={!canAct || ok.status.kind === "pending"}
            onClick={() => {
              if (!window.confirm("보정본을 확정할까요? 확정 후에는 수정 요청을 할 수 없어요.")) return;
              void ok.submit({});
            }}
          >
            {ok.status.kind === "pending" ? "보내는 중이에요" : "완료"}
          </button>
          <p className={ok.status.kind === "error" ? "err" : "cap muted"} role={ok.status.kind === "error" ? "alert" : "status"}>
            {ok.status.kind === "error"
              ? ok.status.message
              : canAct
                ? ""
                : "수정된 보정본이 준비되면 다시 확인할 수 있어요."}
          </p>
        </div>
      </section>

      <section className="mp-q" aria-labelledby={`${id}-2`}>
        <p className="mp-q-title" id={`${id}-2`}>
          <span className="mp-q-no num">2</span>
          <span>{REVIEW_TEXT.revision}</span>
        </p>
        {revision ? (
          <RevisionSent revision={revision} />
        ) : (
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              const v = message.trim();
              if (!v) return fix.setStatus({ kind: "error", message: "수정 사항을 적어 주세요" });
              if (v.length > RESPONSE_MAX_CHARS) return fix.setStatus({ kind: "error", message: "내용은 2,000자 이내로 적어 주세요" });
              if (!window.confirm("수정 요청은 1회만 가능해요. 이 내용으로 제출할까요?")) return;
              void fix.submit({ message: v });
            }}
          >
            <textarea
              className="mp-textarea"
              id={`${id}-msg`}
              aria-labelledby={`${id}-2`}
              rows={4}
              placeholder="예: IMG_0012 얼굴 잡티를 조금 더 지워 주세요"
              value={message}
              onChange={(e) => {
                setMessage(e.target.value);
                fix.touch();
              }}
            />
            <div className="mp-submit mp-review-submit">
              <button className="btn mp-wide" type="submit" disabled={fix.status.kind === "pending"}>
                {fix.status.kind === "pending" ? "보내는 중이에요" : "제출"}
              </button>
              <p className={fix.status.kind === "error" ? "err" : "cap muted"} role={fix.status.kind === "error" ? "alert" : "status"}>
                {fix.status.kind === "error" ? fix.status.message : ""}
              </p>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}

/** 이미 보낸 수정 요청 (1회 제한이라 다시 보낼 수 없음) */
function RevisionSent({ revision }: { revision: NonNullable<Latest<{ message: string }>> }) {
  return (
    <div className="mp-legacy">
      {/* 예전: '{시각}에 수정 요청을 받았어요. 수정은 1회까지 가능해요.' */}
      <p className="cap muted">수정 요청을 받았어요 · 제출 시각 {submittedAt(revision.created_at)}</p>
      <p className="mp-legacy-text">{revision.content.message}</p>
    </div>
  );
}

/* 촬영 후 추가 구매 (예전 이름: 추가 주문, 저장 type 'order' 그대로)
 * 순서: 안내(lead) → 항목(이름·가격 lib/mypage-config.ts) → 파일명·요청 사항 → 합계 → 입금 계좌 안내 → 제출 */
function OrderForm({ bookingNo, latest, onSaved, onExpired }: FormProps<OrderContent>) {
  const [items, setItems] = useState<string[]>(latest?.content.items ?? []);
  const [memo, setMemo] = useState(latest?.content.memo ?? "");
  const { status, submit, touch, setStatus } = useSubmit<OrderContent>(bookingNo, "order", onSaved, onExpired);
  const id = `mp-order-${bookingNo}`;
  // 예전 항목명(보정 추가·인화·액자 등)으로 저장된 답변은 원문 그대로 체크해 보여줌 (가격 없음)
  const legacy = items.filter((it) => !ORDER_ITEMS.some((o) => o.name === it));
  const total = ORDER_ITEMS.filter((o) => items.includes(o.name)).reduce((sum, o) => sum + o.price, 0);
  const used = items.join("").length + memo.length;
  const toggle = (name: string, on: boolean) => {
    setItems((prev) => (on ? [...prev, name] : prev.filter((x) => x !== name)));
    touch();
  };

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (items.length === 0) return setStatus({ kind: "error", message: "구매할 항목을 하나 이상 골라 주세요" });
        if (used > RESPONSE_MAX_CHARS) return setStatus({ kind: "error", message: "내용은 2,000자 이내로 적어 주세요" });
        const m = memo.trim();
        void submit(m ? { items, memo: m } : { items });
      }}
    >
      <PreviousNote latest={latest} />
      {/* 항목 위에는 안내 한 줄만 (입금 계좌·입금자명은 합계 아래로 옮김) */}
      <p className="mp-notice">{ORDER_NOTICE.lead}</p>
      <fieldset className="mp-fieldset">
        <legend className="field-label">촬영 후 추가 구매 항목</legend>
        {ORDER_ITEMS.map((o) => (
          <label key={o.name} className="agree mp-check">
            <input type="checkbox" checked={items.includes(o.name)} onChange={(e) => toggle(o.name, e.target.checked)} />
            <span className="mp-check-text">
              <span>{o.name}</span>
              {o.note && <small className="mp-check-note">{o.note}</small>}
            </span>
            <span className="mp-price num">{won(o.price)}</span>
          </label>
        ))}
        {legacy.map((it) => (
          <label key={it} className="agree mp-check">
            <input type="checkbox" checked onChange={(e) => toggle(it, e.target.checked)} />
            <span className="mp-check-text">
              <span>{it}</span>
              <small className="mp-check-note">예전에 고르신 항목</small>
            </span>
            <span className="mp-price" />
          </label>
        ))}
      </fieldset>
      <div className="field">
        <div className="mp-label-row">
          <label htmlFor={id}>파일명·요청 사항</label>
          <CharCount used={used} />
        </div>
        <textarea
          id={id}
          className="mp-textarea"
          rows={4}
          placeholder="예: 증명사진 IMG_0012 / 4컷 프레임 IMG_0035, IMG_0041"
          value={memo}
          onChange={(e) => {
            setMemo(e.target.value);
            touch();
          }}
        />
      </div>
      <p className="mp-total" aria-live="polite">
        <span>합계</span>
        <span className="num">{won(total)}</span>
      </p>
      {/* 입금 계좌 안내: 합계 바로 아래. 계좌번호는 굵기 600으로 강조 (코발트 안 씀) */}
      <div className="mp-account">
        <p>
          (입금 계좌: {ORDER_NOTICE.account.bank}{" "}
          <strong className="num mp-nowrap mp-account-no">{ORDER_NOTICE.account.number}</strong> {ORDER_NOTICE.account.holder})
        </p>
        <p className="muted">{ORDER_NOTICE.depositor}</p>
      </div>
      <SubmitRow status={status} hasPrevious={!!latest} />
    </form>
  );
}

/**
 * 미사용(2026-11 화면에서 뺌): 문의 탭. API·DB 의 inquiry 타입과 저장된 문의는 그대로
 * 다시 쓰려면 TABS 에 { id: "inquiry", label: "문의" } 를 넣고 TabId 에서 inquiry 를 빼면 돼요
 */
export function InquiryForm({ bookingNo, latest, onSaved, onExpired }: FormProps<InquiryContent>) {
  const [message, setMessage] = useState(latest?.content.message ?? "");
  const { status, submit, touch, setStatus } = useSubmit<InquiryContent>(bookingNo, "inquiry", onSaved, onExpired);
  const id = `mp-inq-${bookingNo}`;
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const v = message.trim();
        if (!v) return setStatus({ kind: "error", message: "문의 내용을 적어 주세요" });
        if (v.length > RESPONSE_MAX_CHARS) return setStatus({ kind: "error", message: "내용은 2,000자 이내로 적어 주세요" });
        void submit({ message: v });
      }}
    >
      <PreviousNote latest={latest} />
      <div className="field">
        <div className="mp-label-row">
          <label htmlFor={id}>문의 내용</label>
          <CharCount used={message.length} />
        </div>
        <textarea
          id={id}
          className="mp-textarea"
          rows={5}
          placeholder="궁금한 점을 편하게 적어 주세요."
          value={message}
          onChange={(e) => {
            setMessage(e.target.value);
            touch();
          }}
        />
      </div>
      <SubmitRow status={status} hasPrevious={!!latest} />
    </form>
  );
}
