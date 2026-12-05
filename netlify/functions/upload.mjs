// POST /api/upload  (multipart: image, thumb, caption, lat, lng, takenAt, place, grade)
// Header x-trip-token must match the UPLOAD_TOKEN environment variable on Netlify.
import { getStore } from '@netlify/blobs';
const tokenOk = (got, want) => !!want && typeof got === 'string' && got.trim().toLowerCase() === String(want).trim().toLowerCase();

export const config = { path: '/api/upload' };

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export default async (req) => {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  const expected = process.env.UPLOAD_TOKEN;
  if (!expected) return json({ error: 'UPLOAD_TOKEN is not set on Netlify yet' }, 503);
  if (!tokenOk(req.headers.get('x-trip-token'), expected)) return json({ error: 'Wrong token' }, 401);

  let form;
  try { form = await req.formData(); } catch { return json({ error: 'Bad upload' }, 400); }
  const image = form.get('image'), thumb = form.get('thumb');
  if (!image || typeof image === 'string') return json({ error: 'No image' }, 400);
  if (image.size > 5_500_000) return json({ error: 'Image too big, resize first' }, 413);

  const num = k => { const v = parseFloat(form.get(k)); return Number.isFinite(v) ? v : null; };
  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const store = getStore({ name: 'photos', consistency: 'strong' });
  await store.set(`img/${id}.jpg`, await image.arrayBuffer());
  await store.set(`th/${id}.jpg`, await (thumb && typeof thumb !== 'string' ? thumb : image).arrayBuffer());

  const rec = {
    id,
    caption: String(form.get('caption') || '').slice(0, 400),
    place: String(form.get('place') || '').slice(0, 80),
    legId: String(form.get('legId') || '').slice(0, 60),
    by: String(form.get('by') || '').slice(0, 30),
    spotId: String(form.get('spotId') || '').slice(0, 60),          // a spot from the itinerary, if one was picked
    spotNote: String(form.get('spotNote') || '').slice(0, 120),     // the name jotted down for a spot that is not on the list yet
    lat: num('lat'), lng: num('lng'),
    takenAt: String(form.get('takenAt') || new Date().toISOString()),   // ISO instant (UTC)
    localTime: String(form.get('localTime') || ''),                       // "2026-12-05 14:30" where it was taken
    w: num('w'), h: num('h'),
    postedAt: new Date().toISOString()
  };
  const index = (await store.get('index.json', { type: 'json' })) || [];
  index.push(rec);
  await store.setJSON('index.json', index);
  return json({ ok: true, photo: rec });
};
