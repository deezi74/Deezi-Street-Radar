# Deezi Street Radar

A GTA-style real-life GPS map that runs in your phone's browser and installs like an app (PWA).

- Follows your real GPS position with a game-style arrow; drive view tilts and turns with you, map view shows the whole area north up.
- Shows police stations and speed, red-light, plate-reader (Flock/ALPR), traffic and other cameras that people have mapped in OpenStreetMap.
- Beeps, vibrates and speaks when a camera, police report, accident, road work or hazard is ahead.
- Wanted stars (top right) light up for police spots and enforcement cameras within about 1,600 ft. They flash when a driver reported police within half a mile.
- Report button: police, accident, camera, road work, hazard. Reports fade on their own.
- Four themes: Neon night, Vice sunset, Classic radar, Day map.
- 2D or 3D. In 3D the map tilts and buildings rise to their mapped height when you zoom in.
- Speed readout, the road's posted limit when OpenStreetMap has it, search, and a waypoint (long-press the map) with a link to turn-by-turn in Google Maps.
- Works offline for the app itself and recently seen map tiles.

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

Not done yet: GitHub Pages makes the app public on the internet, and free Pages needs a public repo.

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
├── sw.js                    offline cache (app files + recent tiles)
├── css/app.css              GTA-style HUD, sheets, themes
├── js/config.js             Firebase settings for shared reports (off by default)
├── js/style.js              map look for each theme, 2D and 3D layers
├── js/blips.js              map icons drawn in code
├── js/verified.js           checked police stations (Coast) and the Mississippi camera ban
├── js/spots.js              police and camera spots from OpenStreetMap
├── js/reports.js            driver reports, local or Firestore
├── js/app.js                GPS, HUD, alerts, wanted stars, search, waypoint
├── vendor/                  MapLibre GL JS 4.7.1 (BSD-3-Clause)
├── icons/                   app icons
├── firestore.rules          rules for shared reports
├── serve.sh / serve.ps1 / serve.bat   local server, checks for Python first
└── .github/workflows/pages.yml        GitHub Pages deploy
```

## Using it

- **Map / Drive** button: full area north up, or the tilted follow camera.
- **3D / 2D**: buildings and tilt on or off.
- **N / H**: north up or turn with your heading.
- **Layers** button: theme, which spots and reports show, alert sound and voice, demo drive, clear your reports.
- Long-press the map: set a waypoint or report at that spot.
- Tap a spot or report for details. Tap **Not there** on a report that is gone.
- If a real camera is missing, add it on openstreetmap.org (the app links to each spot there). New spots show after the 12-hour cache refreshes.

## Ideas for later

- Turn-by-turn routes drawn on the map (needs a routing service such as OpenRouteService with a free key).
- A purple GTA-style route line along roads to the waypoint.
- Report photos and comments (needs Firebase Storage and moderation).
- Mississippi DOT traffic camera stills, if MDOT allows reuse of its feed.
- Android app wrapper (Trusted Web Activity) for the Play Store.

## Credits

Map data © OpenStreetMap contributors (ODbL). Tiles: OpenFreeMap, schema © OpenMapTiles. Spots via the Overpass API. Search by Nominatim. Map engine: MapLibre GL JS. Use it as a helper, keep your eyes on the road, and follow traffic laws.
