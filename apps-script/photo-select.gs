/**
 * 블루티티 베스트 컷 월드컵 - Apps Script 백엔드
 *
 * 하는 일
 *  1) 고객에게 게임 화면(index.html)을 보여줌   →  웹앱주소?f=드라이브폴더ID
 *  2) 드라이브 폴더 안 사진 목록 + 썸네일 링크를 넘겨줌 (다운로드 없음)
 *  3) 보정·인화 요청을 예약관리 시트의 '사진셀렉요청' 탭에 한 줄로 저장 + 사장님 메일 알림
 *
 * 설치 순서는 함께 드린 안내를 따라주세요.
 *  - 서비스(+) 에서 "Drive API" 추가 필수 (식별자 Drive, v3)
 *  - 배포 > 새 배포 > 웹 앱 / 실행: 나 / 액세스: 모든 사용자
 */

const CFG = {
  SHEET_ID: '1wKw14AlcIl2SS74Id4w5UuUR3R6Pgf082xQHCySGu1w', // 블루티티 예약관리_자동화
  SHEET_TAB: '사진셀렉요청',
  NOTIFY_EMAIL: '',          // 비우면 스크립트 소유자 메일로 알림. 알림 끄려면 'off'
  ROOT_FOLDER_ID: '',        // (선택) 고객 폴더들이 모여 있는 상위 폴더 ID. 넣으면 그 아래 폴더만 열림
  MAX_FILES: 1500
};

/* ---------- 화면 ---------- */
function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.action === 'list') return json_(listPhotos(p.folder || p.f || ''));
  // 홈페이지(/select)에서만 쓸 때는 index HTML 파일이 없어도 됨
  try { HtmlService.createHtmlOutputFromFile('index'); } catch (err) { return ContentService.createTextOutput('BLUTITI photo-select OK'); }
  return HtmlService.createHtmlOutputFromFile('index')
    .setTitle('베스트 컷 월드컵 | 블루티티')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

// 외부(Vercel 등)에서 fetch 로 부를 때
function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents || '{}');
    if (body.action === 'request') return json_(submitRequest(body.data));
    return json_({ ok: false, error: 'unknown action' });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  }
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

/* ---------- 사진 목록 ---------- */
function listPhotos(folderId) {
  try {
    folderId = String(folderId || '').trim();
    if (!/^[\w-]{10,}$/.test(folderId)) return { ok: false, error: '폴더 링크가 올바르지 않아요' };
    if (CFG.ROOT_FOLDER_ID && !isUnder_(folderId, CFG.ROOT_FOLDER_ID)) return { ok: false, error: '열 수 없는 폴더예요' };

    const files = [];
    collect_(folderId, files, 0);
    files.sort(function (a, b) { return (a.t || 0) - (b.t || 0) || a.name.localeCompare(b.name, 'ko', { numeric: true }); });
    return { ok: true, files: files.slice(0, CFG.MAX_FILES) };
  } catch (err) {
    return { ok: false, error: '폴더를 열 수 없어요 (' + err.message + ')' };
  }
}

function collect_(folderId, out, depth) {
  let token = null;
  do {
    const res = Drive.Files.list({
      q: "'" + folderId + "' in parents and trashed = false",
      fields: 'nextPageToken, files(id, name, mimeType, thumbnailLink, createdTime, imageMediaMetadata(time, width, height))',
      pageSize: 1000,
      pageToken: token,
      supportsAllDrives: true,
      includeItemsFromAllDrives: true
    });
    (res.files || []).forEach(function (f) {
      if (f.mimeType === 'application/vnd.google-apps.folder') {
        if (depth < 2) collect_(f.id, out, depth + 1);
        return;
      }
      if (!/^image\//.test(f.mimeType || '')) return;
      const m = f.imageMediaMetadata || {};
      out.push({
        id: f.id,
        name: f.name,
        th: f.thumbnailLink || '',          // 몇 시간 유효한 썸네일 주소 (로그인 없이 보임)
        t: exifTime_(m.time) || 0,           // 촬영 시각(초). 없으면 0
        w: m.width || 0,
        h: m.height || 0
      });
    });
    token = res.nextPageToken;
  } while (token && out.length < CFG.MAX_FILES);
}

// "2026:12:20 14:22:03" → 초
function exifTime_(s) {
  if (!s) return 0;
  const m = String(s).match(/(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/);
  if (!m) return 0;
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) / 1000;
}

function isUnder_(folderId, rootId) {
  let ids = [folderId];
  for (let i = 0; i < 6 && ids.length; i++) {
    if (ids.indexOf(rootId) >= 0) return true;
    const next = [];
    ids.forEach(function (id) {
      const f = Drive.Files.get(id, { fields: 'parents', supportsAllDrives: true });
      (f.parents || []).forEach(function (p) { next.push(p); });
    });
    ids = next;
  }
  return ids.indexOf(rootId) >= 0;
}

/* ---------- 보정·인화 요청 ---------- */
function submitRequest(d) {
  try {
    d = d || {};
    const name = clean_(d.name, 40), phone = clean_(d.phone, 20);
    if (!name || phone.replace(/\D/g, '').length < 9) return { ok: false, error: '이름·연락처를 확인해 주세요' };
    if (d.service === '보정+인화' && clean_(d.address, 200).length < 6) return { ok: false, error: '주소를 입력해 주세요' };
    const photos = (d.photos || []).slice(0, 120);
    const extras = (d.extras || []).slice(0, 20);
    const amount = Math.max(0, Math.round(+d.amount || 0));

    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      const ss = SpreadsheetApp.openById(CFG.SHEET_ID);
      let sh = ss.getSheetByName(CFG.SHEET_TAB);
      if (!sh) {
        sh = ss.insertSheet(CFG.SHEET_TAB);
        sh.appendRow(['접수시각', '이름', '연락처', '요청', '주소', '요청사항', '수량', '구성', '파일명(순서대로)', '파일 링크', '폴더', '추가구매', '추가금액', '입금확인', '비용확인', '처리상태']);
        sh.setFrozenRows(1);
        sh.getRange(1, 1, 1, 16).setFontWeight('bold').setBackground('#1238c9').setFontColor('#ffffff');
      }
      const folderUrl = d.folder ? 'https://drive.google.com/drive/folders/' + d.folder : '';
      sh.appendRow([
        new Date(), name, "'" + phone, clean_(d.service, 10), clean_(d.address, 200), clean_(d.memo, 1000),
        photos.length, clean_(d.layout, 100),
        photos.map(function (p) { return p.no + '. ' + clean_(p.name, 120); }).join('\n'),
        photos.map(function (p) { return 'https://drive.google.com/file/d/' + clean_(p.id, 80) + '/view'; }).join('\n'),
        folderUrl,
        extras.map(function (x) { return clean_(x.name, 60) + ' x' + (+x.qty || 0); }).join('\n'),
        amount || '', amount ? '입금 대기' : '', '확인 필요', '접수'
      ]);
    } finally {
      lock.releaseLock();
    }

    notify_(name, phone, d, photos);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
}

function notify_(name, phone, d, photos) {
  if (CFG.NOTIFY_EMAIL === 'off') return;
  try {
    const to = CFG.NOTIFY_EMAIL || Session.getEffectiveUser().getEmail();
    const body = [
      '[베스트 컷 월드컵] 새 ' + d.service + ' 요청',
      '이름: ' + name, '연락처: ' + phone,
      '구성: ' + d.layout + ' (' + photos.length + '장)',
      d.address ? '주소: ' + d.address : '',
      (d.extras && d.extras.length) ? '추가구매: ' + d.extras.map(function (x) { return x.name + ' x' + x.qty; }).join(', ') + ' / ' + d.amount + '원 (입금 확인 필요)' : '',
      d.memo ? '요청사항: ' + d.memo : '',
      '', '파일:', photos.map(function (p) { return p.no + '. ' + p.name; }).join('\n'),
      '', '시트 탭: ' + CFG.SHEET_TAB
    ].filter(String).join('\n');
    MailApp.sendEmail(to, '[블루티티] 보정·인화 요청 - ' + name, body);
  } catch (e) { /* 알림 실패는 무시 */ }
}

function clean_(v, max) {
  return String(v == null ? '' : v).replace(/[\u0000-\u0008\u000B-\u001F]/g, '').replace(/^[=+\-@]/, "'$&").slice(0, max).trim();
}

/* ---------- 설치 확인용: 편집기에서 직접 실행 ---------- */
function testList() {
  const id = '여기에_테스트할_폴더ID';
  const r = listPhotos(id);
  Logger.log(r.ok ? r.files.length + '장, 촬영시각 있는 사진 ' + r.files.filter(function (f) { return f.t; }).length + '장' : r.error);
  if (r.ok && r.files[0]) Logger.log(JSON.stringify(r.files[0]));
}
