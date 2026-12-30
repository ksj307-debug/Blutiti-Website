"use client";

import { useId, useRef, useState } from "react";

/**
 * 사진 다운로드 방법 (2026-12-31): 구글 드라이브 버튼 바로 아래 [사진 다운로드 방법] → 팝업
 * - 탭: 휴대폰 / PC. 처음 열리는 탭은 지금 쓰는 기기에 맞춤 (터치 화면이면 휴대폰)
 * - 안내 사진: public/images/guide. 누를 곳의 노란 박스는 사진에 그려져 있고, 고객 이름이 든 파일명은 IMG_0000 으로 바꿔 둠
 * - 닫기: X 버튼, 바깥 누르기, Esc (<dialog> 기본 동작)
 */
type Shot = { src: string; w: number; h: number; alt: string };
type Step = { text: string; shots: Shot[] };
type Device = "mobile" | "pc";

const DIR = "/images/guide";
const GUIDE: Record<Device, { label: string; steps: Step[]; notes: string[] }> = {
  mobile: {
    label: "휴대폰",
    steps: [
      { text: "사진이 모두 불러와지도록 맨 아래까지 스크롤해 주세요.", shots: [] },
      {
        text: "사진 하나를 길게 꾹 눌러 선택해 주세요.",
        shots: [{ src: `${DIR}/mobile-2.webp`, w: 720, h: 380, alt: "사진 목록에서 길게 누른 사진 한 장이 선택된 화면" }],
      },
      {
        text: "위쪽의 모두 선택 버튼을 눌러 전부 선택해 주세요.",
        shots: [{ src: `${DIR}/mobile-3.webp`, w: 720, h: 365, alt: "화면 위쪽, 점 3개 버튼 왼쪽에 있는 네모 모양의 모두 선택 버튼" }],
      },
      {
        text: "오른쪽 위 점 3개 버튼을 누른 다음 ‘다운로드’를 눌러 주세요.",
        shots: [
          { src: `${DIR}/mobile-4a.webp`, w: 720, h: 365, alt: "화면 오른쪽 위에 있는 세로 점 3개 버튼" },
          { src: `${DIR}/mobile-4b.webp`, w: 720, h: 760, alt: "점 3개 버튼을 누르면 열리는 메뉴의 다운로드" },
        ],
      },
    ],
    notes: ["※기종에 따라 화면이 조금 다를 수 있어요."],
  },
  pc: {
    label: "PC",
    steps: [
      {
        text: "화면 위쪽 폴더 이름 ‘Output’ 옆의 화살표를 눌러 주세요.",
        shots: [{ src: `${DIR}/pc-1.webp`, w: 775, h: 138, alt: "구글 드라이브 위쪽의 폴더 이름 Output 과 아래 화살표" }],
      },
      {
        text: "메뉴에서 ‘다운로드(Download)’를 누르면 다운로드가 시작돼요.",
        shots: [{ src: `${DIR}/pc-2.webp`, w: 675, h: 460, alt: "Output 을 누르면 열리는 메뉴의 Download" }],
      },
    ],
    notes: ["※전체 용량이 2GB가 넘으면 2GB 단위로 나뉘어 압축 파일 여러 개로 다운로드돼요."],
  },
};
const DEVICES: Device[] = ["mobile", "pc"];

export function PhotoGuide() {
  const ref = useRef<HTMLDialogElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const [device, setDevice] = useState<Device>("mobile");
  const id = useId();
  const guide = GUIDE[device];

  const open = () => {
    setDevice(window.matchMedia("(pointer: coarse)").matches ? "mobile" : "pc");
    ref.current?.showModal();
    body.current?.scrollTo(0, 0);
  };
  const change = (d: Device) => {
    setDevice(d);
    body.current?.scrollTo(0, 0);
  };

  return (
    <>
      <button className="mp-guide-open" type="button" aria-haspopup="dialog" onClick={open}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="10" />
          <path d="M9.2 9.3a2.9 2.9 0 1 1 4.3 2.5c-1 .6-1.5 1.1-1.5 2.2M12 17v.01" />
        </svg>
        <span>사진 다운로드 방법</span>
      </button>

      <dialog
        ref={ref}
        className="mp-guide"
        aria-labelledby={`${id}-h`}
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close(); // 창 바깥(어두운 곳)을 누름
        }}
      >
        <div className="mp-guide-head">
          <h2 id={`${id}-h`} className="t-title-kr">
            사진 다운로드 방법
          </h2>
          <button className="mp-guide-close" type="button" aria-label="닫기" onClick={() => ref.current?.close()}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
              <path d="M5 5l14 14M19 5 5 19" />
            </svg>
          </button>
        </div>
        <div className="mp-tabs" role="tablist" aria-label="사용하는 기기">
          {DEVICES.map((d) => (
            <button
              key={d}
              id={`${id}-${d}`}
              type="button"
              role="tab"
              aria-selected={device === d}
              aria-controls={`${id}-panel`}
              className="mp-tab"
              onClick={() => change(d)}
            >
              {GUIDE[d].label}
            </button>
          ))}
        </div>
        <div ref={body} id={`${id}-panel`} className="mp-guide-body" role="tabpanel" aria-labelledby={`${id}-${device}`} tabIndex={0}>
          <ol className="mp-guide-steps">
            {guide.steps.map((s, i) => (
              <li key={s.text}>
                <p>
                  <span className="mp-guide-no num">{i + 1}</span>
                  <span>{s.text}</span>
                </p>
                {s.shots.length === 0 && <ScrollDown />}
                {s.shots.map((shot) => (
                  <img key={shot.src} src={shot.src} width={shot.w} height={shot.h} alt={shot.alt} loading="lazy" />
                ))}
              </li>
            ))}
          </ol>
          {guide.notes.map((n) => (
            <p key={n} className="cap muted mp-guide-note">
              {n}
            </p>
          ))}
        </div>
      </dialog>
    </>
  );
}

/** 1번 '맨 아래까지 스크롤' 그림 (캡처가 없는 단계) */
function ScrollDown() {
  return (
    <div className="mp-guide-scroll" aria-hidden="true">
      <svg width="120" height="112" viewBox="0 0 120 112" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M8 8h64v16H8zM8 34h64v16H8zM8 60h64v16H8zM8 86h64v16H8z" />
        <path d="M100 8v92M90 90l10 10 10-10" stroke="var(--ink)" />
      </svg>
    </div>
  );
}
