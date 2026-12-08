import type { Metadata } from "next";
import { Header } from "@/components/site/header";
import { Footer } from "@/components/site/footer";
import { KAKAO_CHAT_URL, PHONE } from "@/lib/nav";

export const metadata: Metadata = {
  title: "체인점 모집 · 블루티티 셀프스튜디오",
  description:
    "블루티티는 예약부터 사진 전달까지 자동화된 무인 셀프스튜디오예요. 본사가 카메라 세팅, 인테리어·컨셉, 자동화 프로그램과 운영 교육까지 함께해요.",
  alternates: { canonical: "/franchise" },
};

/**
 * FRANCHISE · 체인점 모집 (/franchise) — 2026-12 프로토타입
 * - 헤더 메뉴(데스크톱 nav 맨 끝, 모바일 메뉴 구분선 아래)와 푸터에서 연결
 * - 문구는 사장님이 준 내용만 사용: 무인 자동화 소규모 창업, 본사가 카메라 세팅·인테리어·컨셉 제공,
 *   자동화 프로그램 설치·안내·교육. 가맹비·창업 비용 등 수치는 아직 없음 → '상담 시 안내'
 * - 상담 접수: 카카오톡 채널 채팅 + 전화 (별도 신청 폼은 아직 없음)
 */

type Item = { title: string; desc: string };

const WHY: Item[] = [
  {
    title: "무인으로 운영해요",
    desc: "예약은 네이버·카카오 예약으로 받고, 촬영은 고객이 리모컨으로 직접 진행해요.",
  },
  {
    title: "작은 공간에서 시작해요",
    desc: "룸 하나로 운영하는 구조라 소규모로 창업할 수 있어요.",
  },
  {
    title: "사진 전달까지 자동화돼요",
    desc: "촬영 원본은 홈페이지 My Page로 전달되고, 셀렉·추가 주문도 온라인으로 받아요.",
  },
];

const SUPPORT: Item[] = [
  { title: "카메라·조명 세팅", desc: "블루티티와 같은 카메라·조명 세팅을 본사가 직접 맞춰 드려요." },
  { title: "인테리어·컨셉", desc: "컬러, 흑백, 100일상, 시즌 등 블루티티 컨셉 구성을 그대로 제공해요." },
  { title: "자동화 프로그램 설치", desc: "예약 관리부터 사진 전달까지 쓰는 자동화 프로그램을 설치하고 안내해요." },
  { title: "운영 교육", desc: "장비 사용, 사진 전달, 고객 응대까지 오픈 전에 교육해 드려요." },
];

const PROCESS: Item[] = [
  { title: "상담 신청", desc: "카카오톡이나 전화로 편하게 문의해 주세요." },
  { title: "공간 검토", desc: "준비하신 공간과 지역을 함께 살펴봐요." },
  { title: "계약", desc: "창업 비용과 조건을 안내드리고 계약을 진행해요." },
  { title: "세팅·교육", desc: "장비·인테리어 세팅과 운영 교육을 진행해요." },
  { title: "오픈", desc: "오픈 후에도 운영을 함께 챙겨요." },
];

function Grid({ items, cols }: { items: Item[]; cols: 3 | 4 | 5 }) {
  return (
    <ol className={`fr-grid fr-cols-${cols}`}>
      {items.map((it, i) => (
        <li className="fr-cell" key={it.title}>
          <span className="index num">{String(i + 1).padStart(2, "0")}</span>
          <p className="t-kr">{it.title}</p>
          <p className="muted fr-desc">{it.desc}</p>
        </li>
      ))}
    </ol>
  );
}

export default function FranchisePage() {
  return (
    <>
      <Header />
      <main>
        <section className="band wrap fr-hero" aria-labelledby="franchise-h">
          <div className="section-head">
            <p className="eyebrow">
              FRANCHISE <span className="eyebrow-kr">(체인점 모집)</span>
            </p>
            <h1 id="franchise-h" className="h-kr-lg">
              작은 공간 하나로 시작하는
              <br />
              무인 셀프스튜디오
            </h1>
            <p className="muted fr-lead">
              블루티티는 예약부터 사진 전달까지 자동화된 무인 셀프스튜디오예요. 본사가 카메라 세팅, 인테리어·컨셉, 자동화
              프로그램과 운영 교육까지 함께해요.
            </p>
          </div>
          <div className="fr-actions">
            <a className="btn btn-primary" href={KAKAO_CHAT_URL} target="_blank" rel="noopener">
              카카오톡으로 창업 상담하기
            </a>
            <a className="btn" href={`tel:${PHONE.replace(/-/g, "")}`}>
              전화 상담 <span className="num">{PHONE}</span>
            </a>
          </div>
        </section>

        <section className="band wrap fr-section" aria-labelledby="fr-why-h">
          <div className="section-head">
            <p className="eyebrow">WHY BLUTITI</p>
            <h2 id="fr-why-h" className="h-kr">
              점주님은 공간만 준비하세요
            </h2>
          </div>
          <Grid items={WHY} cols={3} />
        </section>

        <section className="band night" aria-labelledby="fr-support-h">
          <div className="wrap">
            <div className="section-head">
              <p className="eyebrow">SUPPORT</p>
              <h2 id="fr-support-h" className="h-kr">
                본사가 함께 준비해요
              </h2>
            </div>
            <Grid items={SUPPORT} cols={4} />
          </div>
        </section>

        <section className="band wrap fr-section" aria-labelledby="fr-process-h">
          <div className="section-head">
            <p className="eyebrow">PROCESS</p>
            <h2 id="fr-process-h" className="h-kr">
              오픈까지 이렇게 진행돼요
            </h2>
          </div>
          <Grid items={PROCESS} cols={5} />
          <p className="cap muted fr-note">창업 비용과 계약 조건은 상담할 때 자세히 안내해 드려요.</p>
        </section>

        <section className="band wrap fr-cta" aria-labelledby="fr-cta-h">
          <p className="eyebrow">CONTACT</p>
          <h2 id="fr-cta-h" className="h-kr">
            궁금한 점은 편하게 물어보세요
          </h2>
          <div className="fr-actions">
            <a className="btn btn-primary" href={KAKAO_CHAT_URL} target="_blank" rel="noopener">
              카카오톡으로 창업 상담하기
            </a>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
