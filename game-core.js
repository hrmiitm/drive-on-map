import * as THREE from './three.module.js';
import { bindDrivingInput } from './driving-input.js';
import { cameras, cameraDistance, normalizeHeading } from './cameras.js';
import { cornerPose, cornerSpeed, fromWorld, laneLimits, makeNetwork, nearestRoad, nextEdge, prepareCorner, roadPosition, safeSpeed, toWorld, turnAngle } from './roads.js';

const viewport = document.querySelector('#viewport');
const status = document.querySelector('#game-status');
const district = document.querySelector('#district');
const locationDetail = document.querySelector('#location-detail');
const speedValue = document.querySelector('#speed');
const speedBar = document.querySelector('#speed-bar');
const turnIndicator = document.querySelector('#turn-indicator');
const maximumSpeed = 18;
export function startGame(data, start, { view, outside = false, onPosition } = {}) {
  const network = makeNetwork(data);
  const spawn = nearestRoad(network, toWorld(data, ...start));
  if (!spawn) throw new Error('No drivable roads in this area.');

  const cameraButtons = [...document.querySelectorAll('[data-camera]')];
  const cameraNames = Object.keys(cameras);
  let camera = cameraNames[0];
  let edge, progress, speed, heading, atEnd, lateral, lateralVelocity, corner;
  let displayX, displayZ, lastRoad;
  let lastSwitchUpdate = 0;
  let atRoadEdge = false;

  function positionCar(dt, snap = false) {
    const [roadX, roadZ] = roadPosition(edge, progress, lateral);
    const signedDistance = corner && (edge === corner.incoming ? progress - edge.length : progress);
    const pose = corner && Math.abs(signedDistance) <= corner.radius
      ? cornerPose(corner, signedDistance) : { x: roadX, z: roadZ, heading: edge.heading };
    const { x, z } = pose;
    const movementBlend = snap ? 1 : 1 - Math.exp(-dt * 23);
    displayX = snap ? x : displayX + (x - displayX) * movementBlend;
    displayZ = snap ? z : displayZ + (z - displayZ) * movementBlend;
    heading = snap ? pose.heading : heading + turnAngle(heading, pose.heading) * (1 - Math.exp(-dt * 11));
    const yaw = heading + Math.atan2(lateralVelocity, Math.max(2.6, speed));
    view.placeCar({ x: displayX, z: displayZ, heading, yaw, speed, dt, snap, camera });
  }

  function resetCar() {
    ({ edge, progress } = spawn);
    speed = 0;
    corner = null;
    const [left, right] = laneLimits(edge);
    lateral = edge.oneWay ? THREE.MathUtils.clamp(0, left, right) : (left + right) / 2;
    lateralVelocity = 0;
    atEnd = false;
    atRoadEdge = false;
    positionCar(0, true);
    lastSwitchUpdate = 0;
  }

  function setCamera(name) {
    camera = name;
    for (const button of cameraButtons) button.setAttribute('aria-pressed', String(button.dataset.camera === name));
    positionCar(0, true);
  }

  const input = bindDrivingInput({
    reset: resetCar,
    cycleCamera() { setCamera(cameraNames[(cameraNames.indexOf(camera) + 1) % cameraNames.length]); },
  });
  for (const button of cameraButtons) {
    button.addEventListener('click', event => {
      setCamera(button.dataset.camera);
      if (event.detail > 0) button.blur();
    });
  }

  resetCar();
  district.textContent = data.name;

  let previousTime = performance.now();
  function frame(time) {
    const dt = Math.max(0, Math.min(0.05, (time - previousTime) / 1000));
    previousTime = time;
    const steering = input.steering;
    const committed = corner?.incoming === edge ? { edge: corner.outgoing } : null;
    const maximum = Math.min(maximumSpeed, safeSpeed(network, edge, progress, steering, committed));
    speed = atEnd ? 0 : THREE.MathUtils.clamp(
      speed + (input.braking ? -13 : input.accelerating ? 4.55 : -2.3) * dt, 0, maximum,
    );

    const nextBeforeMove = committed ?? nextEdge(network, edge, steering);
    if (!corner && nextBeforeMove.edge && edge.length - progress < 8) {
      const planned = prepareCorner(edge, nextBeforeMove.edge, lateral);
      if (planned && progress + speed * dt >= planned.enterAt) {
        corner = planned;
        lateralVelocity = 0;
      }
    }

    progress += speed * dt;
    while (progress >= edge.length && !atEnd) {
      const followsCorner = corner?.incoming === edge;
      const next = followsCorner ? { edge: corner.outgoing } : nextEdge(network, edge, steering);
      if (!next.edge) {
        progress = edge.length;
        speed = 0;
        atEnd = true;
        break;
      }
      progress -= edge.length;
      const angle = Math.abs(turnAngle(edge.heading, next.edge.heading));
      if (angle > 0.36) speed = Math.min(speed, cornerSpeed(angle));
      if (followsCorner) lateral = corner.exitLateral;
      else corner = null;
      edge = next.edge;
    }

    if (corner?.outgoing === edge && progress >= corner.radius) corner = null;
    const [left, right] = laneLimits(edge);
    const rate = corner ? 0 : steering * Math.min(2.8, speed * 0.43);
    lateralVelocity += (rate - lateralVelocity) * (1 - Math.exp(-dt * 10));
    const intended = lateral + lateralVelocity * dt;
    lateral = THREE.MathUtils.clamp(intended, left, right);
    atRoadEdge = steering !== 0 && Math.abs(lateral - intended) > 0.01;
    if (intended !== lateral) lateralVelocity = 0;
    positionCar(dt);
    if (onPosition && time - lastSwitchUpdate >= 300) {
      const point = fromWorld(data, displayX, displayZ);
      onPosition([point.lat, point.lng], normalizeHeading(heading * 180 / Math.PI));
      lastSwitchUpdate = time;
    }

    const roadLabel = edge.name ? `${edge.name} · ${data.region}` : data.region;
    if (roadLabel !== lastRoad) {
      locationDetail.textContent = roadLabel;
      lastRoad = roadLabel;
    }
    const turn = atEnd ? 'Boundary · R to reset'
      : corner ? 'Taking corner'
      : atRoadEdge ? 'Road edge'
      : steering < 0 ? '← Steering left'
      : steering > 0 ? '→ Steering right'
      : '↑ Follow road';
    if (turnIndicator.textContent !== turn) turnIndicator.textContent = turn;
    speedValue.textContent = Math.round(speed * 3.6);
    speedBar.style.width = `${speed / maximumSpeed * 100}%`;
    view.draw?.();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  status.hidden = !outside;
  if (outside) {
    status.textContent = `That map point is outside the demo. Starting in ${data.name}.`;
    setTimeout(() => { status.hidden = true; }, 3400);
  }
}

