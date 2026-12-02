// GET /api/photos            -> list of photo records (newest first)
// GET /api/photo?id=..&size=thumb|full -> the image
// DELETE /api/photos?id=..   -> remove a photo (needs the upload token)
import { getStore } from '@netlify/blobs';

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

  if (req.method === 'DELETE') {
    if (req.headers.get('x-trip-token') !== process.env.UPLOAD_TOKEN || !process.env.UPLOAD_TOKEN) return json({ error: 'Not allowed' }, 401, { 'cache-control': 'no-store' });
    const id = (url.searchParams.get('id') || '').replace(/[^a-z0-9-]/gi, '');
    const index = (await store.get('index.json', { type: 'json' })) || [];
    await store.setJSON('index.json', index.filter(p => p.id !== id));
    await store.delete(`img/${id}.jpg`); await store.delete(`th/${id}.jpg`);
    return json({ ok: true }, 200, { 'cache-control': 'no-store' });
  }

  const index = (await store.get('index.json', { type: 'json' })) || [];
  index.sort((a, b) => String(b.takenAt).localeCompare(String(a.takenAt)));
  return json(index);
};
