"use client";
/* Violet's husky, rendered from the real GLB with three.js.

   RIG: the GLB has no skeleton, so Violet is "rigged" with a region-based vertex shader. Each vertex
   is weighted by where it sits on the body (measured from the model's silhouette):
     head   = low Z (the nose side) above the neck   -> nods around the neck
     tail   = high Z, upper body                     -> a wave that travels root to tip
     chest  = upper body                             -> breathes
     legs   = below the belly                        -> small step cycle
     bow    = whole body, weighted by height         -> play bow: chest drops, rear lifts
   Nothing is baked: every frame the shader moves the real mesh, so the motion follows the body.

   MOTION: movement is eased and event-driven, not a constant sine. A "play" is a short routine
   (ease into a play bow, a small hop, a bright tail wave, ease back to standing). Plays happen when
   the husky is tapped, when the mood is happy, and now and then on their own. */

export type HuskyMode = "pup" | "big";
export type HuskyMood = "idle" | "happy" | "thinking" | "sad" | "talk";
export const MODEL_URL = "/models/husky-dog.glb";

/* Shared rig uniforms; every husky on the page reads the same values. */
export const RIG = {
  uTime: { value: 0 },
  uNod: { value: 0 },
  uWag: { value: 0.25 },
  uBreath: { value: 1 },
  uStep: { value: 1.6 },
  uBow: { value: 0 },
};

const RIG_HEAD = `
uniform float uTime; uniform float uNod; uniform float uWag; uniform float uBreath; uniform float uStep; uniform float uBow;
`;
const RIG_BODY = `
{
  vec3 p = position;
  // Head: a soft nod around the neck pivot. Weighted so the nose and jowls move and the body doesn't.
  float wHead = (1.0 - smoothstep(-0.52, -0.36, p.z)) * smoothstep(0.0, 0.22, p.y);
  float aN = uNod * wHead;
  vec2 hp = vec2(p.z + 0.40, p.y - 0.25);
  transformed.z = -0.40 + hp.x * cos(aN) - hp.y * sin(aN);
  transformed.y = 0.25 + hp.x * sin(aN) + hp.y * cos(aN);
  // Tail: a wave that travels from the root to the tip, so it swishes instead of ticking side to side.
  float wTail = smoothstep(0.35, 0.55, p.z) * smoothstep(0.0, 0.2, p.y);
  float wave = sin(uTime * 5.0 - (p.z - 0.35) * 5.0);
  transformed.x += wave * uWag * wTail * (p.z - 0.45) * 0.9;
  // Chest breathing: slow and small.
  float wBody = smoothstep(-0.25, 0.05, p.y);
  float br = sin(uTime * 1.8) * uBreath;
  transformed.x *= 1.0 + br * 0.03 * wBody;
  transformed.y += br * 0.02 * wBody;
  // Legs: a gentle step cycle, phase offset along the body.
  float wLeg = 1.0 - smoothstep(-0.55, -0.40, p.y);
  transformed.z += sin(uTime * uStep + p.x * 6.0) * 0.05 * wLeg;
  // Play bow: rotate about the X axis around the mid-body pivot. Front (low Z) drops, rear (high Z) lifts.
  // The legs keep most of their planted position (weight 0.35 near the ground, 1.0 at the chest).
  float a = uBow * 0.42;
  float wb = 0.35 + 0.65 * smoothstep(-0.55, -0.1, p.y);
  float ca = cos(a * wb), sa = sin(a * wb);
  float dy = transformed.y + 0.05, dz = transformed.z;
  transformed.y = -0.05 + dy * ca + dz * sa;
  transformed.z = dz * ca - dy * sa;
}
`;

let rigged = false;
export function rigMaterials(model: import("three").Object3D) {
  model.traverse((o) => {
    const mesh = o as import("three").Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) if (m && !(m as { __rig?: boolean }).__rig) { patchRig(m); (m as { __rig?: boolean }).__rig = true; }
  });
}

/* Play routine envelope: 0 standing, 1 full play bow. Eases in, holds, eases out. */
const PLAY_LEN = 2.6;
const smooth01 = (x: number) => { const c = Math.min(1, Math.max(0, x)); return c * c * (3 - 2 * c); };
export function playEnv(t: number): number {
  return smooth01(t / 0.5) * (1 - smooth01((t - 1.9) / 0.7));
}

/* Idle life for scenes that don't run the full husky loop (the landing page).
   Breathing and a slow head turn all the time, plus a play bow about every 11 seconds. */
export function updateRigIdle(now: number) {
  const s = now / 1000;
  const cyc = s % 11;
  const env = playEnv(cyc);
  RIG.uTime.value = s;
  RIG.uNod.value = 0.04 + Math.sin(s * 0.35) * 0.025 + env * 0.25;
  RIG.uWag.value = 0.3 + env * 0.4;
  RIG.uStep.value = 1.6;
  RIG.uBreath.value = 1;
  RIG.uBow.value = env;
}

function patchRig(m: import("three").Material) {
  const mat = m as import("three").Material & { onBeforeCompile: (s: { vertexShader: string; uniforms: Record<string, unknown> }) => void; customProgramCacheKey: () => string };
  mat.onBeforeCompile = (s) => {
    s.uniforms.uTime = RIG.uTime; s.uniforms.uNod = RIG.uNod; s.uniforms.uWag = RIG.uWag;
    s.uniforms.uBreath = RIG.uBreath; s.uniforms.uStep = RIG.uStep; s.uniforms.uBow = RIG.uBow;
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\n" + RIG_HEAD)
      .replace("#include <begin_vertex>", "#include <begin_vertex>\n" + RIG_BODY);
  };
  mat.customProgramCacheKey = () => "violet-husky-rig-v2";
  mat.needsUpdate = true;
}

const MOOD: Record<HuskyMood, { bob: number; speed: number; spin: number; pitch: number; roll: number; scale: number; nod: number; wag: number; step: number; rim: number }> = {
  idle:     { bob: 0.025, speed: 1.6, spin: 0.40, pitch: 0.00,  roll: 0.05,  scale: 1.00, nod: 0.03, wag: 0.25, step: 1.6, rim: 0xb79cff },
  happy:    { bob: 0.070, speed: 3.4, spin: 1.10, pitch: 0.00,  roll: 0.10,  scale: 1.03, nod: 0.00, wag: 0.60, step: 4.0, rim: 0xffc98a },
  thinking: { bob: 0.012, speed: 1.0, spin: 0.15, pitch: 0.05,  roll: 0.22,  scale: 1.00, nod: 0.05, wag: 0.10, step: 0.6, rim: 0x9fc4ff },
  sad:      { bob: 0.010, speed: 0.9, spin: 0.05, pitch: -0.16, roll: -0.04, scale: 0.96, nod: 0.20, wag: 0.05, step: 0.5, rim: 0x6f7fc8 },
  talk:     { bob: 0.035, speed: 9.0, spin: 0.30, pitch: 0.04,  roll: 0.00,  scale: 1.02, nod: 0.06, wag: 0.30, step: 2.0, rim: 0xd9c8ff },
};
const PUP_SCALE = 0.62;

export type HuskyCtl = {
  set: (mode: HuskyMode, mood: HuskyMood) => void;
  look: (x: number, y: number) => void;   // -1..1 each axis
  poke: () => void;                       // tap: a small hop and a play bow
  play: () => void;                       // start a play moment (bow, hop, tail wave)
  bark: () => void;                       // one head dip in time with a bark
  spin: () => void;                       // double tap: full turn
  resize: (w: number, h: number, dpr: number) => void;
  dispose: () => void;
};

type THREE_T = typeof import("three");
type Base = { THREE: THREE_T; model: import("three").Object3D; offset: import("three").Vector3; height: number };

let base: Promise<Base> | null = null;
function loadBase(): Promise<Base> {
  if (base) return base;
  const p = (async () => {
    const THREE = await import("three");
    const { GLTFLoader } = await import("three/examples/jsm/loaders/GLTFLoader.js");
    const { MeshoptDecoder } = await import("three/examples/jsm/libs/meshopt_decoder.module.js");
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    const gltf = await loader.loadAsync(MODEL_URL);
    const model = gltf.scene;
    model.traverse((o) => {
      const mesh = o as import("three").Mesh;
      if (!mesh.isMesh) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        const sm = m as import("three").MeshStandardMaterial;
        if (sm && "envMapIntensity" in sm) sm.envMapIntensity = 1.1;
        if (sm && !rigged) patchRig(sm);
      }
    });
    rigged = true;
    const box = new THREE.Box3().setFromObject(model);
    const offset = box.getCenter(new THREE.Vector3()).negate();
    const height = box.getSize(new THREE.Vector3()).y || 1;
    return { THREE, model, offset, height };
  })();
  base = p;
  p.catch(() => { base = null; });   // allow a retry after a failed download
  return p;
}

export async function mountHusky(
  canvas: HTMLCanvasElement,
  o: { mode: HuskyMode; mood: HuskyMood; reduce?: boolean; snapshot?: boolean },
): Promise<HuskyCtl> {
  const { THREE, model, offset, height } = await loadBase();
  const { RoomEnvironment } = await import("three/examples/jsm/environments/RoomEnvironment.js");

  const renderer = new THREE.WebGLRenderer({
    canvas, antialias: true, alpha: true, preserveDrawingBuffer: !!o.snapshot, powerPreference: "high-performance",
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.setClearColor(0x000000, 0);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const scene = new THREE.Scene();
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  const key = new THREE.DirectionalLight(0xffffff, 1.2); key.position.set(2, 3, 4); scene.add(key);
  const rim = new THREE.DirectionalLight(MOOD.idle.rim, 0.9); rim.position.set(-3, 1.5, -2); scene.add(rim);

  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 100);
  camera.position.set(0, 0, 10);
  const VH = 2 * Math.tan((28 * Math.PI) / 360) * 10;
  const fit = (0.9 * VH) / height;

  const place = new THREE.Group();
  const spin = new THREE.Group();
  const body = model.clone(true);
  body.position.copy(offset);
  spin.add(body);
  place.add(spin);
  scene.add(place);

  let tMode: HuskyMode = o.mode;
  let tMood: HuskyMood = o.mood;
  const rimTarget = new THREE.Color(MOOD[tMood].rim);
  const modeScale = (m: HuskyMode) => (m === "pup" ? PUP_SCALE : 1);
  const m0 = MOOD[tMood];
  const cur = { bob: m0.bob, speed: m0.speed, spin: m0.spin, pitch: m0.pitch, roll: m0.roll, scale: m0.scale * modeScale(tMode), nod: m0.nod, wag: m0.wag, step: m0.step };
  let ang = 0, time = 0, lookX = 0, lookY = 0, lx = 0, ly = 0;
  let pokeT = 1, spinT = 1, barkT = 1;
  let playT = PLAY_LEN;                          // >= PLAY_LEN means no play running
  let autoT = 6 + Math.random() * 6;             // seconds until the next unprompted play moment

  let w = canvas.clientWidth || canvas.width || 240, h = canvas.clientHeight || canvas.height || 240, dpr = 1;
  const applySize = () => {
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
  };
  applySize();

  const step = (dt: number) => {
    const k = 1 - Math.exp(-dt * 5);
    const t = MOOD[tMood];
    cur.bob += (t.bob - cur.bob) * k;
    cur.speed += (t.speed - cur.speed) * k;
    cur.spin += (t.spin - cur.spin) * k;
    cur.pitch += (t.pitch - cur.pitch) * k;
    cur.roll += (t.roll - cur.roll) * k;
    cur.scale += (t.scale * modeScale(tMode) - cur.scale) * k;
    cur.nod += (t.nod - cur.nod) * k;
    cur.wag += (t.wag - cur.wag) * k;
    cur.step += (t.step - cur.step) * k;
    rim.color.lerp(rimTarget, k);

    // Unprompted play: happy mood plays often, other moods now and then.
    autoT -= dt;
    if (autoT <= 0) {
      if (tMood === "happy" || Math.random() < 0.5) playT = 0;
      autoT = 8 + Math.random() * 12;
    }
    if (playT < PLAY_LEN) playT = Math.min(PLAY_LEN, playT + dt);
    const env = playEnv(playT);                                   // 0..1 play bow amount
    const hop = Math.sin(smooth01((playT - 0.25) / 1.2) * Math.PI) * 0.05;

    let pokeHop = 0, extra = 0, bark = 0;
    if (pokeT < 1) { pokeT = Math.min(1, pokeT + dt / 0.9); pokeHop = Math.sin(pokeT * Math.PI) * 0.10; }
    if (spinT < 1) { spinT = Math.min(1, spinT + dt / 1.1); extra = (1 - Math.pow(1 - spinT, 3)) * Math.PI * 2; }
    if (barkT < 1) { barkT = Math.min(1, barkT + dt / 0.8); bark = Math.sin(barkT * Math.PI) * 0.10 * (1 - barkT); }

    ang += cur.spin * dt;
    lx += (lookX - lx) * k;
    ly += (lookY - ly) * k;
    time += dt;

    place.position.y = (Math.sin(time * cur.speed) * cur.bob + pokeHop + hop) * VH;
    place.scale.setScalar(fit * cur.scale);
    place.rotation.set(cur.pitch, 0, cur.roll);
    spin.rotation.set(ly * 0.12, ang + extra + lx * 0.5, 0);

    // Feed the shader rig. The head stays still except for a slow, calm drift, a bark dip, and a lowered head in a play bow.
    RIG.uTime.value = performance.now() / 1000;
    RIG.uNod.value = cur.nod + Math.sin(time * 0.35) * 0.025 + bark + env * 0.25;
    RIG.uWag.value = cur.wag + env * 0.45;
    RIG.uStep.value = cur.step;
    RIG.uBreath.value = 1;
    RIG.uBow.value = env;
  };

  let raf = 0, last = 0, running = true, visible = true;
  const io = new IntersectionObserver(([en]) => { visible = en.isIntersecting; }, { threshold: 0 });
  io.observe(canvas);
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    if (!running || !visible || document.hidden) { last = now; return; }
    if (now - last < 33) return;
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016);
    last = now;
    step(dt);
    renderer.render(scene, camera);
  };
  const onLost = (ev: Event) => { ev.preventDefault(); running = false; };
  canvas.addEventListener("webglcontextlost", onLost);

  if (o.reduce) { step(0); renderer.render(scene, camera); }
  else raf = requestAnimationFrame(frame);

  return {
    set(mode, mood) { tMode = mode; tMood = mood; rimTarget.set(MOOD[mood].rim); },
    look(x, y) { lookX = Math.max(-1, Math.min(1, x)); lookY = Math.max(-1, Math.min(1, y)); },
    poke() { pokeT = 0; playT = 0; },
    play() { playT = 0; },
    bark() { barkT = 0; },
    spin() { spinT = 0; },
    resize(nw, nh, nd) { w = Math.max(1, nw); h = Math.max(1, nh); dpr = Math.min(2, Math.max(1, nd)); applySize(); },
    dispose() {
      running = false;
      cancelAnimationFrame(raf);
      io.disconnect();
      canvas.removeEventListener("webglcontextlost", onLost);
      pmrem.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}

/* Small avatars use one cached still per mode and mood, so a long chat never opens dozens of WebGL contexts. */
const snaps = new Map<string, Promise<string | null>>();
export function huskySnapshot(mode: HuskyMode, mood: HuskyMood): Promise<string | null> {
  const key = `${mode}:${mood}`;
  let p = snaps.get(key);
  if (!p) {
    p = (async () => {
      try {
        const c = document.createElement("canvas");
        c.width = 160; c.height = 160;
        const ctl = await mountHusky(c, { mode, mood, reduce: true, snapshot: true });
        const url = c.toDataURL("image/png");
        ctl.dispose();
        return url;
      } catch { return null; }
    })();
    snaps.set(key, p);
  }
  return p;
}
