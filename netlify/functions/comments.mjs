// GET    /api/comments            -> { photoId: [ {id, name, text, at} ] } for every photo that has comments
// POST   /api/comments?id=PHOTO   -> add a comment {name, text}. Open to anyone with the link (family).
// DELETE /api/comments?id=PHOTO&cid=COMMENT -> remove one (needs the upload token)
import { getStore } from '@netlify/blobs';
const tokenOk = (got, want) => !!want && typeof got === 'string' && got.trim().toLowerCase() === String(want).trim().toLowerCase();

export const config = { path: '/api/comments' };

const json = (body, status = 200, extra = {}) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...extra }
});
const clean = (s, max) => String(s || '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

export default async (req) => {
  const store = getStore({ name: 'photos', consistency: 'strong' });
  const url = new URL(req.url);
  const id = (url.searchParams.get('id') || '').replace(/[^a-z0-9-]/gi, '');

  if (req.method === 'POST') {
    let body; try { body = await req.json(); } catch { return json({ error: 'Bad request' }, 400); }
    if (body.website) return json({ ok: true });                       // honeypot: bots fill this, people never see it
    const name = clean(body.name, 30), text = clean(body.text, 500);
    if (!id || !name || !text) return json({ error: 'Add your name and a comment' }, 400);
    const index = (await store.get('index.json', { type: 'json' })) || [];
    if (!index.some(p => p.id === id)) return json({ error: 'That photo is gone' }, 404);
    const list = (await store.get(`cm/${id}.json`, { type: 'json' })) || [];
    if (list.length >= 150) return json({ error: 'Too many comments on this one' }, 429);
    const last = list[list.length - 1];
    if (last && last.name === name && last.text === text) return json({ ok: true, comments: list });   // double tap
    list.push({ id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, name, text, at: new Date().toISOString() });
    await store.setJSON(`cm/${id}.json`, list);
    return json({ ok: true, comments: list });
  }

  if (req.method === 'DELETE') {
    if (!tokenOk(req.headers.get('x-trip-token'), process.env.UPLOAD_TOKEN)) return json({ error: 'Not allowed' }, 401);
    const cid = (url.searchParams.get('cid') || '').replace(/[^a-z0-9-]/gi, '');
    const list = (await store.get(`cm/${id}.json`, { type: 'json' })) || [];
    const next = list.filter(c => c.id !== cid);
    if (next.length) await store.setJSON(`cm/${id}.json`, next); else await store.delete(`cm/${id}.json`);
    return json({ ok: true, comments: next });
  }

  const out = {};
  const { blobs } = await store.list({ prefix: 'cm/' });
  await Promise.all(blobs.map(async b => {
    const pid = b.key.slice(3, -5);
    const list = await store.get(b.key, { type: 'json' });
    if (Array.isArray(list) && list.length) out[pid] = list;
  }));
  return json(out, 200, { 'cache-control': 'public, max-age=10' });
};
