import { fromWorld, toWorld, turnAngle } from './roads.js';
import { cameras, cameraDistance, normalizeHeading } from './cameras.js';
import { createGoogleCar, googleFieldOfView } from './google-car.js';

export function loadMaps(key, onError) {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    const url = new URL('https://maps.googleapis.com/maps/api/js');
    url.search = new URLSearchParams({
      key, v: 'weekly', loading: 'async', callback: 'streetDriveMapsReady',
    });
    const timeout = setTimeout(() => reject(new Error('Google Maps timed out.')), 20000);
    window.gm_authFailure = () => {
      clearTimeout(timeout);
      reject(new Error('Google Maps could not authenticate the key.'));
      onError('Google declined the key. Check that it allows this website.');
    };
    window.streetDriveMapsReady = () => {
      clearTimeout(timeout);
      delete window.streetDriveMapsReady;
      resolve(window.google.maps);
    };
    script.addEventListener('error', () => {
      clearTimeout(timeout);
      reject(new Error('Google Maps script failed to load.'));
    });
    script.src = url.href;
    document.head.append(script);
  });
}

export async function createGoogleScene(viewport, maps, area, start, onUnavailable) {
  const { Map3DElement } = await maps.importLibrary('maps3d');
  const [startX, startZ] = toWorld(area, ...start);
  const groundEstimate = area.region === 'London, UK' ? 9 : 5;
  const map = new Map3DElement({
    center: fromWorld(area, startX, startZ, groundEstimate + cameras.chase.height),
    range: cameras.chase.range,
    tilt: cameras.chase.tilt,
    heading: 0,
    mode: 'SATELLITE',
    fov: googleFieldOfView,
    defaultUIHidden: true,
  });
  map.className = 'google-viewport';
  let failed = false;
  map.addEventListener('gmp-error', () => {
    if (failed) return;
    failed = true;
    onUnavailable();
  });
  viewport.replaceChildren(map);
  const drawCar = await createGoogleCar(viewport);
  let elapsed = 0;
  let lastX = NaN, lastZ = NaN, lastHeading = NaN, lastYaw = NaN, lastSpeed = NaN, lastPreset;

  return {
    placeCar({ x, z, heading, yaw, speed, dt, snap, camera }) {
      if (failed) return;
      elapsed += dt;
      if (!snap && elapsed < 1 / 30) return;
      elapsed = 0;
      if (!snap && camera === lastPreset && Math.hypot(x - lastX, z - lastZ) < 0.025 &&
          Math.abs(turnAngle(lastHeading, heading)) < 0.003 &&
          Math.abs(turnAngle(lastYaw, yaw)) < 0.01 && Math.abs(lastSpeed - speed) < 0.2) return;
      const preset = cameras[camera];
      if (camera !== lastPreset) map.tilt = preset.tilt;
      drawCar({ camera, heading, yaw, speed });
      map.center = fromWorld(
        area, x + preset.ahead * Math.sin(heading), z - preset.ahead * Math.cos(heading),
        groundEstimate + preset.height,
      );
      map.heading = normalizeHeading(heading * 180 / Math.PI);
      map.range = cameraDistance(preset, speed);
      lastX = x;
      lastZ = z;
      lastHeading = heading;
      lastYaw = yaw;
      lastSpeed = speed;
      lastPreset = camera;
    },
  };
}
