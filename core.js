// FitMatch 계산 로직. 화면과 무관한 순수 함수만 둔다.
// 아래 RANGE 값은 업계 표준이 아니라 출발점이다. 직접 입어보고 맞춰 고치면 된다.

const CATS = ['아우터', '상의', '하의', '신발'];
const FITS = ['슬림', '레귤러', '오버'];
const PARTS = {
  아우터: ['shoulder', 'chest', 'sleeve', 'length'],
  상의: ['shoulder', 'chest', 'sleeve', 'length'],
  하의: ['waist', 'hip', 'thigh', 'rise', 'length'],
  신발: ['size'],
};
const LABEL = {
  shoulder: '어깨너비', chest: '가슴단면', sleeve: '소매길이', length: '총장',
  waist: '허리단면', hip: '엉덩이단면', thigh: '허벅지단면', rise: '밑위', size: '사이즈(mm)',
};

// 권장 범위(cm): [슬림, 레귤러, 오버]. 둘레 항목은 "옷 단면×2 - 몸 둘레" 여유분이다.
const RANGE = {
  상의: {
    shoulder: [[-1, 1.5], [0, 3], [3, 9]],
    chest: [[4, 10], [8, 16], [16, 28]],
    sleeve: [[-1, 2], [-1, 3], [0, 5]],
    length: [[0.37, 0.42], [0.38, 0.43], [0.39, 0.46]], // 키 대비 비율
  },
  아우터: {
    shoulder: [[0, 2.5], [1, 5], [4, 11]],
    chest: [[8, 16], [13, 24], [22, 36]],
    sleeve: [[0, 3], [0, 4], [1, 6]],
    length: [[0.37, 0.43], [0.38, 0.45], [0.39, 0.48]],
  },
  하의: {
    waist: [[-1, 3], [-1, 4], [-1, 5]],
    hip: [[2, 7], [5, 13], [10, 24]],
    thigh: [[2, 7], [6, 13], [12, 24]],
    rise: [[-3, 2], [-2, 4], [-1, 6]],
    length: [[-4, 2], [-4, 2], [-3, 4]],
  },
  신발: { size: [[0, 10], [0, 10], [0, 10]] },
};
const WEIGHT = {
  상의: { shoulder: 0.25, chest: 0.4, sleeve: 0.2, length: 0.15 },
  아우터: { shoulder: 0.25, chest: 0.4, sleeve: 0.2, length: 0.15 },
  하의: { waist: 0.35, hip: 0.2, thigh: 0.25, rise: 0.08, length: 0.12 },
  신발: { size: 1 },
};
// 권장 범위에서 이만큼 벗어나면 그 부위는 0점
const SCALE = { shoulder: 5, chest: 12, sleeve: 6, length: 8, waist: 8, hip: 12, thigh: 8, rise: 5, size: 10 };

// 신축성에 따라 둘레 항목의 최소 여유를 바꾼다(cm)
const STRETCH = ['없음', '보통', '좋음'];
const GIVE = { 없음: { chest: -1, hip: -1, thigh: -1 }, 좋음: { chest: 4, waist: 4, hip: 5, thigh: 4 } };
const THICK = ['얇음', '보통', '두꺼움'];
const ADJ = ['shoulder', 'chest', 'sleeve', 'waist', 'hip', 'thigh']; // 프로필에서 직접 보정할 수 있는 부위

const BODY_OF = { shoulder: 'shoulder', chest: 'chest', sleeve: 'arm', waist: 'waist', hip: 'hip', thigh: 'thigh', rise: 'rise', size: 'foot' }; // 옷 부위와 견줄 내 치수. 총장은 judge에서 정한다
const r1 = n => Math.round(n * 10) / 10;

function judge(cat, m, p, opt = {}) {
  const fi = Math.max(0, FITS.indexOf(p.fit));
  const parts = [];
  let blocked = '';
  const give = k => GIVE[opt.stretch]?.[k] || 0, slack = k => Math.max(0, give(k));
  const add = (key, val, how, shift = [0, 0], unit = 'cm') => {
    let [lo, hi] = RANGE[cat][key][fi];
    const own = p.adj?.[key] || 0;
    lo += shift[0] + own - give(key); hi += shift[1] + own;
    parts.push({ key, val: r1(val), lo: r1(lo), hi: r1(hi), how, unit });
  };

  if (cat === '상의' || cat === '아우터') {
    const upper = p.bodyType === '상체 발달' ? [2, 2] : p.bodyType === '슬림 체형' ? [0, -2] : [0, 0];
    const wide = p.bodyType === '어깨 넓음' ? [0.5, 1] : [0, 0];
    if (m.shoulder && p.shoulder) add('shoulder', m.shoulder - p.shoulder, '옷 어깨 - 내 어깨', wide);
    if (m.chest && p.chest) {
      const ease = m.chest * 2 - p.chest;
      add('chest', ease, '가슴단면×2 - 내 가슴둘레', upper);
      if (ease < -slack('chest')) blocked = '가슴둘레가 몸보다 작아요';
    }
    // 어깨가 넓은 옷은 소매가 짧아도 손목까지 온다. 목 중심부터 소매 끝까지(화장)로 비교한다.
    if (m.sleeve && p.arm && m.sleeve >= p.arm * 0.65) {
      const drop = m.shoulder && p.shoulder ? (m.shoulder - p.shoulder) / 2 : 0;
      add('sleeve', m.sleeve + drop - p.arm, '어깨 넓이까지 더한 소매 끝 - 내 손목');
    }
    if (m.length && opt.ref?.m?.length) {
      parts.push({ key: 'length', val: r1(m.length - opt.ref.m.length), lo: -3, hi: 3, how: `${opt.ref.name}와 비교`, unit: 'cm' });
    } else if (m.length && p.height && m.length <= p.height * 0.5) {
      const [a, b] = RANGE[cat].length[fi];
      parts.push({ key: 'length', val: r1(m.length), lo: r1(a * p.height), hi: r1(b * p.height), how: '키 대비 권장 길이', unit: 'cm', abs: true });
    }
  } else if (cat === '하의') {
    const low = p.bodyType === '하체 발달' ? [2, 2] : p.bodyType === '슬림 체형' ? [0, -2] : [0, 0];
    if (m.waist && p.waist) {
      const ease = m.waist * 2 - p.waist;
      add('waist', ease, '허리단면×2 - 내 허리둘레', opt.elastic ? [-16, 0] : [0, 0]);
      if (ease < (opt.elastic ? -20 : -4) - slack('waist')) blocked = '허리가 잠기지 않을 수 있어요';
    }
    if (m.hip && p.hip) {
      add('hip', m.hip * 2 - p.hip, '엉덩이단면×2 - 내 엉덩이둘레', low);
      if (m.hip * 2 < p.hip - 2 - slack('hip')) blocked = '엉덩이둘레가 몸보다 작아요';
    }
    if (m.thigh && p.thigh) {
      add('thigh', m.thigh * 2 - p.thigh, '허벅지단면×2 - 내 허벅지둘레', low);
      if (m.thigh * 2 < p.thigh - 2 - slack('thigh')) blocked = '허벅지둘레가 몸보다 작아요';
    }
    if (m.rise && p.rise) add('rise', m.rise - p.rise, '옷 밑위 - 내 밑위');
    if (m.length && p.length && m.length >= p.length * 0.75) add('length', m.length - p.length, '옷 총장 - 내 하의 총장');
  } else if (m.size && p.foot) {
    add('size', m.size - p.foot, '신발 사이즈 - 발 길이', [0, 0], 'mm');
  }

  let sum = 0, total = 0;
  for (const x of parts) {
    const under = x.lo - x.val, over = x.val - x.hi;
    x.state = under > 0 ? 'low' : over > 0 ? 'high' : 'ok';
    const d = under > 0 ? under * 1.5 : Math.max(0, over); // 작은 쪽을 더 크게 감점
    x.loss = Math.min(1, d / SCALE[x.key]);
    const w = WEIGHT[cat][x.key];
    sum += w * x.loss; total += w;
  }
  // 치수가 없어 비교하지 못한 부위. 반팔 소매처럼 일부러 빼는 부위는 세지 않는다
  const skip = PARTS[cat].filter(k => !m[k] || !(p[BODY_OF[k] || (cat === '하의' ? 'length' : 'height')] || (k === 'length' && opt.ref?.m?.length))).map(k => ({ key: k, body: !!m[k] }));
  const names = b => skip.filter(x => x.body === b).map(x => LABEL[x.key].replace(/단면|너비|길이|\(mm\)/, '')).join('·');
  const note = skip.length ? `${parts.length + skip.length}곳 중 ${parts.length}곳만 비교했어요.${names(false) ? ` 옷 치수가 없는 곳: ${names(false)}.` : ''}${names(true) ? ` 내 치수가 없는 곳: ${names(true)}.` : ''}` : '', part = skip.length ? `${parts.length + skip.length}곳 중 ${parts.length}곳 비교` : '';
  // 핵심 부위가 없으면 점수를 내지 않는다
  const need = cat === '하의' ? 'waist' : cat === '신발' ? 'size' : 'chest';
  if (!parts.some(x => x.key === need)) return { parts, note, part, score: null, blocked: '', verdict: '정보 부족', comment: `${LABEL[need]} 치수가 있어야 판단할 수 있어요.` };
  let score = Math.round(100 - 100 * sum / total);
  if (blocked) score = Math.min(score, 35);
  const verdict = blocked ? '입기 어려워요' : score >= 85 ? (total < 0.595 ? '비교한 곳은 맞아요' : '잘 맞아요') : score >= 70 ? '입을 만해요' : score >= 50 ? '아쉬워요' : '추천하지 않아요';
  const words = { shoulder: ['어깨가 좁고', '어깨가 넓고'], chest: ['품이 좁고', '품이 크고'], sleeve: ['소매가 짧고', '소매가 길고'], length: ['기장이 짧고', '기장이 길고'], waist: ['허리가 작고', '허리가 크고'], hip: ['엉덩이가 끼고', '엉덩이가 남고'], thigh: ['허벅지가 끼고', '허벅지가 남고'], rise: ['밑위가 짧고', '밑위가 길고'], size: ['작고', '크고'] };
  const off = parts.filter(x => x.state !== 'ok').sort((a, b) => b.loss * WEIGHT[cat][b.key] - a.loss * WEIGHT[cat][a.key]).slice(0, 2);
  const said = off.map(x => words[x.key][x.state === 'low' ? 0 : 1]).join(' ').replace(/고$/, '');
  const ending = { 좁: '좁아요', 넓: '넓어요', 크: '커요', 작: '작아요', 짧: '짧아요', 길: '길어요', 끼: '끼어요', 남: '남아요' };
  const comment = blocked ? `${blocked}.` : off.length ? `${p.fit} 핏 기준으로 ${said.slice(0, -1)}${ending[said.slice(-1)]}.` : `측정한 부위가 모두 ${p.fit} 핏 권장 범위 안이에요.`;
  return { parts, note, part, score, blocked, verdict, comment };
}

// 추천에 넣어도 되는 옷인가. 치수가 없어 모르는 옷은 빼지 않는다
const wearable = r => !r || r.score === null || (!r.blocked && r.score >= 50);

function bestSize(cat, sizes, p, opt) {
  const all = sizes.map(s => ({ name: s.name, m: s.m, ...judge(cat, s.m, p, opt) }));
  const ok = all.filter(x => x.score !== null).sort((a, b) => b.score - a.score);
  return { all, best: ok[0] || null };
}

// ---------- 실측표 읽기 ----------
const IGNORE = '_';
function partOf(tok, cat) {
  const t = tok.toLowerCase().replace(/[()\[\]:：]/g, '');
  if (/밑단|밑통|단폭|소매통|소매단|소매부리|팔통|암홀|화장|인심|안기장|안쪽|hem|cuff|armhole|inseam/.test(t)) return IGNORE;
  if (/어깨|숄더|shoulder/.test(t)) return 'shoulder';
  if (/가슴|흉|^품|바스트|체스트|chest|bust/.test(t)) return 'chest';
  if (/소매|^팔|슬리브|sleeve/.test(t)) return 'sleeve';
  if (/허리|웨이스트|waist/.test(t)) return 'waist';
  if (/엉덩|힙|히프|^hips?$/.test(t)) return 'hip';
  if (/허벅|thigh/.test(t)) return 'thigh';
  if (/밑위|라이즈|rise/.test(t)) return 'rise';
  if (/총장|기장|총길이|전체길이|옷길이|아웃심|length|outseam/.test(t)) return 'length';
  return null;
}

const ROUND = ['chest', 'waist', 'hip', 'thigh'];
const convertM = (m, unit, kind) => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, v && k !== 'size' ? r1(v * (unit === '인치' ? 2.54 : 1) / (kind === '둘레' && ROUND.includes(k) ? 2 : 1)) : v]));

// opt.unit: 자동|cm|인치, opt.kind: 자동|단면|둘레, opt.map: { 모르는 이름: 부위 }
function parseChart(text, cat, opt = {}) {
  const notes = [], map = opt.map || {}, unknown = new Set();
  if (cat === '신발') {
    const s = [...new Set((text.match(/\d{3}/g) || []).map(Number).filter(n => n >= 200 && n <= 330))];
    return { sizes: s.map(n => ({ name: String(n), m: { size: n } })), notes, unknown: [] };
  }
  const isNum = t => /^\d+(\.\d+)?(cm)?$/i.test(t);
  const isGap = t => /^[-–—]$/.test(t);
  const INCH = /(\d+(?:\.\d+)?)\s*(?:inch(?:es)?|인치|in\b|["″”])/gi;
  let allInch = opt.unit === '인치';
  if (!opt.unit || opt.unit === '자동') {
    const marked = INCH.test(text); INCH.lastIndex = 0;
    if (!marked && /inch|인치/i.test(text)) allInch = true;
    if (marked || allInch) notes.push('인치를 cm로 바꿨어요.');
  }
  const each = (all, n, at) => opt.unit === 'cm' || allInch || at === 0 ? n + ' ' : r1(n * 2.54) + ' '; // 줄 맨 앞은 사이즈 이름
  const lines = text.split(/\r?\n/).map(l => l.trim().replace(INCH, each).replace(/\(?\s*(inch(es)?|인치)\s*\)?/gi, ' ')
    .replace(/(\d)\s*cm\b/gi, '$1').replace(/\(\s*cm\s*\)/gi, ' ')
    .replace(/([가-힣a-z)])(\d)/gi, (all, a, b) => /[가-힣)]/.test(a) ? `${a} ${b}` : all)
    .split(/[\s|,/:：·=]+/).filter(t => t && !/^cm$/i.test(t))).filter(l => l.length);
  const PLAIN = /^(사이즈|size|단위|구분|호칭|치수|실측|상세|너비|길이|둘레|단면|폭)$/i;
  const SIZE = /^(\d*x*s|m|\d*x*l|f|free|one|os|프리)(\(.*\))?$/i;
  const known = t => map[t] || partOf(t, cat);
  const labels = l => l.map(known).filter(Boolean);
  const loose = l => l.filter(t => !PLAIN.test(t) && !isNum(t) && !isGap(t)).map(t => known(t) || '?' + t); // 모르는 이름도 칸으로 센다
  const see = keys => { keys.forEach(k => k[0] === '?' && unknown.add(k.slice(1))); return keys; };
  const vals = l => l.filter(t => isNum(t) || isGap(t));
  const num = t => isNum(t) ? parseFloat(t) : null;
  const sizeWord = l => l.find(t => !isNum(t) && !isGap(t) && !partOf(t, cat) && !/사이즈|size|단위|너비|길이|둘레|단면/i.test(t));
  const make = (name, keys, v) => {
    const m = {};
    keys.forEach((k, i) => { if (k !== IGNORE && k[0] !== '?' && v[i] != null && m[k] == null) m[k] = v[i]; });
    return { name: String(name || 'FREE').slice(0, 12), m };
  };
  let sizes = [];

  const head = lines.findIndex(l => labels(l).length >= 2 && !vals(l).length);
  if (head >= 0) { // 가로 표: 첫 줄이 부위, 아래 줄이 사이즈
    const row = lines.slice(head + 1).find(l => vals(l).length >= 2) || [], n = vals(row).length, named = !!sizeWord(row);
    const all = loose(lines[head]), few = labels(lines[head]);
    const fits = all.length + (named ? 0 : 1) === n || (all.length === n && all[0][0] !== '?');
    const keys = fits ? see(all) : few;
    for (const l of lines.slice(head + 1)) {
      const v = vals(l);
      if (v.length === keys.length + 1) sizes.push(make(v[0], keys, v.slice(1).map(num)));
      else if (v.length >= 2 && v.length <= keys.length) sizes.push(make(sizeWord(l), keys, v.map(num)));
    }
  }
  if (!sizes.length) { // 세로 표: 줄마다 부위, 칸이 사이즈
    const rows = lines.filter(l => labels(l).length === 1 && vals(l).length >= 2);
    if (rows.length >= 2) {
      const n = Math.max(...rows.map(l => vals(l).length));
      lines.forEach(l => { if (l.length === n + 1 && vals(l).length === n && loose(l)[0]?.[0] === '?') see(loose(l)); });
      const h = lines.find(l => !labels(l).length && l.filter(t => !/사이즈|size/i.test(t)).length === n);
      const names = h ? h.filter(t => !/사이즈|size/i.test(t)) : Array.from({ length: n }, (_, i) => `${i + 1}`);
      const keys = rows.map(l => labels(l)[0]);
      sizes = names.map((nm, i) => make(nm, keys, rows.map(l => num(vals(l)[i] ?? '-'))));
    }
  }
  if (!sizes.length && lines.length > 4 && lines.every(l => l.length === 1)) { // 칸마다 줄이 바뀐 복사본
    const t = lines.map(l => l[0]).filter(x => !/사이즈|size/i.test(x));
    const k = t.findIndex(x => !partOf(x, cat));
    if (k >= 2) for (let i = k; i + k < t.length; i += k + 1) sizes.push(make(t[i], t.slice(0, k).map(x => partOf(x, cat)), t.slice(i + 1, i + 1 + k).map(num)));
  }
  if (!sizes.length) { // "어깨 51 / 가슴 60" 형태. 줄마다 사이즈가 다를 수 있다
    const pairs = l => {
      const keys = [], v = []; let k = null;
      for (const [i, t] of l.entries()) { const q = known(t) || (!isNum(t) && !isGap(t) && !PLAIN.test(t) && !SIZE.test(t) && l[i + 1] && isNum(l[i + 1]) ? '?' + t : null); if (q) k = q; else if (isNum(t) && k) { keys.push(k); v.push(num(t)); k = null; } }
      return { keys, v };
    };
    const rich = lines.filter(l => pairs(l).keys.length >= 2);
    const groups = rich.length >= 2 ? rich : [lines.flat()];
    for (const g of groups) { const { keys, v } = pairs(g); if (keys.some(k => k[0] !== '?')) see(keys); if (keys.some(k => k[0] !== '?')) sizes.push(make(sizeWord(g), keys, v)); }
  }

  // 단면이 아니라 둘레로 적힌 표는 절반으로 바꾼다
  if (allInch) sizes.forEach(s => { s.m = convertM(s.m, '인치'); });
  if (opt.kind === '둘레') sizes.forEach(s => { s.m = convertM(s.m, 'cm', '둘레'); });
  const limit = opt.kind && opt.kind !== '자동' ? {} : { chest: 85, waist: 58, hip: 80, thigh: 48 };
  for (const k in limit) {
    const has = sizes.filter(s => s.m[k]);
    if (has.length && has.every(s => s.m[k] > limit[k])) {
      has.forEach(s => { s.m[k] = r1(s.m[k] / 2); });
      notes.push(`${LABEL[k].replace('단면', '')} 값이 둘레로 보여 절반(단면)으로 바꿨어요.`);
    }
  }
  sizes = sizes.map(s => ({ name: s.name, m: Object.fromEntries(Object.entries(s.m).filter(([k]) => PARTS[cat].includes(k))) })).filter(s => Object.keys(s.m).length);
  return { sizes, notes, unknown: [...unknown].slice(0, 6) };
}

// ---------- 색 ----------
function lch(hex) { // OKLCH
  const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const l = Math.cbrt(0.4122214708 * c[0] + 0.5363325363 * c[1] + 0.0514459929 * c[2]);
  const m = Math.cbrt(0.2119034982 * c[0] + 0.6806995451 * c[1] + 0.1073969566 * c[2]);
  const s = Math.cbrt(0.0883024619 * c[0] + 0.2817188376 * c[1] + 0.6299787005 * c[2]);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const b = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { L, C: Math.hypot(a, b), h: (Math.atan2(b, a) * 180 / Math.PI + 360) % 360 };
}
// 네이비·데님은 옷에서 무채색처럼 쓰이므로 기본색으로 본다
const isBase = c => c.C < 0.045 || (c.L < 0.58 && c.C < 0.1 && c.h > 235 && c.h < 285);
const hueGap = (a, b) => { const d = Math.abs(a.h - b.h); return Math.min(d, 360 - d); };

function pairScore(x, y) {
  const a = lch(x), b = lch(y), dL = Math.abs(a.L - b.L);
  let s, why;
  if (isBase(a) && isBase(b)) { s = 88; why = '기본색 조합'; }
  else if (isBase(a) || isBase(b)) { s = 88; why = '기본색 + 포인트색'; }
  else {
    const g = hueGap(a, b);
    if (g < 28) { s = 88; why = '톤온톤'; }
    else if (g < 60) { s = 78; why = '비슷한 색 조합'; }
    else if (g < 140) { s = 58; why = '색 차이가 애매한 조합'; }
    else { s = 72; why = '보색 대비'; }
    if (a.C > 0.13 && b.C > 0.13) s -= 10;
  }
  if (dL >= 0.22) s += 8;
  else if (dL < 0.07) s -= 8;
  return { s, why, dL };
}

function toneFit(hex, tone) { // 얼굴 가까운 옷 색과 퍼스널 컬러
  if (!tone || tone === '모름') return 0;
  const c = lch(hex);
  if (c.C < 0.015) return tone === '겨울 쿨톤' && (c.L > 0.95 || c.L < 0.35) ? 3 : 0;
  const warm = c.h > 25 && c.h < 125, cool = c.h > 190 && c.h < 350;
  let s = tone.includes('웜톤') ? (warm ? 4 : cool ? -4 : 0) : (cool ? 4 : warm ? -4 : 0);
  if (s > 0) {
    if (tone.startsWith('봄') && c.L > 0.72) s += 2;
    if (tone.startsWith('여름') && c.L > 0.6 && c.C < 0.12) s += 2;
    if (tone.startsWith('가을') && c.L < 0.72) s += 2;
    if (tone.startsWith('겨울') && (c.C > 0.13 || c.L < 0.4)) s += 2;
  }
  return s;
}

function harmony(items, tone) { // items: {outer, top, bottom, shoes}
  const { outer, top, bottom, shoes } = items;
  const list = [[top, bottom, 0.45, '상의·하의'], [outer, top, 0.25, '아우터·상의'], [outer, bottom, 0.2, '아우터·하의'], [bottom, shoes, 0.1, '하의·신발']].filter(x => x[0] && x[1]);
  if (!top || !bottom) return null;
  let s = 0, w = 0; const why = [];
  for (const [a, b, k, n] of list) {
    const r = pairScore(a.color, b.color);
    s += r.s * k; w += k;
    if (k >= 0.2) why.push(`${n}: ${r.why}${r.dL >= 0.22 ? ', 밝기 대비 뚜렷함' : r.dL < 0.07 ? ', 밝기가 비슷해 구분이 약함' : ''}`);
  }
  s /= w;
  const hues = [];
  for (const it of [outer, top, bottom, shoes]) {
    if (!it) continue;
    const c = lch(it.color);
    if (!isBase(c) && !hues.some(h => hueGap(h, c) < 28)) hues.push(c);
  }
  if (hues.length >= 3) { s -= 10; why.push('서로 다른 포인트색이 3개 이상이라 산만해 보일 수 있음'); }
  const t = toneFit(top.color, tone) * 0.7 + (outer ? toneFit(outer.color, tone) * 0.5 : 0);
  s += t;
  if (t >= 2) why.push(`${tone}에 잘 맞는 색이 얼굴 가까이 있음`);
  if (t <= -2) why.push(`${tone}에는 얼굴 가까운 색이 덜 어울릴 수 있음`);
  return { score: Math.round(Math.max(20, Math.min(99, s))), why };
}

function recommend(pool, tone, weather, limit = 5) {
  const of = c => pool.filter(i => i.category === c && okSeason(i, weather) && okThick(i, weather));
  const tops = of('상의'), bottoms = of('하의'), shoes = of('신발');
  let outers = of('아우터');
  if (weather === '더움') outers = [null];
  else if (weather === '선선') outers = [null, ...outers];
  else if (!outers.length) outers = [null];
  const out = [];
  for (const top of tops) for (const bottom of bottoms) for (const outer of outers) {
    let best = null;
    for (const sh of shoes.length ? shoes : [null]) {
      const h = harmony({ outer, top, bottom, shoes: sh }, tone);
      if (!best || h.score > best.score) best = { outer, top, bottom, shoes: sh, ...h };
    }
    out.push(best);
  }
  // 배색 점수는 그대로 두고, 순서에만 두께를 반영한다
  const want = weather === '더움' ? '얇음' : weather === '추움' ? '두꺼움' : '';
  const rank = o => o.score + [o.outer, o.top, o.bottom].filter(i => i && want && i.thick === want).length * 3;
  out.sort((a, b) => rank(b) - rank(a));
  // 같은 상·하의만 반복되지 않게 고른다
  const picked = [], seen = new Set();
  for (const o of out) { const k = o.top.id + o.bottom.id; if (!seen.has(k)) { seen.add(k); picked.push(o); } if (picked.length >= limit) break; }
  return picked;
}
const okThick = (i, w) => i.category === '신발' || !(w === '더움' ? i.thick === '두꺼움' : w === '추움' && i.category !== '상의' && i.thick === '얇음');
function okSeason(i, w) {
  const s = i.season || '사계절';
  return s === '사계절' || (w === '더움' ? s === '여름' : w === '추움' ? s === '겨울' : s === '봄·가을');
}

const NAMED = [['화이트', '#ffffff'], ['아이보리', '#f3ecdc'], ['오트밀', '#ddd5c7'], ['베이지', '#d2b894'], ['라이트 그레이', '#cbcfd4'], ['그레이', '#8c9096'], ['차콜', '#44474b'], ['블랙', '#17171a'], ['네이비', '#1e3a5f'], ['블루', '#2f62c4'], ['스카이블루', '#a5c8ea'], ['데님', '#4a6b8f'], ['브라운', '#5e3f28'], ['카멜', '#b5803f'], ['카키', '#666a45'], ['그린', '#2f7a4d'], ['민트', '#a8dcc8'], ['옐로', '#efcd4e'], ['오렌지', '#e27b36'], ['레드', '#bf2b2f'], ['버건디', '#6d1f2f'], ['핑크', '#eeb0bd'], ['퍼플', '#71509a'], ['라벤더', '#c5b6e0']];
function colorName(hex) {
  const xy = c => [c.L, c.C * Math.cos(c.h * Math.PI / 180), c.C * Math.sin(c.h * Math.PI / 180)];
  const a = xy(lch(hex));
  let best = '', d = 9;
  for (const [n, h] of NAMED) { const b = xy(lch(h)), e = Math.hypot(a[0] - b[0], 2 * (a[1] - b[1]), 2 * (a[2] - b[2])); if (e < d) { d = e; best = n; } }
  return best;
}
const colorGap = (x, y) => { const a = lch(x), b = lch(y); return Math.hypot(a.L - b.L, 2 * (a.C * Math.cos(a.h * Math.PI / 180) - b.C * Math.cos(b.h * Math.PI / 180)), 2 * (a.C * Math.sin(a.h * Math.PI / 180) - b.C * Math.sin(b.h * Math.PI / 180))); };

// 단위 없이 적힌 허리 값이 인치일 가능성. w는 cm 단면으로 적힌 값이라고 가정하고 몸과 비교한다
function inchDoubt(w, body) {
  if (!(w >= 22 && w <= 44)) return false;
  return body ? w * 2 < body - 6 && Math.abs(w * 2.54 - body) < Math.abs(w * 2 - body) : w <= 32;
}

// ---------- 백업 합치기 ----------
// 같은 ID: 나중에 수정한 쪽. 다른 ID라도 실측이 있고 종류·이름·실측이 같으면 같은 옷으로 보고 건너뛴다.
function mergeState(cur, inc) {
  const out = { ...cur, profile: { ...cur.profile }, closet: [...cur.closet], shop: [...cur.shop], outfits: [...cur.outfits] };
  const same = new Map(), take = [], n = { added: 0, updated: 0, skipped: 0 };
  const key = i => JSON.stringify([i.category, i.name.replace(/\s+/g, '').toLowerCase(), (i.sizes || [{ name: '', m: i.m }]).map(s => [s.name, ...PARTS[i.category].map(k => s.m[k] || 0)])]);
  for (const k of ['closet', 'shop']) for (const i of inc[k]) {
    if (i.sample) { same.set(i.id, i.id); continue; }
    const old = [...out.closet, ...out.shop].find(x => x.id === i.id);
    if (old) {
      if ((i.at || 0) <= (old.at || 0)) { n.skipped++; continue; }
      const at = out[k].indexOf(old), next = old.pos ? { ...i, pos: old.pos } : i;
      if (at >= 0) out[k][at] = next;
      else { out.closet = out.closet.filter(x => x !== old); out.shop = out.shop.filter(x => x !== old); out[k].push(next); }
      n.updated++; take.push(i.id); continue;
    }
    const sized = (i.sizes || [{ m: i.m }]).some(s => Object.values(s.m).some(Boolean)), twin = sized && out[k].find(x => key(x) === key(i)); // 실측이 없으면 이름만으로 같은 옷이라 하지 않는다
    if (twin) { same.set(i.id, twin.id); n.skipped++; continue; }
    out[k].push(i); n.added++; take.push(i.id);
  }
  const sig = o => JSON.stringify([['outer', 'top', 'bottom', 'shoes'].map(k => o.ids[k] || ''), o.order]);
  for (const o of inc.outfits) {
    const x = { ...o, ids: Object.fromEntries(Object.entries(o.ids).map(([k, v]) => [k, same.get(v) || v])) };
    if (out.outfits.some(y => y.id === x.id || sig(y) === sig(x))) n.skipped++; else { out.outfits.push(x); n.added++; }
  }
  for (const k in inc.profile) if (out.profile[k] === 0 && inc.profile[k]) out.profile[k] = inc.profile[k];
  return { state: out, take, ...n };
}

// 전신사진이 바뀌면 옮긴 점과 위치는 맞지 않는다. 너비·길이·통(Z, V)과 신발 앞뒤(X)만 남긴다. 바뀐 옷 수를 돌려준다
function dropMoves(items) {
  let n = 0; for (const i of items) {
    const keep = Object.entries(i.fit || {}).filter(([k]) => ['X', 'Z', 'V'].includes(k)); if (keep.length < Object.keys(i.fit || {}).length) n++;
    if (keep.length) i.fit = Object.fromEntries(keep); else delete i.fit; delete i.pos;
  }
  return n;
}
const DAY = 864e5;
// 백업을 권할 때인가. 직접 넣은 옷이 3벌 이상이고, 백업한 적이 없거나 30일이 지났는데 그 뒤로 바뀐 것이 있을 때
function backupDue(s, now) {
  const own = [...s.closet, ...s.shop].filter(i => !i.sample), last = s.backupAt || 0; if (own.length < 3 || now < (s.backupHush || 0)) return false;
  return !last || (now - last >= 30 * DAY && own.some(i => (i.at || 0) > last));
}

if (typeof module !== 'undefined') module.exports = { judge, wearable, bestSize, parseChart, harmony, recommend, colorName, colorGap, lch, okSeason, convertM, inchDoubt, mergeState, dropMoves, backupDue };
