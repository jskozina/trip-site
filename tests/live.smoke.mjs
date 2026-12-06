// Runs the page templates in node with a stub DOM, so a typo or bad data shape can't ship silently.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const data = JSON.parse(readFileSync(new URL('../trip.json', import.meta.url)));

function el() { const e = { innerHTML: '', className: '', id: '', dataset: {}, style: {}, children: [], classList: { _s: new Set(), add(c) { this._s.add(c); }, toggle(c, on) { on === undefined ? (this._s.has(c) ? this._s.delete(c) : this._s.add(c)) : (on ? this._s.add(c) : this._s.delete(c)); }, contains(c) { return this._s.has(c); } }, appendChild() {}, after(n) { if (n && n.id) reg[n.id] = n; }, before(n) { if (n && n.id) reg[n.id] = n; }, setAttribute() {}, getAttribute() { return 'true'; } }; return e; }
const reg = {};
const created = [];
const content = { querySelector: () => null, appendChild() {} };
const legEl = { classList: { toggle() {}, add() {}, remove() {} }, querySelector: (sel) => sel === '.leg-summary' ? sum : sel === '.leg-content' ? content : null, querySelectorAll: () => [], after() {} };
const sum = { querySelectorAll: () => [], querySelector: () => null, appendChild() {}, after() {} };
globalThis.window = globalThis;
globalThis.innerWidth = 1200; globalThis.innerHeight = 800;
globalThis.localStorage = { _d: {}, getItem(k) { return this._d[k] ?? null; }, setItem(k, v) { this._d[k] = v; } };
globalThis.document = {
  body: { classList: { add() {} }, insertBefore(n) { if (n.id) reg[n.id] = n; }, appendChild() {} },
  head: { appendChild() {} },
  createElement: () => { const e = el(); created.push(e); return e; },
  getElementById: (id) => id.startsWith('leg-') ? legEl : null,
  querySelector(sel) { if (sel === '.wrap') return {}; const id = sel.replace(/^#/, ''); return reg[id] || (reg[id] = el()); },
  querySelectorAll: () => [], addEventListener() {}, removeEventListener() {}
};
globalThis.setInterval = () => 0;
const t0 = Date.now();
globalThis.fetch = async (u) => {
  u = String(u);
  if (u.includes('open-meteo')) {
    const n = (u.match(/latitude=([^&]*)/)[1].split(',')).length;
    const mk = () => ({ timezone: 'Europe/London', current: { temperature_2m: 7.4, apparent_temperature: 4, weather_code: 61, wind_speed_10m: 12, is_day: 1 },
      daily: { time: Array.from({ length: 16 }, (_, i) => new Date(Date.UTC(2026, 11, 1 + i)).toISOString().slice(0, 10)), weather_code: Array(16).fill(3), temperature_2m_max: Array(16).fill(9), temperature_2m_min: Array(16).fill(3), sunrise: Array(16).fill('2026-12-07T07:35'), sunset: Array(16).fill('2026-12-07T15:53') } });
    return { ok: true, json: async () => (n === 1 ? mk() : Array.from({ length: n }, mk)) };
  }
  if (u.startsWith('/api/photos')) return { ok: true, json: async () => [{ id: 'a', caption: 'Thames at dawn', place: 'Kyoto', legId: 'kyoto', localTime: '2026-12-05 07:58', takenAt: '2026-12-04T20:58:00Z', lat: 51.5, lng: -0.1 }] };
  if (u.startsWith('/api/videos')) return { ok: true, json: async () => [{ id: 'v1', date: '2026-12-06', title: 'Posted from the phone', url: 'https://www.youtube.com/shorts/abcdefghijk', vertical: true, leg: 'kyoto' }] };
  return { ok: false, json: async () => ({}) };
};
globalThis.videoHtml = (list) => (list || []).map(v => v.title).join('|');
globalThis.TripCore = require('../live-core.js');
require('../live.js');

const times = ['2026-12-02T00:00:00Z', '2026-12-03T21:00:00Z', '2026-12-04T00:30:00Z', '2026-12-10T04:00:00Z', '2026-12-13T03:00:00Z', '2026-12-20T15:00:00Z', '2026-12-31T00:00:00Z'];
for (const t of times) {
  window.__NOW__ = Date.parse(t);
  window.TripLive._S.started = false; for (const k of Object.keys(reg)) delete reg[k];
  window.TripLive.init(data);
  await new Promise(r => setTimeout(r, 30));
  const card = reg.nowCard.innerHTML;
  assert.ok(card.includes('now-place'), `card missing at ${t}`);
  assert.ok(!/undefined|NaN|\[object/.test(card + created.map(e => e.innerHTML).join('')), `bad token at ${t}: ` + (card + created.map(e => e.innerHTML).join('')).match(/.{30}(undefined|NaN|\[object).{30}/)?.[0]);
  console.log(t, '->', card.match(/live-pill[^>]*>.*?<\/span><h2 class="now-place">(.*?)<\/h2>/)?.[1].replace(/<[^>]+>/g, ''));
}
window.__NOW__ = Date.parse('2026-12-05T01:00:00Z'); window.TripLive._S.started = false; for (const k of Object.keys(reg)) delete reg[k]; window.TripLive.init(data);
await new Promise(r => setTimeout(r, 30));
assert.ok(reg.nowCard.innerHTML.includes('Today&#39;s soundtrack') || reg.nowCard.innerHTML.includes("Today's soundtrack"), 'soundtrack missing on a day that has one');
assert.ok(reg.nowCard.innerHTML.includes('music.apple.com'), 'album links missing');
assert.ok(created.some(e => e.className === 'live-leg' && e.innerHTML.includes('data-clk')), 'leg clocks missing');
assert.ok(!created.some(e => e.className === 'past-chips'), 'past chips should be gone');
assert.ok(created.some(e => e.className === 'leg-videos' && e.innerHTML.includes('Posted from the phone')), 'posted videos missing');
assert.ok(created.some(e => e.className === 'leg-photos' && e.innerHTML.includes('Thames at dawn')), 'leg photos missing');
console.log('smoke test passed');
