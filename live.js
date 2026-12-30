/* Live trip view. Needs live-core.js (TripCore) and Leaflet. Call TripLive.init(tripData). */
(function () {
  const C = window.TripCore;
  const $ = (s, r) => (r || document).querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const S = { photos: [], comments: {}, extraVideos: {}, wx: {}, filter: 'all' };

  /* ---------- icons ---------- */
  const WX = {
    sun: '<circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6"/>',
    partly: '<circle cx="8.5" cy="8.5" r="3"/><path d="M8.5 2.5v1.2M2.5 8.5h1.2M4.3 4.3l.9.9M12.7 4.3l-.9.9"/><path d="M8 20h9.5a3.6 3.6 0 0 0 .4-7.2A5 5 0 0 0 8.3 13 3.5 3.5 0 0 0 8 20Z"/>',
    cloud: '<path d="M6.5 19h11a4 4 0 0 0 .5-8 6 6 0 0 0-11.5 1.2A3.5 3.5 0 0 0 6.5 19Z"/>',
    fog: '<path d="M6.5 14h11a4 4 0 0 0 .5-8 6 6 0 0 0-11.5 1.2A3.5 3.5 0 0 0 6.5 14Z"/><path d="M4 17.5h16M7 21h10"/>',
    rain: '<path d="M6.5 14h11a4 4 0 0 0 .5-8 6 6 0 0 0-11.5 1.2A3.5 3.5 0 0 0 6.5 14Z"/><path d="M8 17.5l-1 3M12 17.5l-1 3M16 17.5l-1 3"/>',
    snow: '<path d="M6.5 14h11a4 4 0 0 0 .5-8 6 6 0 0 0-11.5 1.2A3.5 3.5 0 0 0 6.5 14Z"/><path d="M8 18v.01M12 20v.01M16 18v.01M10 21v.01M14 17.5v.01"/>',
    storm: '<path d="M6.5 13h11a4 4 0 0 0 .5-8 6 6 0 0 0-11.5 1.2A3.5 3.5 0 0 0 6.5 13Z"/><path d="M12 14l-2.5 4h3.5L11 22"/>',
    plane: '<path d="M22 2 11 13"/><path d="M22 2 15 22 11 13 2 9 22 2Z"/>'
  };
  const ico = (k, cls) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${cls ? ` class="${cls}"` : ''}>${WX[k] || WX.cloud}</svg>`;
  const PLANE_SVG = '<svg viewBox="0 0 24 24"><path d="M12 1.5c.9 0 1.5.9 1.5 2v6.4l8 4.6v2.2l-8-2.2v4.3l2.2 1.7v1.7L12 20.6 8.3 22.2v-1.7l2.2-1.7v-4.3l-8 2.2v-2.2l8-4.6V3.5c0-1.1.6-2 1.5-2Z"/></svg>';

  /* ---------- helpers ---------- */
  const now = () => (window.__NOW__ != null ? window.__NOW__ : Date.now());
  const clock = (ms, tz, sec) => {
    try { return new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', second: sec ? '2-digit' : undefined, hourCycle: 'h23' }).format(ms); } catch (e) { return '--:--'; }
  };
  const dayLabel = (ms, tz) => { try { return new Intl.DateTimeFormat('en-AU', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short' }).format(ms); } catch (e) { return ''; } };
  const tzAbbr = (ms, tz) => { try { const p = new Intl.DateTimeFormat('en-GB', { timeZone: tz, timeZoneName: 'short' }).formatToParts(ms).find(x => x.type === 'timeZoneName'); return p ? p.value : ''; } catch (e) { return ''; } };
  const dRange = (a, b) => {
    const A = a.split('-').map(Number), B = (b || a).split('-').map(Number);
    return (a === b || !b) ? `${A[2]} ${MONTHS[A[1] - 1]}` : (A[1] === B[1] ? `${A[2]}–${B[2]} ${MONTHS[B[1] - 1]}` : `${A[2]} ${MONTHS[A[1] - 1]} – ${B[2]} ${MONTHS[B[1] - 1]}`);
  };
  const temp = n => n == null ? '–' : Math.round(n) + '°';
  const resizeImg = (url, w) => { try { const u = new URL(url); u.searchParams.set('w', w); u.searchParams.set('q', '70'); u.searchParams.set('auto', 'format'); return u.toString(); } catch (e) { return url; } };

  /* ---------- weather (Open-Meteo, no key) ---------- */
  async function loadWeather(points) {
    const key = 'trip-wx-v1:' + points.map(p => p.key + p.lat.toFixed(2) + p.lng.toFixed(2)).join('|');
    try { const c = JSON.parse(localStorage.getItem(key)); if (c && Date.now() - c.at < 20 * 60e3) return c.data; } catch (e) {}
    const url = 'https://api.open-meteo.com/v1/forecast?latitude=' + points.map(p => p.lat.toFixed(3)).join(',') + '&longitude=' + points.map(p => p.lng.toFixed(3)).join(',')
      + '&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset&timezone=auto&forecast_days=16';
    const res = await fetch(url);
    if (!res.ok) throw new Error('weather ' + res.status);
    let body = await res.json();
    if (!Array.isArray(body)) body = [body];
    const out = {};
    points.forEach((p, i) => {
      const b = body[i]; if (!b || !b.current) return;
      const daily = {};
      (b.daily.time || []).forEach((t, k) => { daily[t] = { code: b.daily.weather_code[k], max: b.daily.temperature_2m_max[k], min: b.daily.temperature_2m_min[k], sunrise: b.daily.sunrise[k], sunset: b.daily.sunset[k] }; });
      out[p.key] = { cur: { temp: b.current.temperature_2m, app: b.current.apparent_temperature, code: b.current.weather_code, wind: b.current.wind_speed_10m, day: b.current.is_day }, daily, tz: b.timezone };
    });
    try { localStorage.setItem(key, JSON.stringify({ at: Date.now(), data: out })); } catch (e) {}
    return out;
  }

  /* ---------- state ---------- */
  function refreshState() {
    S.state = C.resolveNow(S.model, now());
    S.next = C.nextUp(S.model, now());
  }
  const cityById = id => S.model.cities.find(c => c.leg.id === id);
  const cityIndex = id => { const c = cityById(id); return c ? c.idx : -1; };

  function tripDay(st) {
    const t = S.model.trip; if (!t.depart) return null;
    const tz = st.tz || S.model.homeTz;
    const today = C.localParts(now(), tz).date;
    const A = Date.parse(t.depart + 'T00:00:00Z'), B = Date.parse(t.return + 'T00:00:00Z'), T = Date.parse(today + 'T00:00:00Z');
    const total = Math.round((B - A) / 864e5) + 1;
    const n = Math.round((T - A) / 864e5) + 1;
    return { n: Math.min(Math.max(n, 0), total), total, before: n < 1, after: n > total };
  }

  /* ---------- hero card ---------- */
  function wxFor(st) {
    if (st.kind === 'city') { const w = S.wx['leg:' + st.leg.id]; return w ? { w } : null; }
    if (st.kind === 'before' || st.kind === 'after') { const w = S.wx.now; return w ? { w } : null; }
    return null;
  }
  function wxBlock(st) {
    const f = wxFor(st); if (!f) return '';
    const { w } = f, [label, key] = C.wmo(w.cur.code);
    const today = w.daily[C.localParts(now(), st.tz).date];
    const sun = today ? `<span class="s">↑ ${esc(today.sunrise.slice(11))} · ↓ ${esc(today.sunset.slice(11))}</span>` : '';
    return `<div class="kv"><span class="k">Weather</span><div class="wx">${ico(key)}<div class="t">${temp(w.cur.temp)}</div><div class="c">${esc(label)}<br>${today ? `H ${temp(today.max)} · L ${temp(today.min)}` : ''}</div></div>${sun ? `<div class="v" style="margin-top:6px">${sun}</div>` : ''}</div>`;
  }
  function nextBlock() {
    const n = S.next[0]; if (!n) return '';
    const when = C.fmtDelta(n.at - now());
    const at = `${dayLabel(n.at, n.tz)}${n.time ? ' · ' + n.time : ''}`;
    return `<div class="nc-sep"></div><div class="nc-next"><span class="lb2">Next up · in ${esc(when)}</span><b>${esc(n.title)}</b><br><span style="color:var(--muted)">${esc(at)}</span></div>`;
  }
  function dayBlock(st) {
    const td = tripDay(st); if (!td) return '';
    const txt = td.before ? 'Trip not started' : td.after ? 'Trip complete' : `Day ${td.n} of ${td.total}`;
    const pct = td.before ? 0 : Math.min(100, (td.n - 0.5) / td.total * 100);
    return `<div class="kv" style="margin-top:12px"><span class="k">${esc(txt)}</span><div class="bar trip"><i style="width:${pct}%"></i></div></div>`;
  }
  const homeClock = () => S.model.homeTz ? `Home ${esc(clock(now(), S.model.homeTz))}` : '';

  /* the day's soundtrack: three albums in the order of the day, each an Apple Music link that opens in the app on a phone */
  function musicBlock(st) {
    const m = (S.data.music || {})[C.localParts(now(), st.tz || S.model.homeTz).date]; if (!m || !(m.albums || []).length) return '';
    return `<div class="nc-sep"></div><div class="sndtrk"><span class="lb2">Today's soundtrack${m.note ? ' · ' + esc(m.note) : ''}</span>${m.albums.map(a => `<a class="sd" href="${esc(a.url)}" target="_blank" rel="noopener">${a.art ? `<img src="${esc(a.art)}" alt="" loading="lazy">` : ''}<span><small>${esc(a.when || '')}</small><b>${esc(a.title)}</b><i>${esc(a.artist)}</i></span></a>`).join('')}</div>`;
  }
  function nowCardHtml() {
    const st = S.state, t = now();
    let pill = '', place = '', body = '';
    const clk = tz => `<div class="kv"><span class="k">Local time · ${esc(tzAbbr(t, tz))}</span><span class="v big" data-clk="${esc(tz)}" data-sec="1">${esc(clock(t, tz, true))}</span><span class="v"><span class="s">${esc(dayLabel(t, tz))} · ${homeClock()}</span></span></div>`;
    if (st.kind === 'city') {
      pill = '<span class="live-pill"><i></i>Here now</span>';
      place = esc(st.leg.title) + (st.leaving ? `<span class="now-leaving">${st.leaving.today ? 'Leaving for' : 'On the way to'} ${esc(st.leaving.toName)}${st.leaving.today ? ' today' : ''}</span>` : '');
      body = `<div class="now-grid">${clk(st.tz)}${wxBlock(st)}</div>${dayBlock(st)}${nextBlock()}`;
    } else if (st.kind === 'moving') {
      const m = st.move, flight = C.isFlight(m.t);
      pill = `<span class="live-pill air"><i></i>${flight ? 'In the air' : 'On the move'}</span>`;
      place = `${esc(m.fromName)} <span style="color:var(--faint)">→</span> ${esc(m.toName)}`;
      const remain = C.fmtDelta(m.arr - t);
      const dist = Math.round(C.distKm(st.pos, m.to));
      body = `<div class="nc-flight"><div class="route"><span>${esc(m.t.from || '')}</span><span class="line"><span style="position:absolute;left:${(st.progress * 100).toFixed(1)}%;top:0">${ico('plane')}</span></span><span>${esc(m.t.to || '')}</span></div>
        <div class="bar"><i style="width:${(st.progress * 100).toFixed(1)}%"></i></div></div>
        <div class="now-grid" style="margin-top:12px">
          <div class="kv"><span class="k">${esc(m.t.flightNo || m.t.mode || 'Travel')}</span><span class="v">${Math.round(st.progress * 100)}% there</span><span class="v"><span class="s">${dist.toLocaleString()} km to go</span></span></div>
          <div class="kv"><span class="k">Lands in</span><span class="v big" style="font-size:22px">${esc(remain)}</span><span class="v"><span class="s">${m.est ? 'estimated' : esc(clock(m.arr, m.toTz) + ' local')}</span></span></div>
        </div><p class="hero-note">${m.est ? 'Position is estimated from the schedule.' : 'Position follows the schedule.'}</p>${nextBlock()}`;
    } else if (st.kind === 'layover') {
      pill = '<span class="live-pill idle"><i></i>Layover</span>';
      place = esc(st.atName);
      const b = st.nextMove;
      body = `<div class="now-grid">${clk(st.tz)}<div class="kv"><span class="k">Next flight</span><span class="v">${esc(b.t.flightNo || b.t.title)}</span><span class="v"><span class="s">leaves in ${esc(C.fmtDelta(b.dep - t))}</span></span></div></div>${dayBlock(st)}`;
    } else if (st.kind === 'before') {
      pill = '<span class="live-pill idle"><i></i>Not yet</span>';
      place = `Leaving in ${esc(C.fmtDelta(st.startsInMs))}`;
      body = `<div class="now-grid">${clk(st.tz)}${wxBlock(st)}</div>${dayBlock(st)}${nextBlock()}`;
    } else {
      pill = '<span class="live-pill idle"><i></i>Trip complete</span>';
      place = 'Home';
      body = `<div class="now-grid">${clk(st.tz)}${wxBlock(st)}</div>`;
    }
    return `${pill}<h2 class="now-place">${place}</h2>${body}${musicBlock(st)}`;
  }

  function updateCard(full) {
    const card = $('#nowCard'); if (!card) return;
    if (full) { const min = card.classList.contains('min'); card.innerHTML = nowCardHtml(); card.classList.toggle('min', min); }
    document.querySelectorAll('[data-clk]').forEach(el => { el.textContent = clock(now(), el.dataset.clk, !!el.dataset.sec); });
  }

  /* ---------- map ---------- */
  const PRI = { flight: 5, train: 4, bus: 3, ferry: 3, car: 1, transfer: 0 };
  const pri = m => { const x = (m.t.mode || '').toLowerCase(); for (const k in PRI) if (x.includes(k)) return PRI[k]; return 0; };

  function buildMap() {
    const L = window.L; if (!L) return;
    const map = S.map = L.map('heroMap', { zoomControl: false, scrollWheelZoom: false, zoomSnap: 0.25 });
    L.control.zoom({ position: 'topleft' }).addTo(map);
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', { attribution: 'Tiles &copy; Esri', maxZoom: 18 }).addTo(map);
    S.layers = { route: L.layerGroup().addTo(map), pins: L.layerGroup().addTo(map), photos: L.layerGroup().addTo(map) };
    S.me = L.marker([0, 0], { zIndexOffset: 1000, keyboard: false }).addTo(map);
    S.model.cities.forEach((c, i) => {
      const icon = L.divIcon({ className: '', html: `<div class="pin" data-pin="${esc(c.leg.id)}">${i + 1}</div>`, iconSize: [26, 26], iconAnchor: [13, 13] });
      L.marker([c.leg.lat, c.leg.lng], { icon }).addTo(S.layers.pins).on('click', () => scrollToLeg(c.leg.id));
    });
    const seen = {};
    S.model.moves.forEach(m => [m.t.from, m.t.to].forEach(code => {
      if (!code || seen[code] || !S.model.A[code]) return; seen[code] = 1;
      const a = S.model.A[code];
      L.marker([a.lat, a.lng], { icon: L.divIcon({ className: '', html: `<div class="apdot">${esc(code)}</div>`, iconSize: [50, 14], iconAnchor: [4, 7] }), interactive: false, keyboard: false }).addTo(S.layers.pins);
    }));
    drawRoute(); placeMe(); focusNow(false);
  }

  function drawRoute() {
    const L = window.L; S.layers.route.clearLayers();
    const groups = {};
    S.model.moves.forEach(m => { if (m.from && m.to) { const k = (m.prevId || '') + '|' + (m.nextId || ''); (groups[k] = groups[k] || []).push(m); } });
    const t = now(), st = S.state;
    Object.values(groups).forEach(g => {
      const top = Math.max(...g.map(pri));
      g.filter(m => pri(m) === top && C.distKm(m.from, m.to) > 15).forEach(m => {
        const pts = (C.isFlight(m.t) ? C.gcPath(m.from, m.to, 72) : [m.from, m.to]).map(p => [p.lat, p.lng]);
        const done = m.arr != null ? t >= m.arr : (st.kind === 'city' && cityIndex(m.nextId) <= cityIndex(st.leg.id)) || st.kind === 'after';
        const solid = { color: '#B5451B', weight: 3.5, opacity: .95, lineCap: 'round' }, dash = { color: '#1E2126', weight: 2.5, opacity: .5, dashArray: '2 9', lineCap: 'round' };
        if (st.kind === 'moving' && st.move === m) {
          const k = Math.max(1, Math.round(st.progress * (pts.length - 1)));
          L.polyline(pts.slice(0, k + 1), solid).addTo(S.layers.route);
          L.polyline(pts.slice(k), dash).addTo(S.layers.route);
        } else L.polyline(pts, done ? solid : dash).addTo(S.layers.route);
      });
    });
  }

  function placeMe() {
    const L = window.L, st = S.state; if (!S.me || !st.pos) return;
    S.me.setLatLng([st.pos.lat, st.pos.lng]);
    if (st.kind === 'moving' && C.isFlight(st.move.t)) {
      S.me.setIcon(L.divIcon({ className: '', html: `<div class="plane" style="transform:rotate(${st.heading.toFixed(0)}deg)">${PLANE_SVG}</div>`, iconSize: [34, 34], iconAnchor: [17, 17] }));
    } else S.me.setIcon(L.divIcon({ className: '', html: '<div class="me"></div>', iconSize: [22, 22], iconAnchor: [11, 11] }));
    document.querySelectorAll('.pin').forEach(p => p.classList.toggle('here', st.kind === 'city' && p.dataset.pin === st.leg.id));
  }

  function flyTo(ll, zoom, animate) {
    const map = S.map; if (!map) return;
    const c = window.L.latLng(ll);
    if (animate === false) map.setView(c, zoom, { animate: false }); else map.flyTo(c, zoom, { duration: 1.6 });
  }
  function focusNow(animate) {
    const st = S.state, L = window.L;
    if (st.kind === 'moving') {
      const m = st.move, b = L.latLngBounds([[m.from.lat, m.from.lng], [m.to.lat, m.to.lng]]);
      flyTo(st.pos, Math.max(2.5, Math.min(S.map.getBoundsZoom(b, false, [60, 60]), 6) - 0.5), animate);
    } else if (st.kind === 'layover') flyTo(st.pos, 9, animate);
    else if (st.kind === 'city') flyTo(st.pos, 11.5, animate);
    else flyTo(st.pos, 8, animate);
    setToggle('now');
  }
  function focusTrip() {
    const L = window.L, pts = [];
    S.model.cities.forEach(c => pts.push([c.leg.lat, c.leg.lng]));
    S.model.moves.forEach(m => { if (C.isFlight(m.t) && m.from && m.to) pts.push([m.from.lat, m.from.lng], [m.to.lat, m.to.lng]); });
    S.map.flyToBounds(L.latLngBounds(pts), { duration: 1.6, padding: [30, 30] });
    setToggle('trip');
  }
  function setToggle(k) { S.view = k; const b = $('#viewToggle'); if (b) b.textContent = k === 'trip' ? 'Zoom to now' : 'Whole trip'; }

  /* ---------- sections ---------- */
  function buildHero() {
    const sec = document.createElement('section');
    sec.className = 'nowsec'; sec.id = 'hero';
    sec.innerHTML = `<div class="label-row"><p class="section-label">Now</p><button class="lnk" id="viewToggle" type="button">Whole trip</button></div>
      <div class="now-layout"><div id="heroMap" aria-label="Map showing where the trip is right now"></div><div class="now-card" id="nowCard" aria-live="polite"></div></div><div class="leg-photos" id="nowPhotos"></div>`;
    return sec;
  }

  function localLabel(p) {
    const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}:\d{2})/.exec(p.localTime || ''); if (!m) return '';
    return `${+m[3]} ${MONTHS[+m[2] - 1]}, ${m[4]}`;
  }
  // a photo can sit on a listed spot (spotId) or carry a jotted name for a spot that is not on the list yet (spotNote)
  const spotIndex = () => {
    if (S._spots) return S._spots;
    const m = {}; S.model.cities.forEach(c => (c.leg.stays || []).concat(c.leg.spots || []).forEach(x => { m[x.id] = { id: x.id, title: x.title, legId: c.leg.id, cat: x.category || 'Stay' }; }));
    return (S._spots = m);
  };
  const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  function spotOf(p) {
    const idx = spotIndex(); if (p.spotId && idx[p.spotId]) return idx[p.spotId];
    const n = norm(p.spotNote);                                  // once a jotted name is added to the itinerary it links up by itself
    if (n.length >= 4) return Object.values(idx).find(s => (!p.legId || s.legId === p.legId) && (norm(s.title) === n || (n.length >= 5 && norm(s.title).includes(n)))) || null;
    return null;
  }
  const spotLabel = p => { const s = spotOf(p); return s ? s.title : (p.spotNote || ''); };
  const spotOptions = (legId, cur) => {
    const c = S.model.cities.find(x => x.leg.id === legId);
    if (!c) return '<option value="">No spot</option>';
    const groups = {}; (c.leg.stays || []).forEach(x => (groups.Stay = groups.Stay || []).push(x)); (c.leg.spots || []).forEach(x => (groups[x.category || 'Other'] = groups[x.category || 'Other'] || []).push(x));
    return '<option value="">Which spot? (optional)</option>' + Object.entries(groups).map(([g, a]) => `<optgroup label="${esc(g)}">${a.map(x => `<option value="${esc(x.id)}" ${cur === x.id ? 'selected' : ''}>${esc(x.title)}</option>`).join('')}</optgroup>`).join('');
  };
  const photoMeta = (p, withPlace) => [p.by, spotLabel(p), withPlace ? p.place : '', localLabel(p)].filter(Boolean).join(' · ');
  const ownerToken = () => { try { return localStorage.getItem('trip-post-token') || ''; } catch (e) { return ''; } };
  const nComments = id => (S.comments[id] || []).length;
  const thumbBtn = p => `<button class="lp" type="button" data-photo="${esc(p.id)}" title="${esc(p.caption || '')}"><img src="/api/photo?id=${esc(p.id)}&size=thumb" alt="${esc(p.caption || 'Trip photo')}" loading="lazy">${nComments(p.id) ? `<em class="cc">${nComments(p.id)}</em>` : ''}<span>${esc(p.caption || '')}${photoMeta(p, false) ? `<small>${esc(photoMeta(p, false))}</small>` : ''}</span></button>`;
  const byNewest = (a, b) => String(b.takenAt).localeCompare(String(a.takenAt));
  function photoMarkers() {
    const L = window.L, map = S.map; if (!S.layers || !map) return; S.layers.photos.clearLayers();
    if (!S.pmBound) { S.pmBound = true; map.on('zoomend', photoMarkers); }
    const z = map.getZoom(), R = 46;                       // photos closer than this many pixels share one pin
    const groups = [];
    S.photos.filter(p => p.lat != null && p.lng != null).sort(byNewest).forEach(p => {
      const pt = map.project([p.lat, p.lng], z);
      const g = groups.find(g => Math.hypot(g.pt.x - pt.x, g.pt.y - pt.y) < R);
      if (g) g.items.push(p); else groups.push({ pt, items: [p] });
    });
    groups.forEach(g => {
      const top = g.items[0], n = g.items.length;
      const icon = L.divIcon({ className: '', html: `<div class="ph-pin${n > 1 ? ' multi' : ''}" style="background-image:url('/api/photo?id=${esc(top.id)}&size=thumb')">${n > 1 ? `<b>${n}</b>` : ''}</div>`, iconSize: [40, 40], iconAnchor: [20, 20] });
      L.marker([top.lat, top.lng], { icon, zIndexOffset: 500 + n }).addTo(S.layers.photos).on('click', () => {
        if (n === 1) return openPhoto(top.id);
        const b = L.latLngBounds(g.items.map(p => [p.lat, p.lng])), tight = b.getSouthWest().distanceTo(b.getNorthEast()) < 15;
        if (tight || z >= map.getMaxZoom() - 0.5) return openPhoto(top.id, g.items.map(p => p.id));   // same spot: open them as a set
        map.flyToBounds(b, { padding: [70, 70], maxZoom: 17, duration: 0.6 });
      });
    });
  }
  const ago = iso => {
    const m = Math.max(0, (Date.now() - Date.parse(iso)) / 60000);
    if (!(m < 1e9)) return '';
    if (m < 1) return 'just now'; if (m < 60) return Math.floor(m) + ' min ago'; if (m < 1440) return Math.floor(m / 60) + ' h ago';
    const d = new Date(iso); return d.getDate() + ' ' + MONTHS[d.getMonth()];
  };
  const myName = () => { try { return localStorage.getItem('trip-comment-name') || ''; } catch (e) { return ''; } };
  function drawComments(box, p, tok) {
    if (!box) return;
    const list = S.comments[p.id] || [];
    box.innerHTML = `${list.length ? `<ul class="cm-list">${list.map(c => `<li><b>${esc(c.name)}</b> <span>${esc(ago(c.at))}</span>${tok ? `<button type="button" class="cm-del" data-cid="${esc(c.id)}" aria-label="Remove comment">Remove</button>` : ''}<p>${esc(c.text)}</p></li>`).join('')}</ul>` : '<p class="cm-none">No comments yet. Say hello.</p>'}
      <form class="cm-form" autocomplete="off"><input name="website" class="cm-hp" tabindex="-1" aria-hidden="true"><input name="name" maxlength="30" placeholder="Your name" value="${esc(myName())}" required><textarea name="text" maxlength="500" rows="2" placeholder="Leave a comment" required></textarea><button type="submit">Post</button><span class="cm-st"></span></form>`;
    const list_ = box.querySelector('.cm-list'); if (list_) list_.scrollTop = list_.scrollHeight;
    const f = box.querySelector('.cm-form'), st = box.querySelector('.cm-st');
    f.onsubmit = async e => {
      e.preventDefault();
      const name = f.name.value.trim(), text = f.text.value.trim(); if (!name || !text) return;
      try { localStorage.setItem('trip-comment-name', name); } catch (x) {}
      st.textContent = 'Posting…'; f.querySelector('button').disabled = true;
      try {
        const r = await fetch('/api/comments?id=' + encodeURIComponent(p.id), { method: 'POST', body: JSON.stringify({ name, text, website: f.website.value }) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || 'Could not post');
        S.comments[p.id] = j.comments || []; drawComments(box, p, tok); decoratePhotos();
      } catch (x) { st.textContent = x.message || 'Could not post'; f.querySelector('button').disabled = false; }
    };
    box.querySelectorAll('.cm-del').forEach(b => b.onclick = async () => {
      if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tap again'; setTimeout(() => { b.dataset.sure = ''; b.textContent = 'Remove'; }, 4000); return; }
      try {
        const r = await fetch('/api/comments?id=' + encodeURIComponent(p.id) + '&cid=' + encodeURIComponent(b.dataset.cid), { method: 'DELETE', headers: { 'x-trip-token': tok } });
        const j = await r.json(); if (!r.ok) throw 0;
        if (j.comments && j.comments.length) S.comments[p.id] = j.comments; else delete S.comments[p.id];
        drawComments(box, p, tok); decoratePhotos();
      } catch (x) { b.textContent = 'Not removed'; }
    });
  }
  function openPhoto(id, only) {
    const list = S.photos.filter(p => !only || only.includes(p.id)).sort(byNewest);
    let i = Math.max(0, list.findIndex(p => p.id === id));
    const lb = document.createElement('div'); lb.className = 'lb';
    const tok = ownerToken();
    const close = () => { lb.remove(); document.removeEventListener('keydown', key); };
    const show = () => {
      const p = list[i];
      const opts = S.model.cities.map(c => `<option value="${esc(c.leg.title)}" ${p.place === c.leg.title ? 'selected' : ''}>${esc(c.leg.title)}</option>`).join('') + `<option value="" ${S.model.cities.some(c => c.leg.title === p.place) ? '' : 'selected'}>Travelling or miscellaneous</option>`;
      lb.innerHTML = `<button class="x" type="button">Close</button>${p.lat != null && !S.hooks ? '<button class="go" type="button">Show on map</button>' : ''}<img src="/api/photo?id=${esc(p.id)}" alt="${esc(p.caption || '')}"><div class="cap">${esc(p.caption || '')}<small>${esc(photoMeta(p, true))}</small>${p.spotNote && !spotOf(p) ? '<em class="tofind">Name noted, details still to find</em>' : ''}</div><div class="cm" data-cm></div>${tok ? `<div class="own"><select data-oplace>${opts}</select><select data-ospot>${spotOptions(p.legId, p.spotId)}</select><input data-onote maxlength="80" placeholder="Spot name, if not listed" value="${esc(p.spotNote || '')}"><button type="button" data-osave>Save</button><button type="button" data-odel>Remove photo</button><span class="ost"></span></div>` : ''}`;
      lb.querySelector('.x').onclick = close;
      drawComments(lb.querySelector('[data-cm]'), p, tok);
      const go = lb.querySelector('.go'); if (go) go.onclick = () => { close(); flyTo([p.lat, p.lng], 13); $('#hero').scrollIntoView({ behavior: 'smooth' }); };
      if (tok) {
        const st = lb.querySelector('.ost');
        const placeSel = lb.querySelector('[data-oplace]'), spotSel = lb.querySelector('[data-ospot]');
        placeSel.onchange = () => { const c = S.model.cities.find(x => x.leg.title === placeSel.value); spotSel.innerHTML = spotOptions(c ? c.leg.id : '', ''); };
        lb.querySelector('[data-osave]').onclick = async () => {
          const place = placeSel.value, c = S.model.cities.find(x => x.leg.title === place), spotId = spotSel.value, spotNote = lb.querySelector('[data-onote]').value.trim();
          st.textContent = 'Saving…';
          try {
            const r = await fetch('/api/photos?id=' + encodeURIComponent(p.id), { method: 'PATCH', headers: { 'x-trip-token': tok }, body: JSON.stringify({ place, legId: c ? c.leg.id : '', spotId, spotNote }) });
            if (!r.ok) throw 0;
            p.place = place; p.legId = c ? c.leg.id : ''; p.spotId = spotId; p.spotNote = spotNote; st.textContent = 'Saved'; photoMarkers(); decoratePhotos();
            lb.querySelector('.cap small').textContent = photoMeta(p, true);
          } catch (e) { st.textContent = 'Not saved'; }
        };
        const del = lb.querySelector('[data-odel]');
        del.onclick = async () => {
          if (del.dataset.sure !== '1') { del.dataset.sure = '1'; del.textContent = 'Tap again to remove'; setTimeout(() => { del.dataset.sure = ''; del.textContent = 'Remove photo'; }, 4000); return; }
          st.textContent = 'Removing…';
          try {
            const r = await fetch('/api/photos?id=' + encodeURIComponent(p.id), { method: 'DELETE', headers: { 'x-trip-token': tok } });
            if (!r.ok) throw 0;
            S.photos = S.photos.filter(x => x.id !== p.id); photoMarkers(); decoratePhotos(); close();
          } catch (e) { st.textContent = 'Not removed'; }
        };
      }
    };
    const key = e => { if (e.target && /select|input|textarea/i.test(e.target.tagName)) return; if (e.key === 'Escape') close(); if (e.key === 'ArrowRight' && i < list.length - 1) { i++; show(); } if (e.key === 'ArrowLeft' && i > 0) { i--; show(); } };
    lb.addEventListener('click', e => { if (e.target === lb) close(); });
    document.addEventListener('keydown', key); show(); document.body.appendChild(lb);
  }

  /* ---------- data loops ---------- */
  /* videos posted from /post, kept apart from trip.json */
  async function loadVideos() {
    try {
      const r = await fetch('/api/videos?_=' + Math.floor(Date.now() / 30000)); if (!r.ok) throw 0;
      const list = await r.json(); if (!Array.isArray(list)) throw 0;
      const by = {}; list.forEach(v => { (by[v.date] = by[v.date] || []).push(v); });
      if (JSON.stringify(by) !== JSON.stringify(S.extraVideos)) { S.extraVideos = by; window.TRIP_VIDEOS_EXTRA = by; decorateVideos(); }
    } catch (e) {}
  }
  async function loadPhotos() {
    try {
      const r = await fetch('/api/photos?_=' + Math.floor(Date.now() / 30000)); if (!r.ok) throw 0;
      const list = await r.json(); if (!Array.isArray(list)) throw 0;
      const sig = l => JSON.stringify(l.map(p => [p.id, p.place, p.legId, p.caption, p.by, p.spotId, p.spotNote]));
      if (sig(list) !== sig(S.photos)) { S.photos = list; photoMarkers(); decoratePhotos(); }
    } catch (e) {}
    try {
      const r = await fetch('/api/comments?_=' + Math.floor(Date.now() / 30000)); if (!r.ok) throw 0;
      const cm = await r.json(); if (!cm || typeof cm !== 'object') throw 0;
      const cs = o => JSON.stringify(Object.keys(o).sort().map(k => [k, o[k].length]));
      if (cs(cm) !== cs(S.comments)) { S.comments = cm; decoratePhotos(); }
    } catch (e) {}
  }
  async function weatherLoop() {
    const pts = S.model.cities.map(c => ({ key: 'leg:' + c.leg.id, lat: c.leg.lat, lng: c.leg.lng }));
    const st = S.state; if (st.pos && st.kind !== 'moving') pts.push({ key: 'now', lat: st.pos.lat, lng: st.pos.lng });
    try { S.wx = await loadWeather(pts); decorateLegs(); updateCard(true); } catch (e) {}
  }

  /* ---------- the sequence: live bits go inside each stop, in order ---------- */
  function legWeather(c) {
    const w = S.wx['leg:' + c.leg.id], l = c.leg, st = S.state;
    const here = st.kind === 'city' && st.leg.id === l.id;
    if (w) {
      if (here) { const [lab, key] = C.wmo(w.cur.code); return `${ico(key)}<b>${temp(w.cur.temp)}</b><span>${esc(lab)} now</span>`; }
      const d = w.daily[l.start]; if (d) { const [lab, key] = C.wmo(d.code); return `${ico(key)}<b>${temp(d.max)} / ${temp(d.min)}</b><span>${esc(lab)} on arrival</span>`; }
    }
    const opens = new Date(Date.parse(l.start + 'T00:00:00Z') - 15 * 864e5);
    return `<span class="nofc">Forecast opens ${opens.getUTCDate()} ${MONTHS[opens.getUTCMonth()]}</span>`;
  }
  function decorateLegs() {
    const t = now();
    S.model.cities.forEach(c => {
      const el = document.getElementById('leg-' + c.leg.id); if (!el) return;
      const sum = el.querySelector('.leg-summary'); if (!sum) return;
      sum.querySelectorAll('.localtime').forEach(x => x.remove());
      let box = sum.querySelector('.live-leg');
      if (!box) {
        box = document.createElement('div'); box.className = 'live-leg';
        const stats = sum.querySelector('.leg-stats');
        if (stats) stats.after(box); else sum.appendChild(box);
      }
      const past = c.to < t && c.to !== Infinity;
      box.innerHTML = `<span class="lt"><span data-clk="${esc(c.tz)}">${esc(clock(t, c.tz))}</span><small>${esc(tzAbbr(t, c.tz))} local</small></span>${past ? '' : `<span class="lw">${legWeather(c)}</span>`}`;
    });
  }
  function latestStrip() {
    const el = document.getElementById('latest'); if (!el) return;
    const list = S.photos.slice().sort(byNewest).slice(0, 24);
    el.hidden = !list.length; if (!list.length) return;
    const fresh = p => Date.now() - Date.parse(p.postedAt || p.takenAt) < 864e5;
    el.querySelector('.lt-rail').innerHTML = list.map(p => `<button type="button" class="lt-it${fresh(p) ? ' new' : ''}" data-photo="${esc(p.id)}" title="${esc(p.caption || '')}"><i style="background-image:url('/api/photo?id=${esc(p.id)}&size=thumb')"></i><span>${esc(spotLabel(p) || p.place || p.by || 'Photo')}</span><small>${esc(p.by && p.place ? p.by : localLabel(p).split(',')[0])}</small></button>`).join('');
    el.querySelector('.lt-n').textContent = S.photos.length + (S.photos.length === 1 ? ' photo' : ' photos');
  }
  /* the day videos that fall inside a stop, shown under its heading */
  function decorateVideos() {
    if (S.hooks) return S.hooks.onVideos(S.extraVideos);
    S.model.cities.forEach(c => {
      const el = document.getElementById('leg-' + c.leg.id); if (!el) return;
      const sum = el.querySelector('.leg-summary'); if (!sum) return;
      const old = el.querySelector('.leg-videos'); if (old) old.remove();
      const list = [];
      const days = Array.from(new Set(Object.keys(S.data.videos || {}).concat(Object.keys(S.extraVideos)))).sort();
      days.forEach(day => ((S.data.videos || {})[day] || []).concat(S.extraVideos[day] || []).forEach(v => {
        const home = v.leg || (S.model.cities.find(x => day >= x.leg.start && day <= x.leg.end) || {}).leg?.id;
        if (home === c.leg.id) list.push(v);
      }));
      const html = window.videoHtml ? window.videoHtml(list, list.length > 1 ? 'Videos' : 'Video') : '';
      if (!html) return;
      const box = document.createElement('div'); box.className = 'leg-videos'; box.innerHTML = html;
      const ph = el.querySelector('.leg-photos'); if (ph) ph.before(box); else sum.after(box);
    });
  }
  function decoratePhotos() {
    if (S.hooks) return S.hooks.onPhotos(S.photos);
    latestStrip();
    S.model.cities.forEach(c => {
      const el = document.getElementById('leg-' + c.leg.id); if (!el) return;
      const sum = el.querySelector('.leg-summary'); if (!sum) return;
      const old = el.querySelector('.leg-photos'); if (old) old.remove();
      const mine = S.photos.filter(p => p.legId === c.leg.id || (!p.legId && p.place === c.leg.title)).sort(byNewest);
      if (!mine.length) return;
      const box = document.createElement('div'); box.className = 'leg-photos';
      box.innerHTML = `<p class="grp-label">From the road</p><div class="lp-grid">${mine.map(p => thumbBtn(p)).join('')}</div>`;
      sum.after(box);
    });
    decorateVideos();
    // photos that don't belong to a stop (taken before the trip, in the air, somewhere off the itinerary)
    const slot = document.getElementById('nowPhotos'); if (!slot) return;
    const ids = S.model.cities.map(c => c.leg.id), titles = S.model.cities.map(c => c.leg.title);
    const other = S.photos.filter(p => !ids.includes(p.legId) && !titles.includes(p.place)).sort(byNewest);
    slot.innerHTML = other.length ? `<p class="grp-label">On the move and miscellaneous</p><div class="lp-grid">${other.map(p => thumbBtn(p)).join('')}</div>` : '';
  }
  /* ---------- the page follows the clock: what is done folds away, what is happening stays open ---------- */
  const chipIcon = cat => { try { return window.svgIcon && window.iconForCategory ? window.svgIcon(window.iconForCategory(cat), 12) : ''; } catch (e) { return ''; } };
  function moveDone(m, t) {
    if (m.arr != null) return t >= m.arr;
    const tz = m.toTz || m.fromTz || S.model.homeTz;
    return (m.t.end || m.t.start) < C.localParts(t, tz).date;
  }
  function decoratePast() {
    const t = now(), st = S.state;
    S.model.cities.forEach(c => {
      const el = document.getElementById('leg-' + c.leg.id); if (!el) return;
      const past = c.to !== Infinity && c.to <= t;
      el.classList.toggle('past', past);
      const isNow = st.kind === 'city' && st.leg.id === c.leg.id;
      el.classList.toggle('now', isNow);
      const media = el.querySelector('.leg-media');
      if (media) {
        const badge = media.querySelector('.now-badge');
        if (isNow && !badge) { const b = document.createElement('span'); b.className = 'now-badge'; b.textContent = 'Now'; media.appendChild(b); }
        if (!isNow && badge) badge.remove();
      }
    });
    // journeys that are over drop off the page entirely
    const byId = {}; S.model.moves.forEach(m => { byId[m.t.id] = m; });
    document.querySelectorAll('#timeline .transit-row.standalone, #timeline .transit-group').forEach(el => {
      const m = byId[(el.id || '').replace(/^leg-/, '')]; if (!m) return;
      const group = m.t.group ? S.model.moves.filter(x => x.t.group === m.t.group) : [m];
      el.hidden = group.every(x => moveDone(x, t));
    });
    // masthead line
    const num = $('#statusNum'), lbl = $('#statusLbl'), bar = $('#statusBar');
    if (num && lbl && bar && st.kind === 'city') {
      bar.hidden = false; bar.classList.add('live');
      num.textContent = st.leg.title;
      lbl.textContent = st.leaving ? `now · ${st.leaving.today ? 'leaving for' : 'on the way to'} ${st.leaving.toName}` : 'now';
    }
  }
  function scrollToLeg(id) { const el = document.getElementById('leg-' + id); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }

  /* ---------- init ---------- */
  function init(data, hooks) {
    if (S.started) return; S.started = true;
    S.data = data; S.model = C.buildModel(data);
    if (!S.model.cities.length) return;
    refreshState();
    S.hooks = hooks || null;
    if (hooks) {   // the highlights front page: just the photos, comments and videos, no live map
      document.addEventListener('click', e => { const p = e.target.closest('[data-photo]'); if (p) openPhoto(p.dataset.photo); });
      setInterval(loadPhotos, 60000);
      loadPhotos(); loadVideos();
      return;
    }
    document.body.classList.add('live-on');
    $('.masthead').after(buildHero());
    const lt = document.createElement('section'); lt.className = 'latest'; lt.id = 'latest'; lt.hidden = true;
    lt.innerHTML = '<div class="lt-head"><span>Latest from the road</span><em class="lt-n"></em></div><div class="lt-rail" tabindex="0"></div>';
    $('.masthead').after(lt);
    updateCard(true);
    decorateLegs();
    decorateVideos();
    decoratePast();
    buildMap();

    document.addEventListener('click', e => {
      if (e.target.closest('#viewToggle')) { S.view === 'trip' ? focusNow(true) : focusTrip(); return; }
      const p = e.target.closest('[data-photo]'); if (p) openPhoto(p.dataset.photo);
    });

    const sig = () => JSON.stringify([S.state.kind, S.state.leg && S.state.leg.id, Math.round((S.state.progress || 0) * 200)]);
    setInterval(() => updateCard(false), 1000);
    setInterval(() => { const a = sig(); refreshState(); if (a !== sig()) { placeMe(); drawRoute(); updateCard(true); decorateLegs(); } decoratePast(); }, 15000);
    setInterval(loadPhotos, 60000);
    setInterval(loadVideos, 60000);
    setInterval(weatherLoop, 20 * 60e3);
    weatherLoop(); loadPhotos(); loadVideos();
  }

  window.TripLive = { init, _S: S, focusNow, focusTrip, flyTo };
})();
