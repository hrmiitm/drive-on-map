export const cameras = {
  chase: { label: 'Chase', tilt: 50, range: 27, ahead: 7.5, height: 2, speedZoom: 0.23 },
  hood: { label: 'Driver', tilt: 87, range: 14, ahead: 14.7, height: 1.4, speedZoom: 0 },
  overhead: { label: 'Overhead', tilt: 16, range: 85, ahead: 2, height: 2, speedZoom: 0.6 },
};

export function cameraDistance(preset, speed) {
  return preset.range + speed * preset.speedZoom;
}

export function normalizeHeading(degrees) {
  return (degrees % 360 + 360) % 360;
}
