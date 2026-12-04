/* Pure logic for the live trip view: time zones, great circles, "where are they now", EXIF.
   Works in the browser (window.TripCore) and in node (require) so it can be tested. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TripCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const RAD = Math.PI / 180;

  /* ---------- time zones ---------- */
  function tzOffsetMs(utcMs, tz) {
    const f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23',
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const p = {};
    f.formatToParts(new Date(utcMs)).forEach(x => { p[x.type] = x.value; });
    const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second);
    return asUtc - Math.floor(utcMs / 1000) * 1000;
  }
  // "2026-12-04" + "10:40" in a zone -> UTC ms
  function zonedToUtc(dateStr, timeStr, tz) {
    const [y, m, d] = dateStr.split('-').map(Number);
    const [H, M] = (timeStr || '00:00').split(':').map(Number);
    const guess = Date.UTC(y, m - 1, d, H, M);
    let utc = guess - tzOffsetMs(guess, tz);
    utc = guess - tzOffsetMs(utc, tz);
    return utc;
  }
  function localParts(utcMs, tz) {
    const f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const p = {};
    f.formatToParts(new Date(utcMs)).forEach(x => { p[x.type] = x.value; });
    return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}`, sec: p.second };
  }

  /* ---------- geometry ---------- */
  function distKm(a, b) {
    const dLat = (b.lat - a.lat) * RAD, dLng = (b.lng - a.lng) * RAD;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dLng / 2) ** 2;
    return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  function gcPoint(a, b, t) {
    const φ1 = a.lat * RAD, λ1 = a.lng * RAD, φ2 = b.lat * RAD, λ2 = b.lng * RAD;
    const d = 2 * Math.asin(Math.min(1, Math.sqrt(Math.sin((φ2 - φ1) / 2) ** 2 + Math.cos(φ1) * Math.cos(φ2) * Math.sin((λ2 - λ1) / 2) ** 2)));
    if (d < 1e-9) return { lat: a.lat, lng: a.lng };
    const A = Math.sin((1 - t) * d) / Math.sin(d), B = Math.sin(t * d) / Math.sin(d);
    const x = A * Math.cos(φ1) * Math.cos(λ1) + B * Math.cos(φ2) * Math.cos(λ2);
    const y = A * Math.cos(φ1) * Math.sin(λ1) + B * Math.cos(φ2) * Math.sin(λ2);
    const z = A * Math.sin(φ1) + B * Math.sin(φ2);
    return { lat: Math.atan2(z, Math.sqrt(x * x + y * y)) / RAD, lng: Math.atan2(y, x) / RAD };
  }
  function gcPath(a, b, n) {
    const pts = [];
    for (let i = 0; i <= n; i++) pts.push(gcPoint(a, b, i / n));
    return pts;
  }
  function bearing(a, b) {
    const φ1 = a.lat * RAD, φ2 = b.lat * RAD, Δλ = (b.lng - a.lng) * RAD;
    const y = Math.sin(Δλ) * Math.cos(φ2), x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
    return (Math.atan2(y, x) / RAD + 360) % 360;
  }

  /* ---------- the model: where is everyone, when ---------- */
  const isFlight = t => (t.mode || '').toLowerCase() === 'flight';
  const isCity = l => l.type !== 'transit';

  function buildModel(data) {
    const trip = data.trip || {};
    const legs = data.legs || [];
    const A = data.airports || {};
    const homeTz = trip.homeTz || 'UTC';
    const pt = l => (l && l.lat != null && l.lng != null) ? { lat: l.lat, lng: l.lng } : null;
    const ap = c => (c && A[c]) ? { lat: A[c].lat, lng: A[c].lng, tz: A[c].tz, name: A[c].name || c, code: c } : null;

    const cityIdx = legs.map((l, i) => isCity(l) ? i : -1).filter(i => i >= 0);
    const firstFlight = legs.find(t => !isCity(t) && isFlight(t) && t.from);
    const homeAp = firstFlight ? ap(firstFlight.from) : null;
    const lastFlight = [...legs].reverse().find(t => !isCity(t) && isFlight(t) && t.to);
    const endAp = lastFlight ? ap(lastFlight.to) : null;

    const moves = [];
    legs.forEach((t, i) => {
      if (isCity(t)) return;
      const prev = legs.slice(0, i).reverse().find(isCity) || null;
      const next = legs.slice(i + 1).find(isCity) || null;
      const fromAp = isFlight(t) ? ap(t.from) : null, toAp = isFlight(t) ? ap(t.to) : null;
      const flight = isFlight(t);
      const fp = t.fromPoint && t.fromPoint.lat != null ? t.fromPoint : null, tp = t.toPoint && t.toPoint.lat != null ? t.toPoint : null;
      const from = fp ? { lat: fp.lat, lng: fp.lng } : fromAp || (flight ? (pt(prev) || homeAp) : pt(prev));
      const to = tp ? { lat: tp.lat, lng: tp.lng } : toAp || (flight ? (pt(next) || endAp) : pt(next));
      const fromTz = (fromAp && fromAp.tz) || (prev && prev.tz) || (homeAp && homeAp.tz) || homeTz;
      const toTz = (toAp && toAp.tz) || (next && next.tz) || (endAp && endAp.tz) || homeTz;
      let dep = t.departTime ? zonedToUtc(t.start, t.departTime, fromTz) : null;
      let arr = t.arriveTime ? zonedToUtc(t.end || t.start, t.arriveTime, toTz) : null;
      let est = false;
      if (isFlight(t) && from && to && (dep != null || arr != null) && !(dep != null && arr != null)) {
        const dur = distKm(from, to) / 800 * 3600e3 + 40 * 60e3;
        if (dep != null) { arr = dep + dur; est = true; } else { dep = arr - dur; est = true; }
      }
      moves.push({ i, t, from, to, fromTz, toTz, dep, arr, est, fromName: (fp && fp.name) || (fromAp && fromAp.name) || (prev && prev.title) || 'Home', toName: (tp && tp.name) || (toAp && toAp.name) || (next && next.title) || 'Home', prevId: prev && prev.id, nextId: next && next.id });
    });
    // clamp estimated arrivals so they never run past the next departure
    const timed = moves.filter(m => m.dep != null && m.arr != null).sort((a, b) => a.dep - b.dep);
    timed.forEach((m, k) => { const n = timed[k + 1]; if (n && m.arr > n.dep) m.arr = n.dep - 30 * 60e3; });

    // city windows: from arrival of the last move into it to departure of first move out of it
    const cities = cityIdx.map((i, k) => {
      const l = legs[i];
      const tz = l.tz || homeTz;
      const inMoves = moves.filter(m => m.nextId === l.id);
      const outMoves = moves.filter(m => m.prevId === l.id);
      const arrTimes = inMoves.map(m => m.arr).filter(x => x != null);
      const depTimes = outMoves.map(m => m.dep).filter(x => x != null);
      // an untimed move leaves its day: the stay runs to the end of that day, so a same-day trip (say a 7pm train)
      // never shows the next city before you have actually gone
      const defaultIn = zonedToUtc(l.start, '10:00', tz);
      const defaultOut = zonedToUtc(l.end, '00:00', tz) + 864e5;
      const from = k === 0 ? -Infinity : (arrTimes.length ? Math.max(...arrTimes) : defaultIn);
      const to = k === cityIdx.length - 1 && !outMoves.length ? Infinity : (depTimes.length ? Math.min(...depTimes) : defaultOut);
      return { leg: l, tz, from, to, idx: k, untimedOut: outMoves.filter(m => m.dep == null), timedIn: arrTimes.length > 0 };
    });
    cities.forEach((c, k) => { if (k > 0 && !c.timedIn) c.from = Math.max(c.from, cities[k - 1].to); });
    return { trip, legs, A, homeTz, moves, timed, cities, homeAp, endAp };
  }

  // today is a travel day out of this city and the move has no timetable: still here, but heading off
  function leavingNow(c, nowMs) {
    const today = localParts(nowMs, c.tz).date;
    const m = c.untimedOut.find(x => x.t.start <= today);
    return m ? { move: m, toName: m.toName, today: m.t.start === today } : null;
  }

  function resolveNow(model, nowMs) {
    const { timed, cities, trip, homeAp, endAp, homeTz } = model;
    const firstDep = timed.length ? timed[0].dep : null;
    const lastArr = timed.length ? timed[timed.length - 1].arr : null;
    for (const m of timed) {
      if (nowMs >= m.dep && nowMs < m.arr) {
        const p = (nowMs - m.dep) / (m.arr - m.dep);
        const pos = isFlight(m.t) ? gcPoint(m.from, m.to, p) : { lat: m.from.lat + (m.to.lat - m.from.lat) * p, lng: m.from.lng + (m.to.lng - m.from.lng) * p };
        return { kind: 'moving', move: m, progress: p, pos, heading: bearing(m.from, m.to), tz: p < 0.5 ? m.fromTz : m.toTz };
      }
    }
    // layover between two timed moves that share a city pair
    for (let k = 0; k < timed.length - 1; k++) {
      const a = timed[k], b = timed[k + 1];
      if (nowMs >= a.arr && nowMs < b.dep && a.nextId === b.nextId && a.prevId === b.prevId) {
        return { kind: 'layover', at: a.to, atName: a.toName, tz: a.toTz, pos: a.to, nextMove: b, prevMove: a };
      }
    }
    if (firstDep != null && nowMs < firstDep) {
      const first = timed[0];
      return { kind: 'before', startsInMs: firstDep - nowMs, pos: first.from, tz: first.fromTz || homeTz, name: first.fromName, move: first };
    }
    if (lastArr != null && nowMs >= lastArr && nowMs >= (cities[cities.length - 1] ? cities[cities.length - 1].to : Infinity)) {
      const last = timed[timed.length - 1];
      return { kind: 'after', pos: last.to, tz: last.toTz || homeTz, name: last.toName, move: last };
    }
    for (const c of cities) {
      if (nowMs >= c.from && nowMs < c.to) {
        const l = c.leg;
        return { kind: 'city', city: c, leg: l, pos: { lat: l.lat, lng: l.lng }, tz: c.tz, leaving: leavingNow(c, nowMs) };
      }
    }
    // gap between cities with no timed move (e.g. a road transfer): stay with the earlier city
    let last = null;
    for (const c of cities) if (nowMs >= c.to) last = c;
    if (last) return { kind: 'city', city: last, leg: last.leg, pos: { lat: last.leg.lat, lng: last.leg.lng }, tz: last.tz, leaving: leavingNow(last, nowMs) };
    const c0 = cities[0];
    return c0 ? { kind: 'city', city: c0, leg: c0.leg, pos: { lat: c0.leg.lat, lng: c0.leg.lng }, tz: c0.tz } : { kind: 'unknown', tz: homeTz };
  }

  // what is next on the itinerary after nowMs
  function nextUp(model, nowMs) {
    const out = [];
    model.moves.forEach(m => { if (m.dep != null) out.push({ at: m.dep, title: m.t.title, kind: 'move', mode: m.t.mode, id: m.t.id, tz: m.fromTz }); });
    model.cities.forEach(c => {
      (c.leg.spots || []).forEach(s => {
        if (!s.date) return;
        out.push({ at: zonedToUtc(s.date, s.time || '12:00', c.tz), title: s.title, kind: 'spot', id: s.id, time: s.time || null, tz: c.tz, cat: s.category });
      });
    });
    return out.filter(x => x.at > nowMs).sort((a, b) => a.at - b.at);
  }

  function fmtDelta(ms) {
    const m = Math.max(0, Math.round(ms / 60000));
    const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
    if (d >= 2) return `${d} days`;
    if (d === 1) return `1 day ${h} h`;
    if (h) return `${h} h ${String(mm).padStart(2, '0')} min`;
    return `${mm} min`;
  }

  /* ---------- weather codes (WMO) ---------- */
  const WMO = {
    0: ['Clear', 'sun'], 1: ['Mostly clear', 'sun'], 2: ['Partly cloudy', 'partly'], 3: ['Overcast', 'cloud'],
    45: ['Fog', 'fog'], 48: ['Freezing fog', 'fog'], 51: ['Light drizzle', 'rain'], 53: ['Drizzle', 'rain'], 55: ['Heavy drizzle', 'rain'],
    56: ['Freezing drizzle', 'rain'], 57: ['Freezing drizzle', 'rain'], 61: ['Light rain', 'rain'], 63: ['Rain', 'rain'], 65: ['Heavy rain', 'rain'],
    66: ['Freezing rain', 'rain'], 67: ['Freezing rain', 'rain'], 71: ['Light snow', 'snow'], 73: ['Snow', 'snow'], 75: ['Heavy snow', 'snow'], 77: ['Snow grains', 'snow'],
    80: ['Showers', 'rain'], 81: ['Showers', 'rain'], 82: ['Heavy showers', 'rain'], 85: ['Snow showers', 'snow'], 86: ['Snow showers', 'snow'],
    95: ['Thunderstorm', 'storm'], 96: ['Thunderstorm, hail', 'storm'], 99: ['Thunderstorm, hail', 'storm']
  };
  const wmo = c => WMO[c] || ['—', 'cloud'];

  /* ---------- EXIF (JPEG): GPS + capture time ---------- */
  function parseExif(buf) {
    const v = new DataView(buf);
    if (v.byteLength < 4 || v.getUint16(0) !== 0xFFD8) return {};
    let off = 2;
    while (off + 4 < v.byteLength) {
      if (v.getUint8(off) !== 0xFF) break;
      const marker = v.getUint8(off + 1);
      const len = v.getUint16(off + 2);
      if (marker === 0xE1 && v.getUint32(off + 4) === 0x45786966) return readTiff(v, off + 10);
      if (marker === 0xDA) break;
      off += 2 + len;
    }
    return {};
  }
  function readTiff(v, base) {
    const le = v.getUint16(base) === 0x4949;
    const u16 = o => v.getUint16(base + o, le), u32 = o => v.getUint32(base + o, le);
    const typeSize = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };
    function ifd(offset) {
      const out = {};
      const n = u16(offset);
      for (let i = 0; i < n; i++) {
        const e = offset + 2 + i * 12;
        const tag = u16(e), type = u16(e + 2), count = u32(e + 4);
        const size = (typeSize[type] || 1) * count;
        const valOff = size > 4 ? u32(e + 8) : e + 8;
        out[tag] = { type, count, off: valOff };
      }
      return out;
    }
    const str = f => { let s = ''; for (let i = 0; i < f.count - 1; i++) s += String.fromCharCode(v.getUint8(base + f.off + i)); return s; };
    const rat = (f, i) => { const o = base + f.off + i * 8; const d = v.getUint32(o + 4, le); return d ? v.getUint32(o, le) / d : 0; };
    const res = {};
    const i0 = ifd(u32(4));
    if (i0[0x8769]) {
      const exOff = u32(i0[0x8769].off);
      const ex = ifd(exOff);
      const dto = ex[0x9003] || ex[0x9004];
      if (dto) res.takenAt = str(dto).replace(/^(\d{4}):(\d{2}):(\d{2}) /, '$1-$2-$3T');
      const off = ex[0x9011];
      if (off) res.offset = str(off);
    }
    if (i0[0x8825]) {
      const gpsOff = u32(i0[0x8825].off);
      const g = ifd(gpsOff);
      if (g[2] && g[4] && g[1] && g[3]) {
        const dms = f => rat(f, 0) + rat(f, 1) / 60 + rat(f, 2) / 3600;
        let lat = dms(g[2]), lng = dms(g[4]);
        if (str(g[1]) === 'S') lat = -lat;
        if (str(g[3]) === 'W') lng = -lng;
        if (isFinite(lat) && isFinite(lng) && (lat || lng)) { res.lat = lat; res.lng = lng; }
      }
    }
    return res;
  }

  // Which stop does a photo belong to? GPS close to a stop wins; otherwise the itinerary at the moment it was taken.
  // Photos taken far from every stop (at home before the trip, say) get no stop rather than the "nearest" one.
  function assignPlace(model, o) {
    const RADIUS_KM = 120;
    const hasPin = o.lat != null && o.lng != null;
    if (hasPin) {
      const n = nearestCity(model, { lat: o.lat, lng: o.lng });
      if (n && n.d <= RADIUS_KM) return { legId: n.city.leg.id, place: n.city.leg.title, lat: o.lat, lng: o.lng, how: 'gps', tz: n.city.tz };
      return { legId: '', place: '', lat: o.lat, lng: o.lng, how: 'gps', tz: null };
    }
    if (o.instant != null) {
      const st = resolveNow(model, o.instant);
      if (st.kind === 'city') return { legId: st.leg.id, place: st.leg.title, lat: st.pos.lat, lng: st.pos.lng, how: 'itinerary', tz: st.tz };
      if ((st.kind === 'layover' || st.kind === 'moving') && st.pos) return { legId: '', place: '', lat: st.pos.lat, lng: st.pos.lng, how: 'itinerary', tz: st.tz };
    }
    return { legId: '', place: '', lat: null, lng: null, how: null, tz: null };
  }

  function nearestCity(model, p) {
    let best = null;
    model.cities.forEach(c => {
      const d = distKm(p, { lat: c.leg.lat, lng: c.leg.lng });
      if (!best || d < best.d) best = { city: c, d };
    });
    return best;
  }

  return { tzOffsetMs, zonedToUtc, localParts, distKm, gcPoint, gcPath, bearing, buildModel, resolveNow, nextUp, fmtDelta, wmo, parseExif, nearestCity, assignPlace, isFlight, isCity };
});
