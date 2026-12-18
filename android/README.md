# Deezi Street Radar for Android and Android Auto

An installable Android app. On the phone it opens the full Street Radar web app. When the phone is plugged into a car,
Street Radar shows on the car screen through Android Auto as a navigation app.

## On the car screen
- The map in your chosen look (the same 8 looks as the web app, from `js/style.js`), satellite photos, 2D or tilted 3D.
- The radar arrow that turns with the car, police stations and Flock / plate-reader cameras from OpenStreetMap
  (Mississippi speed and red-light cameras left out, Coast police from each agency's website, same as the web app).
- Camera-ahead banner with the distance counting down, spoken alert, your speed and the road's posted limit.
- Search (place or address), Places (gas, restaurants, coffee, hotels, police stations, radar list within 2 miles), recent places.
- Routes with the turn card, spoken turns, reroute when you leave the route, arrival time, and a camera count for the route.
- "Hey Google, navigate to ..." can hand the address to Street Radar when it is picked as the navigation app.

Left out on the car for now: driver reports, gas prices, 3D ride models, voice personalities, intro screens and offline map downloads.

## Build
GitHub Actions (`.github/workflows/android.yml`) builds it on every change to `android/` or `js/style.js`, and keeps the
unsigned APK on the `apk-builds` branch. The APK is then signed with the app's own key, which is kept out of this repository,
so each new version installs over the last one.

Local build (Linux, Windows, Chromebook Linux; needs JDK 17, Node and the Android SDK):

```sh
node android/tools/export-styles.js
gradle -p android assembleRelease        # Gradle 8.11 or newer
```

## Turn it on in Android Auto (once)
Android Auto hides apps that were not installed from the Play Store until you allow them:
1. Phone Settings > search "Android Auto" > open it.
2. Scroll to the bottom and tap **Version** about 10 times, then OK.
3. Three-dot menu > **Developer settings** > turn on **Unknown sources**.
4. Plug in. Street Radar is in the car's app list (Android Auto settings > Customize launcher to move it).

If the car map stays blank, open Settings on the car screen, turn on **Compatibility drawing**, then unplug and plug in again.

Map data © OpenStreetMap contributors, tiles by OpenFreeMap / OpenMapTiles. Routes: OSRM. Search: Nominatim.
