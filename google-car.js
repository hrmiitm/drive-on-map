import * as THREE from './three.module.js';
import { GLTFLoader } from './vendor/GLTFLoader.js';
import { cameraDistance, cameras } from './cameras.js';
import { turnAngle } from './roads.js';

export const googleFieldOfView = 50;

export async function createGoogleCar(viewport) {
  const { scene: vehicle } = await new GLTFLoader().loadAsync('car.glb?v=5');
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(googleFieldOfView, 1, 0.15, 160);
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
  renderer.setClearColor(0, 0);
  renderer.domElement.className = 'vehicle-overlay';
  renderer.domElement.setAttribute('aria-hidden', 'true');
  viewport.append(renderer.domElement);

  const car = new THREE.Group();
  vehicle.rotation.x = -Math.PI / 2;
  car.add(vehicle);
  scene.add(car, new THREE.HemisphereLight(0xe9f5ff, 0x8a8680, 1.75));
  const sun = new THREE.DirectionalLight(0xffefdd, 2.2);
  sun.position.set(-7, 11, 4);
  scene.add(sun);

  const shadowImage = document.createElement('canvas');
  shadowImage.width = shadowImage.height = 64;
  const brush = shadowImage.getContext('2d');
  const gradient = brush.createRadialGradient(32, 32, 9, 32, 32, 32);
  gradient.addColorStop(0, 'rgba(0,0,0,.42)');
  gradient.addColorStop(0.48, 'rgba(0,0,0,.31)');
  gradient.addColorStop(1, 'rgba(0,0,0,0)');
  brush.fillStyle = gradient;
  brush.fillRect(0, 0, 64, 64);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(3.5, 6), new THREE.MeshBasicMaterial({
    map: new THREE.CanvasTexture(shadowImage), transparent: true, depthWrite: false,
  }));
  shadow.rotation.x = -Math.PI / 2;
  car.add(shadow);

  function resize() {
    const { clientWidth: width, clientHeight: height } = viewport;
    if (!width || !height) return;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
  }
  resize();
  window.addEventListener('resize', resize);

  return function drawCar({ camera: cameraName, heading, yaw, speed }) {
    const preset = cameras[cameraName];
    const tilt = THREE.MathUtils.degToRad(preset.tilt);
    const range = cameraDistance(preset, speed);
    car.visible = cameraName !== 'hood';
    car.rotation.y = Math.PI - turnAngle(heading, yaw);
    camera.position.set(0, preset.height + range * Math.cos(tilt), range * Math.sin(tilt) - preset.ahead);
    camera.lookAt(0, preset.height, -preset.ahead);
    renderer.render(scene, camera);
  };
}
