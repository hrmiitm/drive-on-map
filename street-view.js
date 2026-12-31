import { bindDrivingInput } from './driving-input.js';
import { normalizeHeading } from './cameras.js';

function offset(from, to) {
  return normalizeHeading(to - from + 180) - 180;
}

export function choosePanoramaLink(links, heading, previous) {
  const forward = links.filter(link => link.pano && Math.abs(offset(heading, link.heading)) <= 80);
  return forward.sort((a, b) => {
    const score = link => Math.abs(offset(heading, link.heading)) + (link.pano === previous ? 8 : 0);
    return score(a) - score(b);
  })[0];
}

export async function driveStreetView({ maps, viewport, point, heading, update, onPosition }) {
  const { StreetViewPanorama, StreetViewService, StreetViewPreference, StreetViewSource } =
    await maps.importLibrary('streetView');

  const service = new StreetViewService();
  const { data } = await service.getPanorama({
    location: { lat: point[0], lng: point[1] },
    radius: 48,
    preference: StreetViewPreference.NEAREST,
    sources: [StreetViewSource.OUTDOOR],
  });
  const startPano = data.location?.pano;
  if (!startPano) throw new Error('No outdoor panorama is available near this point.');

  const host = document.createElement('div');
  host.className = 'google-viewport';
  viewport.replaceChildren(host);
  const panorama = new StreetViewPanorama(host, {
    pano: startPano,
    pov: { heading, pitch: -4 },
    zoom: 1,
    visible: true,
    clickToGo: false,
    addressControl: false,
    fullscreenControl: false,
    enableCloseButton: false,
    keyboardShortcuts: false,
    linksControl: false,
    motionTracking: false,
    motionTrackingControl: false,
    scrollwheel: false,
  });

  let nextStepAt = 0;
  let pendingPano;
  let previousPano;
  let activePano = startPano;
  let desiredHeading = heading;
  let headingChanged = false;
  let initialFrame = performance.now();
  let latestStatus = '';

  const publishStatus = text => {
    if (text !== latestStatus) {
      update(text);
      latestStatus = text;
    }
  };
  const input = bindDrivingInput({
    reset() {
      desiredHeading = heading;
      panorama.setPov({ heading, pitch: -4 });
      nextStepAt = performance.now() + 850;
      pendingPano = undefined;
      previousPano = undefined;
      panorama.setPano(startPano);
      publishStatus('Hold ↑ to move');
    },
  });
  panorama.addListener('pano_changed', () => {
    const pano = panorama.getPano();
    if (pano !== activePano) {
      previousPano = activePano;
      activePano = pano;
    }
  });
  panorama.addListener('links_changed', () => {
    if (pendingPano === activePano) pendingPano = undefined;
  });
  panorama.addListener('position_changed', () => {
    const position = panorama.getPosition();
    if (position) onPosition(position.lat(), position.lng());
  });

  function frame(time) {
    const dt = Math.min(0.05, Math.max(0, (time - initialFrame) / 1000));
    initialFrame = time;
    if (input.steering) {
      desiredHeading = normalizeHeading(desiredHeading + input.steering * 75 * dt);
      headingChanged = true;
    }
    if (headingChanged) {
      panorama.setPov({ heading: desiredHeading, pitch: -4 });
      headingChanged = false;
    }
    if (pendingPano && time >= nextStepAt + 1250) pendingPano = undefined;
    if (input.accelerating && !input.braking && time >= nextStepAt && !pendingPano) {
      const links = panorama.getLinks() ?? [];
      const next = choosePanoramaLink(links, desiredHeading, previousPano);
      if (next) {
        pendingPano = next.pano;
        desiredHeading = normalizeHeading(next.heading);
        panorama.setPano(next.pano);
        panorama.setPov({ heading: desiredHeading, pitch: -4 });
        publishStatus('Moving to next panorama');
      } else {
        publishStatus(links.length ? 'Steer toward a connected street' : 'No linked panorama ahead');
      }
      nextStepAt = time + 900;
    } else if (!input.accelerating || input.braking) {
      publishStatus('Hold ↑ to move');
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
