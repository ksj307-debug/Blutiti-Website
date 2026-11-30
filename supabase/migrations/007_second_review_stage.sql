-- =====================================================================
-- 007: 진행상태에 '보정본 2차 전달' 추가 (2026-11-30)
-- 수정 요청을 반영한 보정본을 다시 보낸 단계. 순서: '보정본 확인' 다음, '인화·발송' 앞
-- bookings.progress 허용 값만 늘려요. 기존 예약·진행상태는 그대로예요.
-- Supabase SQL Editor 에 붙여넣어 실행. 여러 번 실행해도 결과는 같아요.
-- =====================================================================

begin;

alter table public.bookings drop constraint if exists bookings_progress_check;
alter table public.bookings
  add constraint bookings_progress_check
  check (progress in ('촬영 완료', '원본 전달', '셀렉 완료', '보정 중', '보정본 확인', '보정본 2차 전달', '인화·발송', '완료'));

commit;

-- 확인용 (실행 후 '보정본 2차 전달' 이 들어 있으면 성공)
-- select pg_get_constraintdef(oid) from pg_constraint where conname = 'bookings_progress_check';
