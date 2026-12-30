// 자동 맞춤: 옷 사진의 윤곽을 읽어 전신사진의 관절 위치에 맞게 휜다. 화면 요소를 쓰지 않는 계산만 둔다.
// 사진은 모두 {data, width, height} (ImageData 모양)로 주고받는다. 왼쪽/오른쪽은 화면 기준이다.
const Fit = (() => {
  const lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const median = v => v.length ? [...v].sort((a, b) => a - b)[v.length >> 1] : 0;

  // ---------- 옷 윤곽 ----------
  function main(im) { // 본체와 떨어진 작은 조각은 지운다
    const { data, width: w, height: h } = im, id = new Int32Array(w * h), size = [0]; let q = [];
    for (let p = 0; p < w * h; p++) if (!id[p] && data[p * 4 + 3] > 60) {
      const n = size.length; let c = 0; q = [p]; id[p] = n;
      while (q.length) { const t = q.pop(), x = t % w; c++; for (const u of [x ? t - 1 : -1, x < w - 1 ? t + 1 : -1, t - w, t + w]) if (u >= 0 && u < w * h && !id[u] && data[u * 4 + 3] > 60) { id[u] = n; q.push(u); } }
      size.push(c);
    }
    const big = Math.max(...size), out = new Uint8ClampedArray(data); for (let p = 0; p < w * h; p++) {
      const x = p % w; if (!id[p] || size[id[p]] < big * 0.08) out[p * 4 + 3] = 0;
      else if (x && x < w - 1 && p >= w && p < w * (h - 1) && !(id[p - 1] && id[p + 1] && id[p - w] && id[p + w])) out[p * 4 + 3] = 0; // 배경색이 섞인 테두리 한 줄
    }
    let x0 = w, y0 = h, x1 = 0, y1 = 0; for (let p = 0; p < w * h; p++) if (out[p * 4 + 3] > 60) { const x = p % w, y = (p / w) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 - x0 < 20 || y1 - y0 < 20) return null;
    const n = x1 - x0 + 1, W = n + 4, H = y1 - y0 + 5, c = new Uint8ClampedArray(W * H * 4); for (let y = y0; y <= y1; y++) c.set(out.subarray((y * w + x0) * 4, (y * w + x0 + n) * 4), ((y - y0 + 2) * W + 2) * 4); // 둘레 2px은 가장자리를 부드럽게 할 자리
    return { data: c, width: W, height: H, dy: y0 - 2 }; // dy: 위에서 잘라 낸 줄 수
  }
  function outline(im) { // 줄마다 옷이 있는 구간
    const { data, width: w, height: h } = im, min = Math.max(2, w * 0.012), runs = [], top = new Float32Array(w).fill(h);
    for (let y = 0; y < h; y++) {
      const r = []; let s = -1;
      for (let x = 0; x <= w; x++) {
        const on = x < w && data[(y * w + x) * 4 + 3] > 110;
        if (on) { if (s < 0) s = x; if (y < top[x]) top[x] = y; } else if (s >= 0) { if (x - s >= min) r.push([s, x - 1]); s = -1; }
      }
      runs.push(r);
    }
    return { w, h, runs, top };
  }
  // ---------- 가장자리 ----------
  // 믿을 수 있는 안쪽 색을 바깥으로 번져 채운다. 배경색이 섞인 테두리 색을 옷 색으로 바꿀 때 쓴다
  function pad(data, known, w, h, rings) {
    let q = []; const near = (p, fn) => { const x = p % w; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const u = p + dy * w + dx; if ((dx || dy) && x + dx >= 0 && x + dx < w && u >= 0 && u < w * h) fn(u); } };
    const seen = new Uint8Array(w * h); for (let p = 0; p < w * h; p++) if (known[p]) near(p, u => { if (!known[u] && !seen[u]) { seen[u] = 1; q.push(u); } });
    for (let n = 0; n < rings && q.length; n++) {
      const col = q.map(p => { const c = [0, 0, 0]; let k = 0; near(p, u => { if (known[u]) { k++; for (let z = 0; z < 3; z++) c[z] += data[u * 4 + z]; } }); return c.map(v => v / k); }), next = [];
      q.forEach((p, i) => { known[p] = 1; for (let z = 0; z < 3; z++) data[p * 4 + z] = col[i][z]; });
      for (const p of q) near(p, u => { if (!known[u] && !seen[u]) { seen[u] = 1; next.push(u); } }); q = next;
    }
  }
  // 톱니를 고르고 1~2px만 흐리게 한다. m: 윤곽(0~1), 없으면 지금 투명도를 쓴다
  function refine(im, m, r = 1) {
    const { data, width: w, height: h } = im, n = w * h, out = new Uint8ClampedArray(data), a = new Float32Array(n), known = new Uint8Array(n);
    for (let p = 0; p < n; p++) a[p] = m ? clamp((m[p] - 0.3) / 0.4, 0, 1) : data[p * 4 + 3] / 255;
    const s = blur(a, w, h, r); for (let p = 0; p < n; p++) { known[p] = +(a[p] > 0.98 && s[p] > 0.97 && data[p * 4 + 3] > 250); out[p * 4 + 3] = 255 * smooth((s[p] - 0.38) / 0.44) * (m ? data[p * 4 + 3] / 255 : 1); }
    pad(out, known, w, h, 4 + r * 2); return { data: out, width: w, height: h };
  }
  // 소매 바깥선의 톱니를 고르고, 몸판과 만나는 곳의 좁은 틈을 옷 색으로 잇는다
  function knit(torso, sl, W, H, r) {
    const n = W * H, A = new Float32Array(n), U = new Float32Array(n), known = new Uint8Array(n); for (let p = 0; p < n; p++) { A[p] = sl[p * 4 + 3] / 255; U[p] = Math.max(A[p], torso[p * 4 + 3] / 255); known[p] = +(A[p] > 0.9); }
    const B = blur(U, W, H, r), near = blur(A, W, H, r + 1); pad(sl, known, W, H, r * 2 + 2);
    for (let p = 0; p < n; p++) if (near[p] > 0.01 && known[p]) { const t = smooth((B[p] - 0.3) / 0.4); if (t > U[p]) sl[p * 4 + 3] = 255 * Math.max(A[p], t); else if (A[p] > 0) sl[p * 4 + 3] = 255 * A[p] * t / U[p]; }
  }
  const runAt = (r, x) => r.find(q => q[0] <= x && q[1] >= x) || [...r].sort((a, b) => Math.min(Math.abs(a[0] - x), Math.abs(a[1] - x)) - Math.min(Math.abs(b[0] - x), Math.abs(b[1] - x)))[0];

  function topPoints(im) {
    const o = outline(im), { w, h, runs, top } = o, wide = y => runs[y].reduce((a, r) => a + r[1] - r[0], 0);
    const low = []; for (let y = Math.round(h * 0.6); y < h * 0.88; y++) if (runs[y].length) { const r = [...runs[y]].sort((a, b) => b[1] - b[0] - a[1] + a[0])[0]; low.push((r[0] + r[1]) / 2); }
    if (low.length < h * 0.15) return null;
    const cx = median(low), L = [], R = [];
    for (let y = 0; y < h; y++) { const r = runs[y].length ? runAt(runs[y], cx) : null; L.push(r ? r[0] : NaN); R.push(r ? r[1] : NaN); }
    const bw = median(low.map((_, i) => { const y = Math.round(h * 0.6) + i; return (R[y] || 0) - (L[y] || 0); }).filter(v => v > 0));
    let hem = h - 1; while (hem > h * 0.6 && !(R[hem] - L[hem] > bw * 0.55)) hem--;
    const g = Math.max(3, Math.round(h * 0.03));
    const side = s => { // s: -1 왼쪽, 1 오른쪽
      const E = s < 0 ? L : R, out = y => (E[y] - cx) * s;
      let ay = im.pits?.[s] || 0; // openTop이 직접 가른 쪽은 그 자리를 그대로 쓴다
      if (!ay) for (let y = Math.round(hem - h * 0.18); y > h * 0.1; y--) if (out(y - g) - out(y) > bw * 0.055) { ay = y; while (ay > y - g && out(ay - 1) - out(ay) < bw * 0.012) ay--; break; }
      let sleeve = !!ay;
      if (!ay) { let best = -1; for (let y = Math.round(h * 0.16); y < h * 0.5; y++) if (out(y) > best) { best = out(y); ay = y; } }
      const A = [E[ay], ay];
      let S;
      if (sleeve) { const x = clamp(Math.round(A[0] + s * bw * 0.015), 0, w - 1); S = [x, top[x]]; if (S[1] > ay - h * 0.04) sleeve = false; }
      if (!sleeve) { const y = Math.round(h * 0.03); const rs = runs[y].length ? runs[y] : [[cx - bw * 0.35, cx + bw * 0.35]]; S = [s < 0 ? rs[0][0] : rs.at(-1)[1], y]; }
      let N = [cx, h]; for (let x = Math.round(Math.min(S[0], cx)); x <= Math.max(S[0], cx); x++) if (top[x] < N[1]) N = [x, top[x]];
      const nd = Math.abs(N[0] - cx), lim = clamp(nd, bw * 0.16, Math.max(bw * 0.16, bw * 0.32)); if (nd < bw * 0.1 && Math.abs(S[0] - cx) > bw * 0.25) { const x = clamp(Math.round(cx + s * lim), 0, w - 1); N = [x, top[x]]; } // 목둘레 가운데가 솟아 있으면(마네킹 목 등) 옆에서 잡는다
      return { s, A, S, N, sleeve, E };
    };
    const l = side(-1), r = side(1);
    for (const q of [l, r]) if (q.sleeve) {
      // 이 줄에서 몸판과 소매가 나뉘는 x
      const es = []; let ep = q.A[0]; // 소매가 몸판에 닿은 줄은 바로 윗줄의 경계를 이어 쓴다
      for (let y = q.A[1]; y <= hem; y++) {
        const row = runs[y], c = row.length ? runAt(row, cx) : null, n = c && row[row.indexOf(c) + q.s]; let e = !c ? ep : n ? (q.s < 0 ? (n[1] + c[0]) / 2 : (n[0] + c[1]) / 2) : c[q.s < 0 ? 0 : 1] + q.s * bw * 0.02;
        if (!n && (e - ep) * q.s > bw * 0.035) e = ep; ep = e; es.push(e); if ((q.E[y] - e) * q.s > 0) q.E[y] = e;
      }
      q.edge = y => {
        if (y < q.A[1]) return q.A[0] + (q.S[0] - q.A[0]) * (q.A[1] - y) / Math.max(1, q.A[1] - q.S[1]);
        return es[clamp(Math.round(y) - q.A[1], 0, es.length - 1)] ?? q.A[0];
      };
      const M = mid(q.S, q.A), px = [];
      for (let y = 0; y < h; y += 2) { const e = q.edge(y); for (const r of runs[y]) for (let x = r[0]; x <= r[1]; x += 2) if ((x - e) * q.s > 0) px.push([x, y]); }
      if (px.length * 4 < w * h * 0.006) { q.sleeve = false; continue; }
      let G = [px.reduce((a, p) => a + p[0], 0) / px.length, px.reduce((a, p) => a + p[1], 0) / px.length]; const D = px.map(p => dist(p, M)).sort((m, n) => m - n), d9 = D[Math.floor(D.length * 0.93)], low = px.map(p => p[1]).sort((m, n) => m - n)[Math.floor(px.length * 0.97)] - M[1]; q.long = d9 > bw * 0.72 || low > bw * 0.52;
      if (q.long) { const e = px.filter(p => dist(p, M) >= d9); G = [e.reduce((a, p) => a + p[0], 0) / e.length, e.reduce((a, p) => a + p[1], 0) / e.length]; } // 긴소매는 가장 먼 소매 끝을 향한다. 팔꿈치가 굽어 있어도 된다
      const gl = dist(M, G) || 1, a = [(G[0] - M[0]) / gl, (G[1] - M[1]) / gl], t = px.map(p => (p[0] - M[0]) * a[0] + (p[1] - M[1]) * a[1]).sort((m, n) => m - n);
      q.len = Math.max(8, t[Math.floor(t.length * 0.985)]); q.M = M; q.C = [M[0] + a[0] * q.len, M[1] + a[1] * q.len];
      const n = 14, lo = Array(n).fill(1e9), hi = Array(n).fill(-1e9); for (const p of px) { const d = [p[0] - M[0], p[1] - M[1]], i = clamp(Math.floor((d[0] * a[0] + d[1] * a[1]) / q.len * n), 0, n - 1), v = -d[0] * a[1] + d[1] * a[0]; if (v < lo[i]) lo[i] = v; if (v > hi[i]) hi[i] = v; }
      const fill = v => { for (let i = 0; i < n; i++) if (Math.abs(v[i]) > 1e8) v[i] = v[i - 1] ?? v.find(z => Math.abs(z) < 1e8); return v.map((_, i) => (v[Math.max(0, i - 1)] + v[i] * 2 + v[Math.min(n - 1, i + 1)]) / 4); }, a0 = fill(lo), a1 = fill(hi), short = q.len < bw * 0.6, i0 = 4, i1 = short ? 8 : 11;
      const gm = [px.reduce((s, p) => s + p[0], 0) / px.length - M[0], px.reduce((s, p) => s + p[1], 0) / px.length - M[1]]; q.bent = q.long && Math.abs(-gm[0] * a[1] + gm[1] * a[0]) > q.len * 0.17; // 팔꿈치가 꺾인 소매는 줄마다 실제 폭을 쓴다
      if (q.bent) for (const v of [a0, a1]) for (let z = 0; z < 3; z++) { const c = [...v]; for (let i = 0; i < n; i++) v[i] = (c[Math.max(0, i - 1)] + c[i] * 2 + c[Math.min(n - 1, i + 1)]) / 4; } // 꺾인 곳에서 폭이 갑자기 줄지 않게
      for (const v of [a0, a1]) for (let i = 0; i < n; i++) v[i] = v[clamp(i, q.bent ? 0 : i0, i1)]; // 비스듬한 양 끝은 가운데 폭을 따른다
      const rd = (v, t) => { const z = clamp(t * n - 0.5, 0, n - 1), i = Math.floor(z); return lerp(v[i], v[Math.min(n - 1, i + 1)], z - i); };
      q.mid = t => (rd(a0, t) + rd(a1, t)) / 2; q.halfAt = t => Math.max(2, (rd(a1, t) - rd(a0, t)) / 2);
    }
    return { kind: 'top', w, h, cx, top, bw, hem, L, R, l, r };
  }

  // ---------- 앞이 열린 아우터 ----------
  const HOLE = 201; // 앞섶 사이를 메운 자리의 투명도 표시. 윤곽을 읽을 때만 옷으로 보고, 그릴 때는 비운다
  function closeFront(im) { // 열린 앞섶 사이를 메워 몸판을 한 덩어리로 읽게 한다. 닫힌 옷은 그대로 돌려준다
    const { width: w, height: h } = im, { runs } = outline(im), mids = []; for (let y = Math.round(h * 0.6); y < h * 0.88; y++) if (runs[y].length) mids.push((runs[y][0][0] + runs[y].at(-1)[1]) / 2);
    if (!mids.length) return im;
    const cx = median(mids), gapOf = (y, c, far) => { const r = runs[y]; let best = null; for (let i = 1; i < r.length; i++) { const g = [r[i - 1][1] + 1, r[i][0] - 1], d = c > g[1] ? c - g[1] : c < g[0] ? g[0] - c : 0; if (d < far && (!best || d < best.d)) best = { g, d }; } return best?.g; };
    let n = 0, all = 0; for (let y = Math.round(h * 0.55); y < h * 0.9; y++) if (runs[y].length) { all++; if (gapOf(y, cx, w * 0.08)) n++; }
    if (n < all * 0.6) return im;
    const data = new Uint8ClampedArray(im.data); for (let i = 3; i < data.length; i += 4) if (data[i] === HOLE) data[i]++;
    let c = cx, miss = 0; for (let y = h - 1; y >= 0; y--) {
      const g = gapOf(y, c, w * 0.08); if (!g) { if (y < h * 0.85 && ++miss > h * 0.02) break; continue; } miss = 0; c = (g[0] + g[1]) / 2;
      for (let x = g[0]; x <= g[1]; x++) data[(y * w + x) * 4 + 3] = HOLE;
    }
    return { data, width: w, height: h };
  }
  function lining(data, w, h, g, end, x0, x1) { // 옷깃 선(목 양옆에서 end 높이의 x0~x1까지) 안에서, 위에서부터 이어진 다른 색(안감, 속옷)만 비운다
    const ny = Math.min(g.l.N[1], g.r.N[1]), cols = [], step = Math.max(2, Math.round(g.bw / 40)); for (let y = Math.round(lerp(ny, g.hem, 0.35)); y < g.hem * 0.95; y += step * 2) for (const s of [-1, 1]) for (let d = 0.22; d < 0.43; d += 0.05) { const i = (y * w + clamp(Math.round(g.cx + s * d * g.bw), 0, w - 1)) * 4; if (data[i + 3] > 220) cols.push([data[i], data[i + 1], data[i + 2]]); }
    if (cols.length < 12) return false; const pick = cols.filter((_, i) => i % Math.ceil(cols.length / 80) === 0);
    const like = i => pick.some(c => { const k = clamp((data[i] * c[0] + data[i + 1] * c[1] + data[i + 2] * c[2]) / (c[0] ** 2 + c[1] ** 2 + c[2] ** 2 + 1), 0.5, 1.25); return Math.hypot(data[i] - c[0] * k, data[i + 1] - c[1] * k, data[i + 2] - c[2] * k) < 22; });
    const inside = (x, y) => { const t = clamp((y - ny) / (end - ny || 1), 0, 1); return y <= end && x >= lerp(g.l.N[0], x0, t) && x <= lerp(g.r.N[0], x1, t); }, seen = new Uint8Array(w * h), q = [];
    const put = (x, y) => { if (x < 0 || y < 0 || x >= w || y >= h) return; const p = y * w + x; if (seen[p] || !inside(x, y)) return; seen[p] = 1; if (data[p * 4 + 3] > 20 && like(p * 4)) return; q.push(p); };
    for (let y = Math.max(0, Math.round(ny) - 2); y < ny + g.bw * 0.15; y++) for (let x = Math.round(g.cx - g.bw * 0.14); x <= g.cx + g.bw * 0.14; x++) put(x, y);
    for (let i = 0; i < q.length; i++) { const x = q[i] % w, y = (q[i] / w) | 0; put(x - 1, y); put(x + 1, y); put(x, y - 1); put(x, y + 1); }
    let n = 0; for (const p of q) if (data[p * 4 + 3] > 60) n++; if (n < g.bw * g.bw * 0.003) return false; // 거의 없으면 그대로 둔다
    for (const p of q) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const u = p + dy * w + dx; if (u >= 0 && u < w * h && Math.abs(u % w - p % w) < 2) data[u * 4 + 3] = 0; } // 섞인 테두리 한 줄까지
    return true;
  }
  function openNeck(im, g) { // 잠근 아우터
    const { width: w, height: h } = im, data = new Uint8ClampedArray(im.data); return lining(data, w, h, g, Math.min(g.l.N[1], g.r.N[1]) + g.bw * 0.85, g.cx - g.bw * 0.06, g.cx + g.bw * 0.06) ? { data, width: w, height: h } : null;
  }
  function openFront(im, g) { // 메운 자리를 다시 비우고, 그 위로 보이는 안감은 옷깃 선을 따라 걷어 낸다
    const { width: w, height: h } = im, data = new Uint8ClampedArray(im.data), rows = []; let top = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = (y * w + x) * 4 + 3; if (data[o] !== HOLE) continue; if (top < 0) top = y; const r = rows[y] ||= [x, x]; r[1] = x; data[o] = 0; }
    if (top < 0) return null;
    const ny = Math.min(g.l.N[1], g.r.N[1]), [a, b] = rows[top], low = rows[Math.min(h - 1, top + Math.round(h * 0.06))] || rows[top];
    if (top > ny && top < ny + (g.hem - ny) * 0.42) {
      for (let y = Math.max(0, Math.round(ny) - 2); y < top; y++) { const t = clamp((y - ny) / (top - ny), 0, 1), x1 = lerp(g.r.N[0], b, t); for (let x = Math.max(0, Math.round(lerp(g.l.N[0], a, t))); x <= x1 && x < w; x++) data[(y * w + x) * 4 + 3] = 0; }
      lining(data, w, h, g, top + h * 0.06, low[0] - g.bw * 0.05, low[1] + g.bw * 0.05);
    } else lining(data, w, h, g, Math.min(top, ny + g.bw * 0.85), g.cx - g.bw * 0.06, g.cx + g.bw * 0.06);
    return { data, width: w, height: h };
  }

  function pantsPoints(im) {
    const o = outline(im), { w, h, runs } = o;
    let y0 = 0; while (y0 < h * 0.2 && !(runs[y0].reduce((a, r) => a + r[1] - r[0], 0) > w * 0.25)) y0++;
    const two = y => { const r = runs[y].filter(q => q[1] - q[0] > w * 0.07); return r.length >= 2 ? [r[0], r.at(-1)] : null; };
    let cy = 0, miss = 0;
    for (let y = Math.round(h * 0.9); y > h * 0.15; y--) { if (two(y)) { cy = y; miss = 0; } else if (cy && ++miss > h * 0.03) break; }
    const split = !!cy && cy < h * 0.75; if (!split) cy = Math.round(h * 0.36);
    const all = y => { const r = runs[clamp(Math.round(y), 0, h - 1)]; return r.length ? [r[0][0], r.at(-1)[1]] : null; };
    const c = all(cy) || [0, w - 1], gap = split ? (two(cy)[0][1] + two(cy)[1][0]) / 2 : (c[0] + c[1]) / 2;
    const legRun = (s, y) => { y = clamp(Math.round(y), 0, h - 1); const t = two(y), a = all(y) || c; return t ? (s < 0 ? t[0] : t[1]) : s < 0 ? [a[0], gapAt(y)] : [gapAt(y), a[1]]; };
    const gaps = []; for (let y = 0; y < h; y++) { const t = two(y); gaps.push(y >= cy && t ? (t[0][1] + t[1][0]) / 2 : gaps.at(-1) ?? gap); }
    const gapAt = y => gaps[clamp(Math.round(y), 0, h - 1)];
    const legs = [-1, 1].map(s => {
      const m = y => { const r = legRun(s, y); return [(r[0] + r[1]) / 2, y]; }, M = m(cy), B = m(h * 0.965);
      const L = dist(M, B), a = [(B[0] - M[0]) / L, (B[1] - M[1]) / L];
      return { s, M, B, len: L, mid: t => { let v = 0; for (const d of [-0.04, 0, 0.04]) { const p = m(lerp(cy, h * 0.965, clamp(t + d, 0, 1))); v += (-(p[0] - M[0]) * a[1] + (p[1] - M[1]) * a[0]) / 3; } return v; }, half: y => { const r = legRun(s, y); return (r[1] - r[0]) / 2; } };
    });
    return { kind: 'bottom', w, h, y0, cy, gap, gapAt, split, all, legs };
  }

  // 위에서 찍은 신발. 두 짝을 나누고 짝마다 앞뒤 방향과 폭을 잰다. 옆에서 찍은 사진은 null
  function shoesPoints(im) {
    const { data, width: w, height: h } = im, on = p => data[p * 4 + 3] > 60, id = new Int32Array(w * h), sets = [];
    for (let p = 0; p < w * h; p++) if (!id[p] && on(p)) { const q = [p], n = sets.length + 1; id[p] = n; for (let i = 0; i < q.length; i++) { const t = q[i], x = t % w; for (const u of [x ? t - 1 : -1, x < w - 1 ? t + 1 : -1, t - w, t + w]) if (u >= 0 && u < w * h && !id[u] && on(u)) { id[u] = n; q.push(u); } } sets.push(q); }
    if (!sets.length) return null; sets.sort((a, b) => b.length - a.length); let two = sets[1]?.length > sets[0].length * 0.4 ? sets.slice(0, 2) : null;
    if (!two) {
      const one = sets[0], cols = new Uint32Array(w); let x0 = w, x1 = 0, y0 = h, y1 = 0; for (const p of one) { const x = p % w, y = (p / w) | 0; cols[x]++; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      const W = x1 - x0 + 1, H = y1 - y0 + 1; if (W > H * 1.35) return null;
      if (W > H * 0.62) { let cut = 0, low = 1e9; for (let x = Math.round(x0 + W * 0.35); x <= x0 + W * 0.65; x++) if (cols[x] + Math.abs(x - x0 - W / 2) * 0.3 < low) { low = cols[x] + Math.abs(x - x0 - W / 2) * 0.3; cut = x; } two = [one.filter(p => p % w < cut), one.filter(p => p % w >= cut)]; } // 두 짝이 붙어 찍혔다
      else two = [one];
    }
    const N = 20, list = two.map(q => {
      let cx = 0, cy = 0, xx = 0, yy = 0, xy = 0; for (const p of q) { cx += p % w; cy += (p / w) | 0; } cx /= q.length; cy /= q.length; for (const p of q) { const x = p % w - cx, y = ((p / w) | 0) - cy; xx += x * x; yy += y * y; xy += x * y; }
      const t = Math.atan2(2 * xy, xx - yy) / 2, a = Math.sin(t) < 0 ? [-Math.cos(t), -Math.sin(t)] : [Math.cos(t), Math.sin(t)]; if (a[1] < 0.7) return null; // 옆으로 누운 신발
      let t0 = 1e9, t1 = -1e9; for (const p of q) { const d = (p % w - cx) * a[0] + (((p / w) | 0) - cy) * a[1]; t0 = Math.min(t0, d); t1 = Math.max(t1, d); }
      const lo = Array(N).fill(1e9), hi = Array(N).fill(-1e9), own = new Uint8Array(w * h); for (const p of q) { own[p] = 1; const x = p % w - cx, y = ((p / w) | 0) - cy, i = clamp(Math.floor((x * a[0] + y * a[1] - t0) / (t1 - t0 + 1) * N), 0, N - 1), s = -x * a[1] + y * a[0]; lo[i] = Math.min(lo[i], s); hi[i] = Math.max(hi[i], s); }
      const wide = lo.map((v, i) => Math.max(1, hi[i] - v)), m = median(wide.slice(4, 16).map((_, i) => (lo[i + 4] + hi[i + 4]) / 2)); if ((t1 - t0) < Math.max(...wide) * 1.2) return null;
      return { a, own, wide, len: t1 - t0, x: cx, y: cy, top: [cx + a[0] * t0 - a[1] * m, cy + a[1] * t0 + a[0] * m] };
    });
    if (list.some(q => !q)) return null; list.sort((p, q) => p.x - q.x); if (list[1] && Math.abs(list[1].y - list[0].y) > list[1].x - list[0].x) return null;
    // 앞볼이 뒤꿈치보다 넓다. 신발 코가 사진 위쪽을 향하면 up
    const at = z => list.reduce((v, q) => v + (q.wide[z] + q.wide[z + 1] + q.wide[z + 2]) / q.len, 0); return { kind: 'shoes', list, up: at(4) >= at(13) };
  }

  // ---------- 몸 ----------
  // pts: 화면 좌표의 관절 33개 [x, y, 보임], mask: 화면 크기의 몸 윤곽(0~255)
  function body(pts, mask, W, H, profile = {}) {
    const lr = (a, b) => pts[a][0] < pts[b][0] ? [pts[a], pts[b]] : [pts[b], pts[a]];
    const flip = pts[11][0] < pts[12][0], id = flip ? { l: [11, 13, 15, 19, 23, 25, 27], r: [12, 14, 16, 20, 24, 26, 28] } : { l: [12, 14, 16, 20, 24, 26, 28], r: [11, 13, 15, 19, 23, 25, 27] };
    const [sl, sr] = lr(11, 12), [hl, hr] = lr(23, 24), sm = mid(sl, sr), hm = mid(hl, hr), sw = dist(sl, sr), hw = dist(hl, hr), torso = dist(sm, hm);
    if (sw < W * 0.04 || torso < sw * 0.6 || sm[1] > hm[1]) return null; // 옆모습이나 앉은 사진
    const on = (x, y) => { x = Math.round(x); y = Math.round(y); return x >= 0 && y >= 0 && x < W && y < H && mask[y * W + x] > 127; };
    const limb = s => { const [, e, w, f, , k, a] = id[s].map(i => pts[i]); return { elbow: e, wrist: w, finger: f, knee: k, ankle: a, toe: pts[s === 'l' === flip ? 31 : 32] }; };
    const center = y => lerp(sm[0], hm[0], clamp((y - sm[1]) / (hm[1] - sm[1]), -0.3, 1.25));
    const guess = y => { const t = clamp((y - sm[1]) / (hm[1] - sm[1]), 0, 1.15); return t < 0.55 ? lerp(sw * 0.5, sw * 0.42, t / 0.55) : lerp(sw * 0.42, Math.max(hw * 0.86, sw * 0.44), (t - 0.55) / 0.6); };
    const la = limb('l'), ra = limb('r');
    const half = (y, s) => { // 몸통 한쪽 폭. 팔이 붙어 있으면 관절로 어림한 폭을 쓴다
      const c = center(y), g = guess(y), a = s < 0 ? la : ra, j = s < 0 ? sl : sr, pts = [j, a.elbow, a.wrist, a.finger]; let cap = g * 1.7;
      for (let i = 0; i < 3; i++) { const [p, q] = [pts[i], pts[i + 1]]; if (y >= Math.min(p[1], q[1]) && y <= Math.max(p[1], q[1]) + sw * 0.1) cap = Math.min(cap, (lerp(p[0], q[0], clamp((y - p[1]) / (q[1] - p[1] || 1), 0, 1)) - c) * s - sw * 0.13); }
      let d = 0; while (d < cap && on(c + s * d, y)) d++;
      return d < g * 0.75 || (d >= cap - 1 || d > g * 1.6) ? g : d; // 팔에 닿을 때까지 이어지면 어림값
    };
    const legHalf = (p, dir) => { // 다리 한쪽 폭
      const n = [-dir[1], dir[0]], cap = hw * 0.6; let a = 0, b = 0;
      while (a < cap && on(p[0] + n[0] * a, p[1] + n[1] * a)) a++; while (b < cap && on(p[0] - n[0] * b, p[1] - n[1] * b)) b++;
      return (a + b < cap * 1.5 ? (a + b) / 2 : Math.min(a, b)) || hw * 0.25;
    };
    const feet = [la.ankle, ra.ankle].every(a => a[2] > 0.5 && a[1] < H * 0.995);
    let head = 0; for (let y = 0; y < sm[1] && !head; y++) for (let x = Math.round(sm[0] - sw * 0.3); x < sm[0] + sw * 0.3; x++) if (on(x, y)) { head = y; break; }
    // 1cm가 화면에서 몇 px인지
    const cm = feet && head > 2 && profile.height ? ((la.ankle[1] + ra.ankle[1]) / 2 - head) / (profile.height * 0.955) : profile.shoulder ? sw * 1.27 / profile.shoulder : 0;
    const shoulder = s => { // 관절에서 바깥 위쪽으로 나가 몸이 끝나는 점
      const j = s < 0 ? sl : sr, u = [s * 0.72, -0.69]; let d = 0; while (d < sw * 0.3 && on(j[0] + u[0] * d, j[1] + u[1] * d)) d++;
      d = clamp(d, sw * 0.08, sw * 0.2); return [j[0] + u[0] * d, j[1] + u[1] * d];
    };
    let crotch = hm[1] + torso * 0.2;
    for (let y = Math.round(mid(la.knee, ra.knee)[1]); y > hm[1]; y--) { const c = (la.knee[0] + ra.knee[0]) / 2; if (on(lerp(hm[0], c, clamp((y - hm[1]) / (la.knee[1] - hm[1] || 1), 0, 1)), y)) { const v = y - hm[1]; if (v < torso * 0.45 && v > torso * 0.08) crotch = y; break; } }
    return { W, H, sl, sr, sm, hl, hr, hm, sw, hw, torso, cm, on, center, half, legHalf, shoulder, crotch, feet, l: la, r: ra, nose: pts[0], mouth: mid(pts[9], pts[10]), profile };
  }

  // ---------- 휘기 ----------
  function tps(src, dst) { // 얇은 판 휘기: 점끼리 정확히 맞고 사이는 부드럽게 이어진다
    const n = src.length, m = n + 3, u = r2 => r2 < 1e-9 ? 0 : r2 * Math.log(r2), A = Array.from({ length: m }, () => new Float64Array(m + 2)), sc = 1 / Math.max(1, ...src.flat());
    const p = src.map(q => [q[0] * sc, q[1] * sc]);
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) A[i][j] = i === j ? 1e-4 : u((p[i][0] - p[j][0]) ** 2 + (p[i][1] - p[j][1]) ** 2);
      A[i][n] = A[n][i] = 1; A[i][n + 1] = A[n + 1][i] = p[i][0]; A[i][n + 2] = A[n + 2][i] = p[i][1]; A[i][m] = dst[i][0]; A[i][m + 1] = dst[i][1];
    }
    for (let i = 0; i < m; i++) {
      let b = i; for (let r = i + 1; r < m; r++) if (Math.abs(A[r][i]) > Math.abs(A[b][i])) b = r; [A[i], A[b]] = [A[b], A[i]];
      if (Math.abs(A[i][i]) < 1e-12) return null;
      for (let r = 0; r < m; r++) if (r !== i) { const f = A[r][i] / A[i][i]; if (f) for (let c = i; c < m + 2; c++) A[r][c] -= f * A[i][c]; }
    }
    const k = A.map((r, i) => [r[m] / r[i], r[m + 1] / r[i]]);
    return (x, y) => { x *= sc; y *= sc; let X = k[n][0] + k[n + 1][0] * x + k[n + 2][0] * y, Y = k[n][1] + k[n + 1][1] * x + k[n + 2][1] * y; for (let i = 0; i < n; i++) { const v = u((x - p[i][0]) ** 2 + (y - p[i][1]) ** 2); X += k[i][0] * v; Y += k[i][1] * v; } return [X, Y]; };
  }
  function limbMap(M, C, path, len, width, shift) { // 소매와 바짓단: 곧은 옷을 꺾인 팔다리 길을 따라 놓는다
    const gl = dist(M, C) || 1, a = [(C[0] - M[0]) / gl, (C[1] - M[1]) / gl], n = [-a[1], a[0]], d1 = dist(path[0], path[1]) || 1, d2 = dist(path[1], path[2]) || 1;
    const e1 = [(path[1][0] - path[0][0]) / d1, (path[1][1] - path[0][1]) / d1], e2 = [(path[2][0] - path[1][0]) / d2, (path[2][1] - path[1][1]) / d2], soft = Math.min(d1, d2) * 0.3;
    const at = q => q < d1 ? [path[0][0] + e1[0] * q, path[0][1] + e1[1] * q] : [path[1][0] + e2[0] * (q - d1), path[1][1] + e2[1] * (q - d1)];
    return (x, y) => {
      const v = [x - M[0], y - M[1]], t = (v[0] * a[0] + v[1] * a[1]) / gl, s = v[0] * n[0] + v[1] * n[1], q = t * len, b = smooth((q - d1 + soft) / (2 * soft)), p = at(q);
      let e = [lerp(e1[0], e2[0], b), lerp(e1[1], e2[1], b)]; const l = Math.hypot(...e) || 1; e = [e[0] / l, e[1] / l];
      const t1 = clamp(t, 0, 1), k = width(t1, p, e, y), o = shift ? s - shift(t1) : s; return [p[0] - e[1] * o * k, p[1] + e[0] * o * k];
    };
  }
  function paint(dst, W, H, im, map, keep, box) { // 격자로 나눈 삼각형마다 색을 옮긴다
    const { data: T, width: w, height: h } = im, nx = clamp(Math.round((box[2] - box[0]) / 12), 4, 60), ny = clamp(Math.round((box[3] - box[1]) / 12), 4, 80), V = [];
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const x = lerp(box[0], box[2], i / nx), y = lerp(box[1], box[3], j / ny); V.push([x, y, ...map(x, y)]); }
    const px = (x, y, k) => T[(y * w + x) * 4 + k];
    const tri = (a, b, c) => {
      const D = (b[3] - c[3]) * (a[2] - c[2]) + (c[2] - b[2]) * (a[3] - c[3]); if (Math.abs(D) < 1e-6) return;
      const x0 = Math.max(0, Math.ceil(Math.min(a[2], b[2], c[2]))), x1 = Math.min(W - 1, Math.floor(Math.max(a[2], b[2], c[2]))), y0 = Math.max(0, Math.ceil(Math.min(a[3], b[3], c[3]))), y1 = Math.min(H - 1, Math.floor(Math.max(a[3], b[3], c[3])));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const p = ((b[3] - c[3]) * (x - c[2]) + (c[2] - b[2]) * (y - c[3])) / D, q = ((c[3] - a[3]) * (x - c[2]) + (a[2] - c[2]) * (y - c[3])) / D, r = 1 - p - q;
        if (p < -1e-6 || q < -1e-6 || r < -1e-6) continue;
        const u = p * a[0] + q * b[0] + r * c[0], v = p * a[1] + q * b[1] + r * c[1], f = keep(u, v); if (f <= 0 || u < 0 || v < 0 || u > w - 1 || v > h - 1) continue;
        const ix = Math.min(w - 2, u | 0), iy = Math.min(h - 2, v | 0), fx = u - ix, fy = v - iy, k = [(1 - fx) * (1 - fy), fx * (1 - fy), (1 - fx) * fy, fx * fy], o = [0, 0, 0, 0];
        for (let m = 0; m < 4; m++) { const X = ix + (m & 1), Y = iy + (m >> 1), al = px(X, Y, 3) / 255 * k[m]; o[3] += al; for (let z = 0; z < 3; z++) o[z] += px(X, Y, z) * al; }
        const al = o[3] * f; if (al < 0.01) continue;
        const i = (y * W + x) * 4, old = dst[i + 3] / 255; const out = al + old * (1 - al);
        for (let z = 0; z < 3; z++) dst[i + z] = (o[z] / o[3] * al + dst[i + z] * old * (1 - al)) / out;
        dst[i + 3] = out * 255;
      }
    };
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = V[j * (nx + 1) + i], b = V[j * (nx + 1) + i + 1], c = V[(j + 1) * (nx + 1) + i], d = V[(j + 1) * (nx + 1) + i + 1]; tri(a, b, c); tri(b, d, c); }
  }

  // 전체 이동(All)과 배율(Z: 너비·길이 %, V: 소매·바지통 %)
  const whole = m => { const z = m.Z || [0, 0], c = v => clamp(1 + (v || 0) / 100, 0.6, 1.6); return { zx: c(z[0]), zy: c(z[1]), zw: c(m.V?.[0]), all: m.All || [0, 0] }; };
  // 몸에 맞춘 폭에 더하거나 뺄 px. 둘레 차이의 절반이 앞에서 보이는 차이이고, 천이 둥글게 감겨 그 일부만 폭으로 보인다
  // give: 늘어나는 천이라 작아도 몸을 덮는 둘레(cm)
  const gapPx = (b, flat, girth, give, body, lo, hi) => { let d = flat * 2 - girth; if (d < 0) d = Math.min(0, d + (give || 0)); return clamp(d / 2 * b.cm * 0.75, body * lo, body * hi); };
  // m: 이 옷의 실측(cm, 단면), move: 손으로 옮긴 점 {이름: [dx, dy]}
  function warpTop(im, g, b, m = {}, move = {}, under = null, give = {}) { // under: 아우터 안에 입은 상의의 한쪽 폭 (높이, 쪽) => px
    const { W, H, cm, profile: p } = b, { zx, zy, zw, all } = whole(move), out = new Uint8ClampedArray(W * H * 4), add = (q, n) => move[n] ? [q[0] + move[n][0], q[1] + move[n][1]] : q;
    const Sb = [b.shoulder(-1), b.shoulder(1)], sy = (Sb[0][1] + Sb[1][1]) / 2, gw = g.r.A[0] - g.l.A[0], ay = (g.l.A[1] + g.r.A[1]) / 2, ny = (g.l.N[1] + g.r.N[1]) / 2;
    const chestY = lerp(b.sm[1], b.hm[1], 0.3), coat = g.kind === 'outer', front = b.half(chestY, -1) + b.half(chestY, 1);
    const sized = !!(cm && m.chest && p.chest), ease = sized ? gapPx(b, m.chest, p.chest, give.chest, front, -0.25, 0.9) : front * (coat ? 0.2 : 0.08), tight = Math.min(1, 1 + ease / (front * 1.03)), cover = tight < 1 ? null : under; // tight: 몸보다 작은 옷은 그만큼 좁게 두어 덜 덮인 몸이 보이게 한다
    const chest = Math.max(front * 1.03 + ease, cover ? (cover(chestY, -1) + cover(chestY, 1)) * 1.05 : 0) * zx, k = chest / gw;
    const k1 = k / zx, tall = (b.crotch + b.torso * 0.03 - b.sm[1] + b.sw * 0.2) / (g.hem - ny), ky = zy * (cm && m.length ? clamp(m.length * cm / (g.hem - ny), tall * 0.45, tall * 2.2) : coat ? clamp(k1, tall * 0.7, tall * 2) : clamp(k1, tall * 0.9, tall)); // 아우터는 짧은 재킷부터 긴 코트까지 사진의 비율을 따른다
    const drop = cm && m.shoulder && p.shoulder ? clamp((m.shoulder - p.shoulder) / 2 * cm, -b.sw * 0.14, b.sw * 0.3) : 0;
    const src = [], dst = [], pin = (s, d) => { src.push(s); dst.push([d[0] + all[0], d[1] + all[1]]); }, handles = {}, Ay = sy + (ay - (g.l.S[1] + g.r.S[1]) / 2) * ky, sides = [g.l, g.r];
    const S = sides.map((q, i) => { // 어깨 끝
      let d = Sb[i]; const a = i ? b.r : b.l;
      if (!q.sleeve) { const n = b.center(d[1]) + q.s * Math.min(Math.abs(q.S[0] - g.cx) * k, Math.abs(d[0] - b.center(d[1]))); d = [n, d[1] - Math.abs(d[0] - n) * 0.32]; }
      else d = [d[0] + q.s * (2 + drop * (drop < 0 ? 1 : 0.2) + (coat ? b.sw * 0.035 : 0)), d[1] - (coat ? 4 : 2)]; // 처진 어깨는 소매 길이에 더한다
      return add(d, i ? 'Sr' : 'Sl');
    });
    const line = x => { let y = Math.round(b.sm[1]), e = b.sm[1] - (b.sm[1] - b.mouth[1]) * 0.55; while (y > e && b.on(x, y)) y--; return y - 2; }, neckY = lerp(b.sm[1], b.mouth[1], 0.4);
    const nk = move.N || [0, 0]; handles.N = [b.center(neckY) + nk[0] + all[0], neckY + b.sw * 0.12 + nk[1] + all[1]];
    sides.forEach((q, i) => {
      pin(q.S, S[i]); handles[i ? 'Sr' : 'Sl'] = [S[i][0] + all[0], S[i][1] + all[1]];
      const base = Math.abs(q.N[0] - q.S[0]) > g.bw * 0.05; if (base) {
        const nx = b.center(neckY) + q.s * clamp(Math.abs(q.N[0] - g.cx) * k, b.sw * 0.2, b.sw * 0.36), nY = Math.min(neckY + b.sw * 0.04, line(nx)); pin(q.N, [nx + nk[0], nY + nk[1]]);
        const h = q.N[0] + (q.S[0] - q.N[0]) * 0.55, H2 = nx + (S[i][0] - nx) * 0.55; pin([h, g.top[Math.round(h)]], [H2, Math.min(lerp(nY, S[i][1], 0.55), line(H2))]);
      }
      const e_ = i ? 'r' : 'l', h = move['H' + e_] || [0, 0], c = move['A' + e_] || [0, 0], v = move['W' + e_] || [0, 0];
      for (const t of [0, 0.25, 0.5, 0.75, 1]) { // 겨드랑이, 허리, 밑단 점이 사이를 나눠 끈다
        const f = [Math.max(0, 1 - 2 * t), 1 - Math.abs(2 * t - 1)], o = [0, 1].map(z => h[z] * t + c[z] * f[0] + v[z] * f[1]);
        const y = lerp(q.A[1], g.hem, t), Y = Ay + (y - q.A[1]) * ky, e = t ? q.E[Math.round(Math.min(y, g.hem - g.h * 0.03))] : q.A[0], own = Math.abs((Number.isFinite(e) ? e : q.A[0]) - g.cx) * k, half = Math.max(own, Y < b.crotch ? b.half(Y, q.s) * (coat && !sized ? 1.1 : 1.05) * Math.min(1.3, zx) * tight : 0, cover ? cover(Y, q.s) * 1.05 : 0);
        const d = [b.center(Y) + q.s * half + o[0], Y + o[1]]; pin([g.cx + q.s * own / k, y], d); const n = { 0: 'A', 0.5: 'W', 1: 'H' }[t]; if (n) handles[n + e_] = [d[0] + all[0], d[1] + all[1]];
      }
    });
    const hs = [move.Hl, move.Hr].map(v => v || [0, 0]);
    for (const t of [0, 0.5, 1]) { const y = lerp(ay, g.hem, t), Y = Ay + (y - ay) * ky; pin([g.cx, y], [b.center(Y) + (hs[0][0] + hs[1][0]) / 2 * t, Y + (hs[0][1] + hs[1][1]) / 2 * t]); }
    const T = tps(src, dst); if (!T) return null;
    const band = g.bw * 0.05;
    paint(out, W, H, im, T, (x, y) => { let f = 1; for (const q of sides) if (q.sleeve) f = Math.min(f, clamp(0.5 - (x - q.edge(y)) * q.s, 0, 1)); return f; }, [0, 0, g.w - 1, g.h - 1]);
    const parts = [];
    sides.forEach((q, i) => {
      if (!q.sleeve) return;
      const a = i ? b.r : b.l, P0 = T(...q.M), B0 = [P0[0] - all[0], P0[1] - all[1]], arm = dist(B0, a.elbow) + dist(a.elbow, a.wrist), c = move[i ? 'Cr' : 'Cl'] || [0, 0], eb = move[i ? 'Er' : 'El'] || [0, 0];
      const wrist = p.arm && m.sleeve ? arm * (m.sleeve + (m.shoulder && p.shoulder ? (m.shoulder - p.shoulder) / 2 : 0)) / p.arm : 0; // 내 팔길이를 알면 사진 속 손목을 기준으로 길고 짧음을 정한다
      const len = zy * clamp(cm && m.sleeve ? clamp(wrist || m.sleeve * cm + Math.max(0, drop) - dist(S[i], B0) * 0.3, arm * 0.12, q.long ? arm * 1.22 : arm) : q.long ? Math.max(q.len * ky / zy, arm) : q.len * ky / zy, b.sw * 0.12, arm * (cm && m.sleeve ? 1.22 : 1.06)), f = len / arm;
      const ch = f < 0.6 ? 1 : 0.5, path = [P0, [a.elbow[0] + c[0] * ch + eb[0] + all[0], a.elbow[1] + c[1] * ch + eb[1] + all[1]], [a.wrist[0] + c[0] + all[0], a.wrist[1] + c[1] + all[1]]]; if (f >= 0.6) handles[i ? 'Er' : 'El'] = path[1];
      const ud = dist(P0, path[1]) || 1, out0 = Math.max(b.sw * 0.12, Math.abs((S[i][0] - B0[0]) * (path[1][1] - P0[1]) - (S[i][1] - B0[1]) * (path[1][0] - P0[0])) / ud + 1); // 어깨 끝보다 부풀지 않게
      const A = limbMap(q.M, q.C, path, len, t => { const g = q.halfAt(t), arm = lerp(b.sw * 0.17, b.sw * 0.1, clamp(t * f, 0, 1)), H = clamp(g * k1, arm * (coat ? 1.35 : q.bent ? 1.25 : 1.1), arm * (coat ? 1.7 : 1.38)) * zw; if (q.bent) return H / g; return lerp(Math.min(H, out0), H, smooth(t / (0.55 * Math.min(1, b.sw * 0.5 / len)))) / g; }, q.mid);
      const map = (x, y) => { const t = T(x, y), w = Math.max(smooth((x - q.edge(y)) * q.s / (band * 3)), smooth((y - q.A[1]) / band)), u = A(x, y); return [lerp(t[0], u[0], w), lerp(t[1], u[1], w)]; };
      const sl = new Uint8ClampedArray(W * H * 4), x0 = q.s < 0 ? 0 : Math.min(q.S[0], q.A[0]) - band * 2, x1 = q.s < 0 ? Math.max(q.S[0], q.A[0]) + band * 2 : g.w - 1;
      paint(sl, W, H, im, map, (x, y) => clamp((x - q.edge(y)) * q.s + 0.5 + band * smooth((q.A[1] - y) / band + 0.5), 0, 1), [x0, 0, x1, g.h - 1]);
      { // 소매가 덮어야 할 위팔에 빈틈이 남으면 같은 줄의 가장 가까운 옷 색으로 메운다
        const J = [(i ? b.sr : b.sl)[0] + all[0], (i ? b.sr : b.sl)[1] + all[1]], K = path[1], d = dist(J, K) || 1, end = Math.min(1, len * 0.85 / d), rad = b.sw * 0.2, y1 = Math.min(H - 1, Math.round(Math.max(J[1], K[1]))), seen = new Uint8Array(W * H); for (let o = 3; o < sl.length; o += 4) seen[o >> 2] = +(out[o] > 200 || sl[o] > 200); const has = o => seen[o >> 2];
        for (let y = Math.max(0, Math.round(S[i][1] + all[1] - 2)); y <= y1; y++) for (let e = -rad; e <= rad; e++) {
          const t = (y - J[1]) / (K[1] - J[1] || 1), x = Math.round(lerp(J[0], K[0], clamp(t, 0, 1)) + e), o = (y * W + x) * 4; if (t > end || x < 0 || x >= W || has(o) || ![0, -2, 2].some(d => b.on(x - all[0] + d, y - all[1]))) continue;
          let at = -1; for (let r = 1; r < rad * 1.6 && at < 0; r++) for (const u of [x - q.s * r, x + q.s * r]) if (u >= 0 && u < W && has((y * W + u) * 4)) { at = (y * W + u) * 4; break; }
          if (at >= 0) { // 테두리 한 점이 아니라 조금 안쪽 옷감의 평균색을 써서 가로줄이 생기지 않게 한다
            const ax = (at >> 2) % W, dir = Math.sign(ax - x) || q.s, c = [0, 0, 0]; let n = 0; for (let v = -8; v <= 8; v += 2) for (const u of [3, 5, 8]) { const j = ((y + v) * W + ax + dir * u) * 4; if (y + v >= 0 && y + v < H && ax + dir * u >= 0 && ax + dir * u < W && has(j)) { const T = seen[j >> 2] && sl[j + 3] > 200 && sl[j + 3] !== 254 ? sl : out; if (T[j + 3] > 200) { n++; for (let z = 0; z < 3; z++) c[z] += T[j + z]; } } }
            const T = sl[at + 3] > 200 ? sl : out; for (let z = 0; z < 3; z++) sl[o + z] = n ? c[z] / n : T[at + z]; sl[o + 3] = 254; }
        }
      }
      knit(out, sl, W, H, Math.max(2, Math.round(b.sw * (q.bent ? 0.035 : 0.018))));
      parts.push(sl); handles[i ? 'Cr' : 'Cl'] = A(...q.C);
    });
    const arms = parts[0] || null; if (parts[1]) over(arms, parts[1]);
    return { data: out, arms, handles, neck: { y: neckY + nk[1] + all[1], x: nk[0] + all[0], half: Math.min(b.sw * 0.36, Math.abs(g.r.N[0] - g.l.N[0]) / 2 * k) } };
  }
  function over(a, b) { for (let i = 3; i < a.length; i += 4) if (b[i]) { const f = b[i] / 255, o = a[i] / 255, n = f + o * (1 - f); for (let z = 1; z < 4; z++) a[i - z] = (b[i - z] * f + a[i - z] * o * (1 - f)) / n; a[i] = n * 255; } }

  function warpPants(im, g, b, m = {}, move = {}, under = null, give = {}) {
    const { W, H, cm, profile: p } = b, { zx, zy, zw, all } = whole(move), out = new Uint8ClampedArray(W * H * 4), c = g.all(g.cy) || [0, g.w - 1], gw = c[1] - c[0], cx = g.gap;
    const hipY = lerp(b.hm[1], b.crotch, 0.4), hip = b.half(hipY, -1) + b.half(hipY, 1), ease = cm && m.hip && p.hip ? gapPx(b, m.hip, p.hip, give.hip, hip, -0.25, 0.7) : hip * 0.05, tight = Math.min(1, 1 + ease / (hip * 1.04)), k1 = (hip * 1.04 + ease) / gw, k = k1 * zx;
    const rise = cm && m.rise ? m.rise * cm : clamp((g.cy - g.y0) * k1, b.torso * 0.3, b.torso * 0.75), gv = move.G || [0, 0], crotch = gv[1] + b.crotch + (cm && m.rise && p.rise ? clamp((m.rise - p.rise) * cm * 0.5, 0, b.torso * 0.15) : b.torso * 0.02), waistY = crotch - gv[1] - rise;
    const src = [], dst = [], pin = (s, d) => { src.push(s); dst.push([d[0] + all[0], d[1] + all[1]]); }, handles = {}, w0 = g.all(g.y0 + 2) || c, waist = b.half(waistY, -1) + b.half(waistY, 1), wide = cm && m.waist && p.waist ? waist * 1.03 + gapPx(b, m.waist, p.waist, give.waist, waist, -0.25, 0.6) : 0; // wide: 허리 실측이 있을 때의 허리 폭
    for (const s of [-1, 1]) {
      const e_ = s < 0 ? 'l' : 'r', n = 'W' + e_, v = move[n] || [0, 0], u = move['U' + e_] || [0, 0];
      for (const t of [0, 0.5, 1]) {
        const y = lerp(g.y0, g.cy, t), Y = lerp(waistY, crotch, t), e = (t ? g.all(y) || c : w0)[s < 0 ? 0 : 1], fit0 = b.half(Y, s) * 1.03 * Math.min(1.3, zx), half = !t && wide ? wide * zx * b.half(Y, s) / waist : Math.max(Math.abs(e - cx) * k * (t ? 1 : 0.97), fit0 * tight), uf = [0, 1, 0.5][t * 2], d = [b.center(Y) + s * half + v[0] * (1 - t) + u[0] * uf, Y + v[1] * (1 - t) + u[1] * uf];
        pin([e, y], d); if (t < 1) handles[(t ? 'U' : 'W') + e_] = [d[0] + all[0], d[1] + all[1]];
      }
    }
    const v = [move.Wl, move.Wr].map(q => q || [0, 0]); pin([cx, g.y0], [b.center(waistY) + (v[0][0] + v[1][0]) / 2, waistY + (v[0][1] + v[1][1]) / 2 + b.torso * 0.015]); pin([cx, g.cy], [b.center(crotch) + gv[0], crotch]); handles.G = [b.center(crotch) + gv[0] + all[0], crotch + all[1]];
    const T = tps(src, dst); if (!T) return null;
    const band = g.h * 0.05, legs = g.legs.map((q, i) => {
      const a = i ? b.r : b.l, h = move[i ? 'Br' : 'Bl'] || [0, 0], kn = move[i ? 'Kr' : 'Kl'] || [0, 0], P0 = T(...q.M), full = dist([P0[0] - all[0], P0[1] - all[1]], a.knee) + dist(a.knee, a.ankle);
      const want = cm && m.length && m.rise ? (p.length > p.rise && p.rise ? full + (m.length - m.rise - p.length + p.rise) * cm : (m.length - m.rise) * cm) : q.len > gw * 0.85 ? full * 1.02 : q.len * k1, len = clamp(want, full * 0.2, full * (cm && m.length && m.rise ? 1.12 : 1.05)) * zy, ankle = [a.ankle[0] + h[0] + all[0], a.ankle[1] + h[1] + all[1]], knee = [a.knee[0] + h[0] * 0.4 + kn[0] + all[0], a.knee[1] + h[1] * 0.4 + kn[1] + all[1]]; if (len > dist(P0, knee) * 1.25) handles[i ? 'Kr' : 'Kl'] = knee;
      const up = [lerp(P0[0], knee[0], 0.25) - all[0], lerp(P0[1], knee[1], 0.25) - all[1]], ud = dist(P0, knee) || 1, th = b.legHalf(up, [(knee[0] - P0[0]) / ud, (knee[1] - P0[1]) / ud]), gap = cm && m.thigh && p.thigh ? gapPx(b, m.thigh, p.thigh, give.thigh, th * 2, -0.25, 0.8) / 2 : null; // 허벅지 실측이 있으면 바지통도 그 차이만큼
      const kl = gap === null ? k : clamp((th * 1.05 + gap) / Math.max(4, q.half(lerp(g.cy, g.h, 0.12))), k1 * 0.6, k1 * 1.6) * zx, thin = gap === null ? tight : Math.min(1, 1 + gap / (th * 1.05));
      const A = limbMap(q.M, q.B, [P0, knee, ankle], len + (h[1] || 0) * 0.5, (t, pt, e, y) => zw * Math.max(kl, Math.min(kl * 1.5, b.legHalf([pt[0] - all[0], pt[1] - all[1]], e) * 1.1 * thin / Math.max(4, q.half(Math.min(y, g.h * 0.93))))), q.mid);
      handles[i ? 'Br' : 'Bl'] = A(...q.B);
      return (x, y) => { const t = T(x, y), f = smooth((y - g.cy + band) / (band * 3)), u = A(x, y); return [lerp(t[0], u[0], f), lerp(t[1], u[1], f)]; };
    });
    paint(out, W, H, im, T, (x, y) => y < g.cy ? 1 : 0, [0, 0, g.w - 1, g.cy + 1]);
    g.legs.forEach((q, i) => { const t = new Uint8ClampedArray(W * H * 4); paint(t, W, H, im, legs[i], (x, y) => (x - g.gapAt(y)) * q.s >= -0.5 && y > g.cy - band ? 1 : 0, [q.s < 0 ? 0 : Math.min(cx, ...[0.5, 0.95].map(f => g.gapAt(g.h * f))) - 2, Math.max(0, g.cy - band), q.s < 0 ? Math.max(cx, ...[0.5, 0.95].map(f => g.gapAt(g.h * f))) + 2 : g.w - 1, g.h - 1]); over(out, t); });
    return { data: out, handles };
  }

  function footOf(b, s) { // 전신사진에서 한쪽 발이 차지하는 곳. 발목부터 발끝까지의 축과 줄마다의 폭
    const a = s < 0 ? b.l : b.r, o = s < 0 ? b.r : b.l, A = a.ankle, mx = (A[0] + o.ankle[0]) / 2, R = b.sw * 0.42, rows = []; let miss = 0;
    for (let y = Math.round(A[1]); y < Math.min(b.H, A[1] + b.sw * 0.75) && miss < 4; y++) { let lo = 0, hi = 0, n = 0; for (let x = Math.round(A[0] - R); x <= A[0] + R; x++) if ((x - mx) * s > 0 && b.on(x, y)) { if (!n++) lo = x; hi = x; } if (n > 2) { rows.push([y, lo, hi]); miss = 0; } else miss++; }
    const end = rows.length > b.sw * 0.1 ? rows.at(-1)[0] : A[1] + b.sw * 0.28, low = rows.filter(r => r[0] > end - (end - A[1]) * 0.35), c = low.length ? low.reduce((v, r) => v + (r[1] + r[2]) / 2, 0) / low.length : A[0] + s * b.sw * 0.04, near = a.toe && a.toe[1] > A[1] && dist(a.toe, A) < b.sw * 0.7;
    const T = [clamp(near ? (c + a.toe[0]) / 2 : c, A[0] - b.sw * 0.3, A[0] + b.sw * 0.3), end + 2];
    const halfAt = y => { const r = rows[clamp(Math.round(y - A[1]), 0, rows.length - 1)]; if (!r) return 0; const x = lerp(A[0], T[0], clamp((r[0] - A[1]) / (T[1] - A[1]), 0, 1)); return Math.max(x - r[1], r[2] - x); };
    return { A: [A[0], A[1]], T, halfAt, half: clamp(Math.max(0, ...rows.map(r => (r[2] - r[1]) / 2)), b.sw * 0.1, b.sw * 0.24) };
  }
  function warpShoes(im, g, b, m = {}, move = {}) { // 정면에서는 신발의 발등부터 코까지만 보인다. 그 부분을 발목 아래에 놓는다
    const { W, H, profile: p } = b; if (!b.feet) return null; const { zx, zy, all } = whole(move), out = new Uint8ClampedArray(W * H * 4), handles = {}, up = !!move.X?.[0] !== g.up, z0 = 0.4; // z0: 뒤꿈치에서 발등이 시작되는 곳까지의 비율
    const ks = m.size && p.foot ? clamp(1 + (m.size - p.foot - 5) / p.foot, 1, 1.25) : 1, S = im.data, w = im.width, h = im.height; // 발보다 5mm 큰 신발이 딱 맞는 것. 작은 신발도 원래 발이 비치지 않게 발은 덮는다
    [-1, 1].forEach((s, n) => {
      const f = footOf(b, s), e_ = n ? 'r' : 'l', q = g.list[g.list.length < 2 ? 0 : up ? 1 - n : n], flip = g.list.length < 2 && n ? -1 : 1, mh = move['H' + e_] || [0, 0], mt = move['B' + e_] || [0, 0]; // 코가 위로 찍힌 사진은 돌려 신기므로 두 짝의 자리도 바뀐다
      const d0 = [f.T[0] - f.A[0], f.T[1] - f.A[1]], A = [f.A[0] + mh[0] + all[0], f.A[1] + mh[1] + all[1]], T = [f.A[0] + d0[0] * ks * zy + mt[0] + all[0], f.A[1] + d0[1] * ks * zy + mt[1] + all[1]]; handles['H' + e_] = A; handles['B' + e_] = T;
      const low = Math.max(b.sw * 0.08, T[1] - A[1]), side = T[0] - A[0], dir = up ? -1 : 1, base = up ? [q.top[0] + q.a[0] * q.len, q.top[1] + q.a[1] * q.len] : q.top, a = [q.a[0] * dir, q.a[1] * dir]; // base: 신발 뒤꿈치
      const wide = up ? [...q.wide].reverse() : q.wide, N = wide.length, most = Math.max(...wide.slice(Math.floor(N * z0))) / 2, k0 = f.half * 1.06 * ks * zx / most;
      const raw = wide.map((v, i) => { const u = ((i + 0.5) / N - z0) / (1 - z0); return Math.max(k0, u > 0 ? Math.min(k0 * 1.3, f.halfAt(f.A[1] + d0[1] * u) * 1.06 * zx / (v / 2)) : 0); }), ks2 = raw.map((v, i) => (raw[Math.max(0, i - 1)] + v * 2 + raw[Math.min(N - 1, i + 1)]) / 4), kAt = t => { const z = clamp(t * N - 0.5, 0, N - 1), i = Math.floor(z); return lerp(ks2[i], ks2[Math.min(N - 1, i + 1)], z - i); }; // 원래 신은 신발이 옆으로 비치지 않게
      const r = most * k0 * 1.4 + 3, x0 = Math.max(0, Math.floor(Math.min(A[0], T[0]) - r)), x1 = Math.min(W - 1, Math.ceil(Math.max(A[0], T[0]) + r)), y0 = Math.max(0, Math.floor(A[1] - 2)), y1 = Math.min(H - 1, Math.ceil(A[1] + low + 2)), Z = 5;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { // 사진을 많이 줄이므로 한 점을 25곳에서 떠 고르게 섞는다
        const c = [0, 0, 0]; let al = 0;
        for (let j = 0; j < Z; j++) for (let i = 0; i < Z; i++) {
          const u = (y + (j + 0.5) / Z - 0.5 - A[1]) / low; if (u < 0 || u > 1.03) continue; const t = z0 + (1 - z0) * u, v = (x + (i + 0.5) / Z - 0.5 - A[0] - side * u) / kAt(t) * flip * -1, e = Math.abs(v) / most; if (u < 0.1 * (1 - e * e)) continue; // 발목이 닿는 가운데는 조금 낮게
          const X = Math.round(base[0] + a[0] * t * q.len - a[1] * v), Y = Math.round(base[1] + a[1] * t * q.len + a[0] * v); if (X < 0 || Y < 0 || X >= w || Y >= h || !q.own[Y * w + X]) continue; const o = (Y * w + X) * 4, k = S[o + 3]; al += k; for (let d = 0; d < 3; d++) c[d] += S[o + d] * k;
        }
        const o = (y * W + x) * 4, k = al / (Z * Z); if (al >= 1 && k > out[o + 3]) { for (let d = 0; d < 3; d++) out[o + d] = c[d] / al; out[o + 3] = k; }
      }
    });
    return { data: out, handles };
  }

  // ---------- 합치기 ----------
  function blur(src, W, H, r) { // 상자 흐림 두 번
    let a = Float32Array.from(src), b = new Float32Array(a.length);
    for (let n = 0; n < 2; n++) {
      for (let y = 0; y < H; y++) { let s = 0; for (let x = -r; x <= r; x++) s += a[y * W + clamp(x, 0, W - 1)]; for (let x = 0; x < W; x++) { b[y * W + x] = s / (2 * r + 1); s += a[y * W + Math.min(W - 1, x + r + 1)] - a[y * W + Math.max(0, x - r)]; } }
      for (let x = 0; x < W; x++) { let s = 0; for (let y = -r; y <= r; y++) s += b[clamp(y, 0, H - 1) * W + x]; for (let y = 0; y < H; y++) { a[y * W + x] = s / (2 * r + 1); s += b[Math.min(H - 1, y + r + 1) * W + x] - b[Math.max(0, y - r) * W + x]; } }
    }
    return a;
  }
  function skin(photo, b) { // 얼굴색과 비슷한지. 손과 목을 옷 앞에 다시 그릴 때 쓴다
    const { W, H } = b, v = [], r = Math.max(3, b.sw * 0.09), c = lerp(b.nose[1], b.mouth[1], 0.4);
    for (let y = Math.round(c - r); y < c + r; y++) for (let x = Math.round(b.nose[0] - r); x < b.nose[0] + r; x++) if (x >= 0 && y >= 0 && x < W && y < H) { const i = (y * W + x) * 4, s = photo[i] + photo[i + 1] + photo[i + 2] + 1; v.push([photo[i] / s, photo[i + 1] / s, s / 3]); }
    if (v.length < 20) return () => 0;
    const R = median(v.map(q => q[0])), G = median(v.map(q => q[1])), L = median(v.map(q => q[2]));
    return i => { const s = photo[i] + photo[i + 1] + photo[i + 2] + 1; return 1 - smooth((Math.hypot(photo[i] / s - R, photo[i + 1] / s - G) - 0.03) / 0.03) * 1 - (s / 3 < L * 0.35 || s / 3 > L * 1.7 ? 1 : 0); };
  }
  function compose(photo, b, layers) { // layers: 뒤에서 앞 순서 [{kind, data, neck, cover}]
    const { W, H } = b, out = new Uint8ClampedArray(photo), tone = skin(photo, b);
    const front = new Float32Array(W * H), arm = (p, q, r) => {
      const d = dist(p, q) || 1;
      for (let y = Math.max(0, Math.round(Math.min(p[1], q[1]) - r)); y < Math.min(H, Math.max(p[1], q[1]) + r); y++) for (let x = Math.max(0, Math.round(Math.min(p[0], q[0]) - r)); x < Math.min(W, Math.max(p[0], q[0]) + r); x++) {
        const t = clamp(((x - p[0]) * (q[0] - p[0]) + (y - p[1]) * (q[1] - p[1])) / d / d, 0, 1), e = Math.hypot(x - lerp(p[0], q[0], t), y - lerp(p[1], q[1], t)); if (e < r && b.on(x, y)) { const i = y * W + x; front[i] = Math.max(front[i], clamp(tone(i * 4), 0, 1) * smooth((r - e) / 3)); }
      }
    };
    for (const a of [b.l, b.r]) { arm(a.elbow, a.wrist, b.sw * 0.16); arm(a.wrist, [a.wrist[0] + (a.finger[0] - a.wrist[0]) * 1.5, a.wrist[1] + (a.finger[1] - a.wrist[1]) * 1.5], b.sw * 0.2); }
    const hands = blur(front, W, H, 1);
    for (const l of layers) {
      const A = new Float32Array(W * H); for (let i = 0; i < W * H; i++) A[i] = l.data[i * 4 + 3] / 255;
      const near = blur(A, W, H, Math.max(2, Math.round(b.sw * 0.02))), deep = blur(l.base || A, W, H, Math.max(4, Math.round(b.sw * 0.07))), dy = Math.round(b.sw * 0.03);
      const n = l.neck, cx = n ? b.center(n.y) + n.x : 0;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = y * W + x, q = i * 4;
        if (y >= dy && A[i] < 1 && b.on(x, y)) { const s = near[i - dy * W] * 0.3 * (1 - (l.base || A)[i]); if (s > 0.005) for (let z = 0; z < 3; z++) out[q + z] *= 1 - s; } // 옷이 몸에 드리우는 그림자
        let a = A[i]; if (!a) continue;
        if (hands[i] > 0 && l.front !== false) a *= 1 - hands[i];
        if (n && y < n.y + n.half * 0.9) { const e = Math.hypot((x - cx) / (n.half * (y < n.y ? 0.92 : 0.84)), Math.max(0, y - n.y) / (n.half * n.depth)); if (e < 1.06 && b.on(x, y)) a *= 1 - smooth((1.06 - e) / 0.1); }
        if (a <= 0) continue;
        const sh = 0.87 + 0.13 * smooth((deep[i] - 0.45) / 0.5); // 가장자리로 갈수록 살짝 어둡게
        for (let z = 0; z < 3; z++) out[q + z] = l.data[q + z] * sh * a + out[q + z] * (1 - a);
      }
    }
    return out;
  }
  // 옷깃 앞선까지의 깊이: 옷 가운데 줄에서 위쪽의 가장 큰 색 변화
  function neckDepth(im, g) {
    const { data, width: w } = im, half = Math.max(4, Math.abs(g.r.N[0] - g.l.N[0]) / 2), x = Math.round(g.cx), y0 = Math.round(Math.min(g.l.N[1], g.r.N[1])); let best = 0, at = 0.35;
    const c = y => { const s = [0, 0, 0, 0]; for (let d = -3; d <= 3; d++) { const i = (y * w + clamp(x + d, 0, w - 1)) * 4; for (let z = 0; z < 4; z++) s[z] += data[i + z] / 7; } return s[3] < 110 ? [255, 255, 255] : s; };
    for (let y = y0 + Math.round(half * 0.15); y < Math.min(g.h - 5, y0 + half * 0.95); y++) { const p = c(y - 2), q = c(y + 2), d = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); if (d > best) { best = d; at = (y - y0) / half; } }
    return best > 22 ? Math.min(at, 0.75) : 0.3;
  }
  function upright(im) { // 기울어진 옷을 좌우가 가장 닮는 각도로 바로 세운다
    const { data, width: w, height: h } = im, st = Math.max(2, Math.round(Math.sqrt(w * h / 6000))), pts = []; let gx = 0, gy = 0;
    for (let y = 0; y < h; y += st) for (let x = 0; x < w; x += st) if (data[(y * w + x) * 4 + 3] > 60) { pts.push([x, y]); gx += x; gy += y; }
    if (pts.length < 50) return im; gx /= pts.length; gy /= pts.length;
    const same = (deg, off) => { const t = deg * Math.PI / 180, nx = Math.cos(t), ny = Math.sin(t); let n = 0; for (const [x, y] of pts) { const d = 2 * ((x - gx) * nx + (y - gy) * ny - off), X = Math.round(x - d * nx), Y = Math.round(y - d * ny); if (X >= 0 && Y >= 0 && X < w && Y < h && data[(Y * w + X) * 4 + 3] > 60) n++; } return n / pts.length; };
    const score = a => Math.max(...[-0.02, 0, 0.02].map(o => same(a, o * w))) - Math.abs(a) * 0.0008; let a = 0, top = score(0) + 0.008;
    for (const [from, to, by] of [[-32, 32, 2], [-1.5, 1.5, 0.5]]) { const mid = a; for (let d = from; d <= to; d += by) { const v = score(mid + d); if (v > top) { top = v; a = mid + d; } } }
    if (Math.abs(a) < 1.5) return im;
    const t = a * Math.PI / 180, c = Math.cos(t), n = Math.sin(t), W = Math.ceil(w * c + h * Math.abs(n)) + 2, H = Math.ceil(h * c + w * Math.abs(n)) + 2, out = new Uint8ClampedArray(W * H * 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const X = (x - W / 2) * c - (y - H / 2) * n + w / 2, Y = (x - W / 2) * n + (y - H / 2) * c + h / 2, i = Math.floor(X), j = Math.floor(Y); if (i < 0 || j < 0 || i >= w - 1 || j >= h - 1) continue;
      const u = X - i, v = Y - j, o = (y * W + x) * 4; let A = 0; const C = [0, 0, 0];
      for (let m = 0; m < 4; m++) { const p = ((j + (m >> 1)) * w + i + (m & 1)) * 4, k = (m & 1 ? u : 1 - u) * (m >> 1 ? v : 1 - v) * data[p + 3]; A += k; for (let z = 0; z < 3; z++) C[z] += data[p + z] * k; }
      if (A > 1) { for (let z = 0; z < 3; z++) out[o + z] = C[z] / A; out[o + 3] = A; }
    }
    return main({ data: out, width: W, height: H }) || im;
  }
  function openTop(im) { // 모자·옷걸이는 떼고, 몸판에 붙은 소매는 경계를 찾아 가른다
    const { width: w, height: h } = im, data = new Uint8ClampedArray(im.data), { runs } = outline(im), med = v => median(v) || 0;
    const full = y => runs[y]?.length ? runs[y].at(-1)[1] - runs[y][0][0] : 0;
    let base = h - 1; while (base > h * 0.6 && full(base) < w * 0.25) base--;
    const mids = [], wide = []; for (let y = Math.round(base - h * 0.1); y < base - h * 0.02; y++) { const r = [...(runs[y] || [])].sort((a, b) => b[1] - b[0] - a[1] + a[0])[0]; if (r) { mids.push((r[0] + r[1]) / 2); wide.push(r[1] - r[0]); } }
    if (!wide.length) return im;
    const cx = med(mids), bw = med(wide), edge = (y, s) => { const r = runs[y]?.length ? runAt(runs[y], cx) : null; return r ? (s < 0 ? r[0] : r[1]) : cx; }, out = (y, s) => (edge(y, s) - cx) * s;
    let cut = 0, y5 = 0; while (y5 < h * 0.5 && full(y5) < bw * 0.66) y5++;
    if (y5 < h * 0.48) { const v = []; for (let y = Math.round(y5 * 0.35); y < y5 * 0.8; y++) v.push(full(y)); const p = med(v) * 1.15; cut = y5; while (cut > 0 && full(cut) > p) cut--; if (cut < bw * (p < bw * 0.3 ? 0.04 : 0.3)) cut = 0; data.fill(0, 0, cut * w * 4); } // 가는 고리나 높은 모자만 뗀다. 깃은 둔다
    const g = Math.max(3, Math.round(h * 0.03)), top0 = cut + bw * 0.1, pit = s => { for (let y = Math.round(base - h * 0.04); y > top0 + bw * 0.2; y--) if (out(y - g, s) - out(y, s) > bw * 0.07) return y; return 0; };
    const got = [-1, 1].map(s => ({ s, y: pit(s) })), late = q => !q.y || q.y > top0 + bw * 0.8; let changed = cut > 0; const pits = {};
    for (const q of got) {
      let far = 0; for (let y = Math.round(top0 + bw * 0.25); y < base - h * 0.05; y++) far = Math.max(far, out(y, q.s));
      if (!late(q) || far < bw * 0.59) continue; // 이미 떨어져 있거나 소매가 없다
      const other = got.find(o => o !== q), ay = Math.round(late(other) ? top0 + bw * 0.5 : Math.min(other.y, top0 + bw * 0.62)), end = q.y ? Math.min(base, q.y + g) : base, x1 = cx + q.s * Math.max(out(end, q.s), bw * 0.46), x0 = cx + q.s * Math.min(bw * 0.53, out(ay, q.s) - bw * 0.08);
      if (end - ay < h * 0.06) continue;
      // 경계 찾기: 기준선 근처에서 밝기가 가장 크게 바뀌는 길
      const r = Math.max(4, Math.round(bw * 0.09)), n = 2 * r + 1, lum = (x, y) => { x = clamp(Math.round(x), 0, w - 1); const i = (y * w + x) * 4; return data[i + 3] < 60 ? 255 : data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11; }, line = y => lerp(x0, x1, (y - ay) / (end - ay)); let prev = new Float64Array(n); const from = [];
      for (let y = ay; y <= end; y++) {
        const now = new Float64Array(n), back = new Int8Array(n);
        for (let k = 0; k < n; k++) { let b = 0, v = prev[k]; if (k && prev[k - 1] < v) { v = prev[k - 1]; b = -1; } if (k < n - 1 && prev[k + 1] < v) { v = prev[k + 1]; b = 1; } const x = line(y) + k - r, e = Math.min(1, Math.abs(lum(x - 2, y) - lum(x + 2, y)) / 45) + Math.min(1, Math.max(0, (lum(x - 4, y) + lum(x + 4, y)) / 2 - lum(x, y)) / 25); now[k] = v - e + ((k - r) / r) ** 2 * 0.7 + (b ? 0.1 : 0); back[k] = b; }
        prev = now; from.push(back);
      }
      let k = prev.indexOf(Math.min(...prev)); const t = Math.max(1, Math.round(w / 400));
      for (let y = end; y >= ay; y--) { const x = Math.round(line(y) + k - r); for (let d = -t; d <= t; d++) if (x + d >= 0 && x + d < w) data[(y * w + x + d) * 4 + 3] = 0; k += from[y - ay][k]; }
      changed = true; pits[q.s] = ay + 2;
    }
    const r = changed && main({ data, width: w, height: h }); if (!r) return im;
    r.pits = {}; for (const k in pits) r.pits[k] = pits[k] - r.dy; return r;
  }
  // 목 자리. x, y: 옷깃 가운데, rx·ry: 지울 크기, bw: 몸판 폭
  function neckZone(im) {
    const { data, width: w, height: h } = im, { runs } = outline(im), n = new Uint32Array(h); let base = h - 1, top = -1; const full = y => runs[y].length ? runs[y].at(-1)[1] - runs[y][0][0] : 0;
    for (let y = 0; y < h; y++) { for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3] > 60) n[y]++; if (n[y] && top < 0) top = y; }
    if (top < 0) return null; const wide = Math.max(...runs.map((_, y) => full(y))); while (base > top && full(base) < wide * 0.4) base--;
    const H = base - top; if (H < 40) return null; const mids = [], ws = []; for (let y = Math.round(base - H * 0.12); y < base - H * 0.02; y++) { const r = [...runs[y]].sort((a, b) => b[1] - b[0] - a[1] + a[0])[0]; if (r) { mids.push((r[0] + r[1]) / 2); ws.push(r[1] - r[0]); } }
    if (!ws.length) return null; const cx = median(mids), bw = median(ws); let sh = top, y = top; while (sh < base && full(sh) < bw * 0.66) sh++; while (y < sh && n[y] < bw * 0.2) y++;
    if (sh > top + H * 0.5) return null; return { x: cx, y, rx: bw * 0.17, ry: bw * 0.18, bw, top, sh, base };
  }
  // 목 자리에서 옷 색과 다른 것(마네킹 목, 옷걸이)만 찾는다. 돌려주는 값: 지울 곳이 1인 지도, 없으면 null
  function neckJunk(im) {
    const z = neckZone(im); if (!z) return null; const { data, width: w, height: h } = im, { x: cx, bw, top, sh, base } = z, cols = [], a = p => data[p * 4 + 3];
    const y0 = Math.round(Math.min(base - 5, sh + bw * 0.45)), y1 = Math.round(base - (base - top) * 0.08), dy = Math.max(1, Math.round((y1 - y0) / 24)), dx = Math.max(1, Math.round(bw * 0.7 / 12));
    for (let y = y0; y < y1; y += dy) for (let x = Math.round(cx - bw * 0.35); x < cx + bw * 0.35; x += dx) { const p = y * w + x; if (x >= 0 && x < w && a(p) > 200) cols.push([data[p * 4], data[p * 4 + 1], data[p * 4 + 2]]); }
    if (cols.length < 20) return null;
    const like = p => { const c = [data[p * 4], data[p * 4 + 1], data[p * 4 + 2]]; for (const g of cols) { const k = clamp((c[0] * g[0] + c[1] * g[1] + c[2] * g[2]) / (g[0] ** 2 + g[1] ** 2 + g[2] ** 2 + 1), 0.5, 1.2); if (Math.hypot(c[0] - g[0] * k, c[1] - g[1] * k, c[2] - g[2] * k) < 20) return true; } return false; }; // 그늘진 옷 색도 옷으로 본다
    const X0 = Math.max(0, Math.round(cx - bw * 0.36)), X1 = Math.min(w - 1, Math.round(cx + bw * 0.36)), Y1 = Math.min(h - 1, Math.round(sh + bw * 0.38)), odd = new Uint8Array(w * h), out = new Uint8Array(w * h); let n = 0, all = 0;
    for (let p = 0; p < w * h; p++) if (a(p) > 60) all++;
    for (let y = top; y <= Y1; y++) for (let x = X0; x <= X1; x++) { const p = y * w + x; if (a(p) > 20 && (y < z.y && Math.abs(x - cx) < bw * 0.12 && z.y - top > bw * 0.03 || !like(p))) odd[p] = 1; }
    for (let s = 0; s < w * h; s++) if (odd[s] === 1) {
      const q = [s]; odd[s] = 2; let sx = 0, up = h; for (let i = 0; i < q.length; i++) { const p = q[i], x = p % w; sx += x; up = Math.min(up, (p / w) | 0); for (const u of [x ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) if (u >= 0 && u < w * h && odd[u] === 1) { odd[u] = 2; q.push(u); } }
      if (q.length < Math.max(12, all * 0.0004) || up > z.y + bw * 0.08 || Math.abs(sx / q.length - cx) > bw * 0.24) continue; // 가슴 무늬나 어깨 장식은 두고, 옷깃 위로 열린 것만
      for (const p of q) for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) { const u = p + y * w + x; if (u >= 0 && u < w * h && Math.abs(u % w - p % w) < 3 && !out[u]) { out[u] = 1; if (a(u) > 60) n++; } }
    }
    return n && n < all * 0.16 ? out : null;
  }
  const ready = new WeakMap(); // 같은 옷 사진은 윤곽을 한 번만 읽는다
  function prep(im, kind) {
    const old = ready.get(im); if (old?.kind === kind) return old;
    const m = main(im); if (kind === 'shoes') { const s = m && refine(m), g = s && shoesPoints(s), r = { kind, im: s, g }; ready.set(im, r); return r; }
    const v = m && upright(m), shut = v && kind === 'outer' ? closeFront(v) : v, up = v && (kind === 'bottom' ? v : openTop(shut)), g = up && (kind === 'bottom' ? pantsPoints : topPoints)(up), open = g && shut !== v && openFront(up, g), neck = g && !open && kind === 'outer' && openNeck(up, g), r = { kind, im: up && refine(open || neck || up), g }; if (g) { g.kind = kind; g.open = !!(open || neck); } ready.set(im, r); return r;
  }
  function wear(photo, b, items) { // items: 뒤에서 앞 순서 [{kind, im, m, move, give}]
    const layers = [], handles = {}, failed = [], inner = h => (y, s) => { // 안에 입은 상의의 옆선. 밑단 아래로는 없다
      const e = s < 0 ? 'l' : 'r', q = ['A', 'W', 'H'].map(n => h[n + e]), i = y < q[1][1] ? 0 : 1; return y > q[2][1] + 4 ? 0 : Math.max(0, (lerp(q[i][0], q[i + 1][0], clamp((y - q[i][1]) / (q[i + 1][1] - q[i][1] || 1), 0, 1)) - b.center(y)) * s);
    };
    for (const raw of items) {
      const { im, g } = prep(raw.im, raw.kind), it = { ...raw, im }, r = g && (it.kind === 'shoes' ? warpShoes : it.kind === 'bottom' ? warpPants : warpTop)(it.im, g, b, it.m, it.move, it.kind === 'outer' && handles.top ? inner(handles.top) : null, it.give);
      if (!r) { failed.push(it.kind); continue; }
      if (r.neck) r.neck.depth = g.open ? 0.3 : neckDepth(it.im, g);
      layers.push(r);
      if (r.arms) { const u = new Float32Array(r.arms.length / 4); for (let i = 0; i < u.length; i++) u[i] = Math.max(r.data[i * 4 + 3], r.arms[i * 4 + 3]) / 255; r.base = u; layers.push({ data: r.arms, front: false, base: u }); } handles[it.kind] = r.handles;
    }
    return { data: compose(photo, b, layers), handles, failed };
  }
  // 가장 큰 덩어리만 남기고, 옷 안쪽에 뚫린 구멍은 바닥색과 다르면 되살린다. rgba: 같은 크기의 사진
  function tidy(m, rgba, w, h, pair) {
    const id = new Int32Array(w * h), size = [0], on = [false], edge = [false], sum = [[0, 0, 0]], q = new Int32Array(w * h);
    for (let p0 = 0; p0 < w * h; p0++) if (!id[p0]) {
      const v = m[p0] > 0.5, n = size.length, c = [0, 0, 0]; let k = 0, e = 0, touch = false; q[e++] = p0; id[p0] = n;
      while (k < e) { const p = q[k++], x = p % w; for (let z = 0; z < 3; z++) c[z] += rgba[p * 4 + z]; if (!x || x === w - 1 || p < w || p >= w * (h - 1)) touch = true; for (const u of [x ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) if (u >= 0 && u < w * h && !id[u] && (m[u] > 0.5) === v) { id[u] = n; q[e++] = u; } }
      size.push(e); on.push(v); edge.push(touch); sum.push(c.map(t => t / e));
    }
    const big = Math.max(0, ...size.filter((_, n) => on[n])), bg = [0, 0, 0]; let t = 0; for (let n = 1; n < size.length; n++) if (!on[n] && edge[n]) { t += size[n]; for (let z = 0; z < 3; z++) bg[z] += sum[n][z] * size[n]; }
    const act = size.map((v, n) => !n ? 0 : on[n] ? (v >= big * (pair ? 0.4 : 1) ? 0 : -1) : edge[n] ? 0 : v < big * 0.0015 || (v < big * 0.08 && t && Math.hypot(...sum[n].map((c, z) => c - bg[z] / t)) > 45) ? 1 : 0), out = Float32Array.from(m);
    for (let p = 0; p < out.length; p++) { const k = act[id[p]]; if (k) out[p] = k > 0 ? 1 : 0; else if (!on[id[p]] && out[p] > 0.4 && t) { const x = p % w; let near = false; for (const u of [x ? p - 1 : p, x < w - 1 ? p + 1 : p, p - w, p + w]) if (u >= 0 && u < out.length && on[id[u]] && !act[id[u]]) near = true; if (!near) out[p] = 0; } }
    return out;
  }
  // 여러 곳을 눌러 얻은 윤곽 가운데 서로 가장 많이 겹치는 것을 고르고, 비슷한 것끼리 다수결로 정한다
  function vote(masks, w, h, pair) {
    const pts = [], edge = []; for (let y = 0; y < h; y += 4) for (let x = 0; x < w; x += 4) { pts.push(y * w + x); if (x < 8 || y < 8 || x >= w - 8 || y >= h - 8) edge.push(y * w + x); }
    const share = (m, q) => q.reduce((a, p) => a + (m[p] > 0.5), 0) / q.length, info = masks.map(m => ({ m, area: share(m, pts), edge: share(m, edge) })), ok = info.filter(i => i.area > 0.03 && i.area < 0.9 && i.edge < 0.45);
    if (!ok.length) return null;
    const iou = (a, b) => { let n = 0, u = 0; for (const p of pts) { const s = a.m[p] > 0.5, t = b.m[p] > 0.5; n += s && t; u += s || t; } return n / (u || 1); };
    for (const i of ok) i.score = ok.reduce((v, j) => v + (j === i ? 0 : iou(i, j)), 0) + Math.min(0.5, i.area) - i.edge;
    const best = ok.sort((a, b) => b.score - a.score)[0], same = ok.filter(i => i === best || iou(i, best) > 0.75), out = new Float32Array(w * h);
    for (const i of same) for (let p = 0; p < out.length; p++) out[p] += i.m[p] / same.length;
    if (pair) for (const i of ok) if (iou(i, best) < 0.05 && i.area > best.area * 0.4 && i.area < best.area * 2.5) for (let p = 0; p < out.length; p++) out[p] = Math.max(out[p], i.m[p]); // 신발 두 짝
    return out;
  }
  return { topPoints, pantsPoints, shoesPoints, body, tps, wear, outline, upright, openTop, vote, tidy, refine, neckZone, neckJunk };
})();
if (typeof module !== 'undefined') module.exports = Fit;
