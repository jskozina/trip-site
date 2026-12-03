/* The one colour correction every posted photo gets: auto exposure and white balance, then a warm, airy,
   slightly faded look with rich turquoise, earth and gold tones and a little edge (the Dirty Boots feel).
   Pure pixel maths on RGBA bytes, so it runs in the browser (post.html) and in node (tests, tuning). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TripGrade = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

  function percentiles(d, n, step) {
    const hist = new Uint32Array(256); let count = 0;
    for (let i = 0; i < n; i += step) { const l = (0.2126 * d[i * 4] + 0.7152 * d[i * 4 + 1] + 0.0722 * d[i * 4 + 2]) | 0; hist[l > 255 ? 255 : l]++; count++; }
    const at = p => { const target = p * count; let acc = 0; for (let k = 0; k < 256; k++) { acc += hist[k]; if (acc >= target) return k / 255; } return 1; };
    return { p01: at(0.005), p1: at(0.01), p50: at(0.5), p99: at(0.99), p995: at(0.995) };
  }

  function boxBlur(src, w, h, r) {
    const tmp = new Float32Array(w * h), out = new Float32Array(w * h);
    const k = 2 * r + 1;
    for (let y = 0; y < h; y++) {
      let acc = 0; const row = y * w;
      for (let x = -r; x <= r; x++) acc += src[row + clamp(x, 0, w - 1)];
      for (let x = 0; x < w; x++) {
        tmp[row + x] = acc / k;
        acc += src[row + clamp(x + r + 1, 0, w - 1)] - src[row + clamp(x - r, 0, w - 1)];
      }
    }
    for (let x = 0; x < w; x++) {
      let acc = 0;
      for (let y = -r; y <= r; y++) acc += tmp[clamp(y, 0, h - 1) * w + x];
      for (let y = 0; y < h; y++) {
        out[y * w + x] = acc / k;
        acc += tmp[clamp(y + r + 1, 0, h - 1) * w + x] - tmp[clamp(y - r, 0, h - 1) * w + x];
      }
    }
    return out;
  }

  function rgb2hsl(r, g, b) {
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
    if (mx === mn) return [0, 0, l];
    const dl = mx - mn, s = l > 0.5 ? dl / (2 - mx - mn) : dl / (mx + mn);
    let h;
    if (mx === r) h = (g - b) / dl + (g < b ? 6 : 0); else if (mx === g) h = (b - r) / dl + 2; else h = (r - g) / dl + 4;
    return [h * 60, s, l];
  }
  function hue2rgb(p, q, t) { if (t < 0) t += 1; if (t > 1) t -= 1; if (t < 1 / 6) return p + (q - p) * 6 * t; if (t < 1 / 2) return q; if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6; return p; }
  function hsl2rgb(h, s, l) {
    h = ((h % 360) + 360) % 360 / 360;
    if (s === 0) return [l, l, l];
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
    return [hue2rgb(p, q, h + 1 / 3), hue2rgb(p, q, h), hue2rgb(p, q, h - 1 / 3)];
  }

  // Hue-specific colour moves. Returns [hueShiftDegrees, satMultiplier].
  function hueMove(h) {
    let dh = 0, sm = 1;
    const w = (c, half) => { let d = Math.abs(h - c); if (d > 180) d = 360 - d; return smooth(half, 0, d); };
    const green = w(105, 55), teal = w(180, 28), blue = w(225, 35), orange = w(30, 22), red = w(5, 18) + w(355, 18), yellow = w(58, 20);
    dh += -10 * green;           // greens slide toward lime and gold
    sm *= 1 + 0.1 * green;
    dh += -6 * blue; sm *= 1 + 0.06 * blue;   // blues lean turquoise
    sm *= 1 + 0.2 * teal;       // turquoise gets richer
    sm *= 1 + 0.08 * orange;     // earth and skin glow, not neon
    sm *= 1 + 0.08 * Math.min(1, red);
    dh += -3 * yellow; sm *= 1 + 0.12 * yellow;
    return [dh, sm, orange, green];
  }

  /* d: Uint8ClampedArray RGBA, modified in place. */
  function gradePhoto(d, w, h, opts) {
    opts = opts || {};
    const amount = opts.amount == null ? 1 : opts.amount;
    const n = w * h;
    const step = Math.max(1, Math.floor(n / 90000));
    const P = percentiles(d, n, step);

    // ---- tone curve (built once, applied to luminance) ----
    const gamma = clamp(Math.log(0.455) / Math.log(clamp(P.p50, 0.04, 0.9)), 0.65, 1.3);
    const gMix = 1 + (gamma - 1) * 0.95;                        // auto exposure, a little restrained
    const lo = Math.min(P.p01, 0.05), hi = Math.max(P.p995, 0.86);
    const LUT = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) {
      let x = i / 1023;
      x = clamp((x - lo) / (hi - lo), 0, 1);                    // levels
      x = Math.pow(x, gMix);                                     // auto exposure: < 1 lifts a dark picture, > 1 settles a bright one
      const highs = Math.pow(x, 3);
      x = x + 0.012 * Math.pow(1 - x, 4) * (1 - Math.exp(-x * 25)) - 0.095 * smooth(0.5, 1, x) * smooth(0.5, 1, x);   // keep blacks deep, roll the highlights off   // open shadows, hold highlights (airy)
      const s = x * x * (3 - 2 * x);                             // gentle S for the edge
      x = x + (s - x) * 0.5;
      x = 0.03 + x * (0.955 - 0.03);                           // near-true blacks, soft creamy whites
      LUT[i] = clamp(x, 0, 1);
    }

    // ---- gentle auto white balance + warmth ----
    let sr = 0, sg = 0, sb = 0, c = 0;
    for (let i = 0; i < n; i += step) { sr += d[i * 4]; sg += d[i * 4 + 1]; sb += d[i * 4 + 2]; c++; }
    sr /= c * 255; sg /= c * 255; sb /= c * 255;
    const mean = (sr + sg + sb) / 3;
    const nr = clamp(mean / Math.max(sr, 0.02), 0.94, 1.06), ng = clamp(mean / Math.max(sg, 0.02), 0.985, 1.015), nb = clamp(mean / Math.max(sb, 0.02), 0.94, 1.06);
    const wb = 0.3;                                              // only a third of the neutralising correction, so green scenes stay green
    const wr = (1 + (nr - 1) * wb) * 1.022, wg = 1 + (ng - 1) * wb, wbl = (1 + (nb - 1) * wb) * 0.97;

    // ---- local contrast ("a little edge") ----
    const lum = new Float32Array(n);
    for (let i = 0; i < n; i++) lum[i] = (0.2126 * d[i * 4] + 0.7152 * d[i * 4 + 1] + 0.0722 * d[i * 4 + 2]) / 255;
    const blurR = Math.max(4, Math.round(Math.max(w, h) / 70));
    const blur = boxBlur(boxBlur(lum, w, h, blurR), w, h, blurR);

    let seed = 12345;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
    const cx = w / 2, cy = h / 2, maxd = cx * cx + cy * cy;

    for (let i = 0, y = 0; y < h; y++) {
      for (let x = 0; x < w; x++, i++) {
        const o = i * 4;
        let r = d[o] / 255, g = d[o + 1] / 255, b = d[o + 2] / 255;
        const r0 = r, g0 = g, b0 = b;
        // white balance first
        r = clamp(r * wr, 0, 1); g = clamp(g * wg, 0, 1); b = clamp(b * wbl, 0, 1);
        // luminance-only tone curve keeps hues from shifting
        const L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        const Lc = LUT[(clamp(L, 0, 1) * 1023) | 0];
        // clarity from the pre-curve luminance
        const detail = lum[i] - blur[i];
        const mid = 1 - Math.abs(Lc * 2 - 1);
        let L2 = Lc + detail * 0.55 * (0.35 + 0.65 * mid);
        L2 = clamp(L2, 0, 1);
        const sc = L > 0.002 ? L2 / L : 1;
        const k = Math.min(sc, 4);
        const wAdd = 1 - smooth(0, 0.18, L), add = L2 - L;       // deep shadows get an additive lift so blacks fade rather than stay dead
        r = clamp(r * k * (1 - wAdd) + (r + add) * wAdd, 0, 1); g = clamp(g * k * (1 - wAdd) + (g + add) * wAdd, 0, 1); b = clamp(b * k * (1 - wAdd) + (b + add) * wAdd, 0, 1);
        // colour: hue moves + vibrance
        let [hh, ss, ll] = rgb2hsl(r, g, b);
        const [dh, sm, orange, grn] = hueMove(hh);
        hh += dh;
        ll = clamp(ll - 0.07 * grn * ss, 0, 1);                  // greens go a touch deeper, so foliage reads rich not neon
        const vib = 0.2 * (1 - ss) * (1 - 0.6 * orange);
        ss = clamp(ss * sm * 0.99 + vib * ss * 1.6, 0, 1);
        ss *= 1 - 0.18 * smooth(0.82, 1, ll);                    // keep brights creamy, not neon
        [r, g, b] = hsl2rgb(hh, ss, ll);
        // split tone: warm brown in the shadows, cream in the highlights
        const sh = Math.pow(1 - L2, 2), hl = Math.pow(L2, 2);
        const wsh = 1 - smooth(0, 0.35, L2); r *= 1 + 0.03 * wsh; b *= 1 - 0.10 * wsh;   // shadows go warm and golden
        r += 0.014 * sh + 0.004 * hl; g += 0.005 * sh + 0.007 * hl; b += -0.006 * sh - 0.010 * hl;
        // vignette + fine grain
        const dx = x - cx, dy = y - cy;
        const vg = 1 - 0.11 * (dx * dx + dy * dy) / maxd;
        const gr = rnd() * 0.022;
        r = (r * vg + gr); g = (g * vg + gr); b = (b * vg + gr);
        // blend with the original by amount
        d[o] = clamp((r0 + (r - r0) * amount) * 255, 0, 255);
        d[o + 1] = clamp((g0 + (g - g0) * amount) * 255, 0, 255);
        d[o + 2] = clamp((b0 + (b - b0) * amount) * 255, 0, 255);
      }
    }
    return { gamma: gMix, lo, hi, p50: P.p50 };
  }

  return { gradePhoto };
});
