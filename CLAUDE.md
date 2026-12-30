# Trip site

A static itinerary site. `trip.json` is the data, `index.html` renders it, Netlify deploys on push to `main`.

## How the human works

**They never write or read JSON. That's your job.**

They will say things like "make Kyoto five nights", "we booked the Park Hyatt", "add this Airbnb", "what's it costing so far". Take that, make the edit, and reply in plain English: what changed, what it means for the dates, what it costs now.

Rules for every response:

- **Never show JSON** unless they explicitly ask to see the file.
- **Never ask them to edit a file.** If something needs changing, change it.
- **Always cascade dates.** Changing the length of one stay shifts everything after it. Do that automatically, don't ask permission, and report the new dates. Leaving the trip with gaps or overlaps is a bug.
- **Say when something breaks.** If a change pushes the trip past the return flight, or leaves a night with nowhere to sleep, lead with that.
- **Commit after each change** with a plain-English message. Don't ask whether to commit.
- **Hold pushes until asked.** Keep committing after each change as above, but don't run `git push` until the human explicitly says to push (e.g. "ok, push it"). This lets them batch a run of edits and review before it goes live. When they do say push, just push everything queued — no need to ask which commits.
- **Confirm briefly.** Two or three lines. They're often on a phone.

There are slash commands in `.claude/commands` for the common jobs: `/add`, `/nights`, `/city`, `/book`, `/check`. Plain English without a command should work identically.

## Files

- `trip.json` — the only source of truth. Never duplicate data into the HTML.
- `index.html` — self-contained frontend (public view and the `/james` private view). No build step. Dependencies are Google Fonts and Leaflet (the route map), both loaded from a CDN — no package.json, no bundler.
- `inbox.md` — raw captured URLs waiting to be processed.
- `README.md` — setup notes for the human.
- `private/` — encrypted-private-data tooling. `private.enc.json` — the encrypted private data, committed. `_redirects` — Netlify routing for `/james`.

## Schema

```
trip: { title, depart, return, travellers, homeTz }
legs: [ leg | transit ]
```

**leg** (a place you sleep)
`id, type:"leg", title, climate, start, end, lat, lng, tz, image, images[], body, stays[], spots[]`

**transit** (a movement between legs)
`id, type:"transit", title, mode, duration, flightNo, from, to, departTime, arriveTime, start, end, priceAud, body, status, group, image`

**stay** (inside a leg)
`id, title, subtitle, start, end, lat, lng, priceAud, url, image, images, body, status`

**spot** (inside a leg — eat, see, do)
`id, title, category, lat, lng, url, priceAud, image, body, status`

### Field rules

- `climate` is one of `cold | cool | temperate | warm | hot`. It's not shown on the site at all any more (an earlier icon treatment for it didn't land well) — keep it in the data anyway, honestly set for the season, in case it's useful later.
- `status` is one of `idea | shortlist | held | booked`. This is the main colour-coded signal on the site — each has its own colour, icon, and label (grey/idea, blue/shortlist, amber/held, green/booked) — so keep it accurate, it's what the human actually reads at a glance. Default new items to `idea`.
- `priceAud` on a **stay** is per night, a whole number, no currency symbol — the site multiplies by nights. On a **spot** it's a flat one-off cost (a ticket, a meal). Stay and spot prices are the shared/total cost for the whole group, not per person. On a **transit** it's different: for a **flight**, `priceAud` is the *per-person* fare — the site multiplies by `trip.travellers` when showing the "Together" total. For a train, bus, car or ferry, it's the flat shared cost same as a spot (no multiplying by travellers). Keep that split straight, so don't put a per-person flight fare in as if it were a shared total or vice versa. For a connecting flight (segments sharing a `group`), put the whole fare on one segment only, never split or repeat it across segments.
- `departTime`/`arriveTime` on a **transit** are optional 24-hour `HH:MM` local times. When both are set, the transit row shows a big departures-board-style readout. Only set these from a real timetable or booking, never guess a time.
- `from`/`to` on a **transit** are optional IATA airport codes (`BNE`, `TPE`) shown alongside the time readout. Flights only — leave off for trains, cars, ferries.
- `flightNo` on a **transit** is optional (e.g. `"EVA Air 316"`, `"VietJet 83"`). Only set it when you actually have it — a real booking or a search result, never invented. Skip it for anything that isn't a flight, and don't add other flight trivia (aircraft type, seat config) — it's noise the human didn't ask for.
- `group` on a **transit** is optional. Give two or more *consecutive* transit entries the same `group` string and the site renders them as one visually linked card (a connecting flight, or a flight followed by a road transfer) instead of separate ones, with a layover/transfer connector between them. The string itself is shown as the card's label, so write it as a short human caption, e.g. `"Connecting via Taipei"`. Use this — rather than cramming a multi-leg journey into one transit's `body` — whenever a single booking or journey actually involves more than one distinct movement (a stopover, a flight-then-car transfer). Each segment keeps its own `id`, times, and `status`.
- `payOnDay` on a **transit** is optional, `true` for anything you pay for at the station or on the vehicle (an IC card tap, a local bus, a metro ride) so it doesn't need buying ahead. Any transit that isn't `booked` and isn't `payOnDay` gets a "To buy" flag on the site. There is no separate "Still to buy" list on the page; the flag on the item is all there is. Leave it off for anything that needs purchasing in advance.
- `date` on a **spot** is optional (`YYYY-MM-DD`), set when a day trip or activity is planned for a specific day. The calendar shows a dated spot as a chip on that day and in the day detail. Only set it on major planned activities, not every restaurant.
- `buyAhead` on a **spot** is optional, `true` for a day trip or activity whose transport or ticket should be bought in advance (e.g. a reserved highway bus). It gets a "To buy" flag until it is `booked`. A day trip's `priceAud` is its return fare.
- `bookVia` on a **transit or spot** is optional, a short plain-English note on where to buy it (e.g. `"JR-East Train Reservation, paper ticket collected at the station"`). Shown on the "To buy" flag.
- There is no `ticket` field any more. Booking references, pick-up codes and collection instructions are private, see "Public and private versions" below.
- `id` is a short kebab-case slug, unique across the whole file.
- Dates are `YYYY-MM-DD`. Legs render in array order, so keep the array chronological.
- `lat`/`lng` are optional on a leg, stay, or spot — without them, the Map link falls back to a text search of the title. On a **leg** they also place its marker on the route map, so set them for anything that should appear there.
- `category` on a spot is a short label like `Eat`, `See`, `Shop`, `Drink`.
- `image` is optional on a leg, stay, spot, or transit — a direct URL to a photo. Without one, the site shows a colour block instead (or, on a transit, just the mode icon), so it's safe to leave blank. The site crops it consistently on its own, so any aspect ratio works — an Unsplash link is a good default. On a transit it's only worth setting for something visually distinctive (a scenic train, a ferry) — most transit legs are fine with just the icon.
- `images` is optional on a **leg**, where it means something different than on a **stay**. On a leg, it's an optional list of extra city photos for the calendar. The calendar gives every day of the trip its own photo and never repeats one: it takes a leg's `images`, then its `image`, then photos from the city's spots (See, then Do, then Eat), then its stay photos, skipping any already used. Extra leg photos just give it better choices on longer stays. On a **stay**, it's a small swipeable gallery on that stay's card (a handful of real photos of the actual place, once it's booked) - a nice-to-have, not required. Both fall back to the single `image` if `images` isn't set, and `image` should equal `images[0]` so the fallback and the first photo shown always match.
- There is no budget on this site. The budget section was removed from `index.html` on purpose. Don't add `trip.budget` or bring it back, and don't report running totals unless the human asks.

## Highlights front page

`trip.mode: "highlights"` (set on 30 Dec 2026, after the trip) swaps the live map for a highlights page: a video hero, the route map, one chapter per city leg in trip order, then the full calendar and leg cards folded under "The full itinerary, day by day" (open by default on `/james`). Remove `trip.mode` to get the live view back. Code is `highlights.js` + `highlights.css`. It may become a sign-up landing page later; don't add any sign-up wording or buttons until asked.

- `trip.tagline` is the line under the title. `trip.heroVideo` is the YouTube link in the hero (`trip.heroTitle` is its label if it is not in `videos`).
- City legs take `country` and `summary` (one plain factual sentence).
- A spot with `highlight: true` gets a card in its chapter. `highlight: false` keeps it off the page. With no `highlight`, an `idea` or `shortlist` spot is listed under "More ideas".
- Day trips: the parent spot (`highlight: true`, optional `from` for the town it left from) owns the stops that have `partOf: "<parent id>"`, listed in array order, so keep them in the order they happened.
- A card uses the owner's photo tagged to that spot, else one taken nearby that day, else the spot's `image`.
- Videos from `trip.json` and `/post` appear in their leg's chapter. Only the player on screen autoplays, muted, and not at all with reduced motion or data saver on.
- Run `node tests/highlights.test.mjs` after touching it.

## Live view and photo journal

The root page opens on a full-screen map of where the trip is right now, worked out from `trip.json` and the clock (`live-core.js`: `buildModel`/`resolveNow`), with live local time and weather inside each stop of the day-by-day sequence, a Live status link on each flight (Google and Flightradar24), and posted photos shown under the stop they were taken in. The page reads in trip order, not by category: don't add separate Places, Flights or Journal sections. Files: `live-core.js` (pure logic), `live.js` + `live.css` (the page), `post.html` (phone upload page with colour grading and photo location), `netlify/functions/*.mjs` (photos, upload, comments, videos), `package.json` + `netlify.toml` (only for those functions), `tests/`.

- **Run the tests after touching any of it:** `node tests/core.test.mjs && node tests/live.smoke.mjs && node tests/highlights.test.mjs`. No installs needed.
- `trip.json` has two extra top-level tables: `airports` (`IATA: { name, lat, lng, tz }`) and `airlines` (`"Jetstar": { iata, icao }`). When a new flight uses an airport or airline that is missing, add it. Set a flight's `from`/`to` codes when known. Every city leg needs `lat`, `lng` and `tz` or it won't show on the map or clocks.
- A transit can have optional `fromPoint` / `toPoint` (`{ name, lat, lng }`) when it starts or ends somewhere that isn't a city leg or airport, such as Shirakawa-go on the Takayama to Kanazawa bus day. The live map uses it for the position and the layover name.
- A transit with `departTime` and `arriveTime` is treated as moving between those times. A flight with only one of them gets an estimated duration from distance.
- Every photo gets the same automatic colour correction (`grade-core.js`: auto exposure and white balance, then a warm, airy, slightly faded look with rich turquoise and earth tones). There is deliberately no grade picker. A photo is filed under the stop its GPS is within 120 km of, otherwise under the stop the itinerary says you were at when it was taken, otherwise under none (shown as "On the move and miscellaneous" under Now: photos with no place are mostly commutes between stops). The owner can fix a place, caption or poster, or remove a photo, from the "Posted so far" list on `/post` or from the photo viewer when the posting code is on the phone. Photos live in Netlify Blobs and are posted at `/post` with a posting code, set as the `UPLOAD_TOKEN` environment variable on this Netlify project and remembered on the phone after the first use. Never put the code in the repo (this repo is public).
- Family comments: anyone can leave a name and comment under a photo in the viewer (`netlify/functions/comments.mjs`, stored in the photos blob store under `cm/<photoId>.json`, no code needed). The owner (posting code on the phone) sees a Remove button on each comment, and removing a photo removes its comments. A comment count shows on the thumbnail.
- The page follows the clock. A stay runs to the end of its last day unless a move out has a real departure time, so a same-day untimed trip (say an evening train) keeps showing the city you are in, with "Leaving for X today", and flips at midnight. Once a stay is over its card folds to a small header and its photos (no list of what was planned); journeys that are over disappear from the page. `decoratePast()` in `live.js` does this. Don't put transit times in just to make this work, only real timetable times.
- Photos can also be filed under a spot: a second dropdown lists the stays, restaurants and sights listed for the chosen place (`spotId`), and a free-text field takes the name of somewhere not on the list yet (`spotNote`). When asked to find details for missing spots, read the public list at `/api/photos` on the live site, find the photos with a `spotNote` and no matching spot, look the places up and add them to `trip.json` as spots (status `idea`). A photo whose `spotNote` matches a spot's title links up by itself, no need to touch the photo record.
- Daily soundtrack: `trip.json` has an optional top-level `music` table keyed by date (`YYYY-MM-DD`): `{ note, albums: [ { when, artist, title, url, art } ] }`. Three whole albums in the order of the day, Raye-style soul and jazz-pop by default, each `url` a `music.apple.com/au/album/<slug>/<id>` link (they open in the Music app on a phone). Find the ids with the iTunes Search API (`itunes.apple.com/search?entity=album&country=au`), use the `artworkUrl100` image with `100x100bb` changed to `300x300bb`, and never invent an id. It shows in the Now card on that day and in the calendar day detail. Add one per day when asked.
- Day videos: `trip.json` has an optional top-level `videos` table keyed by date (`YYYY-MM-DD`): a list of `{ title, url, vertical, leg }`. YouTube links (Shorts included). They show under the named leg (`leg` is a leg id; without it, the first leg whose dates include that day) and in the calendar day. `vertical: true` keeps a tall 9:16 shape. The title says which day it is for, e.g. "Osaka: Day 1" is the first date of the Osaka leg.
- Posted videos: the owner can also add a day video from the "Add a day video" box on `/post` (YouTube or Shorts link, day, place, vertical tick, with the posting code remembered on the phone). These are stored in Netlify Blobs by `netlify/functions/videos.mjs` (`/api/videos`, `videos.json` in the photos store), not in `trip.json`, and `live.js` merges them with the `videos` table (`S.extraVideos`, `window.TRIP_VIDEOS_EXTRA`, `window.videosOn` in `index.html`). They can be removed from the same page. When asked to move one into `trip.json`, add it to `videos` and remove it from `/post`. Videos given to you in chat still go into `trip.json`.
- The "no package.json" rule is relaxed for this: the only dependency is `@netlify/blobs`, for the functions. Don't add anything else, and keep the pages themselves build-free.
- The calendar shows at most two chips a day (one on phones) with the rest behind a +N chip that opens the day. Keep it that way.

## Processing the inbox

When asked to "process the inbox":

1. Read `inbox.md`. Each non-empty line is a URL, optionally followed by a note after a `|`.
2. For each URL, fetch it and extract: name, coordinates if present, a one-line description.
   - **Google Maps** short links: follow the redirect and read the expanded URL. Coordinates sit in the `!3d{lat}!4d{lng}` pattern. This is the most reliable source.
   - **Airbnb / Booking.com**: they block scrapers aggressively. Expect the title and little else. Take what you can get and leave the rest blank rather than guessing.
   - If a fetch fails entirely, leave the line in `inbox.md` and say so. Never invent details.
3. Work out which leg it belongs to by comparing its coordinates to each leg's `lat`/`lng` and taking the nearest. If there are no coordinates, ask.
4. Decide `stay` vs `spot` from the source: accommodation sites are stays, everything else is a spot.
5. Write it into the right array in `trip.json` with `status: "idea"`.
6. Remove processed lines from `inbox.md`.
7. Commit with a message naming what was added.

## Filing booking confirmations

The human drops confirmation emails (`.eml`, screenshots, forwarded text) at the project root when something gets booked. When asked to file them, or when new ones just appear:

1. Move each file into `confirmations/` (create it if needed) with a descriptive name, e.g. `2026-12-04-bne-cns-kix-booking-confirmed.eml`. This folder is gitignored — it holds PNRs, ticket numbers, passenger DOB, booking-management links with access tokens, and other things that must never reach the public site.
2. Extract anything trip-relevant into `trip.json` on the matching leg/stay: `status: "booked"`, the real `priceAud`, exact times/flight numbers, and any genuinely useful body-worthy fact (confirmed baggage allowance, a transfer gotcha) per the usual body-writing rules.
3. Record the booking reference, PNR(s), ticket number, and any other identifying detail in `confirmations/index.md` (create it if needed) — one entry per booking, plain markdown. This is the only place those details should live.
4. Never put a PNR, booking reference, pick-up code, ticket number, PIN, booking-management URL or access token into `trip.json` or `index.html`. The repo and the root site are public. Put them in `private/source.json` (see below) and in `confirmations/index.md`.
5. Commit the `trip.json` change with a message naming what got confirmed. `confirmations/` itself is never committed (it's gitignored) — don't fight that.

## Public and private versions

The same `index.html` serves two views. The root URL (`/`) is public, built only from `trip.json`, for people following along. `/james` is the private view: it asks for a passphrase, decrypts `private.enc.json` in the browser, and shows a "Private" box on each stay and transit card (booking refs, PNRs, pick-up codes, collection instructions, host phones, addresses, QR codes).

- `private/source.json` is the private data, gitignored. Shape: `{ "items": { "<leg, stay or spot id>": { "rows": [["Label","Value"], ...], "qr": ["data:image/png;base64,..."] } } }`. `qr` is optional, a list of image data URIs.
- `private/.passphrase` is the passphrase, gitignored. Never print it in chat unless the human asks, and never commit it.
- After any change to `private/source.json`, run `node private/encrypt.mjs`. It writes `private.enc.json` at the repo root, which IS committed (it is encrypted, so safe even though the repo is public). Commit it with the change. No dependencies, no package.json.
- `_redirects` serves `/james` from `index.html`. Don't remove it.
- When a booking is confirmed or a QR code arrives: add or update the item's rows in `private/source.json`, re-encrypt, commit. Keep `trip.json` to the public facts (status, price, times, seat, general advice).
- Never put in `private/source.json`: card numbers, passport numbers, date of birth. They have no use on the day.
- Whatever has already been committed in plain text stays in git history. Don't commit private details to `trip.json`, `index.html` or any non-encrypted file.

## Writing style for `body` fields

Match the existing entries. Plain, specific, useful. Say what's actually true about a place including the downsides — grey weather, closures, a long walk uphill in the snow. No marketing language, no "nestled", no "vibrant". Australian English. Avoid em dashes; use commas or full stops.

Keep `body` to one or two sentences on a spot, two or three on a stay or leg.

**Default to no body at all.** Only write one if there's something exceptionally useful in it — a genuine gotcha, a real distinguishing fact, something that changes a decision. Review scores, review counts, generic amenity lists ("has a restaurant", "free WiFi"), and anything you'd only know from reading the listing's own marketing copy are noise, not information — leave them out even if they were sitting right there in the source. An empty `body` is the correct, common case, not a gap to fill.

**Never estimate or guess `priceAud`.** The human supplies actual prices themselves. If a source doesn't show one, leave the field off — don't infer one from "similar places" or a budget figure.

## Things not to do

- Don't add a build step or a framework. The pages are plain files; the one `package.json` exists only for the photo functions (see Live view above).
- Don't put secrets in the repo. It's a public Netlify site.
- Don't reformat `trip.json` wholesale in a way that makes the diff unreadable. Two-space indent, keys in the order above.
- Don't change `index.html` when the task is a data change.
