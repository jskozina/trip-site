import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const require = createRequire(import.meta.url);
const { gradePhoto } = require('../grade-core.js');

function img(w, h, f) { const d = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const [r, g, b] = f(x / w, y / h); const o = (y * w + x) * 4; d[o] = r; d[o + 1] = g; d[o + 2] = b; d[o + 3] = 255; } return d; }
const lum = d => { let s = 0; for (let i = 0; i < d.length; i += 4) s += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; return s / (d.length / 4) / 255; };
const W = 120, H = 80;

// deterministic, alpha untouched, stays in range
const a = img(W, H, (u, v) => [40 + 150 * u, 60 + 100 * v, 90]), b = a.slice();
gradePhoto(a, W, H); gradePhoto(b, W, H);
assert.deepEqual(Array.from(a), Array.from(b), 'same input, same output');
for (let i = 3; i < a.length; i += 4) assert.equal(a[i], 255);

// a dull, dark photo gets brighter; a blown-out one comes down; neither goes to mush
const dark = img(W, H, (u, v) => [30 + 40 * u, 30 + 40 * v, 40 + 30 * u]);
const before = lum(dark); gradePhoto(dark, W, H);
assert.ok(lum(dark) > before + 0.04, 'dark photo should lift');
const bright = img(W, H, (u, v) => [200 + 50 * u, 200 + 40 * v, 190 + 40 * u]);
const bb = lum(bright); gradePhoto(bright, W, H);
assert.ok(lum(bright) < bb, 'bright photo should settle down');

// blacks are lifted a touch (faded) and whites are not clipped
const black = img(W, H, () => [0, 0, 0]); gradePhoto(black, W, H);
assert.ok(lum(black) > 0.015 && lum(black) < 0.12, 'blacks lifted a little: ' + lum(black));
const white = img(W, H, () => [255, 255, 255]); gradePhoto(white, W, H);
assert.ok(lum(white) < 0.995, 'whites soft: ' + lum(white));

// warm: a neutral grey leans slightly warm, not orange
const grey = img(W, H, () => [128, 128, 128]); gradePhoto(grey, W, H);
const mid = ((W * H / 2) | 0) * 4;
assert.ok(grey[mid] >= grey[mid + 2] && grey[mid] - grey[mid + 2] < 28, `warm but not orange: ${grey[mid]},${grey[mid + 1]},${grey[mid + 2]}`);

// a big photo finishes quickly enough for a phone
const big = img(1000, 750, (u, v) => [90 + 80 * u, 110, 70 + 60 * v]);
const t = Date.now(); gradePhoto(big, 1000, 750);
assert.ok(Date.now() - t < 2500, 'too slow: ' + (Date.now() - t) + 'ms');
console.log('grade tests passed');
