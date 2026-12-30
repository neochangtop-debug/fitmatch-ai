const test = require('node:test'), assert = require('node:assert'), Fit = require('./fit.js');
const W = 720, H = 960;
function picture(w, h, inside, color = [200, 30, 30]) { const data = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (inside(x, y)) data.set([...color, 255], (y * w + x) * 4); return { data, width: w, height: h }; }
// 반팔 티: 몸판 100~300, 소매는 위 120까지 바깥으로
const tee = picture(400, 440, (x, y) => (x > 100 && x < 300 && y > 10 && y < 430) || (y > 20 && y < 130 && x > 20 && x < 380));
const jeans = picture(300, 600, (x, y) => x > 20 && x < 280 && y > 10 && y < 590 && !(y > 180 && Math.abs(x - 150) < 15), [40, 60, 160]);
const pts = Array.from({ length: 33 }, () => [360, 100, 1]);
Object.entries({ 0: [360, 100], 9: [350, 125], 10: [370, 125], 11: [430, 210], 12: [290, 210], 13: [470, 330], 14: [250, 330], 15: [490, 440], 16: [230, 440], 19: [495, 470], 20: [225, 470], 23: [400, 450], 24: [320, 450], 25: [400, 650], 26: [320, 650], 27: [400, 860], 28: [320, 860] }).forEach(([i, p]) => { pts[i] = [...p, 1]; });
const mask = new Uint8Array(W * H); for (let y = 40; y < 900; y++) for (let x = 0; x < W; x++) if (y < 160 ? Math.abs(x - 360) < 40 : y < 480 ? Math.abs(x - 360) < 85 : Math.abs(Math.abs(x - 360) - 42) < 36) mask[y * W + x] = 255;
const photo = new Uint8ClampedArray(W * H * 4).fill(200), prof = { height: 175, shoulder: 46, chest: 96, hip: 95, rise: 28 }, body = Fit.body(pts, mask, W, H, prof);
const slim = mask.map((v, i) => { const y = (i / W) | 0; return y >= 160 && y < 480 && Math.abs(i % W - 360) >= 62 ? 0 : v; }), normal = Fit.body(pts, slim, W, H, prof);
const span = (d, y, c) => { let a = W, b = 0; for (let x = 0; x < W; x++) { const i = (y * W + x) * 4; if (Math.abs(d[i] - c[0]) < 60 && Math.abs(d[i + 2] - c[2]) < 60) { a = Math.min(a, x); b = Math.max(b, x); } } return b - a; };
test('반팔의 겨드랑이와 소매를 찾는다', () => { const g = Fit.topPoints(tee); assert.ok(g.l.sleeve && g.r.sleeve); assert.ok(Math.abs(g.l.A[1] - 130) < 15 && Math.abs(g.l.A[0] - 100) < 12, String(g.l.A)); });
test('바지의 가랑이와 두 다리를 찾는다', () => { const g = Fit.pantsPoints(jeans); assert.ok(g.split && Math.abs(g.cy - 181) < 8); assert.ok(g.legs[0].B[0] < 150 && g.legs[1].B[0] > 150); });
test('상의가 몸통을 덮고 원본 사진은 바꾸지 않는다', () => { const before = photo.slice(0, 4000), r = Fit.wear(photo, body, [{ kind: 'top', im: tee, m: {}, move: {} }]); assert.deepStrictEqual(r.failed, []); const n = span(r.data, 350, [200, 30, 30]); assert.ok(n >= 165, String(n)); assert.deepStrictEqual(photo.slice(0, 4000), before); });
test('실측이 큰 옷은 더 넓고 길게 나온다', () => {
  const go = m => { const r = Fit.wear(photo, normal, [{ kind: 'top', im: tee, m, move: {} }]); return [span(r.data, 350, [200, 30, 30]), r.handles.top.Hl[1]]; };
  const a = go({ shoulder: 46, chest: 50, length: 62 }), b = go({ shoulder: 46, chest: 62, length: 74 }); assert.ok(b[0] > a[0] + 8 && b[1] > a[1] + 15, JSON.stringify([a, b]));
});
test('상의는 실측이 몸보다 작으면 좁게, 클수록 넓게 그린다', () => {
  const go = (chest, give) => span(Fit.wear(photo, normal, [{ kind: 'top', im: tee, m: { chest }, move: {}, give }]).data, 380, [200, 30, 30]), v = [42, 48, 56, 66, 76].map(c => go(c)); for (let i = 1; i < v.length; i++) assert.ok(v[i] > v[i - 1] + 3, String(v));
  assert.ok(Math.abs(go(46, { chest: 4 }) - v[1]) <= 2, '늘어나는 옷은 몸을 덮는다'); assert.ok(v[1] >= 120, '딱 맞는 옷은 몸을 덮는다 ' + v);
});
test('기장과 소매는 실측 길이를 따른다', () => {
  const im = jacket(false), go = m => { const h = Fit.wear(photo, body, [{ kind: 'outer', im, m, move: {} }]).handles.outer; return [h.Hl[1], h.Cl[1]]; }, a = go({ length: 60, sleeve: 50 }), b = go({ length: 80, sleeve: 50 }), c = go({ length: 60, sleeve: 62 });
  assert.ok(Math.abs(b[0] - a[0] - 20 * body.cm) < 6, a + ' ' + b); assert.ok(c[1] > a[1] + 6 * body.cm && Math.abs(c[0] - a[0]) < 1, a + ' ' + c);
});
test('내 팔길이와 같은 소매는 손목에서 끝난다', () => {
  const b2 = Fit.body(pts, mask, W, H, { ...prof, arm: 61 }), end = sleeve => Fit.wear(photo, b2, [{ kind: 'outer', im: jacket(false), m: { shoulder: 46, sleeve }, move: {} }]).handles.outer.Cl[1], a = end(61); assert.ok(Math.abs(a - 440) < 14, String(a)); assert.ok(end(55) < a - 15 && end(67) > a + 15);
});
test('하의는 허리와 허벅지 실측을 따로 따른다', () => {
  const b2 = Fit.body(pts, slim, W, H, { ...prof, waist: 80, thigh: 56 }), base = { waist: 40, hip: 50, thigh: 30 }, go = (m, give) => { const r = Fit.wear(photo, b2, [{ kind: 'bottom', im: jeans, m: { ...base, ...m }, move: {}, give }]); return [r.handles.bottom.Wr[0] - r.handles.bottom.Wl[0], span(r.data, 620, [40, 60, 160])]; };
  const a = go({}), w = go({ waist: 46 }), s = go({ waist: 36 }), e = go({ waist: 36 }, { waist: 20 }), t = go({ thigh: 38 }), n = go({ thigh: 25 }); assert.ok(w[0] > a[0] + 5 && s[0] < a[0] - 5 && Math.abs(e[0] - a[0]) < 1, [a, w, s, e].join(' ')); assert.ok(t[1] > a[1] + 5 && n[1] <= a[1], [a, t, n].join(' '));
});
test('밑단 점을 옮기면 그만큼 따라온다', () => { const go = move => Fit.wear(photo, body, [{ kind: 'top', im: tee, m: {}, move }]).handles.top.Hl; const a = go({}), b = go({ Hl: [-20, 30] }); assert.ok(Math.abs(b[0] - a[0] + 20) < 1 && Math.abs(b[1] - a[1] - 30) < 1); });
// 앞이 열린 재킷: 몸판 100~300, 가운데 185~215가 y 90부터 트여 있고 긴소매가 떨어져 있다
const jacket = (open, tall = 440) => picture(400, tall, (x, y) => ((x > 100 && x < 300 && y > 10 && y < tall - 10) || (y > 20 && y < 90 && x > 20 && x < 380) || (y > 20 && y < 340 && ((x > 20 && x < 75) || (x > 325 && x < 380)))) && !(open && y > 90 && x > 185 && x < 215), [30, 90, 40]);
const green = (d, x, y) => { const i = (y * W + x) * 4; return Math.abs(d[i] - 30) < 25 && Math.abs(d[i + 1] - 90) < 30; }, red = (d, x, y) => { const i = (y * W + x) * 4; return d[i] > 140 && d[i + 1] < 70; };
test('아우터는 상의를 덮고, 앞이 열려 있으면 안의 상의가 보인다', () => {
  const go = im => Fit.wear(photo, body, [{ kind: 'top', im: tee, m: {}, move: {} }, { kind: 'outer', im, m: {}, move: {} }]), a = go(jacket(true)), b = go(jacket(false)); assert.deepStrictEqual([a.failed, b.failed], [[], []]);
  for (const r of [a, b]) { for (const n of ['Sl', 'Sr', 'Al', 'Ar', 'Wl', 'Wr', 'Hl', 'Hr', 'N', 'Cl', 'Cr', 'El', 'Er']) assert.ok(r.handles.outer[n], n); for (const e of ['Al', 'Wl']) assert.ok(r.handles.outer[e][0] < r.handles.top[e][0], e); assert.ok(green(r.data, 310, 380) && green(r.data, 410, 380)); }
  assert.ok(red(a.data, 360, 380), '열린 앞섶'); assert.ok(green(b.data, 360, 380), '닫힌 앞섶');
  let peek = 0; for (let y = 260; y < 420; y++) for (let x = 0; x < W; x++) if (red(b.data, x, y)) peek++; assert.ok(peek < 60, '상의가 삐져나온 점 ' + peek);
});
test('잠근 아우터는 가슴이 뚫리지 않고, 투명도가 애매한 점이 있어도 같다', () => {
  const im = jacket(false); for (let y = 30; y < 420; y += 7) im.data[(y * 400 + 101) * 4 + 3] = 201; const r = Fit.wear(photo, body, [{ kind: 'top', im: tee, m: {}, move: {} }, { kind: 'outer', im, m: {}, move: {} }]);
  for (let y = 270; y < 430; y += 10) for (const x of [320, 360, 400]) assert.ok(green(r.data, x, y), x + ',' + y);
});
test('긴 코트는 길게, 짧은 재킷은 짧게 입힌다', () => { const hem = im => Fit.wear(photo, body, [{ kind: 'outer', im, m: {}, move: {} }]).handles.outer.Hl[1], s = hem(jacket(true)), l = hem(jacket(true, 760)); assert.ok(l > s + 120 && l < 860, s + ' ' + l); });
test('아우터 점도 제 부위만 움직이고 전체 이동이 된다', () => {
  const im = jacket(true), go = move => Fit.wear(photo, body, [{ kind: 'outer', im, m: {}, move }]).handles.outer, a = go({}), near = (p, q, x, y) => Math.abs(q[0] - p[0] - x) < 1.5 && Math.abs(q[1] - p[1] - y) < 1.5;
  const all = go({ All: [15, -10] }); for (const n in a) assert.ok(near(a[n], all[n], 15, -10), 'All ' + n); for (const n of ['Sl', 'Ar', 'Wl', 'Hr', 'N']) assert.ok(near(a[n], go({ [n]: [8, 6] })[n], 8, 6), n);
});
test('바지는 발목 근처까지 내려온다', () => { const r = Fit.wear(photo, body, [{ kind: 'bottom', im: jeans, m: {}, move: {} }]); assert.ok(Math.abs(r.handles.bottom.Bl[1] - 860) < 45, String(r.handles.bottom.Bl)); });
// 위에서 찍은 신발 두 짝. 코(앞볼)가 넓고 뒤꿈치가 좁다. 왼쪽 짝은 초록, 오른쪽 짝은 빨강
const shoes = (up, gap = 20) => { const im = picture(300, 400, () => false), R = 60; for (let y = 20; y < 380; y++) { const t = up ? (380 - y) / 360 : (y - 20) / 360, r = (t < 0.5 ? 38 + t * 20 : 56) * Math.sqrt(Math.max(0, 1 - Math.max(0, Math.abs(t - 0.5) - 0.38) ** 2 / 0.0146)); for (const [c, col] of [[150 - R - gap / 2, [30, 90, 40]], [150 + R + gap / 2, [200, 30, 30]]]) for (let x = Math.ceil(c - r); x <= c + r; x++) im.data.set([...col, 255], (y * 300 + x) * 4); } return im; };
test('신발 두 짝을 나누고 코 방향을 안다', () => {
  for (const up of [true, false]) { const g = Fit.shoesPoints(shoes(up)); assert.strictEqual(g.list.length, 2); assert.strictEqual(g.up, up); }
  assert.strictEqual(Fit.shoesPoints(picture(400, 200, (x, y) => x > 10 && x < 390 && y > 30 && y < 170)), null, '옆모습');
});
test('신발을 양발에 신기고, 코가 위로 찍힌 사진은 두 짝의 자리를 바꾼다', () => {
  const go = (im, move = {}, m = {}, b = body) => Fit.wear(photo, b, [{ kind: 'shoes', im, m, move }]), down = go(shoes(false)), up = go(shoes(true)); assert.deepStrictEqual([down.failed, up.failed], [[], []]);
  assert.ok(green(down.data, 318, 885) && red(down.data, 402, 885)); assert.ok(red(up.data, 318, 885) && green(up.data, 402, 885)); assert.ok(green(go(shoes(true), { X: [1, 0] }).data, 318, 885), '앞뒤 바꾸기');
  const a = up.handles.shoes, all = go(shoes(true), { All: [15, -10] }).handles.shoes; for (const n of ['Hl', 'Hr', 'Bl', 'Br']) assert.ok(Math.abs(all[n][0] - a[n][0] - 15) < 1 && Math.abs(all[n][1] - a[n][1] + 10) < 1, n);
  const b2 = Fit.body(pts, mask, W, H, { ...prof, foot: 265 }), sz = size => go(shoes(true), {}, { size }, b2).handles.shoes.Bl[1]; assert.ok(sz(300) > sz(270) + 2 && sz(250) === sz(270));
  const cut = pts.map(p => [...p]); cut[27] = [400, 958, 1]; assert.deepStrictEqual(go(shoes(true), {}, {}, Fit.body(cut, mask, W, H, prof)).failed, ['shoes']);
});
test('빈 사진과 옆모습은 오류 없이 거른다', () => { const r = Fit.wear(photo, body, [{ kind: 'top', im: picture(100, 100, () => false), m: {}, move: {} }]); assert.deepStrictEqual(r.failed, ['top']); const s = pts.map(p => [...p]); s[11] = [365, 210, 1]; s[12] = [355, 210, 1]; assert.strictEqual(Fit.body(s, mask, W, H, prof), null); });
test('기울어진 옷을 바로 세운다', () => {
  const t = 12 * Math.PI / 180, tilted = picture(560, 600, (x, y) => { const X = (x - 280) * Math.cos(t) + (y - 300) * Math.sin(t) + 200, Y = -(x - 280) * Math.sin(t) + (y - 300) * Math.cos(t) + 220; return (X > 100 && X < 300 && Y > 10 && Y < 430) || (Y > 20 && Y < 130 && X > 20 && X < 380); });
  const u = Fit.upright(tilted); assert.ok(Math.abs(u.width - 360) < 14 && Math.abs(u.height - 420) < 14, u.width + 'x' + u.height); assert.ok(Fit.upright(tee) === tee);
});
test('점마다 제 부위만 움직이고, 전체 이동과 크기 조절이 된다', () => {
  const go = (kind, move) => Fit.wear(photo, normal, [{ kind, im: kind === 'top' ? tee : jeans, m: {}, move }]).handles[kind];
  const near = (a, b, x, y) => Math.abs(b[0] - a[0] - x) < 1.5 && Math.abs(b[1] - a[1] - y) < 1.5;
  for (const [kind, names] of [['top', ['Sl', 'Sr', 'Al', 'Ar', 'Wl', 'Wr', 'Hl', 'Hr', 'N', 'Cl']], ['bottom', ['Wl', 'Wr', 'Ul', 'Ur', 'G', 'Kl', 'Kr', 'Bl', 'Br']]]) {
    const a = go(kind, {}); for (const n of names) assert.ok(a[n], kind + n);
    const all = go(kind, { All: [15, -10] }); for (const n of names) assert.ok(near(a[n], all[n], 15, -10), kind + ' All ' + n + ' ' + a[n] + ' ' + all[n]);
    for (const n of names.filter(n => !/^[BC]/.test(n))) assert.ok(near(a[n], go(kind, { [n]: [8, 6] })[n], 8, 6), kind + n);
  }
  assert.ok(go('top', { Z: [0, 20] }).Hl[1] > go('top', {}).Hl[1] + 20); assert.ok(go('top', { Z: [30, 0] }).Hl[0] < go('top', {}).Hl[0] - 10);
});
test('여러 윤곽 가운데 다수가 가리키는 옷을 고른다', () => {
  const W = 80, H = 80, box = (a, b, c, d) => Float32Array.from({ length: W * H }, (_, i) => +(i % W >= a && i % W < c && (i / W | 0) >= b && (i / W | 0) < d)), coat = box(16, 16, 64, 64);
  const v = Fit.vote([coat, box(36, 36, 44, 44), box(0, 0, 80, 80), coat, box(16, 16, 64, 60)], W, H); assert.ok(v[40 * W + 20] > 0.5 && v[2] < 0.5); assert.strictEqual(Fit.vote([box(0, 0, 80, 80)], W, H), null);
});
test('붙은 소매를 갈라 겨드랑이를 찾고, 높은 모자는 뗀다', () => {
  // 몸판 100~300, 소매가 맞닿아 있고 사이에 어두운 그림자 선
  const im = picture(400, 440, (x, y) => (x > 100 && x < 300 && y > 10 && y < 430) || (y > 25 && y < 330 && x > 45 && x < 355), [180, 180, 180]);
  for (let y = 120; y < 330; y++) for (const x of [99, 100, 101, 299, 300, 301]) im.data.set([60, 60, 60], (y * 400 + x) * 4);
  const g = Fit.topPoints(Fit.openTop(im)); assert.ok(g.l.sleeve && g.r.sleeve); assert.ok(g.l.A[1] < 180 && g.r.A[1] < 180, g.l.A + ' ' + g.r.A); assert.ok(Math.abs(g.bw - 200) < 25, 'bw ' + g.bw);
  assert.ok(Math.abs(g.l.A[1] - g.r.A[1]) < 8, 'pits ' + g.l.A[1] + ' ' + g.r.A[1]);
  const hood = picture(400, 540, (x, y) => (y <= 100 && Math.abs(x - 200) < 50 && y > 5) || (y > 100 && ((x > 100 && x < 300 && y < 530) || (y < 220 && x > 20 && x < 380)))), u = Fit.openTop(hood); assert.ok(Math.abs(u.height - 430) < 15, String(u.height));
  const t = Fit.openTop(tee); assert.ok(Math.abs(Fit.topPoints(t).bw - 200) < 6 && Math.abs(Fit.topPoints(t).l.A[1] - 120) < 15);
});
test('자투리는 버리고 옷 안쪽 구멍은 바닥색과 다를 때만 살린다', () => {
  const W = 100, H = 100, m = new Float32Array(W * H), rgba = new Uint8ClampedArray(W * H * 4).fill(120), set = (a, b, c, d, v, col) => { for (let y = b; y < d; y++) for (let x = a; x < c; x++) { m[y * W + x] = v; if (col) rgba.set(col, (y * W + x) * 4); } };
  set(20, 20, 80, 80, 1, [20, 20, 160]); set(2, 2, 8, 8, 1); set(30, 30, 40, 40, 0, [255, 255, 255]); set(60, 40, 70, 55, 0, [120, 120, 120]);
  const o = Fit.tidy(m, rgba, W, H); assert.deepStrictEqual([o[5 * W + 5], o[35 * W + 35], o[45 * W + 65], o[50 * W + 25]], [0, 1, 0, 1]);
});
test('가장자리를 1~2px만 부드럽게 하고 배경색을 옷 색으로 바꾼다', () => {
  // 빨간 옷, 흰 배경. 비스듬한 가장자리 두 줄에는 분홍이 섞여 있다
  const w = 120, h = 120, data = new Uint8ClampedArray(w * h * 4), m = new Float32Array(w * h), side = y => 40 + Math.floor(y / 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const d = x - side(y), p = y * w + x; data.set(d < 0 ? [255, 255, 255, 255] : d < 2 ? [228, 142, 142, 255] : [200, 30, 30, 255], p * 4); m[p] = d >= 0 ? 1 : 0; }
  const o = Fit.refine({ data, width: w, height: h }, m, 1).data; let soft = 0;
  for (let y = 10; y < 110; y++) for (let x = 0; x < w; x++) { const p = (y * w + x) * 4, a = o[p + 3]; if (a > 20) assert.ok(o[p + 1] < 60, 'bg ' + o[p + 1] + ' a ' + a); if (a > 10 && a < 245) soft++; }
  assert.ok(soft / 100 >= 1 && soft / 100 <= 3.5, 'soft ' + soft / 100); assert.strictEqual(o[(60 * w + 100) * 4 + 3], 255); assert.strictEqual(o[(60 * w + 10) * 4 + 3], 0);
});
test('마네킹 목과 옷걸이 고리만 찾고 가슴 무늬와 옷은 두며, 같은 색이면 포기한다', () => {
  const shirt = (neck, hook) => { const im = picture(400, 480, (x, y) => (x > 100 && x < 300 && y > 50 && y < 470) || (y > 60 && y < 170 && x > 20 && x < 380), [60, 70, 120]), set = (a, b, c, d, col) => { for (let y = b; y < d; y++) for (let x = a; x < c; x++) im.data.set([...col, 255], (y * 400 + x) * 4); }; set(170, 220, 230, 260, [250, 210, 30]); if (neck) set(170, 20, 230, 100, neck); if (hook) set(197, 5, 203, 52, [150, 150, 150]); return im; };
  const at = (m, x, y) => m[y * 400 + x], a = Fit.neckJunk(shirt([235, 232, 228])); assert.deepStrictEqual([at(a, 200, 60), at(a, 200, 240), at(a, 120, 80), at(a, 200, 150)], [1, 0, 0, 0]);
  const b = Fit.neckJunk(shirt(null, true)); assert.deepStrictEqual([at(b, 200, 20), at(b, 200, 90)], [1, 0]);
  assert.strictEqual(Fit.neckJunk(shirt()), null); assert.strictEqual(Fit.neckJunk(shirt([60, 70, 120])), null); assert.strictEqual(Fit.neckJunk(tee), null);
});
test('앱, 서비스 워커, 화면의 버전이 모두 같다', () => {
  const read = n => require('node:fs').readFileSync(require('node:path').join(__dirname, n), 'utf8'), v = read('app.js').match(/APP_VERSION = '([\d.]+)'/)[1];
  assert.strictEqual(read('sw.js').match(/VERSION = '([\d.]+)'/)[1], v); assert.deepStrictEqual([...read('index.html').matchAll(/(?:data-v="|\?v=)([\d.]+)/g)].map(x => x[1]), [v, v, v, v]);
});
