const earthMeters = 111320;

export function toWorld(area, lat, lng) {
  const [originLat, originLng] = area.origin;
  return [
    (lng - originLng) * earthMeters * Math.cos(originLat * Math.PI / 180),
    (originLat - lat) * earthMeters,
  ];
}

export function requestedPoint(params) {
  if (!params.get('lat')?.trim() || !params.get('lng')?.trim()) return null;
  const lat = Number(params.get('lat'));
  const lng = Number(params.get('lng'));
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? [lat, lng] : null;
}

export function chooseArea(params, areas) {
  const point = requestedPoint(params);
  if (point) {
    const [lat, lng] = point;
    const compare = (a, b) => {
      const distance = key => Math.hypot(...toWorld(areas[key], lat, lng).map((v, i) =>
        v - toWorld(areas[key], ...areas[key].spawn)[i]));
      return distance(a) - distance(b);
    };
    const matching = Object.keys(areas).filter(key => {
      const [west, south, east, north] = areas[key].bounds;
      return lng >= west && lng <= east && lat >= south && lat <= north;
    }).sort(compare);
    if (matching.length) return { key: matching[0], start: point, outside: false };
    const nearest = Object.keys(areas).sort(compare)[0];
    const key = Math.hypot(...toWorld(areas[nearest], lat, lng)) < 15000 ? nearest : 'london';
    return { key, start: areas[key].spawn, outside: true };
  }
  const key = Object.hasOwn(areas, params.get('area')) ? params.get('area') : 'london';
  return { key, start: areas[key].spawn, outside: false };
}

export function makeNetwork(area) {
  const outgoing = new Map();
  const edges = [];
  function addEdge(from, to, name, width, oneWay) {
    const start = area.points[from];
    const end = area.points[to];
    const dx = end[0] - start[0];
    const dz = end[1] - start[1];
    const length = Math.hypot(dx, dz);
    if (length < 0.12) return;
    const edge = { from, to, name, width, oneWay, start, end, dx, dz, length, heading: Math.atan2(dx, -dz) };
    if (!outgoing.has(from)) outgoing.set(from, []);
    outgoing.get(from).push(edge);
    edges.push(edge);
  }
  for (const [a, b, width, oneWay, name] of area.roads) {
    addEdge(a, b, name, width, oneWay);
    if (!oneWay) addEdge(b, a, name, width, oneWay);
  }
  return { edges, outgoing };
}

export function nearestRoad(network, [x, z]) {
  let result;
  let best = Infinity;
  for (const edge of network.edges) {
    const projection = ((x - edge.start[0]) * edge.dx + (z - edge.start[1]) * edge.dz) / edge.length ** 2;
    const fraction = Math.min(0.97, Math.max(0.03, projection));
    const distance = (x - edge.start[0] - fraction * edge.dx) ** 2 + (z - edge.start[1] - fraction * edge.dz) ** 2;
    if (distance < best) {
      best = distance;
      result = { edge, progress: fraction * edge.length };
    }
  }
  return result;
}

export function turnAngle(from, to) {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

export function nextEdge(network, current, turn) {
  const outgoing = network.outgoing.get(current.to) ?? [];
  const forward = outgoing.filter(edge => edge.to !== current.from);
  if (!forward.length) return { edge: outgoing[0], turned: false, uTurn: Boolean(outgoing.length) };
  const options = forward.map(edge => ({ edge, angle: turnAngle(current.heading, edge.heading) }));
  const chosen = turn && options
    .filter(option => option.angle * turn > 0.2)
    .sort((a, b) => Math.abs(b.angle) - Math.abs(a.angle))[0];
  if (chosen) return { edge: chosen.edge, turned: true, uTurn: false };
  options.sort((a, b) => Math.abs(a.angle) - Math.abs(b.angle));
  return { edge: options[0].edge, turned: false, uTurn: false };
}

export function fromWorld(area, x, z, altitude) {
  const [originLat, originLng] = area.origin;
  return {
    lat: originLat - z / earthMeters,
    lng: originLng + x / (earthMeters * Math.cos(originLat * Math.PI / 180)),
    altitude,
  };
}

export function laneLimits(edge) {
  const half = edge.width / 2;
  const clearance = 1.23;
  if (edge.oneWay || edge.width < 5.3) return [Math.min(0, -half + clearance), Math.max(0, half - clearance)];
  // Both driving areas use left-hand traffic.
  return [-half + clearance, -clearance];
}

export function roadPosition(edge, progress, lateral) {
  const fraction = progress / edge.length;
  return [
    edge.start[0] + edge.dx * fraction + Math.cos(edge.heading) * lateral,
    edge.start[1] + edge.dz * fraction + Math.sin(edge.heading) * lateral,
  ];
}

export function cornerSpeed(angle) {
  if (angle > 2.5) return 2.8;
  if (angle > 1.2) return 4.4;
  if (angle > 0.68) return 6.5;
  return 9;
}

export function safeSpeed(network, edge, progress, steering, committed) {
  let candidate = edge;
  let distance = edge.length - progress;
  for (let i = 0; i < 16 && distance < 36; i += 1) {
    const next = i === 0 && committed ? committed : nextEdge(network, candidate, steering);
    const angle = next.edge ? Math.abs(turnAngle(candidate.heading, next.edge.heading)) : Math.PI;
    if (angle > 0.36 || !next.edge) {
      const limit = next.edge ? cornerSpeed(angle) : 0;
      return Math.sqrt(limit ** 2 + 11 * Math.max(0, distance - (next.edge ? 3 : 0)));
    }
    candidate = next.edge;
    distance += candidate.length;
  }
  return Infinity;
}

export function prepareCorner(incoming, outgoing, lateral) {
  const angle = Math.abs(turnAngle(incoming.heading, outgoing.heading));
  if (angle < 0.26 || angle > 2.68) return null;
  const radius = Math.min(incoming.length * 0.37, outgoing.length * 0.37, incoming.width * 0.4, outgoing.width * 0.4, 6);
  if (radius < 0.6) return null;
  const [left, right] = laneLimits(outgoing);
  const exitLateral = Math.max(left, Math.min(right, lateral));
  const entryJoint = roadPosition(incoming, incoming.length, lateral);
  const exitJoint = roadPosition(outgoing, 0, exitLateral);
  return {
    incoming, outgoing, radius, enterAt: incoming.length - radius, exitLateral,
    a: roadPosition(incoming, incoming.length - radius, lateral),
    b: entryJoint.map((coordinate, index) => (coordinate + exitJoint[index]) / 2),
    c: roadPosition(outgoing, radius, exitLateral),
  };
}

export function cornerPose(corner, signedDistance) {
  const { a, b, c, radius } = corner;
  const t = Math.min(1, Math.max(0, (signedDistance + radius) / (radius * 2)));
  const u = 1 - t;
  const axis = i => u * u * a[i] + 2 * u * t * b[i] + t * t * c[i];
  const tangent = i => u * (b[i] - a[i]) + t * (c[i] - b[i]);
  return { x: axis(0), z: axis(1), heading: Math.atan2(tangent(0), -tangent(1)) };
}
