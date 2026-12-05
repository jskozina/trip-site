// GET /api/photos            -> list of photo records (newest first)
// GET /api/photo?id=..&size=thumb|full -> the image
// DELETE /api/photos?id=..   -> remove a photo (needs the upload token)
// PATCH  /api/photos?id=..   -> change place, spot, caption or who posted it (needs the upload token)
import { getStore } from '@netlify/blobs';
const tokenOk = (got, want) => !!want && typeof got === 'string' && got.trim().toLowerCase() === String(want).trim().toLowerCase();

export const config = { path: ['/api/photos', '/api/photo'] };

const json = (body, status = 200, extra = {}) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=10', ...extra }
});

export default async (req) => {
  const store = getStore({ name: 'photos', consistency: 'strong' });
  const url = new URL(req.url);

  if (url.pathname === '/api/photo') {
    const id = (url.searchParams.get('id') || '').replace(/[^a-z0-9-]/gi, '');
    const size = url.searchParams.get('size') === 'thumb' ? 'th' : 'img';
    const data = await store.get(`${size}/${id}.jpg`, { type: 'arrayBuffer' });
    if (!data) return new Response('Not found', { status: 404 });
    return new Response(data, { headers: { 'content-type': 'image/jpeg', 'cache-control': 'public, max-age=31536000, immutable' } });
  }

  if (req.method === 'PATCH') {
    if (!tokenOk(req.headers.get('x-trip-token'), process.env.UPLOAD_TOKEN)) return json({ error: 'Not allowed' }, 401, { 'cache-control': 'no-store' });
    const id = (url.searchParams.get('id') || '').replace(/[^a-z0-9-]/gi, '');
    let body; try { body = await req.json(); } catch { return json({ error: 'Bad request' }, 400, { 'cache-control': 'no-store' }); }
    const index = (await store.get('index.json', { type: 'json' })) || [];
    const rec = index.find(p => p.id === id);
    if (!rec) return json({ error: 'Not found' }, 404, { 'cache-control': 'no-store' });
    for (const [k, max] of [['place', 80], ['legId', 60], ['caption', 400], ['by', 30], ['spotId', 60], ['spotNote', 120]]) if (typeof body[k] === 'string') rec[k] = body[k].slice(0, max);
    for (const k of ['lat', 'lng']) if (body[k] === null || Number.isFinite(body[k])) rec[k] = body[k];
    await store.setJSON('index.json', index);
    return json({ ok: true, photo: rec }, 200, { 'cache-control': 'no-store' });
  }

  if (req.method === 'DELETE') {
    if (!tokenOk(req.headers.get('x-trip-token'), process.env.UPLOAD_TOKEN)) return json({ error: 'Not allowed' }, 401, { 'cache-control': 'no-store' });
    const id = (url.searchParams.get('id') || '').replace(/[^a-z0-9-]/gi, '');
    const index = (await store.get('index.json', { type: 'json' })) || [];
    await store.setJSON('index.json', index.filter(p => p.id !== id));
    await store.delete(`img/${id}.jpg`); await store.delete(`th/${id}.jpg`); await store.delete(`cm/${id}.json`);
    return json({ ok: true }, 200, { 'cache-control': 'no-store' });
  }

  const index = (await store.get('index.json', { type: 'json' })) || [];
  index.sort((a, b) => String(b.takenAt).localeCompare(String(a.takenAt)));
  return json(index);
};
