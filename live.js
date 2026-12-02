/* Live trip view. Needs live-core.js (TripCore) and Leaflet. Call TripLive.init(tripData). */
(function () {
  const C = window.TripCore;
  const $ = (s, r) => (r || document).querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const S = { photos: [], wx: {}, filter: 'all' };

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
    return `<div class="nc-sep"></div><div class="nc-next"><span style="font:10px var(--mono);letter-spacing:.15em;text-transform:uppercase;color:var(--muted);display:block;margin-bottom:3px">Next up · in ${esc(when)}</span><b>${esc(n.title)}</b><br><span style="color:var(--muted)">${esc(at)}</span></div>`;
  }
  function dayBlock(st) {
    const td = tripDay(st); if (!td) return '';
    const txt = td.before ? 'Trip not started' : td.after ? 'Trip complete' : `Day ${td.n} of ${td.total}`;
    const pct = td.before ? 0 : Math.min(100, (td.n - 0.5) / td.total * 100);
    return `<div class="kv" style="margin-top:12px"><span class="k">${esc(txt)}</span><div class="bar trip"><i style="width:${pct}%"></i></div></div>`;
  }
  const homeClock = () => S.model.homeTz ? `Home ${esc(clock(now(), S.model.homeTz))}` : '';

  function nowCardHtml() {
    const st = S.state, t = now();
    let pill = '', place = '', body = '';
    const clk = tz => `<div class="kv"><span class="k">Local time · ${esc(tzAbbr(t, tz))}</span><span class="v big" data-clk="${esc(tz)}" data-sec="1">${esc(clock(t, tz, true))}</span><span class="v"><span class="s">${esc(dayLabel(t, tz))} · ${homeClock()}</span></span></div>`;
    if (st.kind === 'city') {
      pill = '<span class="live-pill"><i></i>Here now</span>';
      place = esc(st.leg.title);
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
    return `<button class="now-handle" aria-label="Show or hide details" id="nowHandle"></button>${pill}<h2 class="now-place">${place}</h2>${body}`;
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
    L.control.zoom({ position: 'topright' }).addTo(map);
    const esri = (svc, extra) => L.tileLayer(`https://server.arcgisonline.com/ArcGIS/rest/services/${svc}/MapServer/tile/{z}/{y}/{x}`, Object.assign({ attribution: 'Tiles &copy; Esri', maxZoom: 18 }, extra || {}));
    S.base = { street: esri('World_Street_Map'), sat: L.layerGroup([esri('World_Imagery'), esri('Reference/World_Boundaries_and_Places', { maxZoom: 18, opacity: .95 })]) };
    S.base.street.addTo(map); S.baseOn = 'street';
    S.layers = { route: L.layerGroup().addTo(map), pins: L.layerGroup().addTo(map), photos: L.layerGroup().addTo(map) };
    S.me = L.marker([0, 0], { zIndexOffset: 1000, keyboard: false }).addTo(map);
    S.model.cities.forEach((c, i) => {
      const icon = L.divIcon({ className: '', html: `<div class="pin" data-pin="${esc(c.leg.id)}">${i + 1}</div>`, iconSize: [26, 26], iconAnchor: [13, 13] });
      L.marker([c.leg.lat, c.leg.lng], { icon }).addTo(S.layers.pins).on('click', () => focusCity(c.leg.id, true));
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

  function offsetCenter(ll, zoom) {
    const map = S.map, card = $('#nowCard');
    const p = map.project(ll, zoom);
    if (innerWidth <= 680) { const h = card && !card.classList.contains('min') ? Math.min(card.offsetHeight, innerHeight * .5) : 128; return map.unproject(p.add([0, h / 2 - 10]), zoom); }
    return map.unproject(p.subtract([Math.min(420, innerWidth * .35) / 2, 0]), zoom);
  }
  function flyTo(ll, zoom, animate) {
    const map = S.map; if (!map) return;
    const c = offsetCenter(window.L.latLng(ll), zoom);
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
    S.map.flyToBounds(L.latLngBounds(pts), { duration: 1.6, paddingTopLeft: [30, 70], paddingBottomRight: [30, innerWidth <= 680 ? 180 : 40] });
    setToggle('trip');
  }
  function focusCity(id, scroll) {
    const c = cityById(id); if (!c) return;
    flyTo([c.leg.lat, c.leg.lng], 11.5); setToggle('');
    if (scroll) $('#hero').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function setToggle(k) { document.querySelectorAll('[data-view]').forEach(b => b.classList.toggle('on', b.dataset.view === k)); }

  /* ---------- sections ---------- */
  function buildHero() {
    const trip = S.model.trip;
    const hero = document.createElement('section');
    hero.className = 'hero'; hero.id = 'hero';
    hero.innerHTML = `<div id="heroMap" aria-label="Map showing where the trip is right now"></div>
      <div class="hero-top">
        <span class="chip title">${esc(trip.title || '')} <small>${esc(trip.depart ? dRange(trip.depart, trip.return) : '')}</small></span>
        <span class="hero-btns">
          <button class="chip on" data-view="now" type="button">Now</button>
          <button class="chip" data-view="trip" type="button">Whole trip</button>
          <button class="chip" id="satToggle" type="button" aria-pressed="false">Satellite</button>
          <button class="chip on" id="phToggle" type="button" aria-pressed="true">Photos</button>
        </span>
      </div>
      <div class="now-card" id="nowCard" aria-live="polite"></div>`;
    return hero;
  }

  function cityStripHtml() {
    const t = now();
    const cards = S.model.cities.map(c => {
      const l = c.leg, here = S.state.kind === 'city' && S.state.leg.id === l.id;
      const w = S.wx['leg:' + l.id];
      let wx = '';
      if (w) {
        const first = w.daily[l.start];
        if (here) { const [lab, key] = C.wmo(w.cur.code); wx = `<div class="wxr">${ico(key)}<b>${temp(w.cur.temp)}</b><span>${esc(lab)}</span></div>`; }
        else if (first) { const [lab, key] = C.wmo(first.code); wx = `<div class="wxr">${ico(key)}<b>${temp(first.max)} / ${temp(first.min)}</b><span>${esc(lab)} on arrival</span></div>`; }
        const from = here ? C.localParts(t, c.tz).date : l.start;
        const days = Object.keys(w.daily).filter(d => d > from).slice(0, 3);
        if (wx && days.length) wx += `<div class="fc">${days.map(d => { const x = w.daily[d]; return `<span title="${esc(d)}">${DOW[new Date(d + 'T12:00:00Z').getUTCDay()]} ${ico(C.wmo(x.code)[1])}${temp(x.max)}</span>`; }).join('')}</div>`;
      }
      if (!wx) {
        const opens = new Date(Date.parse(l.start + 'T00:00:00Z') - 15 * 864e5);
        wx = `<div class="nofc">${w ? 'Forecast' : 'Forecast'} opens ${opens.getUTCDate()} ${MONTHS[opens.getUTCMonth()]}</div>`;
      }
      return `<button class="cc ${here ? 'here' : ''}" type="button" data-city="${esc(l.id)}">
        <div class="im" style="background-image:url('${esc(l.image ? resizeImg(l.image, 600) : '')}')">${here ? '<em>Here now</em>' : ''}<b>${esc(l.title)}</b></div>
        <div class="bd"><div class="clk"><span data-clk="${esc(c.tz)}">${esc(clock(t, c.tz))}</span><small>${esc(tzAbbr(t, c.tz))}</small></div>
        <div class="dates">${esc(dRange(l.start, l.end))}</div>${wx}</div></button>`;
    }).join('');
    return `<h2>Places</h2><p class="sub">Local time and weather in each stop.</p><div class="city-strip">${cards}</div>`;
  }

  const airlineCode = (data, flightNo) => {
    const m = /^(.*?)\s*(\d{1,4})$/.exec(flightNo || ''); if (!m) return null;
    const a = (data.airlines || {})[m[1].trim()];
    return a ? { iata: a.iata + m[2], icao: a.icao + m[2], label: `${m[1].trim()} ${m[2]}` } : { iata: null, icao: null, label: flightNo };
  };
  function flightsHtml() {
    const flights = S.model.moves.filter(m => C.isFlight(m.t));
    if (!flights.length) return '';
    const t = now();
    const cards = flights.map(m => {
      const f = m.t, ac = airlineCode(S.data, f.flightNo);
      const dep = m.dep, arr = m.arr;
      const soon = dep != null && t > dep - 24 * 3600e3 && t < (arr || dep) + 6 * 3600e3;
      const q = encodeURIComponent((ac && ac.iata ? ac.iata : (f.flightNo || f.title)) + ' flight status');
      const fr = ac && ac.iata ? `https://www.flightradar24.com/data/flights/${ac.iata.toLowerCase()}` : null;
      const fromLbl = f.from || m.fromName, toLbl = f.to || m.toName;
      const depT = f.departTime || (dep != null ? clock(dep, m.fromTz) : '–'), arrT = f.arriveTime || (arr != null ? (m.est ? '~' : '') + clock(arr, m.toTz) : '–');
      const tag = (dep != null && t > (arr || dep)) ? '<span class="badge">Done</span>' : soon ? '<span class="badge late">Within 24 h</span>' : '';
      const status = (!soon && dep != null && dep > t) ? `<p class="fl-note">Departs in ${esc(C.fmtDelta(dep - t))}.</p>` : '';
      return `<article class="fl ${soon ? 'soon' : ''}"><div class="fl-top"><div><div class="fl-title">${esc(f.title)}</div><div class="fl-no">${esc(ac ? ac.label : (f.flightNo || ''))} · ${esc(dRange(f.start, f.end))}</div></div>${tag}</div>
        <div class="fl-times"><div class="t">${esc(depT)}<small>${esc(fromLbl)}</small></div><div class="fl-mid">${ico('plane')}</div><div class="t r">${esc(arrT)}<small>${esc(toLbl)}</small></div></div>
        ${status}<div class="fl-links"><a href="https://www.google.com/search?q=${q}" target="_blank" rel="noopener">Google status</a>${fr ? `<a href="${fr}" target="_blank" rel="noopener">Flightradar24</a>` : ''}</div></article>`;
    }).join('');
    return `<h2>Flights</h2><p class="sub">Times are local to each airport. Tap through for live gates and delays.</p><div class="fl-list">${cards}</div>`;
  }

  function localLabel(p) {
    const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}:\d{2})/.exec(p.localTime || ''); if (!m) return '';
    return `${+m[3]} ${MONTHS[+m[2] - 1]}, ${m[4]}`;
  }
  const byNewest = (a, b) => String(b.takenAt).localeCompare(String(a.takenAt));
  function journalHtml() {
    const photos = S.photos.slice().sort(byNewest);
    let owner = '';
    try { if (localStorage.getItem('trip-post-token')) owner = '<a href="/post">Post a photo</a>'; } catch (e) {}
    if (!photos.length) return `<div class="sec-head"><h2>Journal</h2>${owner}</div><p class="sub">Photos from the road land here as they are posted.</p><div class="empty">Nothing posted yet. Check back once the trip is under way.</div>`;
    const places = {}; photos.forEach(p => { if (p.place) places[p.place] = 1; });
    const chips = ['All'].concat(Object.keys(places)).map(k => { const v = k === 'All' ? 'all' : k; return `<button type="button" class="${S.filter === v ? 'on' : ''}" data-filter="${esc(v)}">${esc(k)}</button>`; }).join('');
    const grid = photos.filter(p => S.filter === 'all' || p.place === S.filter).map(p => `<button class="ph-card" type="button" data-photo="${esc(p.id)}"><img src="/api/photo?id=${esc(p.id)}&size=thumb" alt="${esc(p.caption || p.place || 'Trip photo')}" loading="lazy"><span class="ph-cap">${esc(p.caption || '')}<small>${esc([p.place, localLabel(p)].filter(Boolean).join(' · '))}</small></span></button>`).join('');
    return `<div class="sec-head"><h2>Journal</h2>${owner}</div><p class="sub">${photos.length} photo${photos.length === 1 ? '' : 's'} so far, newest first.</p><div class="filters">${chips}</div><div class="jr">${grid}</div>`;
  }
  function photoMarkers() {
    const L = window.L; if (!S.layers) return; S.layers.photos.clearLayers();
    S.photos.filter(p => p.lat != null && p.lng != null).forEach(p => {
      const icon = L.divIcon({ className: '', html: `<div class="ph-pin" style="background-image:url('/api/photo?id=${esc(p.id)}&size=thumb')"></div>`, iconSize: [40, 40], iconAnchor: [20, 20] });
      L.marker([p.lat, p.lng], { icon, zIndexOffset: 500 }).addTo(S.layers.photos).on('click', () => openPhoto(p.id));
    });
  }
  function openPhoto(id) {
    const list = S.photos.slice().sort(byNewest);
    let i = Math.max(0, list.findIndex(p => p.id === id));
    const lb = document.createElement('div'); lb.className = 'lb';
    const close = () => { lb.remove(); document.removeEventListener('keydown', key); };
    const show = () => {
      const p = list[i];
      lb.innerHTML = `<button class="x" type="button">Close</button>${p.lat != null ? '<button class="go" type="button">Show on map</button>' : ''}<img src="/api/photo?id=${esc(p.id)}" alt="${esc(p.caption || '')}"><div class="cap">${esc(p.caption || '')}<small>${esc([p.place, localLabel(p)].filter(Boolean).join(' · '))}</small></div>`;
      lb.querySelector('.x').onclick = close;
      const go = lb.querySelector('.go'); if (go) go.onclick = () => { close(); flyTo([p.lat, p.lng], 13); $('#hero').scrollIntoView({ behavior: 'smooth' }); };
    };
    const key = e => { if (e.key === 'Escape') close(); if (e.key === 'ArrowRight' && i < list.length - 1) { i++; show(); } if (e.key === 'ArrowLeft' && i > 0) { i--; show(); } };
    lb.addEventListener('click', e => { if (e.target === lb) close(); });
    document.addEventListener('keydown', key); show(); document.body.appendChild(lb);
  }

  /* ---------- data loops ---------- */
  async function loadPhotos() {
    try {
      const r = await fetch('/api/photos?_=' + Math.floor(Date.now() / 30000)); if (!r.ok) throw 0;
      const list = await r.json(); if (!Array.isArray(list)) throw 0;
      if (JSON.stringify(list.map(p => p.id)) !== JSON.stringify(S.photos.map(p => p.id))) { S.photos = list; $('#journal').innerHTML = journalHtml(); photoMarkers(); }
    } catch (e) {}
  }
  async function weatherLoop() {
    const pts = S.model.cities.map(c => ({ key: 'leg:' + c.leg.id, lat: c.leg.lat, lng: c.leg.lng }));
    const st = S.state; if (st.pos && st.kind !== 'moving') pts.push({ key: 'now', lat: st.pos.lat, lng: st.pos.lng });
    try { S.wx = await loadWeather(pts); $('#cities').innerHTML = cityStripHtml(); updateCard(true); } catch (e) {}
  }

  /* ---------- init ---------- */
  function init(data) {
    if (S.started) return; S.started = true;
    S.data = data; S.model = C.buildModel(data);
    if (!S.model.cities.length) return;
    refreshState();
    document.body.classList.add('live-on');
    const wrap = $('.wrap');
    const mk = (id, html) => { const s = document.createElement('section'); s.className = 'live-section'; s.id = id; s.innerHTML = html; return s; };
    [buildHero(), mk('cities', cityStripHtml()), mk('flightsLive', flightsHtml()), mk('journal', journalHtml())].forEach(n => document.body.insertBefore(n, wrap));
    const hide = document.createElement('style'); hide.textContent = '.live-on #mapWrap{display:none!important}'; document.head.appendChild(hide);
    updateCard(true);
    buildMap();

    document.addEventListener('click', e => {
      const v = e.target.closest('[data-view]'); if (v) { v.dataset.view === 'now' ? focusNow(true) : focusTrip(); return; }
      if (e.target.closest('#satToggle')) { const b = $('#satToggle'), sat = S.baseOn === 'street'; S.map.removeLayer(S.base[S.baseOn]); S.baseOn = sat ? 'sat' : 'street'; S.base[S.baseOn].addTo(S.map); S.base[S.baseOn].bringToBack && S.base[S.baseOn].bringToBack(); b.classList.toggle('on', sat); b.setAttribute('aria-pressed', sat); return; }
      if (e.target.closest('#phToggle')) { const b = $('#phToggle'), on = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', on); b.classList.toggle('on', on); on ? S.layers.photos.addTo(S.map) : S.map.removeLayer(S.layers.photos); return; }
      const c = e.target.closest('[data-city]'); if (c) { focusCity(c.dataset.city, true); return; }
      if (e.target.closest('#nowHandle')) { $('#nowCard').classList.toggle('min'); return; }
      const f = e.target.closest('[data-filter]'); if (f) { S.filter = f.dataset.filter; $('#journal').innerHTML = journalHtml(); return; }
      const p = e.target.closest('[data-photo]'); if (p) openPhoto(p.dataset.photo);
    });

    const sig = () => JSON.stringify([S.state.kind, S.state.leg && S.state.leg.id, Math.round((S.state.progress || 0) * 200)]);
    setInterval(() => updateCard(false), 1000);
    setInterval(() => { const a = sig(); refreshState(); if (a !== sig()) { placeMe(); drawRoute(); updateCard(true); } }, 15000);
    setInterval(loadPhotos, 60000);
    setInterval(weatherLoop, 20 * 60e3);
    weatherLoop(); loadPhotos();
  }

  window.TripLive = { init, _S: S, focusNow, focusTrip, flyTo };
})();
