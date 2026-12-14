# Deezi Street Radar

A GTA-style real-life GPS map that runs in your phone's browser and installs like an app (PWA).

- Follows your real GPS position with a game-style arrow; drive view tilts and turns with you, map view shows the whole area north up.
- Shows police stations and speed, red-light, plate-reader (Flock/ALPR), traffic and other cameras that people have mapped in OpenStreetMap.
- Beeps, vibrates and speaks when a camera, police report, accident, road work or hazard is ahead.
- Wanted stars (top right) light up for police spots and enforcement cameras within about 1,600 ft. They flash when a driver reported police within half a mile.
- Report button: police, accident, camera, road work, hazard. Reports fade on their own.
- Four themes: Neon night, Vice sunset, Classic radar, Day map.
- 2D or 3D. In 3D the map tilts and buildings rise to their mapped height when you zoom in.
- Speed readout, the road's posted limit when OpenStreetMap has it, search, and a waypoint (long-press the map).
- **Intro screens** on first open: five swipe screens that end by asking for location. Skip any time; Settings > Show intro again.
- **Routes with turn-by-turn voice**: a purple GTA-style route line, the next turn at the top, time, miles and arrival time at the bottom. Drive off the route and it reroutes, then says "back on your route".
- **Route camera count**: a pill such as "3 cameras on this route · 1 police" that counts down as you pass them. Tap it for the list.
- **Camera-ahead alert**: what is ahead (plate reader, speed or red-light camera, police report), the distance counting down, the speed limit sign and your speed in a bubble that turns red when you are over.
- **Voice co-pilot** (mic button): say "take me to Walmart in Gulfport", "nearest coffee", "how far", "cameras ahead" or "cancel route". It answers out loud. Browsers without voice typing get a text box.
- **Offline maps**: download the West Coast (Waveland, Bay St. Louis, Diamondhead, Kiln, Picayune), the East Coast (Pass Christian, Long Beach, Gulfport, Biloxi) or the current view. The street map, labels, cameras and police spots then work with no signal.
- **Quick chips**: Radar (cameras and police within 2 miles), Restaurant, Hotel and Coffee (nearest places, tap Go to route there).
- **2D, 3D and satellite** switch on the left, with the Layers button under it.

## What is live and what is fixed

| Layer | Kind | Source |
|---|---|---|
| Your position, speed, heading | Live | Your phone's GPS and compass |
| Map, roads, 3D buildings | Fixed map | OpenFreeMap vector tiles from OpenStreetMap |
| Police stations on the Mississippi Coast | Checked | Each agency's own website (`js/verified.js`), checked Dec 11, 2026; placed on the map with Nominatim |
| Police stations elsewhere, cameras | Fixed spots | OpenStreetMap via the Overpass API, saved on the phone for 12 hours |
| Businesses and places | Fixed map | OpenStreetMap names in the map tiles |
| Speed limit | Fixed | `maxspeed` on the nearest OpenStreetMap road (often missing) |
| Driver reports | Live | This phone only, or shared through Firebase once set up |
| Routes and turns | Live | OSRM on the FOSSGIS server `routing.openstreetmap.de` (backup: OSRM demo server), OpenStreetMap roads. Free community servers: one request a second at most, so reroutes wait at least 15 seconds |
| Satellite photos | Fixed photos | USGS The National Map orthoimagery (US public domain). Needs a signal |
| Restaurants, hotels, coffee | Fixed map | OpenStreetMap via Overpass; with no signal, from the downloaded map |
| Voice co-pilot | Live | The browser's speech recognition (Chrome sends audio to Google to turn it into text); answers use the phone's own voice |

Mississippi law (Miss. Code § 17-25-19) bans speed and red-light cameras, so mapped ones inside Mississippi are left out. Flock plate readers are allowed and do show; Bay St. Louis approved Flock cameras at busy intersections in 2024.

Any pin can be hidden with **Wrong spot, hide it**; **Settings > Show hidden spots** brings them back.

There is no public live feed of where police cars are, so the app never shows patrol car positions. Police markers with a red/blue badge are driver reports.

## Run it

GPS only works on `https://` or `http://localhost`, so open it through a local server or GitHub Pages, not by double-clicking `index.html`.

### Android (Termux)

```sh
pkg update && pkg install -y python unzip
termux-setup-storage            # once, so Termux can read Downloads
cd ~ && unzip -o ~/storage/downloads/real-life-map.zip -d street-radar
cd street-radar && sh serve.sh
```

Then open `http://localhost:8080` in Chrome on the phone, allow location, and use Chrome's menu > **Add to Home screen** / **Install app**.
Works on ARM64 and x86_64 Termux. Keep Termux open while you use it, or host it on GitHub Pages (below) so it runs without Termux.

### Linux (Ubuntu/Xubuntu, also proot-distro on Android)

```sh
unzip real-life-map.zip -d street-radar && cd street-radar
./serve.sh            # installs nothing if python3 exists; falls back to Node if present
xdg-open http://localhost:8080
```

### Windows

Unzip, then double-click `serve.bat` (or run `powershell -ExecutionPolicy Bypass -File serve.ps1`). It installs Python with winget if missing and opens `http://localhost:8080`.

### Chromebook (Crostini Linux)

```sh
sudo apt install -y python3 unzip
unzip real-life-map.zip -d street-radar && cd street-radar && ./serve.sh
```

Open `http://localhost:8080` in ChromeOS Chrome (ChromeOS forwards Linux ports to localhost). Use `localhost`, not `penguin.linux.test`, or GPS stays off.

## Put it on GitHub Pages (public)

Live at https://deezi74.github.io/Deezi-Street-Radar/ (from the public repo deezi74/Deezi-Street-Radar). To set up your own copy:

1. Create a repo on GitHub, for example `Deezi-Street-Radar`.
2. Upload every file in this folder (including `.github/workflows/pages.yml` and `.nojekyll`) to `main`.
3. Repo **Settings > Pages > Source: GitHub Actions**.
4. The workflow publishes to `https://<your-user>.github.io/<repo>/`. Open it on your phone and install it.

## Shared reports (so other drivers see them)

Reports stay on each phone until you add a free Firebase project:

1. [console.firebase.google.com](https://console.firebase.google.com) > Add project (Analytics not needed).
2. Build > **Firestore Database** > Create database (production mode, nearest US location).
3. Firestore > **Rules**: paste `firestore.rules` from this folder and Publish.
4. Optional: Firestore > **TTL policies** > collection `reports`, field `expiresAt`, so old reports delete themselves.
5. Project settings > **Your apps** > Web app (`</>`) > register. Copy `apiKey` and `projectId` into `js/config.js`:

   ```js
   window.RLM_CONFIG = { firebase: { apiKey: 'AIza...', projectId: 'your-project-id' } };
   ```

6. Redeploy. The report sheet then says reports are shared.

The Firebase web key is not a secret; the rules let anyone read reports and add new ones, allow only a single "not there" vote at a time, and block edits and deletes. A shared report shows where it was made, so it tells others where a driver was at that moment. For heavier use, add Firebase App Check to slow down spam.

## Files

```
real-life-map/
├── index.html               app page
├── manifest.webmanifest     install as an app
├── sw.js                    offline cache (app files, recent tiles, downloaded areas)
├── css/app.css              GTA-style HUD, sheets, themes
├── js/config.js             Firebase settings for shared reports (off by default)
├── js/style.js              map look for each theme, 2D and 3D layers
├── js/blips.js              map icons drawn in code
├── js/verified.js           checked police stations (Coast) and the Mississippi camera ban
├── js/spots.js              police and camera spots from OpenStreetMap
├── js/reports.js            driver reports, local or Firestore
├── js/intro.js              first-run intro screens and the location ask
├── js/app.js                GPS, HUD, ahead alerts, wanted stars, search, waypoint, 2D/3D/satellite
├── js/route.js              routes, turn-by-turn voice, reroute, route camera count
├── js/copilot.js            voice co-pilot (speech in, spoken answers out)
├── js/chips.js              Radar, Restaurant, Hotel, Coffee chips
├── js/offline.js            offline map downloads (tiles, fonts, camera and police spots)
├── vendor/                  MapLibre GL JS 4.7.1 (BSD-3-Clause)
├── icons/                   app icons
├── firestore.rules          rules for shared reports
├── serve.sh / serve.ps1 / serve.bat   local server, checks for Python first
└── .github/workflows/pages.yml        GitHub Pages deploy
```

## Offline maps

Layers > **Offline maps** > Download. Each area is a separate download that you start, because OpenFreeMap's terms allow offline downloads of at most 3,000 map pieces and 50 MB each, 4 at a time. West Coast is about 800 pieces and East Coast about 400. Downloads stop at 50 MB. Tap **Update** now and then (OpenFreeMap updates weekly) and **Delete** to free the space.

Offline you get the street map at full detail, labels, cameras and police spots, alerts, your speed and the route camera count for a route you already started. Routes, search, the speed limit lookup and satellite photos need a signal. Downloads need the installed app or GitHub Pages (`https://`), not a file opened from disk.

## Using it

- **Map / Drive** button: full area north up, or the tilted follow camera.
- **2D / 3D / SAT** on the left: flat map, tilted map with buildings, or satellite photos.
- **Mic** button: the co-pilot. Tap the card it shows to type instead.
- **Go / Route here / Start route**: in search results, on places, on the waypoint and on a long-press. End a route with × on the bottom bar.
- **N / H**: north up or turn with your heading.
- **Layers** button: theme, which spots and reports show, alert sound and voice, Offline maps, demo drive, show the intro again, clear your reports.
- Long-press the map: route here, set a waypoint, or report at that spot.
- Tap a spot or report for details. Tap **Not there** on a report that is gone.
- If a real camera is missing, add it on openstreetmap.org (the app links to each spot there). New spots show after the 12-hour cache refreshes.

## Themes, rides, voices, gas and addresses (added Dec 13, 2026)

- **Map themes:** eight looks. The original four (Neon night, Vice sunset, Classic radar, Day map) are unchanged; Old West, Wasteland, Holiday lights and Plain street are new. Pick in Settings or in setup.
- **Your ride:** the marker that turns with you. Radar arrow (the original, still the default), GPS arrow, Neon bike, Horse, Go-kart, Dune buggy, Speedboat, Hover car. They are shaded top-down pictures with a colored glow that tilt with the 3D view, not full 3D models.
- **Voice styles:** Standard is the original voice. Calm, Hype, Cartoon, Dispatch and Cowboy change the pitch and speed of the phone's own voice and add a few lines of their own to turns, new routes, arrivals and alerts. Tap one to hear a sample.
- **Setup:** after the original five intro screens come three steps (theme, ride, voice) with a progress bar on top. If you have already seen the intro, only the three steps show, once. Settings > Show intro again runs it all.
- **You are on:** a label above your marker with the street name, and the house number when you are zoomed in close. Turn it off in Settings. It reads names from the map tiles, so it works offline too.
- **Addresses:** house numbers appear on the map at zoom 17 and closer. Long press a spot to see its address.
- **Gas:** the Gas chip lists nearby stations from OpenStreetMap, shows the weekly Gulf Coast regular price (U.S. Energy Information Administration, region PADD 3, which includes Mississippi; there is no Mississippi-only weekly figure), and lets drivers add the price they see at a station. Station prices stay on the phone until Firebase sharing is set up (same as reports; `firestore.rules` now has a `gasprices` section to publish). No free live feed of every station's price exists in the U.S.
- **Weekly price refresh:** the Pages workflow runs each Tuesday and on every push, and writes `data/gas-average.json` from EIA's weekly history page, with the FRED copy as a backup (`.github/gas_average.py`). If that fetch fails, the saved file is kept.

## Buildings and 3D rides (added Dec 14, 2026)

- **Buildings on every theme:** buildings now have glowing outlines in each look. OpenStreetMap is missing many buildings on the Mississippi Coast, so where the map tiles have few, the app loads the state's building footprints (Microsoft footprints published by MARIS, ODbL) from the Mississippi DEQ map server for the area on screen, at zoom 15 and closer. They draw flat in 2D and raised in 3D, and their street addresses show at zoom 17 and closer. Only the address field is requested, never owner names. Satellite view shows the real photos instead.
- **3D rides:** each ride is a small low-poly 3D model drawn with WebGL right on the map. It turns with your heading, tilts with the 3D camera, hides behind 3D buildings and keeps the same size on screen at any zoom, with a colored ring under it. Settings > 3D rides turns it off on a slow phone. If 3D can't start, the flat ride pictures show as before.

## Ideas for later

- Offline routing (a routing engine running on the phone).
- Saved places such as Home and Work for the co-pilot.
- Report photos and comments (needs Firebase Storage and moderation).
- Mississippi DOT traffic camera stills, if MDOT allows reuse of its feed.
- Android app wrapper (Trusted Web Activity) for the Play Store.

## Credits

Map data © OpenStreetMap contributors (ODbL); fix a wrong road at openstreetmap.org/fixthemap. Tiles: OpenFreeMap, schema © OpenMapTiles. Routes: OSRM, served by FOSSGIS and the OSRM project. Satellite: USGS The National Map. Spots and places via the Overpass API. Search by Nominatim. Map engine: MapLibre GL JS. Use it as a helper, keep your eyes on the road, and follow traffic laws.
