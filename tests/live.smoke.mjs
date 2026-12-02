// Runs the page templates in node with a stub DOM, so a typo or bad data shape can't ship silently.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const data = JSON.parse(readFileSync(new URL('../trip.json', import.meta.url)));

function el() { const e = { innerHTML: '', className: '', id: '', dataset: {}, style: {}, children: [], classList: { _s: new Set(), add(c) { this._s.add(c); }, toggle(c, on) { on === undefined ? (this._s.has(c) ? this._s.delete(c) : this._s.add(c)) : (on ? this._s.add(c) : this._s.delete(c)); }, contains(c) { return this._s.has(c); } }, appendChild() {}, after(n) { if (n && n.id) reg[n.id] = n; }, before(n) { if (n && n.id) reg[n.id] = n; }, setAttribute() {}, getAttribute() { return 'true'; } }; return e; }
const reg = {};
globalThis.window = globalThis;
globalThis.innerWidth = 1200; globalThis.innerHeight = 800;
globalThis.localStorage = { _d: {}, getItem(k) { return this._d[k] ?? null; }, setItem(k, v) { this._d[k] = v; } };
globalThis.document = {
  body: { classList: { add() {} }, insertBefore(n) { if (n.id) reg[n.id] = n; }, appendChild() {} },
  head: { appendChild() {} },
  createElement: () => el(),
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
  if (u.startsWith('/api/photos')) return { ok: true, json: async () => [{ id: 'a', caption: 'Thames at dawn', place: 'Kyoto', localTime: '2026-12-05 07:58', takenAt: '2026-12-04T20:58:00Z', lat: 51.5, lng: -0.1 }] };
  return { ok: false, json: async () => ({}) };
};
globalThis.TripCore = require('../live-core.js');
require('../live.js');

const times = ['2026-12-02T00:00:00Z', '2026-12-03T21:00:00Z', '2026-12-04T00:30:00Z', '2026-12-10T04:00:00Z', '2026-12-13T03:00:00Z', '2026-12-20T15:00:00Z', '2026-12-31T00:00:00Z'];
for (const t of times) {
  window.__NOW__ = Date.parse(t);
  window.TripLive._S.started = false; for (const k of Object.keys(reg)) delete reg[k];
  window.TripLive.init(data);
  await new Promise(r => setTimeout(r, 30));
  for (const id of ['cities', 'flightsLive', 'journal']) assert.ok(reg[id] && reg[id].innerHTML.length > 50, `${id} empty at ${t}`);
  const card = reg.nowCard.innerHTML;
  assert.ok(card.includes('now-place'), `card missing at ${t}`);
  assert.ok(!/undefined|NaN|\[object/.test(card + reg.cities.innerHTML + reg.flightsLive.innerHTML + reg.journal.innerHTML), `bad token at ${t}: ` + (card + reg.cities.innerHTML).match(/.{30}(undefined|NaN|\[object).{30}/)?.[0]);
  console.log(t, '->', card.match(/live-pill[^>]*>.*?<\/span><h2 class="now-place">(.*?)<\/h2>/)?.[1].replace(/<[^>]+>/g, ''));
}
assert.ok(reg.journal.innerHTML.includes('Thames at dawn'), 'photos not shown');
assert.ok(reg.cities.innerHTML.includes('Kyoto') && reg.cities.innerHTML.includes('Hanoi'));
assert.ok(reg.flightsLive.innerHTML.includes('Jetstar 15'));
console.log('smoke test passed');
