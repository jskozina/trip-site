/* The highlights front page (trip.mode === "highlights"): a video hero, the route, then one chapter
   per place in trip order, with the full day-by-day itinerary folded underneath.
   Everything comes from trip.json, plus the posted photos and videos that live.js loads. */
(function (root) {
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const part = s => s.split('-').map(Number);
  const dayMon = s => { const [, m, d] = part(s); return `${d} ${MON[m - 1]}`; };
  const range = (a, b) => (!b || a === b) ? dayMon(a) : (part(a)[1] === part(b)[1] ? `${part(a)[2]}–${dayMon(b)}` : `${dayMon(a)} – ${dayMon(b)}`);
  const long = s => { const [y, m, d] = part(s); return `${d} ${MONTH[m - 1]} ${y}`; };
  const nights = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
  const ytId = u => { const m = String(u || '').match(/(?:shorts\/|youtu\.be\/|[?&]v=|embed\/)([\w-]{11})/); return m ? m[1] : ''; };
  const poster = id => `https://i.ytimg.com/vi/${id}/oardefault.jpg`;
  const img = (url, w) => { try { const u = new URL(url); u.searchParams.set('w', w); u.searchParams.set('q', '70'); return u.toString(); } catch (e) { return url; } };
  const photoSrc = p => `/api/photo?id=${encodeURIComponent(p.id)}&size=thumb`;
  const mapsUrl = (s, leg) => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(s.lat != null ? `${s.lat},${s.lng}` : `${s.title}, ${leg.title}`);

  const cities = data => (data.legs || []).filter(l => l.type !== 'transit');

  /* every video, from trip.json and from /post, filed under its place in date order */
  function videosByLeg(data, extra) {
    const out = {}, seen = new Set(), list = cities(data);
    const days = Array.from(new Set(Object.keys(data.videos || {}).concat(Object.keys(extra || {})))).sort();
    days.forEach(day => ((data.videos || {})[day] || []).concat((extra || {})[day] || []).forEach(v => {
      const id = ytId(v.url); if (!id || seen.has(id)) return;
      const leg = v.leg || (list.find(c => day >= c.start && day <= c.end) || {}).id; if (!leg) return;
      seen.add(id); (out[leg] = out[leg] || []).push({ id, url: v.url, title: v.title || 'Video', date: day });
    }));
    return out;
  }

  /* the journey into a place: every transit entry since the previous one */
  function hops(data) {
    const out = []; let moves = [];
    (data.legs || []).forEach(l => { if (l.type === 'transit') moves.push(l); else { out.push({ to: l, moves }); moves = []; } });
    out.push({ to: null, moves });
    return out;
  }
  function hopHtml(h) {
    if (!h.moves.length) return '';
    const modes = Array.from(new Set(h.moves.map(m => String(m.mode || 'Travel').toLowerCase())));
    const words = modes.length > 1 ? modes.slice(0, -1).join(', ') + ' and ' + modes[modes.length - 1] : modes[0];
    const where = h.to ? `to ${h.to.title}` : 'home';
    return `<p class="hl-hop"><span><b>${esc(words.charAt(0).toUpperCase() + words.slice(1))}</b> ${esc(where)} · ${esc(dayMon(h.moves[0].start))}</span></p>`;
  }

  /* a card's picture: your own photo of that spot, else one taken right there that day, else the listed image */
  const km = (a, b) => Math.hypot((a.lat - b.lat) * 111, (a.lng - b.lng) * 111 * Math.cos(a.lat * Math.PI / 180));
  function cardImage(spot, photos, used) {
    const free = photos.filter(p => !used.has(p.id));
    let p = free.find(x => x.spotId === spot.id);
    if (!p && spot.lat != null && spot.date && spot.category !== 'Day trip') {
      p = free.filter(x => x.lat != null && String(x.localTime || '').startsWith(spot.date) && km(spot, x) < 1.6).sort((a, b) => km(spot, a) - km(spot, b))[0];
    }
    if (p) { used.add(p.id); return photoSrc(p); }
    return spot.image ? img(spot.image, 700) : '';
  }
  const byDate = (a, b) => String(a.date || '9').localeCompare(String(b.date || '9'));

  function cardsHtml(leg, photos) {
    const used = new Set(), spots = leg.spots || [];
    const top = spots.filter(s => s.highlight === true && !s.partOf).sort(byDate);
    const singles = top.filter(s => !spots.some(k => k.partOf === s.id));
    const trips = top.filter(s => spots.some(k => k.partOf === s.id));
    const card = s => {
      const src = cardImage(s, photos, used);
      return `<li class="hl-card${src ? '' : ' plain'}">${src ? `<img src="${esc(src)}" alt="${esc(s.title)}" loading="lazy">` : ''}<div><b>${esc(s.title)}</b>${s.date ? `<small>${esc(dayMon(s.date))}</small>` : ''}${s.body ? `<p>${esc(s.body)}</p>` : ''}</div></li>`;
    };
    const dayTrip = t => `<div class="hl-trip"><p class="hl-label">Day trip from ${esc(t.from || leg.title)}${t.date ? ' · ' + esc(dayMon(t.date)) : ''}</p><h3>${esc(t.title.replace(/ day trip$/i, ''))}</h3>${t.body ? `<p>${esc(t.body)}</p>` : ''}<ol class="hl-cards">${spots.filter(k => k.partOf === t.id).map(card).join('')}</ol></div>`;
    return trips.map(dayTrip).join('') + (singles.length ? `<ul class="hl-cards">${singles.map(card).join('')}</ul>` : '');
  }

  function ideasHtml(leg) {
    const list = (leg.spots || []).filter(s => s.highlight === undefined && !s.partOf && (s.status === 'idea' || s.status === 'shortlist'));
    if (!list.length) return '';
    const chip = s => `<a href="${esc(mapsUrl(s, leg))}" target="_blank" rel="noopener">${esc(s.title)}<small>${esc(s.category || '')}</small></a>`;
    const first = list.slice(0, 6), rest = list.slice(6);
    return `<div class="hl-ideas"><p class="hl-label">More ideas</p><div class="hl-chips">${first.map(chip).join('')}</div>${rest.length ? `<details><summary>${rest.length} more</summary><div class="hl-chips">${rest.map(chip).join('')}</div></details>` : ''}</div>`;
  }

  const legPhotos = (leg, photos) => photos.filter(p => p.legId === leg.id || (!p.legId && p.place === leg.title)).sort((a, b) => String(a.takenAt).localeCompare(String(b.takenAt)));
  function photosHtml(mine) {
    if (!mine.length) return '';
    const max = 8, show = mine.slice(0, max);
    return `<p class="hl-label">From the road</p><div class="hl-shots">${show.map((p, i) => {
      const more = i === max - 1 && mine.length > max ? mine.length - max : 0;
      return `<button type="button" data-photo="${esc(p.id)}" aria-label="${esc(p.caption || 'Open photo')}"><img src="${esc(photoSrc(p))}" alt="${esc(p.caption || '')}" loading="lazy">${more ? `<em>+${more}</em>` : ''}</button>`;
    }).join('')}</div>`;
  }

  /* one vertical player; the JS below decides when it plays */
  function playerHtml(key, v) {
    return `<div class="hl-player" data-key="${esc(key)}"><div class="hl-screen"><div class="hl-frame"></div><img class="hl-poster" src="${esc(poster(v.id))}" alt="" loading="lazy">`
      + `<button type="button" class="hl-hit" aria-label="Play ${esc(v.title)}"><i></i></button></div>`
      + `<div class="hl-bar"><span class="hl-cap">${esc(v.title)}</span>`
      + `<span class="hl-ctl"><button type="button" class="hl-pause" aria-label="Play">▶</button><button type="button" class="hl-mute" aria-label="Turn sound on">Sound off</button></span></div></div>`;
  }
  const filmHtml = (key, list, on) => list.length < 2 ? '' : `<div class="hl-film">${list.map((v, i) => `<button type="button" data-film="${esc(key)}" data-i="${i}" class="${i === on ? 'on' : ''}" aria-label="${esc(v.title)}"><img src="${esc(poster(v.id))}" alt="" loading="lazy"><span>${esc(v.title)}</span></button>`).join('')}</div>`;

  function heroHtml(data) {
    const t = data.trip || {}, list = cities(data);
    const countries = new Set(list.map(c => c.country).filter(Boolean)).size;
    const id = ytId(t.heroVideo);
    const title = esc(t.title || '').replace('&amp;', '<em>&amp;</em>');
    return `<header class="hl-hero"><div class="hl-inner"><div class="hl-copy">
      <p class="hl-kicker">${t.depart ? `${esc(long(t.depart))} – ${esc(long(t.return))}` : ''}</p><h1>${title}</h1>${t.tagline ? `<p class="hl-tag">${esc(t.tagline)}</p>` : ''}
      <dl class="hl-stats">${t.depart ? `<div><dt>Nights</dt><dd>${nights(t.depart, t.return)}</dd></div>` : ''}${countries ? `<div><dt>Countries</dt><dd>${countries}</dd></div>` : ''}<div><dt>Places</dt><dd>${list.length}</dd></div></dl>
      <a class="hl-down" href="#route">Follow the route ↓</a></div>
      ${id ? `<div class="hl-stage">${playerHtml('hero', { id, title: heroTitle(data, id) })}</div>` : ''}</div></header>`;
  }
  function heroTitle(data, id) {
    for (const day in data.videos || {}) { const v = data.videos[day].find(x => ytId(x.url) === id); if (v) return v.title; }
    return data.trip.heroTitle || 'From the trip';
  }

  function routeHtml(data) {
    return `<nav class="hl-route" id="route" aria-label="Places in order"><p class="hl-label">The route</p><ol>${cities(data).map((c, i) => `<li><a href="#ch-${esc(c.id)}"><i>${i + 1}</i><span>${esc(c.title)}<small>${esc(range(c.start, c.end))}</small></span></a></li>`).join('')}</ol></nav>`;
  }

  function mediaHtml(leg, vids, on) {
    if (vids.length) return playerHtml(leg.id, vids[on]) + filmHtml(leg.id, vids, on);
    return leg.image ? `<div class="hl-still"><img src="${esc(img(leg.image, 800))}" alt="${esc(leg.title)}" loading="lazy"></div>` : '';
  }
  function bodyHtml(leg, i, photos) {
    const n = nights(leg.start, leg.end);
    return `<p class="hl-no">${String(i + 1).padStart(2, '0')} · ${leg.country ? esc(leg.country) + ' · ' : ''}${esc(range(leg.start, leg.end))} · ${n} night${n === 1 ? '' : 's'}</p>
      <h2>${esc(leg.title)}</h2>${leg.summary ? `<p class="hl-sum">${esc(leg.summary)}</p>` : ''}
      ${cardsHtml(leg, photos)}${photosHtml(photos)}${ideasHtml(leg)}`;
  }
  function chaptersHtml(data, photos, extra) {
    const vids = videosByLeg(data, extra); let i = 0;
    return hops(data).map(h => {
      if (!h.to) return hopHtml(h);
      const leg = h.to, mine = legPhotos(leg, photos || []), k = i++;
      return `${hopHtml(h)}<section class="hl-ch${k % 2 ? ' flip' : ''}" id="ch-${esc(leg.id)}"><div class="hl-media">${mediaHtml(leg, vids[leg.id] || [], 0)}</div><div class="hl-body">${bodyHtml(leg, k, mine)}</div></section>`;
    }).join('');
  }

  const api = { heroHtml, routeHtml, chaptersHtml, videosByLeg, ytId };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }

  /* ---------- the page ---------- */
  const S = { data: null, photos: [], extra: {}, lists: {}, at: {}, players: new Map(), ratios: new Map(), active: null };
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches || !!(navigator.connection && navigator.connection.saveData);
  const state = el => { let p = S.players.get(el); if (!p) S.players.set(el, p = { paused: false, sound: false, frame: null, timer: 0 }); return p; };
  const videoFor = key => key === 'hero' ? { id: ytId(S.data.trip.heroVideo), title: heroTitle(S.data, ytId(S.data.trip.heroVideo)) } : (S.lists[key] || [])[S.at[key] || 0];
  const send = (p, func) => { if (p.frame && p.frame.contentWindow) p.frame.contentWindow.postMessage(JSON.stringify({ event: 'command', func, args: [] }), 'https://www.youtube.com'); };
  function labels(el) {
    const p = state(el), on = !!p.frame && !p.paused;
    const pause = el.querySelector('.hl-pause'), mute = el.querySelector('.hl-mute');
    pause.textContent = on ? '❚❚' : '▶'; pause.setAttribute('aria-label', on ? 'Pause' : 'Play');
    mute.textContent = p.sound ? 'Sound on' : 'Sound off'; mute.setAttribute('aria-label', p.sound ? 'Turn sound off' : 'Turn sound on');
  }
  function play(el) {
    const p = state(el), v = videoFor(el.dataset.key); if (!v || !v.id) return;
    S.players.forEach((q, other) => { if (other !== el) { send(q, 'pauseVideo'); q.sound = false; send(q, 'mute'); if (q.frame) labels(other); } });
    S.active = el; p.paused = false;
    if (!p.frame) {
      const f = document.createElement('iframe');
      f.src = `https://www.youtube.com/embed/${v.id}?enablejsapi=1&autoplay=1&mute=1&loop=1&playlist=${v.id}&controls=0&playsinline=1&rel=0&iv_load_policy=3&disablekb=1&fs=0&origin=${encodeURIComponent(location.origin)}`;
      f.allow = 'autoplay; encrypted-media; picture-in-picture'; f.referrerPolicy = 'strict-origin-when-cross-origin'; f.title = v.title; f.tabIndex = -1;
      f.addEventListener('load', () => f.contentWindow && f.contentWindow.postMessage(JSON.stringify({ event: 'listening', id: el.dataset.key }), 'https://www.youtube.com'));
      el.querySelector('.hl-frame').appendChild(f); p.frame = f; el.classList.add('on');
      p.timer = setTimeout(() => el.classList.add('stuck'), 6000);   // if the phone refuses autoplay, hand over to YouTube's own button
    } else { send(p, 'playVideo'); send(p, p.sound ? 'unMute' : 'mute'); }
    labels(el);
  }
  function pause(el) { const p = state(el); send(p, 'pauseVideo'); p.paused = true; labels(el); }
  function drop(el) {
    const p = S.players.get(el); if (!p || !p.frame) return;
    clearTimeout(p.timer); clearTimeout(p.reveal); p.reveal = 0; p.started = false; p.frame.remove(); p.frame = null; p.sound = false; el.classList.remove('playing', 'stuck', 'on'); labels(el);
    if (S.active === el) S.active = null;
  }
  function sound(el) {
    const p = state(el);
    if (!p.frame || p.paused) play(el);
    p.sound = !p.sound; send(p, p.sound ? 'unMute' : 'mute'); send(p, 'playVideo'); labels(el);
  }
  /* only the player you are actually looking at plays */
  function pick() {
    let best = null, top = 0.6;
    S.ratios.forEach((r, el) => { if (el.isConnected && r >= top) { best = el; top = r; } });
    if (S.active && S.ratios.get(S.active) >= 0.6 && S.ratios.get(S.active) >= top) best = S.active;
    if (best) { if (!state(best).paused && !calm()) { if (S.active !== best || !state(best).frame) play(best); else send(state(best), 'playVideo'); } }
    else if (S.active) send(state(S.active), 'pauseVideo');
  }
  let io = null;
  function watch(scope) {
    if (!('IntersectionObserver' in window)) return;
    io = io || new IntersectionObserver(entries => {
      entries.forEach(e => { const el = e.target.parentElement; if (!el) return; S.ratios.set(el, e.intersectionRatio); if (!e.isIntersecting) drop(el); });
      pick();
    }, { threshold: [0, 0.6, 0.85, 1] });
    scope.querySelectorAll('.hl-screen').forEach(el => io.observe(el));
  }
  function forget(scope) { scope.querySelectorAll('.hl-player').forEach(el => { drop(el); if (io) io.unobserve(el.querySelector('.hl-screen')); S.players.delete(el); S.ratios.delete(el); }); }

  function drawMedia(leg) {
    const box = document.querySelector(`#ch-${leg.id} .hl-media`); if (!box) return;
    forget(box); box.innerHTML = mediaHtml(leg, S.lists[leg.id] || [], S.at[leg.id] || 0); watch(box);
  }
  function setPhotos(list) {
    S.photos = list;
    cities(S.data).forEach((leg, i) => {
      const body = document.querySelector(`#ch-${leg.id} .hl-body`); if (!body) return;
      const open = !!body.querySelector('details[open]');
      body.innerHTML = bodyHtml(leg, i, legPhotos(leg, list));
      if (open) body.querySelector('details').open = true;
    });
  }
  function setVideos(extra) {
    S.extra = extra; const next = videosByLeg(S.data, extra);
    cities(S.data).forEach(leg => {
      const was = JSON.stringify((S.lists[leg.id] || []).map(v => v.id)), now = JSON.stringify((next[leg.id] || []).map(v => v.id));
      S.lists[leg.id] = next[leg.id] || [];
      if (was !== now) { S.at[leg.id] = 0; drawMedia(leg); }
    });
  }

  function init(data, opts) {
    S.data = data; S.lists = videosByLeg(data, {});
    document.body.classList.add('hl');
    const wrap = document.querySelector('.wrap'), cal = document.getElementById('calendarWrap'), map = document.getElementById('mapWrap'), legs = document.getElementById('timeline');
    const make = (tag, cls, html) => { const e = document.createElement(tag); e.className = cls; e.innerHTML = html; return e; };
    const top = make('div', 'hl-top', heroHtml(data) + routeHtml(data));
    const story = make('div', 'hl-story', chaptersHtml(data, [], {}));
    const full = make('section', 'hl-full', '<button type="button" class="hl-toggle" aria-expanded="false"><span>The full itinerary, day by day</span><i>Open</i></button><div class="hl-detail" hidden></div>');
    const footer = document.getElementById('footer');
    wrap.insertBefore(top, wrap.firstChild);
    top.appendChild(map);
    wrap.insertBefore(story, footer); wrap.insertBefore(full, footer);
    const detail = full.querySelector('.hl-detail'), toggle = full.querySelector('.hl-toggle');
    detail.appendChild(cal); detail.appendChild(legs);
    footer.textContent = `${data.trip.title} · December ${String(data.trip.depart || '').slice(0, 4)}`;
    const show = open => {
      detail.hidden = !open; toggle.setAttribute('aria-expanded', String(open)); toggle.querySelector('i').textContent = open ? 'Close' : 'Open';
      if (open && opts && opts.onOpen) opts.onOpen();
    };
    toggle.addEventListener('click', () => show(detail.hidden));
    if ((opts && opts.open) || /^#(leg|item)-/.test(location.hash)) show(true);

    document.addEventListener('click', e => {
      if (e.target.closest('[data-photo]')) { S.players.forEach((p, el) => { if (p.frame) pause(el); }); return; }
      const film = e.target.closest('[data-film]');
      if (film) {
        const key = film.dataset.film, leg = cities(data).find(c => c.id === key); S.at[key] = +film.dataset.i; drawMedia(leg);
        const el = document.querySelector(`#ch-${key} .hl-player`); S.ratios.set(el, 1); play(el); return;
      }
      const el = e.target.closest('.hl-player'); if (!el) return;
      const p = state(el);
      if (e.target.closest('.hl-pause')) { if (p.frame && !p.paused) pause(el); else play(el); }
      else if (e.target.closest('.hl-mute')) sound(el);
      else if (e.target.closest('.hl-hit')) play(el);
    });
    window.addEventListener('message', e => {
      if (e.origin !== 'https://www.youtube.com') return;
      let m; try { m = JSON.parse(e.data); } catch (x) { return; }
      const st = m.event === 'onStateChange' ? m.info : (m.info && m.info.playerState);
      if (st !== 1 && st !== 2) return;
      S.players.forEach((p, el) => {
        if (!p.frame || p.frame.contentWindow !== e.source) return;
        if (st === 2) {   // paused by a tap on the video itself: leave it paused
          if (p.started && S.active === el && !document.hidden && S.ratios.get(el) >= 0.6) { p.paused = true; labels(el); }
          return;
        }
        clearTimeout(p.timer); el.classList.remove('stuck'); p.paused = false; p.started = true; labels(el);
        // the still stays up for a moment so YouTube's opening title has gone before the video shows
        if (!p.reveal) p.reveal = setTimeout(() => el.classList.add('playing'), 1500);
      });
    });
    document.addEventListener('visibilitychange', () => { if (!S.active) return; if (document.hidden) send(state(S.active), 'pauseVideo'); else pick(); });
    watch(wrap);
  }

  root.TripHighlights = Object.assign(api, { init, setPhotos, setVideos });
})(typeof window !== 'undefined' ? window : globalThis);
