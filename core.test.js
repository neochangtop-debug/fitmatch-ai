// 실행: node --test
const test = require('node:test');
const assert = require('node:assert');
const c = require('./core.js');
const me = { fit: '레귤러', bodyType: '밸런스 체형', height: 175, shoulder: 46, chest: 96, arm: 61, waist: 80, hip: 95, thigh: 56, rise: 28, length: 101, foot: 265 };

test('가로 실측표: 여러 사이즈', () => {
  const { sizes } = c.parseChart('사이즈\t총장\t어깨너비\t가슴단면\t소매길이\nM\t69\t47\t54\t61\nL\t71\t49\t57\t62.5', '상의');
  assert.deepEqual(sizes, [{ name: 'M', m: { length: 69, shoulder: 47, chest: 54, sleeve: 61 } }, { name: 'L', m: { length: 71, shoulder: 49, chest: 57, sleeve: 62.5 } }]);
});
test('숫자 사이즈명과 무시할 열(밑단)', () => {
  const { sizes } = c.parseChart('cm 총장 허리단면 엉덩이단면 허벅지단면 밑위 밑단단면\n30 102 40 51 31 28 20\n32 103 42.5 53 32 29 21', '하의');
  assert.equal(sizes[0].name, '30');
  assert.deepEqual(sizes[1].m, { length: 103, waist: 42.5, hip: 53, thigh: 32, rise: 29 });
});
test('세로 실측표', () => {
  const { sizes } = c.parseChart('사이즈 S M L\n어깨 45 47 49\n가슴 52 55 58\n총장 67 69 71', '상의');
  assert.equal(sizes.length, 3);
  assert.deepEqual(sizes[2], { name: 'L', m: { shoulder: 49, chest: 58, length: 71 } });
});
test('한 줄 표기와 칸마다 줄바꿈', () => {
  assert.deepEqual(c.parseChart('총장 71 / 어깨 51 / 가슴 60 / 소매 63', '아우터').sizes[0].m, { length: 71, shoulder: 51, chest: 60, sleeve: 63 });
  assert.equal(c.parseChart('사이즈\n어깨\n가슴\nS\n45\n52\nM\n47\n55', '상의').sizes[1].m.chest, 55);
});
test('둘레 표기는 단면으로 변환', () => {
  const { sizes, notes } = c.parseChart('어깨 47 가슴둘레 110 총장 70', '상의');
  assert.equal(sizes[0].m.chest, 55);
  assert.equal(notes.length, 1);
});
test('여러 사이즈 중 맞는 것을 고른다', () => {
  const s = [['S', 44, 49], ['M', 47, 54], ['XXL', 56, 68]].map(([name, shoulder, chest]) => ({ name, m: { shoulder, chest, sleeve: 61, length: 70 } }));
  assert.equal(c.bestSize('상의', s, me).best.name, 'M');
});
test('몸보다 작으면 입기 어려움, 핵심 치수가 없으면 보류', () => {
  const r = c.judge('상의', { shoulder: 46, chest: 46, sleeve: 61, length: 70 }, me);
  assert.ok(r.blocked && r.score <= 35);
  assert.equal(c.judge('상의', { length: 70 }, me).score, null);
});
test('하의는 하의 기준으로, 밴딩 허리 반영', () => {
  const m = { waist: 34, thigh: 33, rise: 28, length: 101 };
  assert.ok(c.judge('하의', m, me).blocked);
  assert.equal(c.judge('하의', m, me, { elastic: true }).score, 100);
});
test('선호 핏에 따라 판정이 바뀐다', () => {
  const m = { shoulder: 53, chest: 60, sleeve: 59, length: 73 };
  assert.ok(c.judge('상의', m, { ...me, fit: '오버' }).score > c.judge('상의', m, { ...me, fit: '슬림' }).score + 20);
});
test('배색 점수는 색에 따라 달라진다', () => {
  const o = (t, b) => c.harmony({ top: { color: t }, bottom: { color: b } }, '모름').score;
  assert.ok(o('#ffffff', '#1e3a5f') > o('#d62828', '#2f9e44') + 15);
});
test('날씨에 맞춰 추천', () => {
  const i = (id, category, color, season) => ({ id, category, color, season });
  const pool = [i('a', '아우터', '#1e3a5f'), i('b', '상의', '#ffffff'), i('c', '하의', '#222222'), i('d', '상의', '#884422', '겨울')];
  assert.ok(c.recommend(pool, '모름', '더움').every(x => !x.outer && x.top.id === 'b'));
  assert.ok(c.recommend(pool, '모름', '추움').every(x => x.outer));
});
test('색 이름', () => { assert.equal(c.colorName('#1e3a5f'), '네이비'); assert.equal(c.colorName('#fafafa'), '화이트'); });

test('인치: 표기, 단위 지정, 혼합', () => {
  assert.equal(c.parseChart('허리 32인치 / 총장 102', '하의').sizes[0].m.waist, 40.7);
  assert.equal(c.parseChart('허리 32인치 / 총장 102', '하의').sizes[0].m.length, 102);
  const r = c.parseChart('사이즈 허리 총장\nM 32 40\nL 34 41', '하의', { unit: '인치' });
  assert.deepEqual(r.sizes[0].m, { waist: 40.7, length: 101.6 });
  assert.deepEqual(c.parseChart('사이즈(inch) 허리 총장\nM 32 40', '하의').sizes[0].m, { waist: 40.7, length: 101.6 });
});
test('단면·둘레를 직접 지정', () => {
  assert.equal(c.parseChart('어깨 47 가슴 88', '상의', { kind: '단면' }).sizes[0].m.chest, 88);
  assert.equal(c.parseChart('어깨 47 가슴 80', '상의', { kind: '둘레' }).sizes[0].m.chest, 40);
});
test('모르는 열은 자리를 지키고 직접 연결할 수 있다', () => {
  const t = '사이즈 총장 등폭 가슴단면\nM 69 47 54\nL 71 49 57';
  const a = c.parseChart(t, '상의');
  assert.deepEqual(a.unknown, ['등폭']);
  assert.deepEqual(a.sizes[0].m, { length: 69, chest: 54 });
  assert.equal(c.parseChart(t, '상의', { map: { 등폭: 'shoulder' } }).sizes[1].m.shoulder, 49);
  assert.deepEqual(c.parseChart('총장 69 / 등폭 47 / 가슴 54', '상의').unknown, ['등폭']);
  assert.deepEqual(c.parseChart('사이즈 S M\n등폭 44 46\n가슴 52 55\n총장 67 69', '상의', { map: { 등폭: 'shoulder' } }).sizes[1].m, { shoulder: 46, chest: 55, length: 69 });
});
test('신축성이 좋으면 타이트해도 통과', () => {
  const m = { waist: 38, hip: 47, thigh: 28, rise: 28, length: 101 };
  const s = v => c.judge('하의', m, { ...me, fit: '슬림' }, { stretch: v }).score;
  assert.ok(s('좋음') > s('보통') && s('보통') >= s('없음'));
});
test('일부만 비교하면 알려 주고, 근거가 적으면 잘 맞는다고 하지 않는다', () => {
  const p = { fit: '레귤러', height: 175, shoulder: 46, chest: 96, arm: 61, waist: 80, thigh: 56 }, full = { shoulder: 47, chest: 54, sleeve: 61, length: 70 };
  const a = c.judge('상의', { chest: 55 }, p); assert.strictEqual(a.verdict, '비교한 곳은 맞아요'); assert.strictEqual(a.part, '4곳 중 1곳 비교'); assert.match(a.note, /옷 치수가 없는 곳: 어깨·소매·총장/);
  const b = c.judge('상의', full, p); assert.strictEqual(b.verdict, '잘 맞아요'); assert.strictEqual(b.note, '');
  assert.match(c.judge('상의', full, { ...p, shoulder: 0 }).note, /내 치수가 없는 곳: 어깨\./);
  assert.strictEqual(c.judge('상의', { ...full, sleeve: 22 }, p).note, ''); // 반팔은 빠진 것이 아니다
  assert.strictEqual(c.judge('하의', { waist: 41, thigh: 32 }, p).verdict, '잘 맞아요');
});
test('추천에는 입을 수 있는 옷만 넣고, 모르는 옷은 남긴다', () => {
  const p = { fit: '레귤러', chest: 96 }; assert.deepStrictEqual([{ chest: 55 }, { chest: 40 }, { chest: 75 }, {}].map(m => c.wearable(c.judge('상의', m, p))), [true, false, false, true]); assert.ok(c.wearable(null));
});
test('개인 보정값', () => {
  const m = { shoulder: 47, chest: 57, sleeve: 61, length: 70 };
  assert.equal(c.judge('상의', m, me).score < 100, true);
  assert.equal(c.judge('상의', m, { ...me, adj: { chest: 3 } }).score, 100);
});
test('더운 날 두꺼운 옷 제외', () => {
  const i = (id, category, thick) => ({ id, category, color: '#ffffff', thick });
  const r = c.recommend([i('a', '상의', '얇음'), i('b', '하의', '두꺼움'), i('c', '하의', '보통')], '모름', '더움');
  assert.deepEqual(r.map(x => x.bottom.id), ['c']);
});

test('인치로 의심되는 허리', () => {
  assert.ok(c.inchDoubt(30, 80) && c.inchDoubt(28, 0));
  assert.ok(!c.inchDoubt(40, 80) && !c.inchDoubt(33, 66) && !c.inchDoubt(76, 80));
});
test('백업 합치기: 중복, 수정시각, 코디 연결', () => {
  const it = (id, name, at, chest = 55) => ({ id, category: '상의', name, m: { chest }, at });
  const o = (id, top) => ({ id, ids: { outer: '', top, bottom: '', shoes: '' }, order: ['shoes', 'bottom', 'top', 'outer'] });
  const cur = { profile: { chest: 0, waist: 80 }, closet: [it('a', '흰 셔츠', 5), it('b', '니트', 9)], shop: [], outfits: [] };
  const inc = { profile: { chest: 96, waist: 70 }, closet: [it('z', '흰셔츠', 9), it('b', '옛 니트', 1), it('n', '니트', 1, 60)], shop: [], outfits: [o('o1', 'z')] };
  const m = c.mergeState(cur, inc);
  assert.deepEqual(m.state.closet.map(i => i.id), ['a', 'b', 'n']);
  assert.equal(m.state.closet[1].name, '니트');
  assert.equal(m.state.outfits[0].ids.top, 'a');
  assert.deepEqual([m.state.profile.chest, m.state.profile.waist], [96, 80]);
  const again = c.mergeState(m.state, inc);
  assert.deepEqual([again.added, again.updated], [0, 0]);
  const newer = c.mergeState({ ...cur, closet: [], shop: [{ id: 'a', category: '상의', name: 'x', sizes: [], at: 1 }] }, { ...inc, closet: [it('a', '산 옷', 7)] });
  assert.deepEqual([newer.state.shop.length, newer.state.closet[0].name, newer.updated], [0, '산 옷', 1]);
});
test('백업 합치기: 실측 없는 같은 이름의 다른 옷은 버리지 않고, 다시 합쳐도 늘지 않는다', () => {
  const it = (id, m = {}) => ({ id, category: '상의', name: '블랙 상의', m, at: 1 }), st = x => ({ profile: {}, closet: x, shop: [], outfits: [] }), one = c.mergeState(st([it('a')]), st([it('b')]));
  assert.deepStrictEqual([one.added, one.take, one.state.closet.length], [1, ['b'], 2]); assert.strictEqual(c.mergeState(one.state, st([it('a'), it('b')])).state.closet.length, 2);
  assert.strictEqual(c.mergeState(st([it('a', { chest: 55 })]), st([it('b', { chest: 55 })])).skipped, 1);
});
test('전신사진이 바뀌면 옮긴 점만 지우고 크기 조절은 남긴다', () => {
  const { dropMoves } = require('./core.js'), a = [{ fit: { Hl: [3, 4], Z: [10, 0], X: [1, 0] }, pos: { x: 0 } }, { fit: { All: [5, 5] } }, { fit: { V: [5, 0] } }, {}]; assert.strictEqual(dropMoves(a), 2); assert.deepStrictEqual(a, [{ fit: { Z: [10, 0], X: [1, 0] } }, {}, { fit: { V: [5, 0] } }, {}]);
});
test('백업 알림은 직접 넣은 옷이 있고 오래됐을 때만 뜬다', () => {
  const { backupDue } = require('./core.js'), D = 864e5, now = 1000 * D, own = at => [1, 2, 3].map(() => ({ at })), s = (closet, x = {}) => ({ closet, shop: [], ...x });
  assert.ok(backupDue(s(own(now)), now)); assert.ok(!backupDue(s([{ sample: true }, ...own(1).slice(1)]), now)); assert.ok(!backupDue(s(own(now)), now - 1) === false);
  assert.ok(!backupDue(s(own(now), { backupAt: now - 29 * D }), now)); assert.ok(backupDue(s(own(now), { backupAt: now - 31 * D }), now)); assert.ok(!backupDue(s(own(now - 40 * D), { backupAt: now - 31 * D }), now), '바뀐 것 없음'); assert.ok(!backupDue(s(own(now), { backupHush: now + D }), now));
});
