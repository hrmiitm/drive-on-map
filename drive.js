import { createGoogleScene, loadMaps } from './google-map.js';
import { driveStreetView } from './street-view.js';
import { startGame } from './game-core.js';
import { normalizeHeading } from './cameras.js';
import { chooseArea, makeNetwork, nearestRoad, requestedPoint, toWorld } from './roads.js';

const viewport = document.querySelector('#viewport');
const status = document.querySelector('#game-status');
const district = document.querySelector('#district');
const locationDetail = document.querySelector('#location-detail');
const turnIndicator = document.querySelector('#turn-indicator');

const areas = {};

async function loadArea(key) {
  const response = await fetch(`data/${key}.json`);
  if (!response.ok) throw new Error(`Unable to load ${key} streets.`);
  return response.json();
}

const params = new URLSearchParams(location.search);
const mode = params.get('map');
const googleMode = true;
const connect = document.querySelector('#google-connect');
const keyForm = document.querySelector('#key-form');
const keyInput = document.querySelector('#map-key');
const settingsLink = document.querySelector('#key-settings');
const viewSwitch = document.querySelector('#view-switch');
const settingsUrl = new URL(location.href);
settingsUrl.searchParams.set('map', googleMode ? mode || 'google' : 'google');
settingsUrl.searchParams.set('keySetup', '1');
settingsLink.href = settingsUrl;

function viewUrl(view, point, heading) {
  const url = new URL(location.pathname, location.origin);
  url.search = new URLSearchParams({
    map: view, lat: point[0].toFixed(7), lng: point[1].toFixed(7), heading: Math.round(heading),
  });
  return url.href;
}

function setViewSwitch(view, point, heading) {
  viewSwitch.href = viewUrl(view, point, heading);
}

function showConnection(message) {
  district.textContent = 'Google 3D';
  status.hidden = true;
  connect.hidden = false;
  document.querySelector('#connection-message').textContent = message;
}

keyForm.addEventListener('submit', event => {
  event.preventDefault();
  const key = keyInput.value.trim();
  if (!key) return;
  sessionStorage.setItem('drive-on-map-experimental-key', key);
  params.set('map', mode === 'street' ? 'street' : 'google');
  params.delete('keySetup');
  location.replace(`${location.pathname}?${params}`);
});

async function initialize() {
  if (googleMode) {
    document.body.classList.add('google-mode');
    if (params.has('keySetup') || !sessionStorage.getItem('drive-on-map-experimental-key')) {
      showConnection('Paste a Google Maps key to load Google imagery.');
      return;
    }
    status.textContent = 'Loading Google imagery…';
  }

  let authFailed = false;
  try {
    [areas.london, areas.singapore] = await Promise.all([loadArea('london'), loadArea('singapore')]);
    areas.straive = { ...areas.singapore, name: 'Robinson Road', spawn: [1.27804, 103.84833] };
    const { key, start, outside } = chooseArea(params, areas);
    const streetMode = googleMode && (mode === 'street' || outside);
    const point = requestedPoint(params) ?? start;
    const data = areas[key];
    const network = makeNetwork(data);
    const nearest = !outside && nearestRoad(network, toWorld(data, ...point));
    const heading = normalizeHeading(
      params.get('heading') !== null && Number.isFinite(Number(params.get('heading')))
        ? Number(params.get('heading')) : (nearest ? nearest.edge.heading * 180 / Math.PI : 0),
    );

    for (const area of Object.keys(areas)) {
      const link = document.querySelector(`#${area}-link`);
      if (googleMode) link.href = `?map=${streetMode ? 'street' : 'google'}&area=${area}`;
      if (area === key && !outside) link.setAttribute('aria-current', 'page');
    }

    const maps = await loadMaps(sessionStorage.getItem('drive-on-map-experimental-key'), message => {
      authFailed = true;
      showConnection(message);
    });
    if (streetMode) {
      document.body.classList.add('street-mode');
      document.querySelector('#steer-label').textContent = 'Look / choose a street';
      district.textContent = outside ? 'Street View' : data.name;
      locationDetail.textContent = outside ? 'Panorama driving' : `Street View · ${data.region}`;
      document.querySelector('#speed-unit').textContent = 'Street View';
      turnIndicator.textContent = 'Loading a panorama…';
      viewSwitch.textContent = 'Google 3D';
      viewSwitch.hidden = outside;
      setViewSwitch('google', point, heading);
      try {
        await driveStreetView({
          maps, viewport, point, heading,
          update(text) { turnIndicator.textContent = text; },
          onPosition(lat, lng) { setViewSwitch('google', [lat, lng], heading); },
        });
        status.hidden = true;
      } catch (error) {
        console.error(error);
        if (!authFailed) {
          status.textContent = 'Street View is unavailable here. Try another starting point or check that your key supports Street View.';
          status.hidden = false;
        }
      }
      return;
    }

    setViewSwitch('street', start, heading);
    function fallback() {
      if (!authFailed) location.replace(viewSwitch.href);
    }
    let view;
    try {
      view = await createGoogleScene(viewport, maps, data, start, fallback);
    } catch (error) {
      if (authFailed) throw error;
      fallback();
      return;
    }
    startGame(data, start, {
      view, outside,
      onPosition(point, heading) { setViewSwitch('street', point, heading); },
    });
  } catch (error) {
    console.error(error);
    if (googleMode && !authFailed) {
      showConnection('Google Maps could not load. Check that the key allows Maps JavaScript API.');
    } else if (!googleMode) {
      district.textContent = 'Street Drive';
      status.textContent = 'The 3D scene could not start. Reload in a browser with WebGL enabled.';
    }
  }
}

await initialize();
