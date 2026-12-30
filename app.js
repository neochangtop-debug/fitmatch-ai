// FitMatch 화면. 계산은 core.js에 있다.
const APP_VERSION = '1.8.0'; // 배포할 때 sw.js의 VERSION도 같이 올린다
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const clone = o => JSON.parse(JSON.stringify(o));
const TONES = ['모름', '봄 웜톤', '여름 쿨톤', '가을 웜톤', '겨울 쿨톤'];
const BODIES = ['밸런스 체형', '상체 발달', '하체 발달', '어깨 넓음', '슬림 체형'];
const SEASONS = ['사계절', '봄·가을', '여름', '겨울'];
const BODY_FIELDS = [['height', '키 (cm)'], ['weight', '몸무게 (kg)'], ['shoulder', '어깨너비 (cm)'], ['chest', '가슴둘레 (cm)'], ['arm', '팔길이 (cm)'], ['waist', '허리둘레 (cm)'], ['hip', '엉덩이둘레 (cm)'], ['thigh', '허벅지둘레 (cm)'], ['rise', '밑위 (cm)'], ['length', '하의 총장 (cm)'], ['foot', '발 길이 (mm)']];

const SAMPLE = {
  profile: { tone: '가을 웜톤', bodyType: '밸런스 체형', fit: '레귤러', height: 175, weight: 68, shoulder: 46, chest: 96, arm: 61, waist: 80, hip: 95, thigh: 56, rise: 28, length: 101, foot: 265 },
  closet: [
    ['아우터', '네이비 오버핏 블레이저', '#1e3a5f', { shoulder: 50, chest: 58, sleeve: 61, length: 73 }, '봄·가을'],
    ['상의', '화이트 코튼 셔츠', '#f9fafb', { shoulder: 48, chest: 56, sleeve: 61, length: 72 }, '사계절'],
    ['상의', '오트밀 메리노울 니트', '#ddd5c7', { shoulder: 47, chest: 55, sleeve: 61, length: 68 }, '사계절'],
    ['하의', '라이트 그레이 와이드 슬랙스', '#cbd5e1', { waist: 41, hip: 54, thigh: 33, rise: 29, length: 102 }, '사계절'],
    ['하의', '블랙 데님 팬츠', '#1f2937', { waist: 41, hip: 52, thigh: 31, rise: 28, length: 100 }, '사계절'],
    ['신발', '블랙 레더 더비슈즈', '#18181b', { size: 270 }, '사계절'],
  ].map(([category, name, color, m, season], i) => ({ id: 's' + i, sample: true, category, name, color, colorName: colorName(color), m, season })),
  shop: [{ id: 'p0', sample: true, category: '아우터', name: '릴렉스드 코튼 자켓', color: '#8b5a2b', colorName: '카멜 브라운', season: '봄·가을', price: '', url: '', sizes: [{ name: 'M', m: { shoulder: 49, chest: 57, sleeve: 61.5, length: 69 } }, { name: 'L', m: { shoulder: 51, chest: 60, sleeve: 63, length: 71 } }, { name: 'XL', m: { shoulder: 53, chest: 63, sleeve: 64.5, length: 73 } }] }],
  outfits: [],
};

// ---------- 저장소 (IndexedDB, 사진 포함) ----------
let db = null, S = clone(SAMPLE), P = {}; // P: 사진 id → dataURL
const store = {
  open: () => new Promise((ok, no) => {
    const r = indexedDB.open('fitmatch', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('state'); r.result.createObjectStore('photos'); };
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
  }),
  run: (name, mode, fn) => new Promise((ok, no) => {
    const t = db.transaction(name, mode), q = fn(...[].concat(name).map(n => t.objectStore(n)));
    t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => no(t.error);
  }),
};
const fail = () => { toast('저장하지 못했어요. 저장 공간이나 시크릿 모드인지 확인해 주세요.'); return false; };
const save = () => db ? store.run('state', 'readwrite', s => s.put(clone(S), 'v1')).then(() => true, fail) : fail();
function setPhoto(id, data) {
  if (data) P[id] = data; else delete P[id];
  imgs.delete(id);
  return db ? store.run(['photos', 'state'], 'readwrite', (s, t) => { data ? s.put(data, id) : s.delete(id); return t.put(clone(S), 'v1'); }).then(() => true, fail) : fail(); // 사진과 옷 정보가 어긋나지 않게 한 번에 저장
}

// ---------- 들어온 데이터 정리 (백업 파일은 믿지 않는다) ----------
const pick = (v, list, d) => list.includes(v) ? v : d;
const txt = (v, n = 60) => String(v ?? '').slice(0, n);
const posNum = v => { const n = parseFloat(v); return n > 0 && n < 1000 ? n : 0; };
const cleanM = (m, cat) => Object.fromEntries(PARTS[cat].map(k => [k, posNum(m?.[k])]).filter(x => x[1]));
const safeUrl = u => /^https?:\/\//i.test(u || '') ? txt(u, 1000) : '';
const safeId = id => typeof id === 'string' && /^[\w-]{1,40}$/.test(id) ? id : uid();
function cleanItem(i, shop) {
  const category = pick(i?.category, CATS, '상의'), color = /^#[0-9a-f]{6}$/i.test(i?.color) ? i.color.toLowerCase() : '#888888';
  const o = { id: safeId(i?.id), category, name: txt(i?.name) || '이름 없음', color, colorName: txt(i?.colorName, 20) || colorName(color), season: pick(i?.season, SEASONS, '사계절'), stretch: pick(i?.stretch, STRETCH, '보통'), thick: pick(i?.thick, THICK, '보통'), elastic: !!i?.elastic, sample: !!i?.sample, at: Number.isFinite(i?.at) ? i.at : 0 };
  if (i?.pos && ['x', 'y', 'w', 'h'].every(k => Number.isFinite(i.pos[k]))) o.pos = { x: i.pos.x, y: i.pos.y, w: i.pos.w, h: i.pos.h, o: i.pos.o >= 0.2 && i.pos.o <= 1 ? i.pos.o : 1 };
  if (i?.fit && typeof i.fit === 'object') { // 자동 맞춤에서 손으로 옮긴 점
    const v = Object.entries(i.fit).filter(([k, d]) => /^([SHCWBAEKU][lr]|N|G|X|All|Z|V)$/.test(k) && Array.isArray(d) && d.length === 2 && d.every(n => Number.isFinite(n) && Math.abs(n) < 720)); if (v.length) o.fit = Object.fromEntries(v.map(([k, d]) => [k, [d[0], d[1]]]));
  }
  if (shop) {
    o.price = txt(i.price, 20); o.url = safeUrl(i.url);
    o.sizes = (Array.isArray(i.sizes) ? i.sizes : []).slice(0, 20).map(s => ({ name: txt(s?.name, 12) || 'FREE', m: cleanM(s?.m, category) }));
  } else { o.m = cleanM(i?.m, category); o.fav = !!i?.fav; }
  return o;
}
const ORDER = ['shoes', 'bottom', 'top', 'outer']; // 뒤에서 앞 순서
const cleanOrder = o => Array.isArray(o) && o.length === 4 && ORDER.every(k => o.includes(k)) ? [...o] : [...ORDER];
const JOINTS = [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]; // 어깨 팔꿈치 손목 골반 무릎 발목
const cleanBody = b => { const v = Object.entries(b?.pts || {}).filter(([k, p]) => JOINTS.includes(+k) && Array.isArray(p) && p.length === 2 && p.every(n => Number.isFinite(n) && n > -200 && n < 1200)); return v.length ? { key: txt(b.key, 80), pts: Object.fromEntries(v.map(([k, p]) => [k, [p[0], p[1]]])) } : null; };
const stamp = v => Number.isFinite(v) && v > 0 && v < 1e14 ? v : 0;
const cleanView = v => v && typeof v === 'object' ? { ids: Object.fromEntries(['outer', 'top', 'bottom', 'shoes'].map(k => [k, txt(v.ids?.[k], 40)])), order: cleanOrder(v.order), mode: pick(v.mode, ['doll', 'photo'], 'doll'), weather: pick(v.weather, ['더움', '선선', '추움'], '선선'), withShop: !!v.withShop } : null; // 마지막으로 보던 코디
function cleanState(d) {
  const p = d?.profile || {}, arr = x => Array.isArray(x) ? x : [];
  const profile = { tone: pick(p.tone, TONES, '모름'), bodyType: pick(p.bodyType, BODIES, BODIES[0]), fit: pick(p.fit, FITS, '레귤러') };
  BODY_FIELDS.forEach(([k]) => { profile[k] = posNum(p[k]); });
  profile.adj = Object.fromEntries(ADJ.map(k => [k, Math.max(-10, Math.min(10, parseFloat(p.adj?.[k]) || 0))]));
  return {
    profile, body: cleanBody(d?.body), fitFor: txt(d?.fitFor, 80), view: cleanView(d?.view), backupAt: stamp(d?.backupAt), backupHush: stamp(d?.backupHush), closet: arr(d?.closet).map(i => cleanItem(i)), shop: arr(d?.shop).map(i => cleanItem(i, true)),
    outfits: arr(d?.outfits).map(o => ({ id: safeId(o?.id), score: Math.round(posNum(o?.score)), date: txt(o?.date, 20), order: cleanOrder(o?.order), names: arr(o?.names).map(n => txt(n)).slice(0, 4), ids: Object.fromEntries(['outer', 'top', 'bottom', 'shoes'].map(k => [k, txt(o?.ids?.[k], 40)])) })),
  };
}

// ---------- 공통 화면 ----------
let toastT; const toastEl = $('#toast');
function toast(msg, undo, label = '되돌리기') {
  const t = toastEl; (dlg.open ? dlg : document.body).append(t); delete t.dataset.form;
  t.innerHTML = `<span>${esc(msg)}</span>${undo ? `<button>${label}</button>` : ''}`;
  if (undo) $('button', t).onclick = () => { t.hidden = true; undo(); };
  t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, undo ? 8000 : 2800);
}
const dlg = $('#dlg'); dlg.addEventListener('close', () => { document.body.append(toastEl); if (toastEl.dataset.form) toastEl.hidden = true; edSave(); }); // 닫거나 뒤로 가도 손질한 사진은 남는다
function sheet(html) { const t = toastEl.parentNode === dlg; dlg.innerHTML = html; if (t) dlg.append(toastEl); if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0; }
const top_ = t => `<div class="row between x"><h2 style="margin:0">${t}</h2><button type="button" class="link" data-do="close">닫기</button></div>`;
function confirmSheet(title, body, label, yes) {
  sheet(`<div class="sheet">${top_(title)}<p>${body}</p><button class="btn bad line" id="yes">${label}</button></div>`);
  $('#yes').onclick = () => { dlg.close(); yes(); };
}
const chips = (name, list, val) => `<div class="wrap">${list.map(v => `<button type="button" class="chip" aria-pressed="${v === val}" data-do="${name}" data-v="${v}">${v}</button>`).join('')}</div>`;
const SHAPE = {
  상의: 'M36 14 14 26 4 58l14 5 8-20v45h48V43l8 20 14-5-10-32-22-12c-4 8-24 8-28 0z',
  아우터: 'M36 10 14 22 4 64l14 5 8-24v47h22V44L36 10zm28 0L52 44v48h22V45l8 24 14-5-10-42z',
  하의: 'M28 8h44l6 84H56L50 40l-6 52H22z',
  신발: 'M6 40h22c4 14 20 18 52 22 10 1 14 6 14 14H6z',
};
const icon = (cat, color) => `<svg viewBox="0 0 100 100" aria-hidden="true"><path d="${SHAPE[cat]}" fill="${color}" stroke="#0004" stroke-width="1.5"/></svg>`;
const mText = (cat, m) => PARTS[cat].filter(k => m[k]).map(k => `${LABEL[k].replace(/너비|단면|길이|\(mm\)/, '')} ${m[k]}`).join(' · ') || '실측 없음';

const TABS = [['profile', '프로필', 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-5 4-7 8-7s8 2 8 7'], ['closet', '내 옷장', 'M9 3 3 6l1 5 3-1v11h10V10l3 1 1-5-6-3c-1 3-5 3-6 0z'], ['shop', '사이즈 비교', 'M3 8h18v8H3zM7 8v4M11 8v3M15 8v4M19 8v3'], ['fit', '코디·착용', 'M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z']];
let tab = 'profile', filter = '전체', shopId = '', refId = {};
function go(t) { tab = t; edit = false; undos = []; held = null; render(); scrollTo(0, 0); }
function render() {
  $('#nav').innerHTML = TABS.map(([k, n, d]) => `<button data-do="tab" data-v="${k}" ${k === tab ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>${n}</button>`).join('');
  $('#main').innerHTML = { profile: vProfile, closet: vCloset, shop: vShop, fit: vFit }[tab]();
  if (tab === 'fit') { drawStage(); keepView(); }
}

const ago = t => { const a = new Date(t), b = new Date(), d = Math.round((new Date(b.getFullYear(), b.getMonth(), b.getDate()) - new Date(a.getFullYear(), a.getMonth(), a.getDate())) / DAY); return d < 1 ? '오늘' : `${d}일 전`; };
const remind = () => backupDue(S, Date.now()) ? `<div class="card" id="remind"><p>${S.backupAt ? `마지막 백업이 ${ago(S.backupAt)}이에요.` : '아직 백업한 적이 없어요.'} 브라우저 데이터를 지우면 옷장도 사라져요.</p><div class="row" style="margin-top:10px"><button class="btn" data-do="backup">지금 백업</button><button class="btn line auto" data-do="backup-later">나중에</button></div></div>` : '';
// ---------- 1. 프로필 ----------
function vProfile() {
  const p = S.profile;
  return `<section class="tab"><div><h1>내 사이즈</h1><p class="mute">여기 적은 치수로 모든 사이즈를 판정해요.</p></div>${remind()}
  <div class="card"><h2>신체 치수</h2><form id="pf"><div class="g2">${BODY_FIELDS.map(([k, n]) => `<label class="f">${n}<input name="${k}" type="number" inputmode="decimal" step="0.1" min="0" max="999" value="${p[k] || ''}"></label>`).join('')}</div>
  <p class="mute" style="margin:12px 0">팔길이는 어깨 끝에서 손목까지, 하의 총장은 잘 맞는 바지의 허리부터 밑단까지 재세요. 모르는 칸은 비워 두면 판정에서 빠져요. 적는 대로 저장돼요.</p><button class="btn">치수 저장</button></form></div>
  <div class="card"><h2>선호 핏</h2>${chips('p-fit', FITS, p.fit)}<h2 style="margin-top:18px">체형</h2>${chips('p-bodyType', BODIES, p.bodyType)}<h2 style="margin-top:18px">퍼스널 컬러</h2>${chips('p-tone', TONES, p.tone)}</div>
  <div class="card"><h2>내 기준 보정</h2><p class="mute">점수가 실제 느낌과 다르면 권장 범위를 옮기세요. 더 넉넉한 옷이 맞으면 +, 더 붙는 옷이 맞으면 −로 적어요. 가진 옷의 점수는 옷장에서 볼 수 있어요.</p><form id="adjf"><div class="g2" style="margin:12px 0">${ADJ.map(k => `<label class="f">${LABEL[k].replace('단면', '둘레 여유')} (cm)<input name="${k}" type="number" step="0.5" min="-10" max="10" value="${p.adj?.[k] || 0}"></label>`).join('')}</div><button class="btn line">보정 저장</button></form></div>
  <div class="card"><h2>전신 사진</h2><div class="photo">${P.me ? `<img src="${P.me}" alt="내 전신 사진">` : '<p class="mute">정면을 보고 선 사진이 좋아요.<br>사진은 이 기기 밖으로 나가지 않아요.</p>'}</div>
  <div class="row" style="margin-top:12px"><button class="btn line" data-do="me-photo">${P.me ? '사진 바꾸기' : '사진 넣기'}</button>${P.me ? '<button class="btn line bad auto" data-do="me-del">삭제</button>' : ''}</div></div></section>`;
}

// ---------- 2. 옷장 ----------
function vCloset() {
  const list = S.closet.filter(i => filter === '전체' || i.category === filter);
  return `<section class="tab"><div class="row between"><div><h1>내 옷장</h1><p class="mute">${S.closet.length}벌</p></div><button class="btn point auto" data-do="add">옷 추가</button></div>${remind()}
  ${chips('filter', ['전체', ...CATS], filter)}
  ${list.length ? `<div class="grid">${list.map(i => `<button class="card item" data-do="edit" data-v="${i.id}"><div class="pic">${P[i.id] ? `<img src="${P[i.id]}" alt="">` : icon(i.category, i.color)}${i.fav ? '<span class="star">잘 맞음</span>' : ''}</div><div class="t"><b>${esc(i.name)}</b><span class="mute"><i class="dot" style="background:${i.color}"></i>${esc(i.colorName)}${i.sample ? ' · 예시' : ''}</span><p class="mute">${mText(i.category, i.m)}</p>${closetScore(i)}</div></button>`).join('')}</div>` : '<div class="card"><p>아직 옷이 없어요. ‘옷 추가’로 자주 입는 옷부터 넣어 보세요.</p></div>'}</section>`;
}

function closetScore(i) {
  const j = judge(i.category, i.m, S.profile, { elastic: i.elastic, stretch: i.stretch });
  return j.score === null ? '' : `<p style="font-size:13px;font-weight:600">${j.score}점 · ${j.verdict}</p>${j.part ? `<p class="mute">${j.part}</p>` : ''}`;
}

// ---------- 옷/상품 입력 ----------
let draft = null; // {shop, isNew, item, photo, raw}
// 저장하지 않고 닫은 입력. 같은 창을 다시 열면 이어서 쓴다
let lost = null;
const itemSig = (i, shop) => { const { id, at, sample, pos, fit, ...o } = cleanItem(i, shop); if (shop) o.sizes = o.sizes.filter(s => Object.keys(s.m).length); return JSON.stringify(o); };
const stored = d => (d.shop ? S.shop : S.closet).find(i => i.id === d.item.id);
function unsaved(d) {
  if (d.done) return false;
  const it = stored(d); if (!it && !d.isNew) return false;
  return !!d.chart.trim() || itemSig(d.item, d.shop) !== (it ? itemSig(it, d.shop) : d.blank);
}
dlg.addEventListener('close', () => { if (!dlg.open) keepLost(); }); // 뒤로 가기로 닫을 때
function keepLost() { // 닫힘 알림은 늦게 올 수 있어 닫기 버튼에서도 바로 부른다
  if (!draft || draft === lost || !($('#itemf') || $('#edbar'))) return;
  if ($('#itemf')) readForm();
  const d = draft; if (!unsaved(d)) return;
  lost = d; toast('저장하지 않고 닫았어요', () => resume(d), '이어서 쓰기');
}
function resume(d) {
  const it = stored(d); lost = null; if (!it && !d.isNew) return toast('삭제된 옷이라 이어서 쓸 수 없어요');
  if (it) { for (const k of ['pos', 'fit']) if (it[k]) d.item[k] = clone(it[k]); else delete d.item[k]; d.photo = P[it.id] || ''; } // 닫은 뒤에 바뀐 맞춤과 사진을 옛것으로 덮지 않는다
  draft = d; drawForm();
}
function openForm(shop, id) {
  if (lost && lost.shop === shop && (id ? lost.item.id === id : lost.isNew)) { resume(lost); return toast('적던 내용을 이어서 열었어요', () => openForm(shop, id), '처음부터'); }
  const src = id && (shop ? S.shop : S.closet).find(i => i.id === id);
  draft = { shop, isNew: !src, item: src ? clone(src) : cleanItem({ category: filter !== '전체' && !shop ? filter : '상의', color: '#1e3a5f', name: '' }, shop), photo: src ? P[src.id] || '' : '', raw: '', work: '', cut: true, tol: 30, chart: '', unit: '자동', kind: '자동', map: {}, unknown: [], note: '' };
  if (!src) { draft.item.name = ''; if (shop) draft.item.sizes = [{ name: '', m: {} }]; draft.blank = itemSig(draft.item, shop); }
  drawForm();
}
function drawForm() {
  const { item: i, shop } = draft, keys = PARTS[i.category];
  sheet(`<form id="itemf">${top_(draft.isNew ? (shop ? '살까 말까 한 옷 추가' : '옷 추가') : '수정')}
  <div class="row"><div class="pic card" style="width:120px;flex:none;padding:0;overflow:hidden">${draft.photo ? `<img src="${draft.photo}" alt="">` : icon(i.category, i.color)}</div><div class="grow"><button type="button" class="btn line" data-do="item-photo">사진 ${draft.photo ? '바꾸기' : '넣기'}</button>${draft.photo ? '<button type="button" class="link" data-do="auto-cut">배경 자동 지우기</button><button type="button" class="link" data-do="photo-edit">사진 손질</button>' + (isTop(draft) ? '<button type="button" class="link" data-do="neck-edit">목·옷걸이 정리</button>' : '') + '<button type="button" class="link" data-do="item-photo-del">사진 빼기</button>' : ''}</div></div>${draft.photo ? '' : `<p class="mute">${i.category === '하의' ? '앞면이 보이게 펴고, 두 다리 사이를 조금 벌려 바로 위에서 찍으세요.' : i.category === '신발' ? '두 짝을 나란히 놓고 바로 위에서 찍으세요.' : i.category === '아우터' ? '앞면이 보이게 펴고, 소매는 몸판 앞으로 접지 마세요. 앞은 잠가도 되고 열어도 돼요. 열어서 찍으면 안에 입은 상의가 보여요.' : '앞면이 보이게 펴고, 소매는 편한 대로 두되 몸판 앞으로 접지 마세요. 몸판에서 조금 떼면 가장 잘 맞아요.'} 밝은 옷은 어두운 바닥, 어두운 옷은 밝은 바닥에서 찍으면 배경이 깔끔하게 지워져요. 옷 전체가 사진 안에 들어오면 작게 찍혀도 자동으로 키워요.</p>`}
  ${draft.raw ? `<div><label class="check"><input type="checkbox" id="cut" ${draft.cut ? 'checked' : ''}>배경 지우기</label>${draft.cut && draft.how === 'color' ? `<label class="f">지우는 정도<input type="range" id="tol" min="8" max="90" value="${draft.tol}"></label>` : ''}<p class="mute">남은 배경과 기울기는 ‘사진 손질’에서 고칠 수 있어요. 배경 지우기를 다시 하면 손질한 내용은 사라져요.</p></div>` : ''}
  <label class="f">이름<input name="name" required maxlength="60" value="${esc(i.name)}" placeholder="예: 옥스포드 셔츠"></label>
  <div class="g2"><label class="f">종류<select name="category">${CATS.map(c => `<option ${c === i.category ? 'selected' : ''}>${c}</option>`).join('')}</select></label><label class="f">계절<select name="season">${SEASONS.map(c => `<option ${c === i.season ? 'selected' : ''}>${c}</option>`).join('')}</select></label></div>
  ${i.category === '신발' ? '' : `<div class="g2"><label class="f">신축성<select name="stretch">${STRETCH.map(c => `<option ${c === i.stretch ? 'selected' : ''}>${c}</option>`).join('')}</select></label><label class="f">두께<select name="thick">${THICK.map(c => `<option ${c === i.thick ? 'selected' : ''}>${c}</option>`).join('')}</select></label></div>`}
  <div class="row"><label class="f">색상<input type="color" name="color" value="${i.color}"></label><label class="f grow">색 이름<input name="colorName" maxlength="20" value="${esc(i.colorName)}"></label></div>
  ${shop ? `<div class="g2"><label class="f">가격<input name="price" maxlength="20" value="${esc(i.price)}" placeholder="59,000원"></label><label class="f">상품 링크<input name="url" type="url" value="${esc(i.url)}" placeholder="https://"></label></div>
  <div><label class="f">실측표 붙여넣기<textarea id="chart" rows="4" placeholder="쇼핑몰 실측표를 복사해 그대로 붙여넣으세요.&#10;예) 사이즈 총장 어깨너비 가슴단면 소매길이&#10;M 69 47 54 61">${esc(draft.chart)}</textarea></label>${unitRow()}<button type="button" class="btn line" style="margin-top:8px" data-do="parse">표 읽기</button><p id="pnote" class="mute">${esc(draft.note)}</p>${draft.unknown.length ? `<div class="g2" style="margin-top:8px">${draft.unknown.map((u, n) => `<label class="f">‘${esc(u)}’은 어느 부위인가요?<select data-map="${n}"><option value="">선택</option>${keys.map(k => `<option value="${k}" ${draft.map[u] === k ? 'selected' : ''}>${LABEL[k]}</option>`).join('')}<option value="_" ${draft.map[u] === '_' ? 'selected' : ''}>쓰지 않음</option></select></label>`).join('')}</div>` : ''}</div>
  <div class="sizes"><table><tr><th>사이즈</th>${keys.map(k => `<th>${LABEL[k]}</th>`).join('')}</tr>${i.sizes.map((s, n) => `<tr><td><input data-n="${n}" data-k="name" value="${esc(s.name)}" aria-label="${n + 1}번째 사이즈 이름" placeholder="M"></td>${keys.map(k => `<td><input data-n="${n}" data-k="${k}" type="number" step="0.1" inputmode="decimal" value="${s.m[k] || ''}" aria-label="${n + 1}번째 ${LABEL[k]}"></td>`).join('')}</tr>`).join('')}</table></div><button type="button" class="link" style="justify-self:start" data-do="row">사이즈 줄 추가</button>${convertBtn}`
    : `<div class="g2">${keys.map(k => `<label class="f">${LABEL[k]}${k === 'size' ? '' : ' (cm)'}<input data-m="${k}" type="number" step="0.1" inputmode="decimal" value="${i.m[k] || ''}"></label>`).join('')}</div>${i.category === '신발' ? '' : unitRow() + convertBtn}<label class="check"><input type="checkbox" name="fav" ${i.fav ? 'checked' : ''}>잘 맞는 옷 (새 옷 기장을 비교할 기준)</label>`}
  ${i.category === '하의' ? `<label class="check"><input type="checkbox" name="elastic" ${i.elastic ? 'checked' : ''}>허리가 밴딩이에요</label>` : ''}
  <div id="inch"></div><button class="btn">저장</button>${draft.isNew ? '' : '<button type="button" class="btn line bad" data-do="del">삭제</button>'}</form>`);
}
const unitRow = () => `<div class="g2" style="margin-top:8px"><label class="f">단위<select id="unit">${['자동', 'cm', '인치'].map(v => `<option ${v === draft.unit ? 'selected' : ''}>${v}</option>`).join('')}</select></label><label class="f">가슴·허리 등 폭<select id="kind">${['자동', '단면', '둘레'].map(v => `<option ${v === draft.kind ? 'selected' : ''}>${v}</option>`).join('')}</select></label></div>`;
const convertBtn = '<button type="button" class="link" style="justify-self:start" data-do="convert">적은 숫자를 cm 단면으로 변환</button>';
function parseDraft() {
  const { sizes, notes, unknown } = parseChart(draft.chart, draft.item.category, { unit: draft.unit, kind: draft.kind, map: draft.map });
  draft.unknown = [...new Set([...Object.keys(draft.map), ...unknown])];
  if (sizes.length) draft.item.sizes = sizes;
  draft.note = sizes.length ? `사이즈 ${sizes.length}개를 읽었어요. 아래 숫자가 맞는지 확인해 주세요. ${notes.join(' ')}` : '표를 읽지 못했어요. 아래 칸에 직접 넣어 주세요.';
  const inches = draft.unit === '인치' || notes.some(x => x.startsWith('인치'));
  if (inches && waists().length) draft.note += ' ' + draft.item.sizes.filter(x => x.m.waist).slice(0, 4).map(x => { const n = r1(x.m.waist * 2 / 2.54); return `${x.name}: 허리 ${n}in (약 ${r1(n * 2.54)}cm)`; }).join(', ');
  draft.sure = inches || draft.kind !== '자동' || draft.unit === 'cm' ? waists().join() : '';
  drawForm(); askInch(); $('#pnote').scrollIntoView({ block: 'center' });
}
function readForm() {
  draft.unit = $('#unit')?.value || draft.unit; draft.kind = $('#kind')?.value || draft.kind; draft.chart = $('#chart')?.value ?? draft.chart;
  const f = $('#itemf'), i = draft.item, v = n => f.elements[n]?.value;
  Object.assign(i, { name: v('name').trim(), category: v('category'), season: v('season'), color: v('color'), colorName: v('colorName').trim() });
  if (f.elements.stretch) { i.stretch = v('stretch'); i.thick = v('thick'); }
  if (f.elements.elastic) i.elastic = f.elements.elastic.checked;
  if (draft.shop) {
    i.price = v('price'); i.url = v('url');
    f.querySelectorAll('[data-n]').forEach(x => { const s = i.sizes[x.dataset.n]; if (x.dataset.k === 'name') s.name = x.value; else s.m[x.dataset.k] = posNum(x.value); });
  } else { i.fav = f.elements.fav.checked; f.querySelectorAll('[data-m]').forEach(x => { i.m[x.dataset.m] = posNum(x.value); }); }
}
// 단위 없이 28, 30처럼 적힌 허리는 저장 전에 확인받는다
const waists = () => draft.item.category !== '하의' ? [] : (draft.shop ? draft.item.sizes : [draft.item]).map(x => x.m.waist).filter(Boolean);
function askInch() {
  const w = waists(), box = $('#inch'), odd = w.find(v => inchDoubt(v, S.profile.waist));
  if (!odd || draft.sure === w.join()) { box.innerHTML = ''; return false; }
  box.innerHTML = `<div class="card" style="border-color:var(--point)"><b>허리 ${odd}, 인치인가요?</b><p class="mute" style="margin:4px 0 10px">${odd}in이면 둘레 약 ${r1(odd * 2.54)}cm, cm 단면이면 둘레 ${r1(odd * 2)}cm예요.${S.profile.waist ? ` 내 허리는 ${S.profile.waist}cm예요.` : ''}</p><div class="g2"><button type="button" class="btn" data-do="inch-yes">인치예요</button><button type="button" class="btn line" data-do="inch-no">cm 단면이에요</button></div></div>`;
  return true;
}
// 사진은 바꾸는 즉시 저장한다. 처음 넣는 옷은 임시 이름으로 옷장에 들어간다
const live = d => draft === d && dlg.open && !!$('#itemf');
const freeName = (d, base) => { const used = new Set((d.shop ? S.shop : S.closet).map(i => i.name)); let n = 1, v = base; while (used.has(v)) v = `${base} ${++n}`; return v; }; // 임시 이름이 겹치면 번호를 붙인다
async function keepPhoto(first, d = draft) {
  const list = d.shop ? S.shop : S.closet; let it = list.find(i => i.id === d.item.id);
  if (live(d)) readForm();
  if (!it) {
    if (!d.isNew) return false; // 그사이 삭제한 옷은 되살리지 않는다
    if (!d.item.name) d.item.name = freeName(d, `${d.item.colorName} ${d.item.category}`.trim());
    if (live(d)) drawForm(); // 임시 이름을 칸에도 보여 준다
    it = cleanItem({ ...d.item, sample: false, at: Date.now() }, d.shop); list.unshift(it); d.item.id = it.id; d.isNew = false; if (d.shop) { shopId = it.id; sizePick = ''; }
  } else { it.color = d.item.color; it.colorName = d.item.colorName; it.at = Date.now(); if (d.photo) it.sample = d.item.sample = false; if (first) { delete it.pos; delete it.fit; } }
  const ok = await setPhoto(it.id, d.photo); if (live(d)) { readForm(); drawForm(); } render(); if (ok) toast(d.photo ? '사진을 저장했어요' : '사진을 뺐어요'); return ok;
}
async function saveForm() {
  if (draft.running) { toast('사진을 마저 정리하고 저장할게요'); const d = draft; await d.running; if (!live(d)) return; }
  readForm();
  if (askInch()) { $('#inch').scrollIntoView({ block: 'center' }); return toast('허리 단위를 확인해 주세요'); }
  const list = draft.shop ? S.shop : S.closet, item = cleanItem({ ...draft.item, sample: false, at: Date.now() }, draft.shop);
  if (draft.shop) item.sizes = item.sizes.filter(s => Object.keys(s.m).length);
  const n = list.findIndex(i => i.id === item.id);
  if (n >= 0) list[n] = item; else list.unshift(item);
  if (draft.shop) { shopId = item.id; sizePick = ''; } draft.isNew = false; draft.done = true; // 새로 저장한 상품은 추천 사이즈부터 보여 준다
  const ok = await setPhoto(item.id, draft.photo); dlg.close(); render(); if (ok) toast('저장했어요');
}
function removeItem(shop, id) {
  const list = shop ? S.shop : S.closet, n = list.findIndex(i => i.id === id), [it] = list.splice(n, 1), ph = P[id]; if (shop) sizePick = ''; if (draft) draft.done = true;
  setPhoto(id, ''); save(); dlg.close(); render();
  toast(`‘${it.name}’ 삭제했어요`, () => { list.splice(n, 0, it); if (ph) setPhoto(id, ph); save(); render(); });
}

// ---------- 사진 처리 ----------
function pickFile(accept, fn) {
  const i = Object.assign(document.createElement('input'), { type: 'file', accept });
  i.onchange = () => i.files[0] && fn(i.files[0]);
  i.click();
}
const load = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
function encode(c, fallback) { // WebP를 못 만드는 브라우저는 다른 형식으로 저장한다
  const w = c.toDataURL('image/webp', 0.86);
  return w.startsWith('data:image/webp') ? w : c.toDataURL(fallback, 0.86);
}
async function toCanvas(src) { const im = await load(src), c = document.createElement('canvas'); c.width = im.width; c.height = im.height; c.getContext('2d', { willReadFrequently: true }).drawImage(im, 0, 0); return c; }
const grow = async src => { const t = await trim(src); return t && encode(fitTo(await toCanvas(t), GARMENT, true), 'image/png'); }; // 빈 가장자리를 자르고 정해진 크기로 키운다
async function trim(src) { // 투명한 가장자리를 잘라 저장한다
  const c = await toCanvas(src), w = c.width, h = c.height, a = c.getContext('2d').getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let p = 0; p < w * h; p++) if (a[p * 4 + 3] > 8) { const x = p % w, y = (p / w) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return '';
  const o = document.createElement('canvas'); o.width = x1 - x0 + 1; o.height = y1 - y0 + 1;
  o.getContext('2d').drawImage(c, -x0, -y0);
  return encode(o, 'image/png');
}
async function shrink(file, max) {
  const url = URL.createObjectURL(file);
  try {
    const im = await load(url), k = Math.min(1, max / Math.max(im.width, im.height)), c = document.createElement('canvas');
    c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height);
    return encode(c, 'image/jpeg');
  } finally { URL.revokeObjectURL(url); }
}
// 가장자리에서 이어진 비슷한 색을 지운다. 단색 배경 상품컷에만 잘 맞는다.
async function cutout(src, tol) {
  const im = await load(src), c = document.createElement('canvas'), w = c.width = im.width, h = c.height = im.height, x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(im, 0, 0);
  const d = x.getImageData(0, 0, w, h), a = d.data, seen = new Uint8Array(w * h), q = [];
  const corners = [0, w - 1, (h - 1) * w, h * w - 1], bg = [0, 1, 2].map(k => corners.map(p => a[p * 4 + k]).sort((m, n) => m - n)).map(v => (v[1] + v[2]) / 2);
  const like = p => Math.hypot(a[p * 4] - bg[0], a[p * 4 + 1] - bg[1], a[p * 4 + 2] - bg[2]) < tol;
  const push = p => { if (!seen[p] && like(p)) { seen[p] = 1; q.push(p); } };
  for (let i = 0; i < w; i++) { push(i); push((h - 1) * w + i); }
  for (let i = 0; i < h; i++) { push(i * w); push(i * w + w - 1); }
  while (q.length) { const p = q.pop(), px = p % w; if (px) push(p - 1); if (px < w - 1) push(p + 1); if (p >= w) push(p - w); if (p < w * (h - 1)) push(p + w); }
  let gone = 0;
  for (let p = 0; p < w * h; p++) gone += seen[p];
  const share = gone / (w * h);
  if (share < 0.04 || share > 0.97) return null;
  return keepMask(c, Float32Array.from(seen, v => 1 - v)).toDataURL('image/png');
}
// ---------- 옷만 남기기 (휴대폰 안에서만 계산) ----------
const mpAt = n => new URL('mp/v2/' + n, location.href).href, mpWasm = () => ({ wasmLoaderPath: mpAt('vision_wasm_internal.js'), wasmBinaryPath: mpAt('vision_wasm_internal.wasm') });
let picker = null;
const pickerOf = () => picker ||= import('./mp/v2/vision_bundle.mjs').then(m => m.InteractiveSegmenter.createFromOptions(mpWasm(), { baseOptions: { modelAssetPath: mpAt('touch.tflite') }, outputConfidenceMasks: true, outputCategoryMask: false })).catch(e => { picker = null; throw e; });
const breath = () => new Promise(r => setTimeout(r, 0));
const onWhite = c => { const o = document.createElement('canvas'); o.width = c.width; o.height = c.height; const x = o.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#fff'; x.fillRect(0, 0, o.width, o.height); x.drawImage(c, 0, 0); return o; };
async function touchMask(c, x, y) { // 누른 곳에 있는 물건의 윤곽(0~1)
  const t = await pickerOf(), r = t.segment(c, { keypoint: { x, y } }), m = r.confidenceMasks[0], a = m.getAsFloat32Array().slice(); r.close?.(); await breath(); return a;
}
const TAPS = { 하의: [[0.5, 0.2], [0.5, 0.3], [0.35, 0.5], [0.65, 0.5], [0.35, 0.7], [0.65, 0.7]], 신발: [[0.3, 0.5], [0.7, 0.5], [0.5, 0.35], [0.5, 0.65], [0.5, 0.5]], 그밖: [[0.5, 0.35], [0.5, 0.5], [0.5, 0.65], [0.38, 0.45], [0.62, 0.45], [0.5, 0.25]] };
function keepMask(c, m, keep = true) { // 윤곽 안만 남기거나(keep) 윤곽 안을 지운다
  const x = c.getContext('2d', { willReadFrequently: true }), d = x.getImageData(0, 0, c.width, c.height);
  if (keep) d.data.set(Fit.refine(d, m, 2).data); // 가장자리를 고르고 배경색이 섞인 테두리를 옷 색으로 바꾼다
  else for (let p = 0; p < m.length; p++) d.data[p * 4 + 3] *= 1 - Math.max(0, Math.min(1, (m[p] - 0.4) / 0.2));
  x.putImageData(d, 0, 0); return c;
}
const GARMENT = 1000; // 저장하는 옷 사진의 긴 변. 작게 찍힌 옷도 이 크기로 맞춘다
function fitTo(c, max, up) { const k = max / Math.max(c.width, c.height); if (k >= 1 && !up || k === 1) return c; const o = document.createElement('canvas'); o.width = Math.max(1, Math.round(c.width * k)); o.height = Math.max(1, Math.round(c.height * k)); const x = o.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, o.width, o.height); return o; }
const hasHole = c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; for (let i = 3; i < d.length; i += 64) if (d[i] < 250) return true; return false; };
async function garmentMask(c, category) { // 여러 곳을 눌러 보고 옷 윤곽을 정한다
  const flat = onWhite(c), ms = []; for (const [x, y] of TAPS[category] || TAPS.그밖) ms.push(await touchMask(flat, x, y));
  const pair = category === '신발', m = Fit.vote(ms, c.width, c.height, pair); return m && Fit.tidy(m, flat.getContext('2d').getImageData(0, 0, c.width, c.height).data, c.width, c.height, pair);
}
async function cutGarment(src, category) {
  const big = await toCanvas(src), small = fitTo(big, 900), first = await garmentMask(small, category); if (!first) return null;
  const w = small.width, h = small.height; let x0 = w, y0 = h, x1 = -1, y1 = -1; const rows = new Uint32Array(h), cols = new Uint32Array(w);
  for (let p = 0; p < first.length; p++) if (first[p] > 0.5) { rows[p / w | 0]++; cols[p % w]++; }
  const few = Math.max(2, w / 200); for (let y = 0; y < h; y++) if (rows[y] > few) { y0 = Math.min(y0, y); y1 = y; } for (let x = 0; x < w; x++) if (cols[x] > few) { x0 = Math.min(x0, x); x1 = x; }
  if (x1 < x0 || y1 < y0) return null;
  const pad = Math.max(x1 - x0, y1 - y0) * 0.08, k = big.width / w, X0 = Math.max(0, x0 - pad), Y0 = Math.max(0, y0 - pad), X1 = Math.min(w, x1 + 1 + pad), Y1 = Math.min(h, y1 + 1 + pad);
  const c = fitTo(copyCanvas(big, X0 * k, Y0 * k, Math.round((X1 - X0) * k), Math.round((Y1 - Y0) * k)), GARMENT, true); let m = null;
  const at = (x, y) => { const u = Math.max(0, Math.min(w - 1.001, X0 + (x + 0.5) / c.width * (X1 - X0) - 0.5)), v = Math.max(0, Math.min(h - 1.001, Y0 + (y + 0.5) / c.height * (Y1 - Y0) - 0.5)), i = u | 0, j = v | 0, a = u - i, b = v - j, p = j * w + i; return (first[p] * (1 - a) + first[p + 1] * a) * (1 - b) + (first[p + w] * (1 - a) + first[p + w + 1] * a) * b; };
  if ((X1 - X0) * (Y1 - Y0) < w * h * 0.8) { // 작게 찍혔을 때만 한 번 더. 두 결과가 비슷할 때만 믿는다
    const again = await garmentMask(c, category); let n = 0, u = 0; if (again) for (let y = 0; y < c.height; y += 4) for (let x = 0; x < c.width; x += 4) { const s = again[y * c.width + x] > 0.5, t = at(x, y) > 0.5; n += s && t; u += s || t; }
    if (n > u * 0.8) m = again;
  }
  if (!m) { m = new Float32Array(c.width * c.height); for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) m[y * c.width + x] = at(x, y); }
  const raw = c.toDataURL('image/jpeg', 0.92); return { raw: hasHole(c) ? c.toDataURL('image/png') : raw, work: keepMask(c, m).toDataURL('image/png') };
}
async function mainColor(src) { // 가운데 부분의 중앙값
  const im = await load(src), c = document.createElement('canvas'); c.width = c.height = 40;
  const x = c.getContext('2d'); x.drawImage(im, im.width * 0.25, im.height * 0.25, im.width * 0.5, im.height * 0.5, 0, 0, 40, 40);
  const a = x.getImageData(0, 0, 40, 40).data, ch = [[], [], []];
  for (let i = 0; i < a.length; i += 4) if (a[i + 3] > 200) ch.forEach((v, k) => v.push(a[i + k]));
  if (!ch[0].length) return null;
  return '#' + ch.map(v => v.sort((m, n) => m - n)[v.length >> 1].toString(16).padStart(2, '0')).join('');
}
function applyPhoto(first) { const d = draft, p = d.running = cutPhoto(first).finally(() => { if (d.running === p) d.running = null; }); return p; }
async function cutPhoto(first) {
  const my = draft, job = my.job = (my.job || 0) + 1; let cut = null, raw = draft.raw;
  const old = () => my.job !== job; // 그사이 다른 사진을 골랐다
  if (my.cut && my.how !== 'color') {
    toast(picker ? '옷만 남기는 중이에요' : '옷만 남기는 중이에요. 처음 한 번은 도구를 받느라 조금 걸려요');
    await new Promise(r => setTimeout(r, 60));
    try { const r = await cutGarment(my.raw, live(my) ? $('#itemf').elements.category.value : my.item.category); if (r) ({ raw, work: cut } = r); } catch (e) { console.warn(e); }
    if (old()) return;
    if (!cut) my.how = 'color';
  }
  if (!cut) raw = encode(fitTo(await toCanvas(my.raw), GARMENT), 'image/png');
  if (my.cut && !cut) cut = await cutout(raw, my.tol);
  if (my.cut && !cut) { my.cut = false; toast('배경을 구분하지 못해 원본 사진을 써요'); }
  const work = cut || raw, photo = await grow(work), color = first && photo ? await mainColor(photo) : null; if (old() || !photo) return;
  if (live(my)) readForm(); // 처리하는 동안 입력한 내용 보존
  my.work = work; my.photo = photo; my.raw = raw;
  if (first) { if (color) { my.item.color = color; my.item.colorName = colorName(color); } delete my.item.pos; delete my.item.fit; }
  if (live(my)) drawForm(); const ok = await keepPhoto(first, my); // 창을 먼저 닫았어도 저장은 끝까지 한다
  if (ok && cut && isTop(my) && live(my)) { const c = await toCanvas(work); if (live(my) && Fit.neckJunk(pixels(c))) toast('목 부분에 옷걸이나 마네킹이 남은 것 같아요', () => { if (live(my)) act['neck-auto'](); }, '한 번에 지우기'); toastEl.dataset.form = 1; } // 창을 닫으면 쓸모없는 알림이라 함께 닫는다
}
const isTop = d => ['상의', '아우터'].includes(d.item.category), pixels = c => c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height);

// ---------- 사진 손질 ----------
let E = null; // base: 원본, cur: 손질 중
let edTimer = 0, edJob = Promise.resolve(true);
const edNote = (e, s) => { const n = $('#edsaved'); if (n && E === e) n.textContent = s; };
const edSoon = () => { if (!E) return; edNote(E, '저장 중…'); E.dirty = true; clearTimeout(edTimer); edTimer = setTimeout(edSave, 400); }; // 손을 떼고 0.4초 뒤 저장
function edSave() { // 지금 상태를 찍어 줄에 세운다. 캔버스는 고칠 때마다 새로 만들므로 찍어 둔 것은 바뀌지 않는다
  clearTimeout(edTimer); const e = E; if (!e?.dirty) return edJob; if (e.last && dlg.open) { edSoon(); return edJob; }
  e.dirty = false; const shot = { cur: e.cur, base: e.base, turned: e.turned, color: e.color, rev: e.rev = (e.rev || 0) + 1 };
  return edJob = edJob.then(() => edWrite(e, shot)).catch(x => { console.warn(x); edNote(e, '저장하지 못했어요'); return false; });
}
async function edWrite(e, shot) {
  if (e.off || shot.rev !== e.rev) return true; // 취소했거나 뒤에 더 새로운 상태가 기다린다
  const d = e.draft, work = shot.cur.toDataURL('image/png'), photo = await grow(work); if (e.off) return true;
  if (!photo) { edNote(e, '남은 옷이 없어 저장하지 않았어요'); return false; }
  d.raw = shot.base.toDataURL('image/png'); d.work = work; d.photo = photo; d.how = 'auto';
  if (shot.color) { d.item.color = shot.color; d.item.colorName = colorName(shot.color); }
  const fit = shot.turned ? null : e.before.fit; for (const i of [d.item, (d.shop ? S.shop : S.closet).find(i => i.id === d.item.id)]) if (i) { if (fit) i.fit = fit; else delete i.fit; }
  const it = (d.shop ? S.shop : S.closet).find(i => i.id === d.item.id); if (!it) return false;
  it.color = d.item.color; it.colorName = d.item.colorName; it.at = Date.now(); it.sample = d.item.sample = false;
  const ok = await setPhoto(it.id, photo); render(); edNote(e, !ok ? '저장하지 못했어요' : e.dirty || shot.rev !== e.rev ? '저장 중…' : '저장됨'); return ok;
}
async function openEditor(tool = 'tapoff') {
  const my = draft; await edJob; const cur = await toCanvas(my.work || my.photo), base = await toCanvas(my.raw || my.photo); if (!live(my)) return;
  E = { draft: my, base, cur, tool, turned: false, neck: null, size: 36, undo: [], crop: null, color: '', last: null, view: { k: 1, x: 0, y: 0 }, fingers: new Map(), before: { raw: draft.raw, work: draft.work, photo: draft.photo, fit: draft.item.fit, color: draft.item.color, colorName: draft.item.colorName } };
  sheet(`<div class="sheet"><div class="row between"><h2 style="margin:0">사진 손질</h2><span class="mute" id="edsaved" role="status"></span></div><div id="edbar"></div><div style="text-align:center"><div class="edwrap"><canvas id="ed" class="checker"></canvas></div></div><div class="g2"><button class="btn line" data-do="ed-cancel">고치기 전으로</button><button class="btn" data-do="ed-done">완료</button></div></div>`);
  if (tool === 'neck') neckOf(); drawEditorBar(); paintEditor();
}
function drawEditorBar() {
  const tap = { tapoff: '남은 배경을 누르면 한 번에 지워져요. 잘못되면 되돌리기를 누르세요.', tapon: '잘못 지워진 옷 부분을 누르면 다시 살아나요.', move: '두 손가락으로 벌리면 커지고, 한 손가락으로 끌면 움직여요.' }[E.tool], tools = [['tapoff', '눌러 지우기'], ['tapon', '눌러 살리기'], ...(isTop(E.draft) ? [['neck', '목·옷걸이']] : []), ['erase', '지우개'], ['restore', '복구'], ['move', '확대·이동'], ['turn', '회전'], ['crop', '자르기'], ['pick', '색 찍기']];
  $('#edbar').innerHTML = `<div class="wrap">${tools.map(([k, n]) => `<button class="chip" aria-pressed="${E.tool === k}" data-do="tool" data-v="${k}">${n}</button>`).join('')}<button class="link" data-do="ed-undo" ${E.undo.length ? '' : 'disabled style="opacity:.4"'}>되돌리기</button></div>
  ${E.tool === 'neck' ? `<div style="display:grid;gap:8px;margin-top:10px"><button class="btn" data-do="neck-auto">남은 목·옷걸이 한 번에 지우기</button><p class="mute">잘 안 지워지면 점선을 끌어 맞춘 뒤 아래 버튼을 누르세요.</p><div class="g2"><label class="f">너비<input type="range" id="neckw" min="4" max="36" value="${E.neck ? Math.round(E.neck.rx / E.neck.bw * 100) : 17}"></label><label class="f">깊이<input type="range" id="neckh" min="2" max="60" value="${E.neck ? Math.round(E.neck.ry / E.neck.bw * 100) : 18}"></label></div><div class="row"><button class="btn line" data-do="neck-cut">점선 안 지우기</button><button class="btn line" data-do="neck-back">점선 안 되살리기</button></div></div>` : E.tool === 'turn' ? `<div class="row"><button class="btn line" data-do="ed-turn" data-v="-90">왼쪽 90°</button><button class="btn line" data-do="ed-turn" data-v="90">오른쪽 90°</button></div><label class="f">기울기 <span id="tiltv">0°</span><input type="range" id="tilt" min="-45" max="45" value="0"></label>` : tap ? `<p class="mute" role="status" style="min-height:52px;padding-top:14px">${E.busy ? '찾는 중이에요…' : tap}</p>${E.tool === 'move' ? '<div class="row"><button class="btn line" data-do="ed-zoom" data-v="0.67">작게</button><button class="btn line" data-do="ed-zoom" data-v="1.5">크게</button><button class="btn line" data-do="ed-zoom" data-v="0">전체 보기</button></div>' : ''}` : E.tool === 'crop' ? `<div class="row" style="min-height:52px"><p class="mute grow">남길 부분을 끌어서 표시하세요.</p><button class="btn line auto" data-do="ed-crop" ${E.crop ? '' : 'disabled'}>자르기</button></div>` : E.tool === 'pick' ? `<p class="mute" style="min-height:52px;padding-top:14px">${E.color ? `<i class="dot" style="background:${E.color}"></i>${colorName(E.color)}` : '옷에서 대표 색을 눌러 주세요.'}</p>` : `<label class="f">붓 크기<input type="range" id="brush" min="6" max="120" value="${E.size}"></label>`}`;
}
function paintEditor() {
  const c = $('#ed'), w = E.cur.width, h = E.cur.height;
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  const x = c.getContext('2d'); x.clearRect(0, 0, w, h);
  if (E.tool === 'restore' || E.tool === 'tapon') { x.globalAlpha = 0.25; x.drawImage(E.base, 0, 0); x.globalAlpha = 1; }
  x.drawImage(E.cur, 0, 0);
  if (E.tool === 'neck' && E.neck) for (const [col, off] of [['#1c1b19', 0], ['#fff', 1]]) { neckPath(x, E.neck); x.strokeStyle = col; x.lineWidth = Math.max(2, w / 250); x.setLineDash([w / 60, w / 60]); x.lineDashOffset = off * w / 60; x.stroke(); x.setLineDash([]); }
  if (E.crop) { const [a, b, W, H] = E.crop; x.fillStyle = '#1c1b1980'; x.beginPath(); x.rect(0, 0, w, h); x.rect(a, b, W, H); x.fill('evenodd'); x.strokeStyle = '#fff'; x.lineWidth = Math.max(2, w / 200); x.strokeRect(a, b, W, H); }
}
// 목 자리: 옷깃 가운데의 타원과 그 위쪽 전부
function neckOf() { const z = E.neck ||= Fit.neckZone(pixels(E.cur)); if (!z) toast('목 자리를 찾지 못했어요. 지우개를 써 주세요'); return z; }
function neckPath(x, z) { x.beginPath(); x.moveTo(z.x - z.rx, 0); x.lineTo(z.x - z.rx, z.y); x.ellipse(z.x, z.y, z.rx, z.ry, 0, Math.PI, 0, true); x.lineTo(z.x + z.rx, 0); x.closePath(); }
function neckEdit(back) {
  if (E.busy || !neckOf()) return; remember(); const x = E.cur.getContext('2d'); x.save();
  if (back) { neckPath(x, E.neck); x.clip(); x.drawImage(E.base, 0, 0); } else { x.globalCompositeOperation = 'destination-out'; x.filter = 'blur(1px)'; neckPath(x, E.neck); x.fill(); }
  x.restore(); drawEditorBar(); paintEditor();
}
function neckAuto() {
  if (E.busy) return; const d = pixels(E.cur), m = Fit.neckJunk(d); if (!m) return toast('옷 색과 다른 부분을 찾지 못했어요. 점선을 맞춰 지워 주세요');
  remember(); keepMask(E.cur, Float32Array.from(m, (v, p) => v ? 0 : d.data[p * 4 + 3] / 255)); drawEditorBar(); paintEditor(); toast('목 부분을 지웠어요', () => { if (E) act['ed-undo'](); }); toastEl.dataset.form = 1;
}
function setView(k, x, y) { // 손질 화면만 크게 본다. 사진은 그대로다
  const w = $('.edwrap'), W = w.clientWidth, H = w.clientHeight; k = Math.max(1, Math.min(8, k));
  E.view = { k, x: Math.min(0, Math.max(W - W * k, x)), y: Math.min(0, Math.max(H - H * k, y)) }; $('#ed').style.transform = `translate(${E.view.x}px,${E.view.y}px) scale(${k})`;
}
function zoomAt(k, cx, cy) { const v = E.view, n = Math.max(1, Math.min(8, k)); setView(n, cx - (cx - v.x) / v.k * n, cy - (cy - v.y) / v.k * n); }
function turned(c, deg) { // 잘리지 않게 넓혀서 돌린다
  const t = deg * Math.PI / 180, n = Math.abs(Math.sin(t)), m = Math.abs(Math.cos(t)), o = document.createElement('canvas'); o.width = Math.round(c.width * m + c.height * n); o.height = Math.round(c.width * n + c.height * m);
  const x = o.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.translate(o.width / 2, o.height / 2); x.rotate(t); x.drawImage(c, -c.width / 2, -c.height / 2); return o;
}
function turnEditor(deg) { if (!deg || E.busy) return; remember(); E.base = turned(E.base, deg); E.cur = turned(E.cur, deg); E.turned = true; E.crop = E.neck = null; setView(1, 0, 0); drawEditorBar(); paintEditor(); }
const copyCanvas = (c, a = 0, b = 0, w = c.width, h = c.height) => { const o = document.createElement('canvas'); o.width = w; o.height = h; o.getContext('2d', { willReadFrequently: true }).drawImage(c, -a, -b); return o; };
function remember() { E.undo.push({ base: E.base, cur: E.cur, turned: E.turned }); if (E.undo.length > 10) E.undo.shift(); E.cur = copyCanvas(E.cur); edSoon(); }
function cropEditor() {
  if (!E.crop) return;
  const [a, b, w, h] = E.crop.map(Math.round); remember();
  E.base = copyCanvas(E.base, a, b, w, h); E.cur = copyCanvas(E.cur, a, b, w, h); E.crop = E.neck = null; setView(1, 0, 0); drawEditorBar(); paintEditor();
}
function brush(from, to) {
  const x = E.cur.getContext('2d'), rad = E.size / 2 * E.k;
  x.save();
  if (E.tool === 'erase') { x.globalCompositeOperation = 'destination-out'; x.lineCap = 'round'; x.lineWidth = rad * 2; x.beginPath(); x.moveTo(...from); x.lineTo(to[0] + 0.01, to[1]); x.stroke(); }
  else {
    const n = Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / (rad / 2)) || 1; x.beginPath();
    for (let i = 0; i <= n; i++) { const a = from[0] + (to[0] - from[0]) * i / n, b = from[1] + (to[1] - from[1]) * i / n; x.moveTo(a + rad, b); x.arc(a, b, rad, 0, 7); }
    x.clip(); x.drawImage(E.base, 0, 0);
  }
  x.restore(); paintEditor();
}
async function tapEditor(q, on) { // 누른 물건 하나를 통째로 지우거나 살린다
  if (E.busy) return; const my = E; E.busy = true; drawEditorBar(); await new Promise(r => setTimeout(r, 40));
  try {
    const w = E.cur.width, h = E.cur.height, at = Math.min(h - 1, Math.floor(q[1])) * w + Math.min(w - 1, Math.floor(q[0]));
    if (!on && my.wearOf !== my.base) { const g = await garmentMask(my.base, my.draft.item.category); if (E !== my) return; my.wear = g; my.wearOf = my.base; }
    if (!on && my.wear && my.wear[at] < 0.5) { remember(); keepMask(E.cur, my.wear); return; } // 옷 바깥을 눌렀으면 배경을 모두 지운다
    const m = await touchMask(onWhite(on ? E.base : E.cur), q[0] / w, q[1] / h); if (E !== my) return;
    const a = E.cur.getContext('2d').getImageData(0, 0, w, h).data; let all = 0, hit = 0; for (let p = 0; p < m.length; p++) if (a[p * 4 + 3] > 128) { all++; if (m[p] > 0.5) hit++; }
    if (m[at] < 0.5 || (!on && hit > all * 0.5)) toast(on ? '여기서는 옷을 찾지 못했어요. 복구 붓을 써 주세요' : '이 부분만 골라내지 못했어요. 지우개를 써 주세요');
    else { remember(); if (on) E.cur.getContext('2d').drawImage(keepMask(copyCanvas(E.base), m), 0, 0); else keepMask(E.cur, m, false); }
  } catch (e) { console.warn(e); toast('도구를 받지 못했어요. 처음 한 번은 인터넷이 필요해요'); }
  finally { my.busy = false; if (E === my && $('#edbar')) { drawEditorBar(); paintEditor(); } }
}
const edPoint = e => { const c = $('#ed').getBoundingClientRect(); E.k = E.cur.width / c.width; return [Math.max(0, Math.min(E.cur.width, (e.clientX - c.left) * E.k)), Math.max(0, Math.min(E.cur.height, (e.clientY - c.top) * E.k))]; };
// 두 손가락 확대는 어느 도구에서나 된다
function edGrab() { const r = $('.edwrap').getBoundingClientRect(), t = [...E.fingers.values()]; E.hold = t.length ? { c: center(t), d: spread(t), v: { ...E.view }, l: r.left, t: r.top } : null; }
document.addEventListener('pointerdown', e => {
  if (e.target.id !== 'ed' || !E || E.fingers.size > 1) return;
  E.fingers.set(e.pointerId, [e.clientX, e.clientY]); edGrab();
  if (E.fingers.size === 2) { e.target.setPointerCapture(e.pointerId); clearTimeout(E.tapWait); if (E.last && (E.tool === 'erase' || E.tool === 'restore')) { const u = E.undo.pop(); if (u) { E.base = u.base; E.cur = u.cur; E.turned = u.turned; } } if (E.tool === 'crop') E.crop = null; E.last = null; paintEditor(); }
}, true);
document.addEventListener('pointermove', e => {
  if (!E?.hold || !E.fingers.has(e.pointerId)) return; E.fingers.set(e.pointerId, [e.clientX, e.clientY]);
  if (E.fingers.size < 2 && E.tool !== 'move') return;
  const h = E.hold, t = [...E.fingers.values()], c = center(t), k = Math.max(1, Math.min(8, h.v.k * (h.d ? spread(t) / h.d : 1))); setView(k, c[0] - h.l - (h.c[0] - h.l - h.v.x) / h.v.k * k, c[1] - h.t - (h.c[1] - h.t - h.v.y) / h.v.k * k);
}, true);
for (const n of ['pointerup', 'pointercancel']) document.addEventListener(n, e => { if (E?.fingers.delete(e.pointerId)) edGrab(); }, true);
document.addEventListener('pointerdown', e => {
  if (e.target.id !== 'ed' || !E || !e.isPrimary) return;
  const q = edPoint(e); e.target.setPointerCapture(e.pointerId);
  if (E.tool === 'move' || E.tool === 'turn' || E.fingers.size > 1) return;
  if (E.tool === 'pick') {
    const a = E.cur.getContext('2d').getImageData(Math.max(0, q[0] - 3), Math.max(0, q[1] - 3), 7, 7).data, t = [0, 0, 0]; let n = 0;
    for (let i = 0; i < a.length; i += 4) if (a[i + 3] > 200) { n++; t.forEach((_, k) => { t[k] += a[i + k]; }); }
    if (n) { E.color = '#' + t.map(v => Math.round(v / n).toString(16).padStart(2, '0')).join(''); drawEditorBar(); edSoon(); }
    return;
  }
  if (E.tool === 'tapoff' || E.tool === 'tapon') { const on = E.tool === 'tapon'; E.tapWait = setTimeout(() => E && tapEditor(q, on), 180); return; } // 두 번째 손가락이 닿으면 확대로 본다
  if (E.busy) return;
  E.last = q; if (E.tool === 'neck') return;
  if (E.tool === 'crop') { E.start = q; return; }
  remember(); brush(q, q);
});
document.addEventListener('pointermove', e => {
  if (!E?.last || e.target.id !== 'ed' || !e.isPrimary) return;
  const q = edPoint(e);
  if (E.tool === 'crop') { const s = E.start; E.crop = [Math.min(s[0], q[0]), Math.min(s[1], q[1]), Math.abs(q[0] - s[0]), Math.abs(q[1] - s[1])]; paintEditor(); } else if (E.tool === 'neck') { const z = E.neck; if (z) { z.x += q[0] - E.last[0]; z.y += q[1] - E.last[1]; paintEditor(); } } else brush(E.last, q);
  E.last = q;
});
for (const n of ['pointerup', 'pointercancel']) document.addEventListener(n, e => { if (!E?.last || !e.isPrimary) return; E.last = null; if (E.crop && (E.crop[2] < 20 || E.crop[3] < 20)) { E.crop = null; paintEditor(); } if ($('#edbar')) drawEditorBar(); });

// ---------- 3. 사이즈 비교 ----------
function refFor(it) { // 비교 기준 옷: 직접 고른 것 → 잘 맞는 옷
  const list = S.closet.filter(c => c.category === it.category && c.m.length);
  const id = refId[it.category];
  if (id === 'none') return null;
  return list.find(c => c.id === id) || list.find(c => c.fav) || null;
}
const analyze = it => bestSize(it.category, it.sizes, S.profile, { ref: it.category === '상의' || it.category === '아우터' ? refFor(it) : null, elastic: it.elastic, stretch: it.stretch });
let sizePick = '';
function vShop() {
  const it = S.shop.find(i => i.id === shopId) || S.shop[0];
  if (it) shopId = it.id;
  return `<section class="tab"><div class="row between"><div><h1>사이즈 비교</h1><p class="mute">실측표를 내 몸과 옷장에 대봐요.</p></div><button class="btn point auto" data-do="shop-add">상품 추가</button></div>
  ${S.shop.length > 1 ? `<label class="f">상품<select data-change="shop">${S.shop.map(i => `<option value="${i.id}" ${i.id === shopId ? 'selected' : ''}>${esc(i.name)}</option>`).join('')}</select></label>` : ''}
  ${it ? shopResult(it) : '<div class="card"><p>사려는 옷의 실측표를 붙여넣으면 어떤 사이즈가 맞는지 알려드려요.</p></div>'}</section>`;
}
function shopResult(it) {
  const { all, best } = analyze(it), cur = all.find(x => x.name === sizePick) || best || all[0];
  const refs = S.closet.filter(c => c.category === it.category && c.m.length), ref = refFor(it), upper = it.category === '상의' || it.category === '아우터';
  const alike = S.closet.filter(c => c.category === it.category && colorGap(c.color, it.color) < 0.09);
  const slot = { 아우터: 'outer', 상의: 'top', 하의: 'bottom', 신발: 'shoes' }[it.category];
  const match = S.closet.length ? combos(it, slot).filter(h => h.score >= 85).length : 0;
  return `<div class="card"><div class="row"><div class="pic" style="width:84px;flex:none;border-radius:12px;overflow:hidden">${P[it.id] ? `<img src="${P[it.id]}" alt="">` : icon(it.category, it.color)}</div><div class="grow"><b>${esc(it.name)}</b><p class="mute"><i class="dot" style="background:${it.color}"></i>${esc(it.colorName)}${it.price ? ' · ' + esc(it.price) : ''}${it.sample ? ' · 예시' : ''}</p>${it.url ? `<a class="mute" href="${esc(it.url)}" target="_blank" rel="noopener noreferrer">상품 페이지 열기</a>` : ''}</div><button class="link" data-do="shop-edit" data-v="${it.id}">수정</button></div></div>
  ${cur ? `<div class="card"><div class="row between" style="align-items:flex-start"><div><p class="mute">${best && cur === best ? '추천 사이즈' : '선택한 사이즈'}</p><h1 style="margin:0">${esc(cur.name)} · ${cur.verdict}</h1></div>${cur.score === null ? '' : `<span class="score">${cur.score}<small>점</small></span>`}</div>
  <p style="margin:8px 0 14px">${cur.comment}${cur.note ? `<br><span class="mute">${cur.note}</span>` : ''}</p>
  ${all.length > 1 ? `<div class="wrap" style="margin-bottom:8px">${all.map(x => `<button class="chip" aria-pressed="${x === cur}" data-do="size" data-v="${esc(x.name)}">${esc(x.name)}${x.score === null ? '' : ` ${x.score}점`}</button>`).join('')}</div>` : ''}
  ${cur.parts.map(meter).join('')}
  ${cur.parts.length ? '<p class="mute">초록 구간이 권장 범위, 세로선이 이 옷이에요.</p>' : ''}
  ${upper && refs.length ? `<label class="f" style="margin-top:12px">기장 비교 기준<select data-change="ref" data-cat="${it.category}"><option value="none">키 대비 권장 길이</option>${refs.map(c => `<option value="${c.id}" ${ref?.id === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>` : ''}</div>` : '<div class="card"><p>실측표가 비어 있어요. ‘수정’에서 치수를 넣어 주세요.</p></div>'}
  <div class="card"><h2>내 옷장과 비교</h2><ul style="margin-top:0"><li>85점 이상으로 어울리는 조합 ${match}개</li><li>${alike.length ? `비슷한 색의 ${it.category}가 이미 있어요: ${alike.map(a => esc(a.name)).join(', ')}` : `비슷한 색의 ${it.category}는 없어요`}</li></ul></div>
  <button class="btn" data-do="wear" data-v="${it.id}">입혀보기</button><button class="btn line" data-do="bought" data-v="${it.id}" ${cur ? '' : 'disabled'}>${cur ? esc(cur.name) + ' 사이즈로 ' : ''}옷장에 옮기기</button>`;
}
function meter(x) {
  const span = Math.max(x.hi - x.lo, 4), a = Math.min(x.lo - span, x.val - 1), b = Math.max(x.hi + span, x.val + 1), pc = v => ((v - a) / (b - a) * 100).toFixed(1), sg = v => x.abs || v <= 0 ? v : '+' + v;
  return `<div class="part"><div class="row between"><b>${LABEL[x.key].replace('단면', x.key === 'length' ? '' : ' 여유')}</b><span class="${x.state}">${sg(x.val)}${x.unit} · ${{ ok: '적당', low: x.key === 'length' || x.key === 'sleeve' || x.key === 'rise' ? '짧음' : '작음', high: x.key === 'length' || x.key === 'sleeve' || x.key === 'rise' ? '긺' : '큼' }[x.state]}</span></div><div class="meter"><i style="left:${pc(x.lo)}%;width:${(pc(x.hi) - pc(x.lo)).toFixed(1)}%"></i><b class="${x.state}" style="left:${pc(x.val)}%"></b></div><p class="mute">${esc(x.how)} · 권장 ${sg(x.lo)}~${sg(x.hi)}${x.unit}</p></div>`;
}
function combos(it, slot) { // 이 상품을 넣은 상의+하의 조합의 점수
  const of = c => c === it.category ? [it] : S.closet.filter(i => i.category === c), out = [];
  for (const top of of('상의')) for (const bottom of of('하의')) out.push(harmony({ top, bottom, [slot]: it }, S.profile.tone));
  return out;
}

// ---------- 4. 코디·착용 ----------
const SLOTS = [['outer', '아우터'], ['top', '상의'], ['bottom', '하의'], ['shoes', '신발']];
let order = [...ORDER], look = null, weather = '선선', withShop = false, mode = 'doll', layer = 'top', recs = null, edit = false; // edit: 켰을 때만 사진 위의 옷을 끌 수 있다. 꺼져 있으면 화면만 스크롤된다
const find = id => S.closet.find(i => i.id === id) || S.shop.find(i => i.id === id) || null;
const wear = () => Object.fromEntries(SLOTS.map(([k]) => [k, find(look[k])]));
function initLook() {
  const first = c => S.closet.find(i => i.category === c)?.id || '';
  look = look || { outer: '', top: first('상의'), bottom: first('하의'), shoes: first('신발') };
  for (const [k, c] of SLOTS) if (!(k === 'shoes' && look[k] === '') && find(look[k])?.category !== c) look[k] = k === 'outer' ? '' : first(c);
}
function keepView() { // 고른 옷과 화면을 기억해 다음에 이어 본다
  const v = { ids: { ...look }, order: [...order], mode, weather, withShop }; if (JSON.stringify(v) === JSON.stringify(S.view)) return; S.view = v; if (db) save();
}
function openView() { const v = S.view; look = v ? { ...v.ids } : null; order = v ? [...v.order] : [...ORDER]; mode = v?.mode || 'doll'; weather = v?.weather || '선선'; withShop = !!v?.withShop; }
function vFit() {
  initLook();
  const w = wear(), h = harmony(w, S.profile.tone);
  if (mode === 'photo' && !P.me) mode = 'doll'; if (mode !== 'photo') edit = false;
  if (!w[layer] && !(layer === 'body' && mode === 'photo' && auto && P.me)) layer = SLOTS.map(x => x[0]).find(k => w[k]) || 'top';
  return `<section class="tab"><div><h1>코디·착용</h1><p class="mute">${mode === 'photo' ? '몸에 맞춘 뒤 옷 실측과 내 치수의 차이만큼 크기를 조절해요.' : '마네킹은 내 치수와 옷 실측 비율로 그려요.'}</p></div>
  <div class="card"><div class="row between" style="margin-bottom:10px"><div class="wrap"><button class="chip" aria-pressed="${mode === 'doll'}" data-do="mode" data-v="doll">마네킹</button><button class="chip" aria-pressed="${mode === 'photo'}" data-do="mode" data-v="photo">내 사진</button></div><button class="link" data-do="export">이미지 저장</button></div>
  <div class="stage ${edit ? 'editing' : ''}" id="stage"><canvas id="cv" width="720" height="960" role="img" aria-label="선택한 옷을 입힌 미리보기"></canvas><div class="scan"></div></div>
  <div class="wrap" style="margin-top:10px"><button class="chip" aria-pressed="${tucked()}" data-do="tuck">상의 넣어 입기</button>${mode === 'photo' ? `<button class="chip" aria-pressed="${edit}" data-do="edit-fit">${edit ? '고치기 끝' : '옷 위치 고치기'}</button>` : ''}${edit ? `<button class="chip" data-do="fit-undo" ${undos.length ? '' : 'disabled'}>되돌리기</button>` : ''}</div>
  ${mode === 'photo' ? `<label class="check"><input type="checkbox" data-change="auto" ${auto ? 'checked' : ''}>몸에 맞춰 입히기</label>${auto ? `<p class="mute" id="fitnote" role="status" style="margin:4px 0 10px">${noteText()}</p>${noPhoto(w)}${edit ? `<div class="wrap">${fitItems().map(k => `<button class="chip" aria-pressed="${layer === k}" data-do="layer" data-v="${k}">${KIND[k]} 고치기</button>`).join('')}${fitItems().length ? `<button class="chip" aria-pressed="${layer === 'body'}" data-do="layer" data-v="body">몸 기준점</button>` : ''}</div>${layer === 'body' ? '<p class="mute" style="margin-top:10px">어깨, 팔꿈치, 손목, 골반, 무릎, 발목 점을 한 번만 맞춰 두면 모든 옷에 쓰여요.</p>' : ''}${fitItems().includes(layer) ? `<div class="g2" style="margin-top:14px">${[['Z0', '전체 너비'], ['Z1', '전체 길이'], ...(layer === 'shoes' ? [] : [['V0', layer === 'bottom' ? '바지통' : '소매 폭']])].map(([k, n]) => `<label class="f">${n}<input type="range" data-fit="${k}" min="-40" max="60" value="${find(look[layer]).fit?.[k[0]]?.[k[1]] || 0}"></label>`).join('')}</div>` : ''}${layer === 'shoes' && fitItems().includes('shoes') ? '<button class="link" data-do="shoe-flip">신발 앞뒤 바꾸기</button> ' : ''}<button class="link" data-do="fit-reset">처음 맞춤으로 되돌리기</button>` : ''}` : ''}` : ''}${mode === 'photo' && !auto && fitFail ? `<p role="status" class="low" style="font-size:13px;margin:4px 0 10px">${fitFail}</p>` : ''}${mode === 'photo' && !auto && !edit ? '<p class="mute">옷을 옮기려면 ‘옷 위치 고치기’를 누르세요.</p>' : ''}${mode === 'photo' && !auto && edit ? `<p class="mute" style="margin:10px 0">옷을 고른 뒤 끌어서 옮기고, 두 손가락으로 크기를 맞추세요. 위치는 옷마다 저장돼요.</p><div class="wrap">${SLOTS.filter(([k]) => w[k]).map(([k, n]) => `<button class="chip" aria-pressed="${layer === k}" data-do="layer" data-v="${k}">${n}</button>`).join('')}</div><div class="row" style="margin-top:4px"><button class="link" data-do="front">앞으로</button><button class="link" data-do="back">뒤로</button><button class="link" data-do="pos-reset">위치 초기화</button></div><div class="g2"><label class="f">너비<input type="range" data-pos="w" min="5" max="130" value="${Math.round((posOf(layer)?.w || 0.4) * 100)}"></label><label class="f">길이<input type="range" data-pos="h" min="3" max="110" value="${Math.round((posOf(layer)?.h || 0.4) * 100)}"></label></div><label class="f">진하기<input type="range" data-pos="o" min="20" max="100" value="${Math.round((posOf(layer)?.o ?? 1) * 100)}"></label>` : ''}</div>
  ${mode === 'photo' ? sizeCard(w) : ''}<div class="card"><h2>옷 고르기</h2><div class="g2">${SLOTS.map(([k, c]) => `<label class="f">${c}<select data-change="slot" data-slot="${k}">${k === 'top' || k === 'bottom' ? '' : '<option value="">안 함</option>'}${S.closet.filter(i => i.category === c).map(i => opt(i, k)).join('')}${S.shop.some(i => i.category === c) ? `<optgroup label="살까 말까">${S.shop.filter(i => i.category === c).map(i => opt(i, k)).join('')}</optgroup>` : ''}</select></label>`).join('')}</div></div>
  ${h ? `<div class="card"><div class="row between"><h2 style="margin:0">배색 점수</h2><span class="score">${h.score}<small>점</small></span></div><ul>${h.why.map(x => `<li>${x}</li>`).join('')}</ul><button class="btn" style="margin-top:14px" data-do="keep">코디 저장</button></div>` : '<div class="card"><p>상의와 하의가 하나씩 있어야 코디를 볼 수 있어요.</p></div>'}
  <div class="card"><h2>코디 추천</h2>${chips('weather', ['더움', '선선', '추움'], weather)}<label class="check"><input type="checkbox" data-change="withShop" ${withShop ? 'checked' : ''}>살까 말까 한 옷도 넣기</label><button class="btn point" data-do="recommend">추천 받기</button>
  ${recs ? (recs.length ? `<div class="list" style="margin-top:14px">${recs.map((r, n) => `<div class="row between"><div class="grow">${dots(r)}<p style="font-size:14px">${SLOTS.map(([k]) => r[k] && esc(r[k].name)).filter(Boolean).join(' + ')}</p></div><b>${r.score}점</b><button class="link" data-do="use-rec" data-v="${n}">입기</button></div>`).join('')}</div>` : '<p class="mute" style="margin-top:12px">이 날씨에 맞는 상의와 하의가 부족해요. 옷의 계절 설정을 확인해 보세요.</p>') + (recCut ? `<p class="mute" style="margin-top:12px">내 치수에 맞지 않는 옷 ${recCut}벌은 추천에서 뺐어요.</p>` : '') : ''}</div>
  <div class="card"><h2>저장한 코디 ${S.outfits.length}</h2>${S.outfits.length ? `<div class="list">${S.outfits.map(o => `<div class="row between"><div class="grow"><p style="font-size:14px">${o.names.map(esc).join(' + ')}</p><span class="mute">${o.score}점 · ${esc(o.date)}</span></div><button class="link" data-do="use-saved" data-v="${o.id}">입기</button><button class="link" style="color:var(--mute)" data-do="del-saved" data-v="${o.id}">삭제</button></div>`).join('')}</div>` : '<p class="mute">마음에 드는 코디를 저장하면 여기에 모여요.</p>'}</div></section>`;
}
const noPhoto = w => { const n = SLOTS.filter(([k]) => w[k] && !P[w[k].id]).map(([k]) => w[k].name); return n.length ? `<p class="mute" style="margin:0 0 10px">사진이 없어 보이지 않는 옷: ${n.map(esc).join(', ')}</p>` : ''; };
const opt = (i, k) => `<option value="${i.id}" ${look[k] === i.id ? 'selected' : ''}>${esc(i.name)}</option>`;
let recCut = 0; // 몸에 맞지 않아 추천에서 뺀 옷 수
const fitsMe = i => i.fav || wearable(i.m ? judge(i.category, i.m, S.profile, { elastic: i.elastic, stretch: i.stretch }) : analyze(i).best); // ‘잘 맞는 옷’으로 표시한 옷은 그 판단을 따른다
const dots = r => SLOTS.map(([k]) => r[k] ? `<i class="dot" style="background:${r[k].color}"></i>` : '').join('');

// ---------- 미리보기 그리기 ----------
const imgs = new Map();
function img(id) {
  if (!P[id]) return null;
  let i = imgs.get(id);
  if (!i) { i = new Image(); i.onload = () => { if (tab === 'fit') mode === 'photo' ? render() : drawStage(); }; i.src = P[id]; imgs.set(id, i); }
  return i.complete && i.naturalWidth ? i : null;
}
const DEFPOS = { outer: { x: 0.24, y: 0.17, w: 0.52, h: 0.42 }, top: { x: 0.27, y: 0.18, w: 0.46, h: 0.36 }, bottom: { x: 0.33, y: 0.46, w: 0.34, h: 0.46 }, shoes: { x: 0.38, y: 0.9, w: 0.24, h: 0.06 } };
function posOf(k) {
  const it = find(look?.[k]);
  if (!it || it.pos) return it ? it.pos : null;
  const d = { ...DEFPOS[k], o: 1 }, im = img(it.id);
  if (im) { // 사진 원래 비율을 지킨다. 화면은 720×960이라 0.75를 곱한다
    const ratio = im.height / im.width * 0.75, c = d.x + d.w / 2;
    if (k === 'bottom') { d.w = d.h / ratio; d.x = c - d.w / 2; } else d.h = d.w * ratio;
  }
  if (im || !P[it.id]) it.pos = d; // 사진을 읽기 전에는 임시 위치만 쓴다
  return d;
}
const tucked = () => order.indexOf('top') < order.indexOf('bottom');
function shift(d) { // 화면에 있는 옷끼리만 순서를 바꾼다
  const on = order.filter(k => find(look[k])), n = on.indexOf(layer), other = on[n + d];
  if (!other) return toast(d > 0 ? '이미 맨 앞이에요' : '이미 맨 뒤예요');
  const a = order.indexOf(layer), b = order.indexOf(other); order.splice(a, 1); order.splice(b, 0, layer); render();
}
function sizeOf(it) { // 상품은 추천(또는 고른) 사이즈로 입히고 견준다
  if (it.m) return { name: '', m: it.m, ...judge(it.category, it.m, S.profile, { elastic: it.elastic, stretch: it.stretch }) };
  const { all, best } = analyze(it);
  return (it.id === shopId && all.find(x => x.name === sizePick)) || best || all[0] || { name: '', m: {}, parts: [] };
}
const measure = it => sizeOf(it).m;
// 늘어나는 옷은 이만큼 작아도 몸을 덮게 그린다(둘레 cm)
const giveOf = it => { const g = it.stretch === '좋음' ? GIVE['좋음'] : {}; return { ...g, waist: (g.waist || 0) + (it.elastic ? 20 : 0) }; };
const SAY = { sleeve: ['짧음', '김'], length: ['짧음', '김'], rise: ['짧음', '김'], shoulder: ['좁음', '넓음'], size: ['작음', '큼'] };
function sizeCard(w) { // 내 몸과 옷 실측의 차이를 부위별로 보여 준다
  const rows = SLOTS.filter(([k]) => w[k]).map(([k]) => {
    const it = w[k], r = sizeOf(it), word = x => x.state === 'ok' ? '알맞음' : (SAY[x.key] || ['작음', '헐렁함'])[x.state === 'low' ? 0 : 1];
    const list = r.parts.map(x => `<li>${LABEL[x.key].replace(/단면|너비|길이|\(mm\)/, '')} ${x.abs ? '' : x.val > 0 ? '+' : ''}${x.val}${x.unit} <b class="${x.state}">${word(x)}</b></li>`).join('');
    return `<div><p style="font-size:14px"><b>${esc(it.name)}</b>${r.name ? ` · ${esc(r.name)}` : ''}</p>${list ? `<ul class="fits">${list}</ul>${r.blocked ? `<p class="low" style="font-size:13px">${r.blocked}.</p>` : ''}${r.note ? `<p class="mute">${r.note}</p>` : ''}` : `<p class="mute">옷 실측이나 내 치수가 없어 크기를 견주지 못했어요.${KIND[k] ? ' 사진은 몸에만 맞춰 입혀요.' : ''}</p>`}</div>`;
  });
  return rows.length ? `<div class="card" id="sizes"><h2>내 몸과 옷 크기</h2><p class="mute" style="margin-bottom:10px">숫자는 옷에서 내 치수를 뺀 값이에요. 가슴·허리·엉덩이·허벅지는 둘레로 견주고, 총장은 옷 길이로 보여 줄 때도 있어요. 알맞은 범위는 프로필의 ${esc(S.profile.fit)} 핏 기준이에요.</p><div class="list">${rows.join('')}</div></div>` : '';
}
function drawStage() {
  const cv = $('#cv'); if (!cv) return;
  const x = cv.getContext('2d'); x.clearRect(0, 0, 720, 960);
  mode === 'photo' ? drawPhoto(x) : drawDoll(x);
  if (!dotHold) autoFit();
}
function drawPhoto(x) {
  const me = img('me'), w = wear();
  if (auto && fitted && fitItems().length) return drawFitted(x); // 다시 계산하는 동안은 앞 결과를 보여 준다
  if (me) { const k = Math.min(720 / me.width, 960 / me.height); x.drawImage(me, (720 - me.width * k) / 2, (960 - me.height * k) / 2, me.width * k, me.height * k); }
  for (const k of order) {
    if (w[k]) drawFlat(x, k, w[k]);
  }
}
function drawFlat(x, k, it) {
  const p = posOf(k), im = img(it.id), X = p.x * 720, Y = p.y * 960, W = p.w * 720, H = p.h * 960;
  x.globalAlpha = p.o ?? 1;
  if (im) x.drawImage(im, X, Y, W, H);
  else { x.save(); x.translate(X, Y); x.scale(W / 100, H / 100); x.fillStyle = it.color; x.fill(new Path2D(SHAPE[it.category])); x.strokeStyle = '#0004'; x.stroke(new Path2D(SHAPE[it.category])); x.restore(); }
  x.globalAlpha = 1;
}
// ---------- 자동 맞춤 (휴대폰 안에서만 계산) ----------
let auto = true, fitted = null, fitTried = '', fitBusy = false, fitNote = '', fitFail = '', bodyInfo = null, finder = null, dotHold = null;
const KIND = { outer: '아우터', top: '상의', bottom: '하의', shoes: '신발' }; // 몸에 맞춰 입히는 옷
const fitItems = () => { const w = wear(); return order.filter(k => KIND[k] && w[k] && P[w[k].id]); };
const photoKey = d => d ? d.length + d.slice(-40) : '', meKey = () => photoKey(P.me), myBody = () => S.body?.key === meKey() ? S.body.pts : null; // 직접 고친 몸 기준점은 그 전신사진에만 쓴다
const fitKey = () => JSON.stringify([myBody(), P.me?.length, P.me?.slice(-40), S.profile, order, fitItems().map(k => { const it = find(look[k]); return [k, it.id, P[it.id].length, P[it.id].slice(-40), measure(it), it.fit, giveOf(it)]; })]);
const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
async function bodyOf() { // 전신사진마다 한 번만 찾는다
  const key = P.me.length + P.me.slice(-40);
  if (bodyInfo?.key === key) return bodyInfo;
  if (!finder) {
    const { PoseLandmarker } = await import('./mp/v2/vision_bundle.mjs');
    finder = await PoseLandmarker.createFromOptions(mpWasm(), { baseOptions: { modelAssetPath: mpAt('pose.task') }, runningMode: 'IMAGE', numPoses: 1, outputSegmentationMasks: true });
  }
  const me = await load(P.me), c = canvas(720, 960), x = c.getContext('2d', { willReadFrequently: true }), k = Math.min(720 / me.width, 960 / me.height);
  x.drawImage(me, (720 - me.width * k) / 2, (960 - me.height * k) / 2, me.width * k, me.height * k);
  const r = finder.detect(c), m = r.segmentationMasks?.[0]; bodyInfo = { key, pts: null };
  if (r.landmarks[0] && m) {
    const a = m.getAsFloat32Array(), mask = new Uint8Array(720 * 960);
    for (let y = 0; y < 960; y++) for (let i = 0; i < 720; i++) mask[y * 720 + i] = a[Math.floor(y * m.height / 960) * m.width + Math.floor(i * m.width / 720)] * 255;
    Object.assign(bodyInfo, { pts: r.landmarks[0].map(p => [p.x * 720, p.y * 960, p.visibility]), mask, photo: x.getImageData(0, 0, 720, 960).data });
  }
  r.close?.();
  return bodyInfo;
}
const cutouts = new Map();
async function cutoutOf(id) {
  const key = P[id].length + P[id].slice(-40); if (cutouts.get(id)?.key === key) return cutouts.get(id).im;
  const c = await toCanvas(P[id]), im = c.getContext('2d').getImageData(0, 0, c.width, c.height); cutouts.set(id, { key, im }); return im;
}
async function autoFit() {
  if (tab !== 'fit' || mode !== 'photo' || !auto || !P.me || fitBusy) return;
  const key = fitKey(), ks = fitItems(); if (fitted?.key === key || fitTried === key) return;
  if (!ks.length) { fitted = null; fitNote = '옷에 사진을 넣으면 몸에 맞춰 입혀요.'; return note(); }
  fitBusy = true; fitTried = key; if (!finder) { fitNote = '몸 위치를 찾는 도구를 준비하고 있어요. 처음에는 조금 걸려요.'; note(); }
  try {
    const i = await bodyOf(), own = myBody(), pts = i.pts?.map((p, k) => own?.[k] ? [...own[k], 1] : p), b = pts && Fit.body(pts, i.mask, 720, 960, S.profile);
    if (!b) { fitted = null; fitNote = '전신사진에서 몸을 찾지 못했어요. 정면으로 서서 팔을 살짝 벌린 사진이 필요해요.'; }
    else {
      const items = []; for (const k of ks) { const it = find(look[k]); items.push({ kind: k, im: await cutoutOf(it.id), m: measure(it), move: it.fit || {}, give: giveOf(it) }); }
      const r = Fit.wear(i.photo, b, items), c = canvas(720, 960); c.getContext('2d').putImageData(new ImageData(r.data, 720, 960), 0, 0);
      fitted = { key, c, failed: r.failed, handles: { ...r.handles, body: Object.fromEntries(JOINTS.map(k => [k, [pts[k][0], pts[k][1]]])) } };
      const cloth = r.failed.filter(k => k !== 'shoes'); fitNote = [cloth.length ? `${cloth.map(k => KIND[k]).join(', ')} 모양을 읽지 못했어요. 펼쳐서 찍은 사진인지, 배경이 지워졌는지 확인해 주세요.` : '', !r.failed.includes('shoes') ? '' : b.feet ? '신발을 발에 맞추지 못해 사진 그대로 얹었어요. 두 짝을 나란히 놓고 바로 위에서 찍어 주세요.' : '전신사진에 발끝까지 나와 있지 않아 신발을 맞추지 못했어요.'].filter(Boolean).join(' ') || DRAG_NOTE;
    }
  } catch (e) { console.warn(e); fitted = null; if (finder) fitNote = '옷을 맞추다가 문제가 생겼어요. 옷이나 전신사진을 바꿔서 다시 해 보세요.'; else { auto = false; fitFail = '몸에 맞춰 입히기를 준비하지 못해 껐어요. 처음 한 번은 인터넷이 필요해요. 연결한 뒤 다시 켜 주세요.'; } }
  fitBusy = false;
  if (tab !== 'fit') return;
  auto ? (note(), drawStage()) : render();
  if (auto && fitKey() !== key) autoFit(); // 계산하는 동안 옷이 바뀌었으면 다시
}
const DRAG_NOTE = '점을 끌면 그 부분만, 점이 없는 곳을 끌면 옷 전체가 움직여요.';
const noteText = () => fitNote === DRAG_NOTE && !edit ? '맞춤이 어긋나면 ‘옷 위치 고치기’를 눌러 옮기세요.' : fitNote;
const note = () => { const n = $('#fitnote'); if (n) n.textContent = noteText(); };
function drawFitted(x, dots = edit) {
  const bare = dots && layer === 'body', w = wear(); // 기준점을 고칠 때는 옷을 벗긴 사진을 보여 준다
  if (bare && bodyInfo?.photo) x.putImageData(new ImageData(bodyInfo.photo, 720, 960), 0, 0); else x.drawImage(fitted.c, 0, 0);
  for (const k of order) if (!bare && k === 'shoes' && w[k] && P[w[k].id] && fitted.failed?.includes(k)) drawFlat(x, k, w[k]);
  if (!dots) return;
  for (const p of Object.values(fitted.handles[layer] || {})) { x.beginPath(); x.arc(p[0], p[1], 10, 0, 7); x.fillStyle = '#ffffffd9'; x.fill(); x.lineWidth = 4; x.strokeStyle = '#b5482a'; x.stroke(); }
}
async function newMe(data) { // 다른 전신사진이면 앞 사진에 맞춰 옮긴 점과 위치를 지운다
  const old = P.me, all = [...S.closet, ...S.shop], was = { body: S.body, fitFor: S.fitFor, view: all.map(i => [i, i.fit, i.pos]) }, same = photoKey(data) === (old ? meKey() : S.fitFor), n = same ? 0 : dropMoves(all) + (S.body ? 1 : 0);
  if (!same) S.body = null; S.fitFor = photoKey(data); await setPhoto('me', data); render();
  toast(n ? '사진을 바꾸고, 앞 사진에 맞춘 옷 위치는 지웠어요' : '사진을 저장했어요', !same && old && (() => { S.body = was.body; S.fitFor = was.fitFor; for (const [i, fit, pos] of was.view) { if (fit) i.fit = fit; if (pos) i.pos = pos; } setPhoto('me', old); render(); }));
}
function dotAt(e) { // 손가락에서 가장 가까운 점
  if (!auto || !fitted) return null;
  const r = $('#cv').getBoundingClientRect(), p = [(e.clientX - r.left) / r.width * 720, (e.clientY - r.top) / r.height * 960];
  const n = Object.entries(fitted.handles[layer] || {}).map(([k, q]) => [k, Math.hypot(q[0] - p[0], q[1] - p[1])]).sort((a, b) => a[1] - b[1])[0];
  if (!n) return null; if (layer === 'body') return n[1] < 60 ? { name: n[0], p, id: e.pointerId, body: [...fitted.handles.body[n[0]]] } : null; const name = n[1] < 44 ? n[0] : 'All';
  return { name, p, id: e.pointerId, from: find(look[layer]).fit?.[name] || [0, 0] };
}
let undos = [], held = null; // held: 고치기 직전 상태
const snapFit = () => JSON.stringify({ body: S.body || null, v: [...S.closet, ...S.shop].filter(i => i.fit || i.pos).map(i => [i.id, i.fit || null, i.pos || null]) });
const mark = () => { held ||= snapFit(); };
function noted() { // 고치기가 끝나면 달라졌을 때만 쌓는다
  if (held && held !== snapFit()) { undos.push(held); if (undos.length > 30) undos.shift(); } held = null;
  const b = $('[data-do="fit-undo"]'); if (b) b.disabled = !undos.length;
}
function undoFit() {
  const u = undos.pop(); if (!u) return; const { body, v } = JSON.parse(u), old = new Map(v.map(x => [x[0], x])); held = null; S.body = body;
  for (const i of [...S.closet, ...S.shop]) { const o = old.get(i.id); if (o?.[1]) i.fit = o[1]; else delete i.fit; if (o?.[2]) i.pos = o[2]; else delete i.pos; }
  save(); render();
}
let fitWait = 0;
const fitSoon = () => { clearTimeout(fitWait); fitWait = setTimeout(autoFit, 90); }; // 손이 잠깐 멈추면 다시 입힌다
function dotMove(e) {
  const r = $('#cv').getBoundingClientRect(), it = find(look[layer]), lim = v => Math.max(-300, Math.min(300, v));
  if (dotHold.body) { const v = [dotHold.body[0] + (e.clientX - r.left) / r.width * 720 - dotHold.p[0], dotHold.body[1] + (e.clientY - r.top) / r.height * 960 - dotHold.p[1]]; S.body = { key: meKey(), pts: { ...myBody(), [dotHold.name]: [Math.max(0, Math.min(719, v[0])), Math.max(0, Math.min(959, v[1]))] } }; }
  else it.fit = { ...it.fit, [dotHold.name]: [lim(dotHold.from[0] + (e.clientX - r.left) / r.width * 720 - dotHold.p[0]), lim(dotHold.from[1] + (e.clientY - r.top) / r.height * 960 - dotHold.p[1])] };
  const g = fitted.handles[layer], at = [(e.clientX - r.left) / r.width * 720, (e.clientY - r.top) / r.height * 960], last = dotHold.last || dotHold.p; dotHold.last = at;
  for (const k of dotHold.name === 'All' ? Object.keys(g) : [dotHold.name]) if (g[k]) g[k] = [g[k][0] + at[0] - last[0], g[k][1] + at[1] - last[1]];
  const x = $('#cv').getContext('2d'); x.clearRect(0, 0, 720, 960); drawFitted(x); fitSoon(); // 점은 바로 따라간다
}
function drawDoll(x) {
  const p = S.profile, w = wear(), H = p.height || 170, s = 900 / (H + 6);
  const g = (v, d) => v || d, bs = g(p.shoulder, H * 0.25) / 2, ch = g(p.chest, H * 0.54) * 0.17, wa = g(p.waist, H * 0.46) * 0.175, hi = g(p.hip, H * 0.54) * 0.175, th = g(p.thigh, H * 0.32) / Math.PI, arm = g(p.arm, H * 0.34);
  const sy = H * 0.185, wy = H * 0.4, hy = H * 0.49, cy = H * 0.535, ay = H * 0.96;
  const ang = 0.16, dx = Math.sin(ang), dy = Math.cos(ang), skin = '#d8cbbd';
  x.save(); x.translate(360, 36); x.scale(s, s); x.lineJoin = 'round';
  const both = fn => { for (const m of [1, -1]) { x.save(); x.scale(m, 1); fn(m); x.restore(); } };
  const poly = (pts, fill, line = '#0000002e') => { x.beginPath(); pts.forEach((q, i) => q.length === 4 ? x.quadraticCurveTo(...q) : i ? x.lineTo(...q) : x.moveTo(...q)); x.closePath(); x.fillStyle = fill; x.fill(); if (line) { x.strokeStyle = line; x.lineWidth = 0.5; x.stroke(); } };
  // 몸
  x.fillStyle = skin; x.beginPath(); x.ellipse(0, H * 0.068, H * 0.045, H * 0.066, 0, 0, 7); x.fill();
  x.fillRect(-5.2, H * 0.12, 10.4, H * 0.06);
  both(() => {
    poly([[-0.2, sy - 6], [5, sy - 6], [bs - 2, sy - 1], [bs, sy + 4, bs - 1, sy + 14], [ch, sy + 18], [wa, wy], [hi, hy], [hi, cy + 6], [-0.2, cy]], skin, '');
    x.strokeStyle = skin; x.lineCap = 'round'; x.lineWidth = 8.5; x.beginPath(); x.moveTo(bs - 4, sy + 4); x.lineTo(bs - 4 + dx * arm, sy + 4 + dy * arm); x.stroke();
    x.lineWidth = 7; x.beginPath(); x.moveTo(bs - 4 + dx * arm, sy + 4 + dy * arm); x.lineTo(bs - 4 + dx * (arm + 9), sy + 4 + dy * (arm + 9)); x.stroke();
    poly([[hi, hy], [hi - 0.5, cy + 10], [hi - th * 0.32, ay], [hi - th * 0.32 - 7.5, ay], [Math.max(0.4, hi - th), cy + 8], [0, cy]], skin, '');
  });
  const feet = () => both(() => { x.fillStyle = w.shoes.color; x.beginPath(); x.ellipse(hi - th * 0.32 - 3, ay + 2.5, 6.5, 4, 0, 0, 7); x.fill(); x.strokeStyle = '#0003'; x.lineWidth = 0.4; x.stroke(); });
  if (!w.shoes) both(() => { x.fillStyle = skin; x.beginPath(); x.ellipse(hi - th * 0.32 - 3, ay + 2, 5.5, 3, 0, 0, 7); x.fill(); });
  let belt = 0; // 상의를 넣어 입을 때 자를 높이
  if (w.bottom && tucked()) belt = cy - g(measure(w.bottom).rise, g(p.rise, 28)) + 4;
  const pants = () => {
    const m = measure(w.bottom), rise = g(m.rise, g(p.rise, 28)), y0 = cy - rise + 1, len = g(m.length, g(p.length, H * 0.58));
    const ease = Math.max(0, g(m.thigh, th * 1.75) * 2 - th * Math.PI), W = th + ease * 0.32 + 1, hem = Math.max(8, g(m.thigh, 30) * 0.62), end = Math.min(y0 + len, H + 1);
    const out = Math.max(hi + 0.8, hi + Math.max(0, g(m.hip, 0) * 2 - g(p.hip, 95)) * 0.12), mid = hi - th * 0.45, top = Math.max(wa + 0.6, Math.min(out, wa + Math.max(0, g(m.waist, 0) * 2 - g(p.waist, 80)) * 0.15));
    both(() => {
      poly([[-0.2, y0], [top, y0], [out, y0 + rise * 0.65], [Math.max(out, W + 0.5), cy + 8], [mid + hem / 2, end], [mid - hem / 2, end], [0.5, cy + 3], [-0.2, cy]], w.bottom.color);
      x.fillStyle = w.bottom.color; x.fillRect(-0.4, y0 + 0.3, 1.5, cy - y0 - 0.8);
    });
    x.strokeStyle = '#0000002e'; x.lineWidth = 0.4; x.beginPath(); x.moveTo(0, y0); x.lineTo(0, cy); x.moveTo(-top, y0 + 3.5); x.lineTo(top, y0 + 3.5); x.stroke();
  };
  const upper = (it, open) => {
    const m = measure(it), gs = g(m.shoulder, bs * 2 + 2) / 2, ease = Math.max(0, g(m.chest, ch * 3.2) * 2 - g(p.chest, 96)), W = Math.max(ch, bs - 5) + ease * 0.2 + (open ? 1 : 0), tuck = !open && belt, end = tuck ? Math.min(belt, sy - 5 + g(m.length, H * 0.4)) : sy - 5 + g(m.length, H * 0.4), hemW = tuck ? Math.min(W, wa + 1.2) : Math.max(W, hi * 0.97), sl = g(m.sleeve, arm);
    const reach = Math.max(8, Math.min(gs + sl - bs, arm + 9)), sw = Math.max(5.5, g(m.chest, 52) * 0.135), cuff = reach > arm * 0.7 ? 5.2 : sw * 0.95, bx = bs - 3 + dx * reach, by = sy + 3 + dy * reach;
    both(() => { // 소매
      poly([[bs - 5, sy - 3], [bs + 0.8, sy - 0.5], [bx + cuff * dy + 0.5, by - cuff * dx], [bx - cuff * dy, by + cuff * dx], [bs - sw - 1, sy + 21]], it.color);
      if (gs > bs + 1) { const t = gs - bs; x.strokeStyle = '#0000003d'; x.lineWidth = 0.4; x.beginPath(); x.moveTo(bs + dx * t + 1, sy + dy * t); x.lineTo(bs - 5, sy + 17); x.stroke(); }
    });
    both(() => poly(open ? [[7, sy - 7], [bs - 1, sy - 1.5], [bs - 1.5, sy + 10], [W, sy + 21], [hemW, end], [3.5, end], [2.5, sy + 26]] : [[-0.2, sy - 1], [4, sy - 1.5, 6.5, sy - 7], [bs - 1, sy - 1.5], [bs - 1.5, sy + 10], [W, sy + 21], [hemW, end], [-0.2, end]], it.color, open ? undefined : ''));
    if (open) both(() => poly([[7, sy - 7], [11, sy + 6], [2.5, sy + 26]], it.color, '#0004'));
    else both(() => { x.strokeStyle = '#0000002e'; x.lineWidth = 0.45; x.beginPath(); x.moveTo(0, sy - 1); x.quadraticCurveTo(4, sy - 1.5, 6.5, sy - 7); x.lineTo(bs - 1, sy - 1.5); x.moveTo(bs - 1.5, sy + 10); x.lineTo(W, sy + 21); x.lineTo(hemW, end); x.lineTo(0, end); x.stroke(); });
  };
  const draw = { shoes: feet, bottom: pants, top: () => upper(w.top, false), outer: () => upper(w.outer, true) };
  for (const k of order) if (w[k]) draw[k]();
  x.restore();
}
function scan() { const s = $('#stage'); if (!s) return; s.classList.remove('scanning'); void s.offsetWidth; s.classList.add('scanning'); }
function showLook() { edit = false; render(); $('#stage')?.scrollIntoView({ block: 'center' }); scan(); }

// 사진 모드에서 옷 끌기
const touch = new Map(); let hold = null;
function grab() { // 손가락 수가 바뀔 때마다 기준점을 다시 잡는다
  const p = posOf(layer), t = [...touch.values()];
  hold = p && t.length ? { p, from: { ...p }, c: center(t), d: spread(t) } : null;
}
const center = t => [t.reduce((a, q) => a + q[0], 0) / t.length, t.reduce((a, q) => a + q[1], 0) / t.length];
const spread = t => t.length > 1 ? Math.max(10, Math.hypot(t[0][0] - t[1][0], t[0][1] - t[1][1])) : 0;
document.addEventListener('pointerdown', e => {
  if (e.target.id !== 'cv' || mode !== 'photo' || !edit || touch.size > 1) return; mark();
  if (auto) { if (!dotHold && (dotHold = dotAt(e))) e.target.setPointerCapture(e.pointerId); return; }
  touch.set(e.pointerId, [e.clientX, e.clientY]); e.target.setPointerCapture(e.pointerId); grab();
});
document.addEventListener('pointermove', e => {
  if (dotHold?.id === e.pointerId) return dotMove(e);
  if (!hold || !touch.has(e.pointerId)) return;
  touch.set(e.pointerId, [e.clientX, e.clientY]);
  const t = [...touch.values()], c = center(t), r = $('#cv').getBoundingClientRect(), f = hold.from, lim = v => Math.max(-0.6, Math.min(0.97, v));
  const k = hold.d ? Math.max(0.05 / f.w, 0.03 / f.h, Math.min(1.3 / f.w, 1.1 / f.h, spread(t) / hold.d)) : 1;
  hold.p.w = f.w * k; hold.p.h = f.h * k;
  hold.p.x = lim(f.x + (c[0] - hold.c[0]) / r.width - (hold.p.w - f.w) / 2); hold.p.y = lim(f.y + (c[1] - hold.c[1]) / r.height - (hold.p.h - f.h) / 2);
  drawStage();
});
for (const n of ['pointerup', 'pointercancel']) document.addEventListener(n, e => {
  if (dotHold?.id === e.pointerId) { dotHold = null; clearTimeout(fitWait); noted(); save(); return autoFit(); }
  if (!touch.delete(e.pointerId)) return;
  grab(); if (!touch.size) noted(); save();
  document.querySelectorAll('[data-pos]').forEach(x => { x.value = Math.round((posOf(layer)?.[x.dataset.pos] ?? 1) * 100); });
});

addEventListener('pagehide', () => { if (E) E.last = null; edSave(); });
// 손질 화면에서 두 손가락을 쓸 때 페이지가 밀리거나 커지지 않게 한다
document.addEventListener('touchmove', e => { if (e.cancelable && e.target.closest?.('.edwrap')) e.preventDefault(); }, { passive: false });
for (const n of ['gesturestart', 'gesturechange']) document.addEventListener(n, e => { if (dlg.open && $('.edwrap')) e.preventDefault(); }, { passive: false });
addEventListener('blur', () => { touch.clear(); hold = dotHold = null; });
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (E) E.last = null; edSave(); touch.clear(); hold = dotHold = null; } });

// ---------- 백업 ----------
function download(blob, name) { const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
const dayOf = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, today = () => dayOf(new Date());
async function replaceAll(state, photos) {
  S = state; P = photos; lost = null; recCut = 0; undos = []; held = null; openView(); imgs.clear(); recs = null; shopId = ''; sizePick = ''; refId = {};
  if (db) await store.run('photos', 'readwrite', s => { s.clear(); for (const k in P) s.put(P[k], k); }).catch(fail);
  await save(); dlg.close(); render();
}
async function importFile(file) {
  let d; try { d = JSON.parse(await file.text()); } catch { return toast('백업 파일을 읽지 못했어요'); }
  if (d?.app !== 'fitmatch' || !d.state) return toast('FitMatch 백업 파일이 아니에요');
  const s = cleanState(d.state), ids = new Set(['me', ...s.closet.map(i => i.id), ...s.shop.map(i => i.id)]), ph = {};
  for (const [k, v] of Object.entries(d.photos || {})) if (ids.has(k) && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v)) ph[k] = v;
  const old = { s: clone(S), p: { ...P } }, back = msg => toast(msg, () => replaceAll(old.s, old.p));
  sheet(`<div class="sheet">${top_('백업 불러오기')}<p>백업에 옷장 ${s.closet.length}벌, 상품 ${s.shop.length}개, 코디 ${s.outfits.length}개가 있어요.</p><button class="btn" id="merge">지금 데이터에 합치기</button><p class="mute">없는 옷은 더하고, 같은 옷은 나중에 수정한 쪽을 남겨요. 따로 등록했어도 종류·이름·실측이 같으면 한 벌로 봐요. 실측을 적지 않은 옷은 따로 남겨요. 내 치수는 빈칸만 채워요.</p><button class="btn line bad" id="over">백업 내용으로 바꾸기</button><p class="mute">이 기기의 데이터를 지우고 백업으로 바꿔요.</p></div>`);
  $('#over').onclick = () => replaceAll(s, ph).then(() => back('백업 내용으로 바꿨어요'));
  $('#merge').onclick = () => {
    const m = mergeState(clone(S), s), mp = { ...P };
    for (const id of m.take) if (ph[id]) mp[id] = ph[id]; else delete mp[id];
    if (!mp.me && ph.me) mp.me = ph.me; if (mp.me !== ph.me) dropMoves([...m.state.closet, ...m.state.shop].filter(i => m.take.includes(i.id))); // 다른 전신사진에 맞춘 위치는 가져오지 않는다
    replaceAll(m.state, mp).then(() => back(`추가 ${m.added}, 갱신 ${m.updated}, 중복 건너뜀 ${m.skipped}`));
  };
}

// ---------- 업데이트 ----------
let swReg = null;
const updateBar = on => { $('#update').hidden = !on; };
// 오프라인용 파일을 맡은 서비스 워커의 버전을 물어, 지금 화면과 다르면 새로고침을 권한다. 1.4.0 이하는 대답하지 않는다
async function checkVersion() {
  const w = navigator.serviceWorker?.controller; if (!w) return; const c = new MessageChannel();
  const v = await new Promise(ok => { const t = setTimeout(() => ok(''), 2000); c.port1.onmessage = e => { clearTimeout(t); ok(String(e.data)); }; w.postMessage('version', [c.port2]); });
  if (v) updateBar(v !== APP_VERSION);
}
const newest = async () => ((await (await fetch('sw.js?t=' + Date.now(), { cache: 'no-store' })).text()).match(/VERSION = '([\d.]+)'/) || [])[1];
async function reloadApp() { if (E) E.last = null; await edSave(); await save(); location.reload(); } // 저장을 마친 뒤에만 새로고침
async function refreshApp() { // 앱 파일만 지우고 새로 받는다. 옷과 사진, 22MB 도구는 그대로 둔다
  try { if (!await newest()) throw 0; } catch { return toast('인터넷에 연결한 뒤 다시 눌러 주세요'); }
  await Promise.all([location.pathname, 'index.html', ...[...document.scripts].map(s => s.src)].map(u => fetch(u, { cache: 'reload' })));
  if ('caches' in self) for (const k of await caches.keys()) if (/^fitmatch-\d/.test(k)) await caches.delete(k);
  await swReg?.unregister(); await reloadApp();
}

// ---------- 동작 ----------
const act = {
  close: () => { dlg.close(); keepLost(); },
  tab: v => go(v),
  filter: v => { filter = v; render(); },
  'me-photo': () => pickFile('image/*', async f => { try { await newMe(await shrink(f, 1200)); } catch { toast('이 사진 형식은 열 수 없어요. JPG나 PNG로 넣어 주세요.'); } }),
  'me-del': () => { const old = P.me; S.fitFor = meKey(); setPhoto('me', ''); render(); toast('사진을 삭제했어요', () => { setPhoto('me', old); render(); }); },
  add: () => openForm(false), edit: v => openForm(false, v), 'shop-add': () => openForm(true), 'shop-edit': v => openForm(true, v),
  'item-photo': () => { readForm(); pickFile('image/*', async f => { try { draft.raw = await shrink(f, 2400); draft.cut = true; draft.how = 'auto'; await applyPhoto(true); } catch { toast('이 사진 형식은 열 수 없어요. JPG나 PNG로 넣어 주세요.'); } }); },
  'item-photo-del': () => { readForm(); draft.job = (draft.job || 0) + 1; draft.photo = draft.raw = draft.work = ''; if (draft.isNew) return drawForm(); const id = draft.item.id, old = P[id]; keepPhoto().then(() => toast('사진을 뺐어요', () => { setPhoto(id, old); if (draft?.item.id === id && $('#itemf')) { draft.photo = old; drawForm(); } render(); })); },
  row: () => { readForm(); draft.item.sizes.push({ name: '', m: {} }); drawForm(); },
  parse: () => { readForm(); draft.map = {}; parseDraft(); },
  convert: () => {
    readForm();
    if (draft.unit !== '인치' && draft.kind !== '둘레') return toast('단위를 인치로, 또는 폭을 둘레로 고른 뒤 눌러 주세요');
    const go = m => convertM(m, draft.unit, draft.kind);
    if (draft.shop) draft.item.sizes.forEach(x => { x.m = go(x.m); }); else draft.item.m = go(draft.item.m);
    draft.unit = draft.kind = '자동'; drawForm(); toast('cm 단면으로 바꿨어요');
  },
  'inch-yes': () => {
    readForm();
    for (const x of draft.shop ? draft.item.sizes : [draft.item]) if (x.m.waist) x.m.waist = r1(x.m.waist * 1.27);
    draft.sure = waists().join(); drawForm(); $('#inch').scrollIntoView({ block: 'center' }); toast(`허리를 단면 ${waists().join(', ')}cm로 바꿨어요`);
  },
  'inch-no': () => { readForm(); draft.sure = waists().join(); askInch(); },
  'auto-cut': () => { readForm(); draft.raw ||= draft.photo; draft.cut = true; draft.how = 'auto'; applyPhoto(); },
  'photo-edit': () => { if (draft.running) return toast('사진을 정리하고 있어요. 잠시만요'); readForm(); openEditor(); },
  tool: v => { E.tool = v; E.crop = null; if (v === 'neck') neckOf(); drawEditorBar(); paintEditor(); },
  'ed-undo': () => { if (!E || E.busy) return; const u = E.undo.pop(); if (u) { edSoon(); if (E.base !== u.base) E.neck = null; E.base = u.base; E.cur = u.cur; E.turned = u.turned; E.crop = null; setView(1, 0, 0); drawEditorBar(); paintEditor(); } },
  'neck-auto': async () => { if ($('#itemf')) { const d = draft; readForm(); await openEditor('neck'); if (E?.draft !== d) return; } neckAuto(); },
  'neck-edit': () => { if (draft.running) return toast('사진을 정리하고 있어요. 잠시만요'); readForm(); openEditor('neck'); }, 'neck-cut': () => neckEdit(false), 'neck-back': () => neckEdit(true),
  'ed-crop': cropEditor,
  'ed-turn': v => turnEditor(+v),
  'ed-zoom': v => { const w = $('.edwrap'); +v ? zoomAt(E.view.k * v, w.clientWidth / 2, w.clientHeight / 2) : setView(1, 0, 0); },
  'ed-cancel': () => {
    if (E.busy) return; clearTimeout(edTimer); const e = E, d = e.draft, b = e.before; e.off = true; E = null;
    Object.assign(d, { raw: b.raw, work: b.work, photo: b.photo }); Object.assign(d.item, { color: b.color, colorName: b.colorName }); if (b.fit) d.item.fit = b.fit; drawForm();
    return edJob = edJob.then(async () => { const it = (d.shop ? S.shop : S.closet).find(i => i.id === d.item.id); if (!it || !e.rev) return true; if (b.fit) it.fit = b.fit; it.color = b.color; it.colorName = b.colorName; const ok = await setPhoto(it.id, b.photo); render(); return ok; });
  },
  'ed-done': async () => { if (E.busy) return; const e = E, d = e.draft; e.busy = true; await edSave(); if (E !== e) return; E = null; if (draft !== d || !dlg.open) return; drawForm(); if (d.isNew) await keepPhoto(e.turned, d); },
  del: () => removeItem(draft.shop, draft.item.id),
  size: v => { sizePick = v; render(); },
  wear: v => { const it = find(v); initLook(); look[SLOTS.find(s => s[1] === it.category)[0]] = v; tab = 'fit'; showLook(); },
  bought: v => {
    const it = find(v), { all, best } = analyze(it), cur = all.find(x => x.name === sizePick) || best || all[0];
    S.closet.unshift(cleanItem({ ...it, m: cur.m, sample: false, at: Date.now() })); S.shop = S.shop.filter(i => i !== it);
    sizePick = ''; save(); filter = '전체'; go('closet'); toast('옷장으로 옮겼어요');
  },
  mode: v => { if (v === 'photo' && !P.me) return toast('프로필에서 전신 사진을 먼저 넣어 주세요'); mode = v; edit = false; render(); scan(); },
  'edit-fit': () => { edit = !edit; const ks = fitItems(); if (edit && auto && ks.length && !ks.includes(layer)) layer = ks[ks.length - 1]; render(); },
  layer: v => { layer = v; render(); },
  tuck: () => { const a = order.indexOf('top'), b = order.indexOf('bottom'); [order[a], order[b]] = [order[b], order[a]]; render(); scan(); },
  front: () => shift(1), back: () => shift(-1),
  'shoe-flip': () => { const it = find(look.shoes); if (!it) return; mark(); it.fit = { ...it.fit, X: [it.fit?.X?.[0] ? 0 : 1, 0] }; noted(); save(); render(); },
  'fit-reset': () => { if (layer === 'body') { if (!myBody()) return toast('고친 점이 없어요'); mark(); S.body = null; noted(); save(); return render(); } const it = find(look[layer]); if (!it?.fit) return toast('고친 점이 없어요'); mark(); delete it.fit; noted(); save(); render(); },
  'fit-undo': undoFit,
  'pos-reset': () => { const it = find(look[layer]); mark(); delete it.pos; noted(); save(); render(); },
  weather: v => { weather = v; recs = null; render(); },
  recommend: () => { const all = withShop ? [...S.closet, ...S.shop] : S.closet, pool = all.filter(fitsMe); recCut = all.length - pool.length; recs = recommend(pool, S.profile.tone, weather); render(); },
  'use-rec': v => { const r = recs[v]; look = Object.fromEntries(SLOTS.map(([k]) => [k, r[k]?.id || ''])); showLook(); },
  keep: () => {
    if (S.outfits.some(o => SLOTS.every(([k]) => o.ids[k] === look[k]) && o.order.join() === order.join())) return toast('이미 저장한 코디예요');
    const w = wear(); S.outfits.unshift({ id: uid(), ids: { ...look }, order: [...order], names: SLOTS.map(([k]) => w[k]?.name).filter(Boolean), score: harmony(w, S.profile.tone).score, date: today() }); save(); render(); toast('코디를 저장했어요');
  },
  'use-saved': v => { const o = S.outfits.find(x => x.id === v); if (SLOTS.some(([k]) => o.ids[k] && !find(o.ids[k]))) return toast('옷장에서 삭제된 옷이 있어 입힐 수 없어요'); look = Object.fromEntries(SLOTS.map(([k]) => [k, o.ids[k] || ''])); order = [...o.order]; showLook(); },
  'del-saved': v => { const n = S.outfits.findIndex(x => x.id === v), [o] = S.outfits.splice(n, 1); save(); render(); toast('코디를 삭제했어요', () => { S.outfits.splice(n, 0, o); save(); render(); }); },
  export: () => { const on = auto && mode === 'photo' && !!fitted && fitItems().length > 0, c = canvas(720, 960); if (on) drawFitted(c.getContext('2d'), false); (on ? c : $('#cv')).toBlob(b => download(b, `fitmatch-${today()}.png`)); },
  settings: () => sheet(`<div class="sheet">${top_('백업·설정')}<p class="mute">데이터는 이 브라우저에만 있어요. 브라우저 데이터를 지우면 함께 사라지니 가끔 백업해 두세요. 백업 파일에는 사진과 신체 치수가 들어 있어요.</p><p>${S.backupAt ? `마지막 백업: ${dayOf(new Date(S.backupAt))} (${ago(S.backupAt)})` : '아직 백업한 적이 없어요.'}</p><button class="btn" data-do="backup">백업 파일 저장</button><button class="btn line" data-do="restore">백업 불러오기</button><button class="btn line" data-do="clear-sample">예시 옷 지우기</button><button class="btn line bad" data-do="wipe">모든 데이터 지우기</button><div class="row between"><span class="mute">버전 ${APP_VERSION}</span><span><button class="link" data-do="update-check">새 버전 확인</button><button class="link" data-do="update-force">앱 파일 다시 받기</button></span></div><p class="mute">화면이 예전 그대로면 ‘앱 파일 다시 받기’를 누르세요. 옷과 사진은 지워지지 않아요.</p></div>`),
  'update-now': reloadApp, 'update-force': refreshApp,
  'update-check': async () => { let v; try { v = await newest(); } catch { return toast('인터넷에 연결한 뒤 다시 눌러 주세요'); } if (!v || v === APP_VERSION) return toast(`지금이 최신 버전이에요 (${APP_VERSION})`); swReg?.update().catch(() => {}); updateBar(true); toast(`새 버전 ${v}이 있어요`, refreshApp, '받기'); },
  backup: () => { S.backupAt = Date.now(); S.backupHush = 0; save(); download(new Blob([JSON.stringify({ app: 'fitmatch', version: 1, state: S, photos: P })], { type: 'application/json' }), `fitmatch-backup-${today()}.json`); dlg.close(); render(); toast('백업 파일을 만들었어요. 다운로드 폴더에 있어요.'); },
  'backup-later': () => { S.backupHush = Date.now() + 7 * DAY; save(); render(); },
  restore: () => pickFile('.json,application/json', importFile),
  'clear-sample': () => { const old = clone(S); S.closet = S.closet.filter(i => !i.sample); S.shop = S.shop.filter(i => !i.sample); recs = null; save(); dlg.close(); render(); toast('예시 옷을 지웠어요', () => { S = old; save(); render(); }); },
  wipe: () => confirmSheet('모든 데이터 지우기', '치수, 사진, 옷장, 코디를 모두 지워요. 되돌릴 수 없어요.', '모두 지우기', () => replaceAll(cleanState({}), {}).then(() => toast('모두 지웠어요'))),
};
document.addEventListener('click', e => {
  const b = e.target.closest('[data-do]'); if (!b) return;
  const [n, k] = b.dataset.do.split(/-(.+)/);
  if (n === 'p' && ['fit', 'bodyType', 'tone'].includes(k)) { S.profile[k] = b.dataset.v; save(); document.querySelectorAll(`[data-do="${b.dataset.do}"]`).forEach(x => x.setAttribute('aria-pressed', x === b)); return; }
  act[b.dataset.do]?.(b.dataset.v);
});
document.addEventListener('submit', e => {
  e.preventDefault();
  if (e.target.id === 'pf') { BODY_FIELDS.forEach(([k]) => { S.profile[k] = posNum(e.target.elements[k].value); }); save(); toast('치수를 저장했어요'); }
  if (e.target.id === 'adjf') { ADJ.forEach(k => { (S.profile.adj ||= {})[k] = Math.max(-10, Math.min(10, parseFloat(e.target.elements[k].value) || 0)); }); save(); toast('보정값을 저장했어요'); }
  if (e.target.id === 'itemf') saveForm();
});
document.addEventListener('change', e => {
  const t = e.target, c = t.dataset.change;
  if (c === 'shop') { shopId = t.value; sizePick = ''; render(); }
  if (c === 'ref') { refId[t.dataset.cat] = t.value; render(); }
  if (c === 'slot') { look[t.dataset.slot] = t.value; layer = t.dataset.slot; render(); scan(); }
  if (c === 'auto') { fitTried = fitFail = ''; auto = t.checked; render(); }
  if (c === 'withShop') { withShop = t.checked; recs = null; render(); }
  if (t.dataset.pos || t.dataset.fit) { noted(); save(); }
  if (t.name === 'category' && draft) { readForm(); delete draft.item.fit; drawForm(); }
  if (t.name === 'color' && draft) { readForm(); draft.item.colorName = colorName(t.value); drawForm(); }
  if (t.dataset.map) { readForm(); const u = draft.unknown[t.dataset.map]; if (t.value) draft.map[u] = t.value; else delete draft.map[u]; parseDraft(); }
  if (t.id === 'tilt') turnEditor(+t.value);
  if (t.id === 'cut') { readForm(); draft.cut = t.checked; applyPhoto(); }
  if (t.id === 'tol') { readForm(); draft.tol = +t.value; applyPhoto(); }
});
document.addEventListener('input', e => {
  const own = e.target.form?.id; // 내 치수와 보정은 저장 버튼을 누르지 않아도 남는다
  if (own === 'pf') { S.profile[e.target.name] = posNum(e.target.value); save(); }
  if (own === 'adjf') { (S.profile.adj ||= {})[e.target.name] = Math.max(-10, Math.min(10, parseFloat(e.target.value) || 0)); save(); }
  if (e.target.id === 'tilt') { const c = turned(E.cur, +e.target.value), x = $('#ed').getContext('2d'), w = E.cur.width, h = E.cur.height, k = Math.min(w / c.width, h / c.height); $('#tiltv').textContent = e.target.value + '°'; x.clearRect(0, 0, w, h); x.drawImage(c, (w - c.width * k) / 2, (h - c.height * k) / 2, c.width * k, c.height * k); }
  if (e.target.dataset.fit || e.target.dataset.pos) mark();
  const z = e.target.dataset.fit; if (z) { const it = find(look[layer]), v = [...(it.fit?.[z[0]] || [0, 0])]; v[z[1]] = +e.target.value; it.fit = { ...it.fit, [z[0]]: v }; fitSoon(); }
  if (['neckw', 'neckh'].includes(e.target.id) && E?.neck) { E.neck[e.target.id === 'neckw' ? 'rx' : 'ry'] = e.target.value / 100 * E.neck.bw; paintEditor(); }
  if (e.target.id === 'brush') E.size = +e.target.value; const k = e.target.dataset.pos; if (k) { const p = posOf(layer), v = e.target.value / 100; if (k === 'w') p.x += (p.w - v) / 2; p[k] = v; drawStage(); } });

(async () => {
  S = cleanState(SAMPLE);
  try {
    db = await store.open();
    const s = await store.run('state', 'readonly', o => o.get('v1'));
    if (s) S = cleanState(s);
    const keys = await store.run('photos', 'readonly', o => o.getAllKeys()), vals = await store.run('photos', 'readonly', o => o.getAll());
    keys.forEach((k, i) => { P[k] = vals[i]; });
    navigator.storage?.persist?.();
  } catch (e) { console.warn(e); toast('이 브라우저에서는 저장이 되지 않아요'); }
  openView(); render();
  if (document.documentElement.dataset.v !== APP_VERSION) updateBar(true); // 화면과 코드의 버전이 다르면 옛 파일이 섞인 것이다
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
    swReg = reg; navigator.serviceWorker.addEventListener('controllerchange', checkVersion); checkVersion();
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { reg.update().catch(() => {}); checkVersion(); } });
  }).catch(console.warn);
})();
