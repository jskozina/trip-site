// The highlights front page: places in trip order, nothing broken in the markup, videos filed once.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const H = require('../highlights.js');
const data = JSON.parse(readFileSync(new URL('../trip.json', import.meta.url)));

const legs = data.legs.filter(l => l.type !== 'transit');
const photos = [{ id: 'p1', legId: 'hanoi', localTime: '2026-12-17 11:00', takenAt: '2026-12-17T04:00:00Z', lat: 20.2538, lng: 105.9005 }];
const extra = { '2026-12-17': [{ url: 'https://www.youtube.com/shorts/I8wZsWHIaVM', title: 'Ninh Binh', leg: 'hanoi' }], '2026-12-05': [{ url: data.videos['2026-12-05'][0].url, title: 'Posted twice' }] };

const html = H.heroHtml(data) + H.routeHtml(data) + H.chaptersHtml(data, photos, extra);
assert.ok(!/undefined|NaN|\[object|null/.test(html), 'bad token: ' + html.match(/.{40}(undefined|NaN|\[object|null).{40}/)?.[0]);

const order = [...html.matchAll(/<section class="hl-ch[^"]*" id="ch-([a-z]+)"/g)].map(m => m[1]);
assert.deepEqual(order, legs.map(l => l.id), 'chapters are not in trip order');
for (let i = 1; i < legs.length; i++) assert.ok(legs[i].start >= legs[i - 1].end, `${legs[i].id} starts before ${legs[i - 1].id} ends`);
for (const l of legs) for (const s of l.spots || []) {
  if (s.date) assert.ok(s.date >= l.start && s.date <= l.end, `${s.id} is dated outside its stay`);
  if (s.partOf) assert.ok(l.spots.some(x => x.id === s.partOf && x.highlight), `${s.id} belongs to a missing day trip`);
}

const hanoi = html.slice(html.indexOf('id="ch-hanoi"'), html.indexOf('id="ch-halong"'));
assert.ok(hanoi.includes('Day trip from Hanoi'), 'Ninh Binh day trip missing');
assert.ok(hanoi.indexOf('Trang An boat tour') < hanoi.indexOf('Hang Mua lookout'), 'day trip steps out of order');
assert.ok(hanoi.includes('/api/photo?id=p1'), 'own photo not used on its spot');
assert.ok(!html.includes('Suit Select'), 'left-off spot is showing');

const ids = Object.values(H.videosByLeg(data, extra)).flat().map(v => v.id);
assert.equal(ids.length, new Set(ids).size, 'a video is listed twice');
assert.ok(H.ytId(data.trip.heroVideo), 'hero video link is not readable');
console.log('highlights tests passed');
