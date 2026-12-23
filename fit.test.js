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
test('밑단 점을 옮기면 그만큼 따라온다', () => { const go = move => Fit.wear(photo, body, [{ kind: 'top', im: tee, m: {}, move }]).handles.top.Hl; const a = go({}), b = go({ Hl: [-20, 30] }); assert.ok(Math.abs(b[0] - a[0] + 20) < 1 && Math.abs(b[1] - a[1] - 30) < 1); });
test('바지는 발목 근처까지 내려온다', () => { const r = Fit.wear(photo, body, [{ kind: 'bottom', im: jeans, m: {}, move: {} }]); assert.ok(Math.abs(r.handles.bottom.Bl[1] - 860) < 45, String(r.handles.bottom.Bl)); });
test('빈 사진과 옆모습은 오류 없이 거른다', () => { const r = Fit.wear(photo, body, [{ kind: 'top', im: picture(100, 100, () => false), m: {}, move: {} }]); assert.deepStrictEqual(r.failed, ['top']); const s = pts.map(p => [...p]); s[11] = [365, 210, 1]; s[12] = [355, 210, 1]; assert.strictEqual(Fit.body(s, mask, W, H, prof), null); });
