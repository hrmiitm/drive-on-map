# Drive on Map

[Install the bookmarklet](https://hrmiitm.github.io/drive-on-map/) · [Play Singapore](https://hrmiitm.github.io/drive-on-map/play.html) · [Play London](https://hrmiitm.github.io/drive-on-map/play.html?city=london) · [Choose a route](https://hrmiitm.github.io/drive-on-map/play.html?pick=1)

Drive a red sports car through street photographs. Start from a Google Maps pin, pick a photographed road and choose a finish or explore as you go. The main game runs in a modern WebGL browser without a Google API key.

## Featured cities

Choose **Play Singapore** or **Play London** on the home page to start driving immediately. Press **M** to switch cities, set a finish or explore another area. Each city includes a starter route. The game loads the photos closest to your car first and looks for more coverage as you drive.

### Singapore

Open **Play Singapore** and hold **↑** to move from Anson Road toward Robinson Road. At Maxwell Road, queue a left or right turn with **Q** or **E**. For a guided drive, open **Route**, pick **Maxwell junction**, select Anson Road heading northeast, click **Set finish** and click a point along Maxwell Road. Press **Drive** when the green path appears. Hold **↑** through the junction and the game will slow down and turn for you.

The [Robinson Road preset](https://hrmiitm.github.io/drive-on-map/play.html?lat=1.277718&lng=103.848236&pick=1) starts near 77 Robinson Road.

### London

[Play London](https://hrmiitm.github.io/drive-on-map/play.html?city=london) starts on Westminster Bridge, facing Big Ben. Hold **↑** to drive along Bridge Street to Parliament Square. The `london/` directory includes 39 forward-facing photos covering about 527 metres. Hold **↓** to reverse. A U-turn requires an opposing track from the live service.

## Install once, drive from Google Maps

1. Open the [installer](https://hrmiitm.github.io/drive-on-map/) on desktop. Show the bookmarks bar with **Ctrl+Shift+B** or **⌘+Shift+B** in Chrome. Drag the yellow **Drive on Map** button onto the bar. You can also choose **Copy bookmark URL** and paste it into the URL field of a new bookmark.
2. Open [Google Maps in Singapore](https://www.google.com/maps/@1.276382,103.847017,18z) or choose another location. Drop a pin or centre the map on the road. Wait for the address bar to update, then click your saved bookmark.
3. The game opens in the same tab. Check the red pin, then click a highlighted road or choose a photo path from the list. Yellow marks your selection and the arrow shows your starting direction. Use **Direction** to flip a 360° track.
4. Choose **Set finish** and click a connected road for guidance, or leave it unset for free driving. Click **Drive**.

If your browser blocks bookmarklets or the Maps URL has no coordinates, [open the picker directly](https://hrmiitm.github.io/drive-on-map/play.html?pick=1). Paste a full Maps URL with coordinates or a latitude and longitude. You can also pan and click the map. Expand short share links in Maps first.

## Controls

| Key | Action |
| --- | --- |
| ↑ or W | Accelerate and follow the road |
| ↓ or S | Brake, then keep holding to reverse |
| ← → or A D | Steer within the photographed road |
| Space | Brake without reversing |
| Q / E | Queue an available left or right turn, replacing guidance. Press again to cancel the turn |
| U | Turn around on a panorama or switch to a nearby opposing track |
| C | Cycle through Chase, Close and Driver cameras |
| M | Pick a route |
| F | Toggle fullscreen where supported |
| R | Restart the selected drive |

Touch devices have on-screen arrows. The minimap also opens the route picker.

## Coverage and privacy

The bookmarklet reads coordinates from the current Maps URL and sends them to the game in the page address. Driving happens on this site. The game uses [KartaView](https://kartaview.org/) street photos and [OpenStreetMap](https://www.openstreetmap.org/) map tiles. Those services receive requests for the area you explore. The app has no account system or analytics.

- Choose a **50, 100 or 500 metre** search radius. The game fetches nearby track metadata and keeps a small moving set of photos in memory. A larger radius can reveal more roads. It does not guarantee continuous coverage.
- A finish must be near a connected photo track in the loaded area. If the route is unavailable, try another direction, a closer finish or a different start. A forward-only capture needs a second, opposing track for a U-turn. Reversing along a travelled path still works.
- Photography can be old, sparse or unavailable. Objects in the photos have no collision physics. GPS estimates and photo transitions can cause jumps, especially at junctions. This is a game and should never be used for real navigation.
- The flask icon opens an optional experiment with Google 3D and Street View. It requires your own Google Maps JavaScript API key. The experiment uses tab session storage and sends the key to Google when loading Maps. Its 3D road networks cover parts of Singapore and London. Coverage, enabled APIs and key restrictions affect availability.

## How it works

1. **Read the starting position.** `setup.js` builds the bookmarklet using the current deployment URL. It checks for a place pin, panorama, map centre or coordinate query and opens `play.html`.
2. **Find photos.** `planner.js` draws paths in Leaflet. `imagery.js` requests public, processed, blurred images from KartaView. `tracks.js` connects consecutive camera positions, skips near-duplicates and breaks a track across large gaps.
3. **Plan turns.** `routing.js` searches directed camera segments using A*. It considers track changes at nearby camera positions with compatible headings. The game uses the selected route to anticipate bends, slow down and take turns.
4. **Prepare the Singapore demo.** The `robinson/` directory contains 65 cropped and scaled panoramas on two intersecting tracks. For the first 27 forward intervals, offline feature matching estimated relative camera poses. Stereo patch comparisons estimated depth along rays. The results are stored in `route.json` and `depth.bin`. These assets are precomputed. The offline processing scripts are separate from the web app.
5. **Render the drive.** `photo-render.js` projects adjacent photos onto a depth surface and blends them as the car moves. Other tracks use approximate road geometry. Three.js renders the car, its lights and shadow. `photo.js` handles physics, junctions and prefetching, with up to eight photo textures and three concurrent image loads.

## Run and test locally

From the repository root, serve the files with Python 3.

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Open [the local installer](http://127.0.0.1:8000/). A bookmarklet installed locally points back to the local server. Install from the public site for everyday use. No build step or package installation is needed.

Run the automated checks with Node.js 22 or newer.

```sh
node test.mjs
```

The tests cover the bundled assets, both turns at the junction, return-track selection, connected and unreachable finishes, photo filtering and Maps URL parsing. For a browser check, drive the Singapore junction above, then pick London and verify that Westminster Bridge loads. Switch camera, reverse and try a U-turn where available.

## Publish

GitHub Pages serves this repository directly. In **Settings → Pages**, choose **Deploy from a branch**, select **main** and **/(root)**, then save. The empty `.nojekyll` file keeps static assets intact. Updates go to `main`. No separate deployment branch is needed.

## Credits

[Street photographs and adaptations](https://hrmiitm.github.io/drive-on-map/credits.html) © KartaView contributors, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Singapore uses [sequence 8342345](https://kartaview.org/details/8342345/17), frames 0–33, and [sequence 8358329](https://kartaview.org/details/8358329/1738), frames 1724–1754. London uses [sequence 1123901](https://kartaview.org/details/1123901/640), frames 640–678. The in-game credit links to the current photo. See the [KartaView terms](https://kartaview.org/terms).

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL. [Red sports car by Mint](https://mint.gg/free-3d-models/red-sports-car), CC0. Bundled libraries include [Three.js](THREE-LICENSE.txt) and [Leaflet](vendor/leaflet-license.txt).
