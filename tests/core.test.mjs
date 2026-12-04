import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const C = require('../live-core.js');
const data = JSON.parse(readFileSync(new URL('../trip.json', import.meta.url)));
const M = C.buildModel(data);
const where = (iso) => { const s = C.resolveNow(M, Date.parse(iso)); return s.kind + ':' + (s.leg ? s.leg.id : (s.kind === 'moving' ? s.move.t.id : (s.atName || s.name || ''))); };
const cases = {
  '2026-12-02T00:00:00Z': 'before:Brisbane',
  '2026-12-03T21:00:00Z': 'moving:bne-cns',
  '2026-12-04T00:30:00Z': 'layover:Cairns',
  '2026-12-04T11:30:00Z': 'city:osaka',
  '2026-12-07T03:00:00Z': 'city:kyoto',
  '2026-12-10T02:30:00Z': 'moving:takayama-shirakawago',
  '2026-12-10T04:00:00Z': 'layover:Shirakawa-go',
  '2026-12-13T03:00:00Z': 'city:tokyo',
  '2026-12-16T03:00:00Z': 'city:hanoi',
  '2026-12-20T15:00:00Z': 'moving:hanoi-laocai',
  '2026-12-27T20:00:00Z': 'city:bali',
  '2026-12-31T00:00:00Z': 'after:Brisbane'
};
for (const [iso, want] of Object.entries(cases)) assert.equal(where(iso), want, iso);
// an untimed same-day move (Osaka to Kyoto in the evening) must not show the next city until the day is over
{
  const at = iso => C.resolveNow(M, Date.parse(iso));
  const aft = at('2026-12-05T04:00:00Z');   // 1pm in Japan on the travel day
  assert.equal(aft.leg.id, 'osaka'); assert.ok(aft.leaving && aft.leaving.today && aft.leaving.toName === 'Kyoto', 'leaving flag on the travel day');
  assert.equal(at('2026-12-05T12:00:00Z').leg.id, 'osaka');   // 9pm, still Osaka until midnight
  assert.equal(at('2026-12-05T15:30:00Z').leg.id, 'kyoto');   // 00:30 next day
  assert.ok(!at('2026-12-07T03:00:00Z').leaving, 'no leaving flag mid-stay');
}
assert.ok(M.cities.every(c => c.leg.lat != null && c.leg.lng != null && c.leg.tz), 'every city needs lat, lng, tz');
for (const t of data.legs.filter(l => l.type === 'transit' && l.mode === 'Flight')) for (const k of ['from', 'to']) assert.ok(!t[k] || data.airports[t[k]], `airport ${t[k]} missing from airports table`);
console.log('japan core tests passed');

// photo placement: near a stop wins, far from every stop means no stop (not the nearest one)
const AP = C.assignPlace;
assert.equal(AP(M, { lat: -27.47, lng: 153.03, instant: Date.parse('2026-12-02T00:00:00Z') }).legId, '', 'Brisbane before the trip is not Bali or Kyoto');
assert.equal(AP(M, { lat: 35.01, lng: 135.77 }).legId, 'kyoto');
assert.equal(AP(M, { lat: -8.4, lng: 115.27 }).legId, 'bali');
assert.equal(AP(M, { instant: Date.parse('2026-12-07T03:00:00Z') }).legId, 'kyoto');
assert.equal(AP(M, { instant: Date.parse('2026-12-02T00:00:00Z') }).legId, '');
console.log('placement tests passed');
