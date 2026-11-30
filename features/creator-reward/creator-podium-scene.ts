import {
  AmbientLight,
  type BufferGeometry,
  CircleGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OrthographicCamera,
  Scene,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  WebGLRenderer,
} from "three";

export type CreatorPodiumScene = {
  setVisible: (visible: boolean) => void;
  setMotionAllowed: (allowed: boolean) => void;
  dispose: () => void;
};

type Emblem = {
  root: Group;
  moon: Group;
  orbit: Group;
  star: Mesh;
  rank: 1 | 2 | 3;
  baseline: number;
};

const palettes = [
  { rank: 2, body: "#eee8ff", edge: "#a99bcf", accent: "#c5b8eb" },
  { rank: 1, body: "#fff1b7", edge: "#d7a32d", accent: "#ffd445" },
  { rank: 3, body: "#ffe2c6", edge: "#bc8056", accent: "#d99b70" },
] as const;

function moonShape() {
  const shape = new Shape();
  shape.moveTo(-0.88, 0.47);
  shape.bezierCurveTo(-1.19, 0.04, -1.01, -0.71, -0.38, -0.94);
  shape.bezierCurveTo(0.21, -1.17, 0.94, -0.8, 1.02, -0.15);
  shape.bezierCurveTo(1.14, 0.51, 0.62, 1.01, 0.03, 0.97);
  shape.bezierCurveTo(-0.03, 0.59, -0.46, 0.23, -0.88, 0.47);
  shape.closePath();
  return shape;
}

function starShape() {
  const shape = new Shape();
  const points = [
    [0, 1],
    [0.27, 0.27],
    [1, 0],
    [0.27, -0.27],
    [0, -1],
    [-0.27, -0.27],
    [-1, 0],
    [-0.27, 0.27],
  ];

  points.forEach(([x, y], index) => {
    if (index === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  });
  shape.closePath();
  return shape;
}

/** One renderer, no external assets, shared low-poly geometry and no React frame updates. */
export function createCreatorPodiumScene(
  host: HTMLElement,
  initial: { visible: boolean; motionAllowed: boolean },
): CreatorPodiumScene {
  const renderer = new WebGLRenderer({
    alpha: true,
    antialias: true,
    powerPreference: "low-power",
    failIfMajorPerformanceCaveat: true,
  });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.setClearColor(new Color("#000000"), 0);
  renderer.domElement.setAttribute("aria-hidden", "true");
  renderer.domElement.dataset.creatorPodiumCanvas = "";

  const scene = new Scene();
  const camera = new OrthographicCamera(0, 1, 1, 0, 0.1, 1000);
  camera.position.z = 400;
  scene.add(new AmbientLight("#ffffff", 2.3));
  const keyLight = new DirectionalLight("#fff5d8", 3);
  keyLight.position.set(-100, 160, 250);
  scene.add(keyLight);
  const rimLight = new DirectionalLight("#d7c9ff", 1.2);
  rimLight.position.set(100, -100, 100);
  scene.add(rimLight);

  const geometry = {
    moon: new ExtrudeGeometry(moonShape(), {
      depth: 0.15,
      bevelEnabled: true,
      bevelSize: 0.075,
      bevelThickness: 0.065,
      bevelSegments: 3,
      curveSegments: 24,
      steps: 1,
    }),
    sphere: new SphereGeometry(1, 12, 8),
    circle: new CircleGeometry(1, 32),
    orbit: new TorusGeometry(1.49, 0.012, 4, 64),
    star: new ShapeGeometry(starShape()),
  };
  const materials = new Set<MeshBasicMaterial | MeshStandardMaterial>();
  const ink = new MeshBasicMaterial({ color: "#372d31" });
  const highlight = new MeshBasicMaterial({ color: "#fffdf5" });
  materials.add(ink);
  materials.add(highlight);

  const emblems: Emblem[] = palettes.map((palette) => {
    const root = new Group();
    const moon = new Group();
    const orbit = new Group();
    const front = new MeshStandardMaterial({
      color: palette.body,
      roughness: 0.5,
      metalness: 0.06,
    });
    const edge = new MeshStandardMaterial({
      color: palette.edge,
      roughness: 0.5,
      metalness: 0.16,
    });
    const accent = new MeshBasicMaterial({
      color: palette.accent,
      side: DoubleSide,
    });
    const orbitMaterial = new MeshBasicMaterial({
      color: palette.accent,
      transparent: true,
      opacity: 0.65,
    });
    const shadow = new MeshBasicMaterial({
      color: palette.accent,
      transparent: true,
      opacity: 0.1,
      depthWrite: false,
    });
    for (const material of [front, edge, accent, orbitMaterial, shadow]) {
      materials.add(material);
    }
    const body = new Mesh(geometry.moon, [front, edge]);
    moon.add(body);

    for (const [x, y, size] of [
      [-0.57, -0.42, 0.11],
      [0.68, 0.23, 0.075],
      [0.39, -0.74, 0.065],
    ]) {
      const crater = new Mesh(geometry.sphere, edge);
      crater.position.set(x, y, 0.19);
      crater.scale.set(size, size * 0.65, 0.025);
      moon.add(crater);
    }

    for (const [x, y] of [
      [-0.23, -0.08],
      [0.33, 0.02],
    ]) {
      const eye = new Mesh(geometry.sphere, ink);
      eye.position.set(x, y, 0.24);
      eye.scale.set(0.095, 0.13, 0.035);
      moon.add(eye);
      const glint = new Mesh(geometry.sphere, highlight);
      glint.position.set(x + 0.02, y + 0.035, 0.275);
      glint.scale.setScalar(0.027);
      moon.add(glint);
    }
    const smile = new Mesh(new TorusGeometry(0.16, 0.025, 4, 14, Math.PI), ink);
    smile.rotation.z = Math.PI;
    smile.position.set(0.08, -0.32, 0.25);
    moon.add(smile);

    const ring = new Mesh(geometry.orbit, orbitMaterial);
    ring.rotation.x = 1.05;
    ring.rotation.z = -0.34;
    orbit.add(ring);
    const star = new Mesh(geometry.star, accent);
    star.position.set(1.35, -0.64, 0.1);
    star.scale.setScalar(0.21);
    orbit.add(star);
    const smallStar = new Mesh(geometry.star, accent);
    smallStar.position.set(-1.15, 0.86, -0.1);
    smallStar.scale.setScalar(0.11);
    root.add(smallStar);

    if (palette.rank === 1) {
      const crownShape = new Shape();
      crownShape.moveTo(-0.33, 0);
      crownShape.lineTo(-0.43, 0.32);
      crownShape.lineTo(-0.17, 0.18);
      crownShape.lineTo(0, 0.44);
      crownShape.lineTo(0.17, 0.18);
      crownShape.lineTo(0.43, 0.32);
      crownShape.lineTo(0.33, 0);
      crownShape.closePath();
      const crown = new Mesh(
        new ExtrudeGeometry(crownShape, {
          depth: 0.075,
          bevelEnabled: true,
          bevelSize: 0.025,
          bevelThickness: 0.025,
          bevelSegments: 1,
          steps: 1,
        }),
        [front, edge],
      );
      crown.position.set(0.11, 1.1, 0.1);
      crown.rotation.z = -0.09;
      moon.add(crown);
    }

    const floor = new Mesh(geometry.circle, shadow);
    floor.position.set(0, -1.22, -0.3);
    floor.scale.set(0.95, 0.13, 1);
    root.add(floor, orbit, moon);
    scene.add(root);
    return { root, moon, orbit, star, rank: palette.rank, baseline: 0 };
  });

  let disposed = false;
  let contextLost = false;
  let visible = initial.visible;
  let motionAllowed = initial.motionAllowed;
  let width = 0;
  let height = 0;
  let lastFrame = 0;
  let elapsed = 0;
  let animating = false;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  function render() {
    if (disposed || contextLost) return;
    renderer.render(scene, camera);
    host.dataset.webglReady = "true";
  }

  function updatePose(time: number) {
    emblems.forEach((emblem, index) => {
      const phase = time * 0.65 + index * 1.8;
      emblem.moon.position.y = Math.sin(phase) * 0.045;
      emblem.moon.rotation.y = Math.sin(phase * 0.8) * 0.095 - 0.09;
      emblem.moon.rotation.z = Math.sin(phase * 0.7) * 0.035 - 0.07;
      emblem.orbit.rotation.z = Math.sin(phase * 0.6) * 0.06;
      const orbitPhase = time * 0.22 + index * 0.7;
      emblem.star.position.set(
        Math.cos(orbitPhase) * 1.44,
        Math.sin(orbitPhase) * 0.63,
        Math.sin(orbitPhase) * 0.8,
      );
      emblem.star.rotation.z = -orbitPhase * 0.3;
    });
  }

  function animate(now: number) {
    if (!lastFrame) lastFrame = now;
    const delta = now - lastFrame;
    if (delta < 1000 / 30) return;
    elapsed += Math.min(delta, 100) / 1000;
    lastFrame = now;
    updatePose(elapsed);
    render();
  }

  function syncAnimation() {
    if (disposed) return;
    const shouldAnimate =
      visible &&
      motionAllowed &&
      !reducedMotion.matches &&
      !document.hidden &&
      !contextLost &&
      width > 0 &&
      height > 0;
    if (shouldAnimate === animating) return;
    animating = shouldAnimate;
    lastFrame = 0;
    renderer.setAnimationLoop(shouldAnimate ? animate : null);
  }

  function resize() {
    if (disposed) return;
    const nextWidth = Math.round(host.clientWidth);
    const nextHeight = Math.round(host.clientHeight);
    if (nextWidth === width && nextHeight === height) return;
    width = nextWidth;
    height = nextHeight;
    if (width <= 0 || height <= 0) {
      syncAnimation();
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(width, height, false);
    camera.right = width;
    camera.top = height;
    camera.updateProjectionMatrix();
    const scale = Math.min(width / 3 / 3.45, height / 3.1, 54);
    emblems.forEach((emblem, index) => {
      const first = emblem.rank === 1;
      emblem.baseline = height * (first ? 0.48 : 0.43);
      emblem.root.position.set((width * (index + 0.5)) / 3, emblem.baseline, 0);
      emblem.root.scale.setScalar(scale * (first ? 1 : 0.87));
    });
    render();
    syncAnimation();
  }

  function onContextLost(event: Event) {
    event.preventDefault();
    contextLost = true;
    delete host.dataset.webglReady;
    syncAnimation();
  }

  function onContextRestored() {
    contextLost = false;
    render();
    syncAnimation();
  }

  const resizeObserver = new ResizeObserver(resize);
  renderer.domElement.addEventListener("webglcontextlost", onContextLost);
  renderer.domElement.addEventListener(
    "webglcontextrestored",
    onContextRestored,
  );
  document.addEventListener("visibilitychange", syncAnimation);
  reducedMotion.addEventListener("change", syncAnimation);
  resizeObserver.observe(host);
  host.appendChild(renderer.domElement);
  updatePose(0);
  resize();

  return {
    setVisible(next) {
      visible = next;
      syncAnimation();
    },
    setMotionAllowed(next) {
      motionAllowed = next;
      syncAnimation();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      renderer.setAnimationLoop(null);
      resizeObserver.disconnect();
      document.removeEventListener("visibilitychange", syncAnimation);
      reducedMotion.removeEventListener("change", syncAnimation);
      renderer.domElement.removeEventListener(
        "webglcontextlost",
        onContextLost,
      );
      renderer.domElement.removeEventListener(
        "webglcontextrestored",
        onContextRestored,
      );
      const geometries = new Set<BufferGeometry>();
      scene.traverse((object) => {
        if (object instanceof Mesh) geometries.add(object.geometry);
      });
      for (const item of geometries) item.dispose();
      for (const material of materials) material.dispose();
      scene.clear();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
      delete host.dataset.webglReady;
    },
  };
}
