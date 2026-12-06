// GET    /api/videos          -> [ { id, date, title, url, vertical, leg } ] for every posted day video
// POST   /api/videos          -> add one {url, date, title, vertical, leg} (needs the upload token)
// DELETE /api/videos?id=..    -> remove one (needs the upload token)
import { getStore } from '@netlify/blobs';
const tokenOk = (got, want) => !!want && typeof got === 'string' && got.trim().toLowerCase() === String(want).trim().toLowerCase();

export const config = { path: '/api/videos' };

const json = (body, status = 200, extra = {}) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=10', ...extra }
});
const NO = { 'cache-control': 'no-store' };
const clean = (s, max) => String(s || '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const ytId = (u) => { const m = String(u || '').match(/^https?:\/\/(?:www\.|m\.)?(?:youtube\.com|youtu\.be)\/(?:shorts\/|embed\/|watch\?(?:[^#]*&)?v=)?([\w-]{11})(?:[?&#/]|$)/); return m ? m[1] : ''; };

export default async (req) => {
  const store = getStore({ name: 'photos', consistency: 'strong' });
  const url = new URL(req.url);
  const list = (await store.get('videos.json', { type: 'json' })) || [];

  if (req.method === 'POST') {
    if (!tokenOk(req.headers.get('x-trip-token'), process.env.UPLOAD_TOKEN)) return json({ error: 'Wrong posting code' }, 401, NO);
    let body; try { body = await req.json(); } catch { return json({ error: 'Bad request' }, 400, NO); }
    const id = ytId(String(body.url || '').trim());
    if (!id) return json({ error: 'That does not look like a YouTube link' }, 400, NO);
    const date = String(body.date || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return json({ error: 'Pick a day' }, 400, NO);
    if (list.length >= 300) return json({ error: 'Too many videos' }, 429, NO);
    const vertical = !!body.vertical;
    const rec = {
      id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`,
      date, title: clean(body.title, 80) || 'Video', vertical,
      url: vertical ? `https://www.youtube.com/shorts/${id}` : `https://www.youtube.com/watch?v=${id}`,
      leg: clean(body.leg, 60).replace(/[^a-z0-9-]/gi, '')
    };
    if (list.some(v => v.date === date && v.url === rec.url)) return json({ ok: true, video: list.find(v => v.date === date && v.url === rec.url) }, 200, NO);
    list.push(rec);
    await store.setJSON('videos.json', list);
    return json({ ok: true, video: rec }, 200, NO);
  }

  if (req.method === 'DELETE') {
    if (!tokenOk(req.headers.get('x-trip-token'), process.env.UPLOAD_TOKEN)) return json({ error: 'Wrong posting code' }, 401, NO);
    const id = (url.searchParams.get('id') || '').replace(/[^a-z0-9-]/gi, '');
    await store.setJSON('videos.json', list.filter(v => v.id !== id));
    return json({ ok: true }, 200, NO);
  }

  return json(list.slice().sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id)));
};
