"use client";
/* Violet's husky, rendered from a GLB with three.js.

   TWO MODES OF MOTION
   1. Rigged GLB (preferred): if the GLB contains animation clips (idle, play, walk, bark), the husky plays
      them with smooth crossfades. Export a rigged husky from Blender or a CC0 animal pack to get this.
   2. Static GLB (fallback, for models without clips): a photogrammetry scan with no skeleton. Motion is rigid and
      smooth on the whole body: a soft bob, a slight sway, a forward dip for play moments. No mesh warping,
      because per-vertex warping on a scan causes shearing and shaking.

   A soft ground shadow sits under the husky so it looks placed on the page, not floating. */

import { bark as dogBark } from "./sound";

export type HuskyMode = "pup" | "big";
export type HuskyMood = "idle" | "happy" | "thinking" | "sad" | "talk";
export const MODEL_URL = "/models/husky-dog-v2.glb";

/* Shared rig uniforms. Only a tiny breath is applied to the mesh now. */
export const RIG = {
  uTime: { value: 0 },
  uNod: { value: 0 },
  uWag: { value: 0 },
  uBreath: { value: 1 },
  uStep: { value: 0 },
  uBow: { value: 0 },
};

const RIG_HEAD = `
uniform float uTime; uniform float uNod; uniform float uWag; uniform float uBreath; uniform float uStep; uniform float uBow;
`;
const RIG_BODY = `
{
  // A tiny chest breath only. Per-vertex warping made scans shake, so all other motion is rigid.
  float wBody = smoothstep(-0.25, 0.05, transformed.y);
  float br = sin(uTime * 1.6) * uBreath;
  transformed.x *= 1.0 + br * 0.012 * wBody;
  transformed.y += br * 0.008 * wBody;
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

/* Play moment envelope: 0 standing, 1 full play. Eases in, holds, eases out. */
const PLAY_LEN = 2.6;
const smooth01 = (x: number) => { const c = Math.min(1, Math.max(0, x)); return c * c * (3 - 2 * c); };
export function playEnv(t: number): number {
  return smooth01(t / 0.5) * (1 - smooth01((t - 1.9) / 0.7));
}

/* Landing page: the breath is the only mesh motion, and a slow rigid bob comes from Landing's own transform. */
export function updateRigIdle(now: number) {
  RIG.uTime.value = now / 1000;
  RIG.uNod.value = 0;
  RIG.uWag.value = 0;
  RIG.uStep.value = 0;
  RIG.uBreath.value = 1;
  RIG.uBow.value = 0;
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
  mat.customProgramCacheKey = () => "violet-husky-rig-v3";
  mat.needsUpdate = true;
}

const MOOD: Record<HuskyMood, { bob: number; speed: number; spin: number; pitch: number; roll: number; scale: number; rim: number }> = {
  idle:     { bob: 0.020, speed: 1.2, spin: 0.25, pitch: 0.00,  roll: 0.05,  scale: 1.00, rim: 0xb79cff },
  happy:    { bob: 0.040, speed: 2.2, spin: 0.45, pitch: 0.00,  roll: 0.10,  scale: 1.03, rim: 0xffc98a },
  thinking: { bob: 0.012, speed: 1.0, spin: 0.15, pitch: 0.05,  roll: 0.22,  scale: 1.00, rim: 0x9fc4ff },
  sad:      { bob: 0.010, speed: 0.9, spin: 0.05, pitch: -0.16, roll: -0.04, scale: 0.96, rim: 0x6f7fc8 },
  talk:     { bob: 0.018, speed: 2.6, spin: 0.20, pitch: 0.04,  roll: 0.00,  scale: 1.02, rim: 0xd9c8ff },
};
const PUP_SCALE = 0.62;

export type HuskyCtl = {
  set: (mode: HuskyMode, mood: HuskyMood) => void;
  look: (x: number, y: number) => void;   // -1..1 each axis
  poke: () => void;                       // tap: a small hop and a play moment
  play: () => void;                       // start a play moment
  bark: () => void;                       // one head dip in time with a bark
  spin: () => void;                       // double tap: full turn
  resize: (w: number, h: number, dpr: number) => void;
  dispose: () => void;
};

type THREE_T = typeof import("three");
type Base = { THREE: THREE_T; model: import("three").Object3D; offset: import("three").Vector3; height: number; animations: import("three").AnimationClip[] };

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
    const hasClips = (gltf.animations ?? []).length > 0;
    model.traverse((o) => {
      const mesh = o as import("three").Mesh;
      if (!mesh.isMesh) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        const sm = m as import("three").MeshStandardMaterial;
        if (sm && "envMapIntensity" in sm) {
          sm.envMapIntensity = 0.9;
          sm.metalness = 0;                      // fur is not metal; keep it dielectric
          sm.roughness = 0.85;                   // soft, matte fur highlight (the roughness map still varies it)
          if (sm.normalScale) sm.normalScale.set(1.25, 1.25);   // stronger fur detail
          for (const tex of [sm.map, sm.normalMap, sm.roughnessMap, sm.metalnessMap]) {
            if (tex) tex.anisotropy = 8;          // sharp textures at angles
          }
          sm.needsUpdate = true;
        }
        // Rigged models skip the breath patch: it moves vertices before skinning, which shears the skinned mesh.
        if (sm && !rigged && !hasClips) patchRig(sm);
      }
    });
    rigged = true;
    // Measure the animated extent (idle and walk), not the rest pose, so the big v2 rig is sized to fit.
    const union = new THREE.Box3(); const part = new THREE.Box3();
    const sampler = new THREE.AnimationMixer(model);
    for (const clip of (gltf.animations ?? []).filter((a) => /idle|walk/i.test(a.name))) {
      sampler.stopAllAction(); sampler.clipAction(clip).play();
      for (let i = 0; i <= 8; i++) {
        sampler.setTime(clip.duration * (i / 8));
        model.updateMatrixWorld(true);
        model.traverse((o) => {
          const m = o as import("three").Mesh & import("three").SkinnedMesh;
          if (!m.isMesh) return;
          if (m.isSkinnedMesh) { m.skeleton?.update(); m.computeBoundingBox(); part.copy(m.boundingBox!); }
          else { m.geometry.computeBoundingBox(); part.copy(m.geometry.boundingBox!); }
          part.applyMatrix4(m.matrixWorld); union.union(part);
        });
      }
    }
    sampler.stopAllAction();
    const box = union.isEmpty() ? new THREE.Box3().setFromObject(model) : union;
    const offset = box.getCenter(new THREE.Vector3()).negate();
    const height = box.getSize(new THREE.Vector3()).y || 1;
    return { THREE, model, offset, height, animations: gltf.animations ?? [] };
  })();
  base = p;
  p.catch(() => { base = null; });   // allow a retry after a failed download
  return p;
}

/* A soft radial shadow, drawn once on a canvas. */
function shadowTexture(THREE: THREE_T) {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  if (g) {
    const grad = g.createRadialGradient(64, 64, 4, 64, 64, 64);
    grad.addColorStop(0, "rgba(0,0,0,0.9)");
    grad.addColorStop(0.5, "rgba(0,0,0,0.35)");
    grad.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
  }
  return new THREE.CanvasTexture(c);
}

const findClip = (clips: import("three").AnimationClip[], re: RegExp) => clips.find((c) => re.test(c.name));

export async function mountHusky(
  canvas: HTMLCanvasElement,
  o: { mode: HuskyMode; mood: HuskyMood; reduce?: boolean; snapshot?: boolean },
): Promise<HuskyCtl> {
  const { THREE, model, offset, height, animations } = await loadBase();
  const { RoomEnvironment } = await import("three/examples/jsm/environments/RoomEnvironment.js");

  const renderer = new THREE.WebGLRenderer({
    canvas, antialias: true, alpha: true, preserveDrawingBuffer: !!o.snapshot, powerPreference: "high-performance",
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.setClearColor(0x000000, 0);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const scene = new THREE.Scene();
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  const hemi = new THREE.HemisphereLight(0xfff6ee, 0x4a3a30, 0.55); scene.add(hemi);   // sky/ground bounce
  const key = new THREE.DirectionalLight(0xfff1e0, 1.5); key.position.set(2.5, 3.5, 4); scene.add(key); // warm key
  const fill = new THREE.DirectionalLight(0xdfe8ff, 0.45); fill.position.set(-3, 1, 2); scene.add(fill); // cool fill
  const rim = new THREE.DirectionalLight(MOOD.idle.rim, 0.9); rim.position.set(-3, 1.5, -2); scene.add(rim);

  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 100);
  camera.position.set(0, 0, 10);
  const VH = 2 * Math.tan((28 * Math.PI) / 360) * 10;
  // 0.76 leaves room for the bob, hop and tilt so the feet and ears never leave the canvas.
  const fit = (0.76 * VH) / height;

  const place = new THREE.Group();
  const spin = new THREE.Group();
  // Rigged models need a skinned clone so the animation drives the right bones.
  const body = animations.length
    ? (await import("three/examples/jsm/utils/SkeletonUtils.js")).clone(model)
    : model.clone(true);
  body.position.copy(offset);
  spin.add(body);
  place.add(spin);
  scene.add(place);

  /* Ground shadow: lives in the scene, not the bobbing group, so it stays on the floor. */
  const shadowTex = shadowTexture(THREE);
  const shadowMat = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.6 });
  const shadowGeo = new THREE.PlaneGeometry(height * 1.25, height * 0.85);
  const shadow = new THREE.Mesh(shadowGeo, shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  scene.add(shadow);

  /* Animation mixer, only when the GLB has clips. */
  const mixer = animations.length ? new THREE.AnimationMixer(body) : null;
  const clip = (re: RegExp) => {
    const c = findClip(animations, re);
    return mixer && c ? mixer.clipAction(c) : null;
  };
  const idleA = clip(/idle/i) ?? (mixer && animations[0] ? mixer.clipAction(animations[0]) : null);
  const playA = clip(/play|bow|jump|dance|attack/i);
  const barkA = clip(/bark/i);
  const lookLA = clip(/look_left/i), lookRA = clip(/look_right/i), sniffA = clip(/sniff/i), wagA = clip(/wag/i);
  const walkA = clip(/walk/i);
  // Base motion never rests: walking in place when the rig has a walk clip, otherwise idle.
  const baseA = walkA ?? idleA;
  if (barkA) { barkA.setLoop(THREE.LoopOnce, 1); barkA.clampWhenFinished = true; }
  let current: import("three").AnimationAction | null = null;
  const fadeTo = (a: import("three").AnimationAction | null) => {
    if (!a || a === current) return;
    a.reset().setEffectiveWeight(1).fadeIn(0.35).play();
    if (current) current.fadeOut(0.35);
    current = a;
  };
  if (idleA) fadeTo(baseA);
  else if (animations.length) console.warn("[husky] GLB has clips but no idle clip; husky will not animate at rest.");

  // One-off clips (bark, walk) play for a fixed time, then the husky returns to idle or play.
  let overrideLeft = 0;
  const startOverride = (a: import("three").AnimationAction | null, secs: number) => {
    if (!mixer || !a) return;
    overrideLeft = secs;
    fadeTo(a);
  };

  let tMode: HuskyMode = o.mode;
  let tMood: HuskyMood = o.mood;
  const rimTarget = new THREE.Color(MOOD[tMood].rim);
  const modeScale = (m: HuskyMode) => (m === "pup" ? PUP_SCALE : 1);
  const m0 = MOOD[tMood];
  const cur = { bob: m0.bob, speed: m0.speed, spin: m0.spin, pitch: m0.pitch, roll: m0.roll, scale: m0.scale * modeScale(tMode) };
  let ang = 0, time = 0, lookX = 0, lookY = 0, lx = 0, ly = 0;
  let pokeT = 1, spinT = 1, barkT = 1;
  let playT = PLAY_LEN;                          // >= PLAY_LEN means no play running
  let wasPlaying = false;
  let autoT = 6 + Math.random() * 6;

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
    rim.color.lerp(rimTarget, k);

    // Unprompted play moments.
    autoT -= dt;
    if (autoT <= 0) {
      const roll = Math.random();
      if (tMood === "happy" || roll < 0.4) playT = 0;
      else if (walkA && playT >= PLAY_LEN && roll < 0.7) startOverride(walkA, 3.5);
      else if (barkA && playT >= PLAY_LEN && roll < 0.8) startOverride(barkA, barkA.getClip().duration);
      else if (playT >= PLAY_LEN) {
        // Idle life: look around, sniff, wag, in turn.
        const pick = [lookLA, lookRA, sniffA, wagA].filter(Boolean) as import("three").AnimationAction[];
        if (pick.length) startOverride(pick[Math.floor(Math.random() * pick.length)], 2.4);
      }
      autoT = 4 + Math.random() * 5;   // keep it lively: a new move every 4-9 seconds
    }
    if (playT < PLAY_LEN) playT = Math.min(PLAY_LEN, playT + dt);
    const playing = playT < PLAY_LEN;
    if (playing !== wasPlaying) {
      wasPlaying = playing;
      if (mixer) fadeTo(playing && playA ? playA : baseA);
      if (playing) { try { dogBark("play"); } catch { /* audio blocked until first tap */ } }
    }
    if (overrideLeft > 0) {
      overrideLeft -= dt;
      if (overrideLeft <= 0) fadeTo(playing && playA ? playA : baseA);
    }
    if (mixer) mixer.update(dt);

    const env = playEnv(playT);
    // With real clips the animation does the play; the rigid bow is only the fallback for static models.
    const rigidBow = mixer && playA ? 0 : env;
    const hop = mixer && playA ? 0 : Math.sin(smooth01((playT - 0.25) / 1.2) * Math.PI) * 0.05;

    let pokeHop = 0, extra = 0, bark = 0;
    if (pokeT < 1) { pokeT = Math.min(1, pokeT + dt / 0.9); pokeHop = Math.sin(pokeT * Math.PI) * 0.10; }
    if (spinT < 1) { spinT = Math.min(1, spinT + dt / 1.1); extra = (1 - Math.pow(1 - spinT, 3)) * Math.PI * 2; }
    if (barkT < 1) { barkT = Math.min(1, barkT + dt / 0.8); bark = Math.sin(barkT * Math.PI) * 0.10 * (1 - barkT); }

    // A living turn, not a turntable: the body eases side to side around its facing, and the mood sets how far.
    lx += (lookX - lx) * k;
    ly += (lookY - ly) * k;
    time += dt;
    ang = Math.sin(time * 0.42) * (0.18 + cur.spin * 0.6);

    place.position.y = (Math.sin(time * cur.speed) * cur.bob + pokeHop + hop) * VH;
    place.scale.setScalar(fit * cur.scale);
    place.rotation.set(cur.pitch + rigidBow * 0.2 + bark * 0.6, 0, cur.roll + Math.sin(time * 0.5) * 0.015);
    spin.rotation.set(ly * 0.1, ang + extra + lx * 0.35, 0);

    // Shadow stays on the floor and shrinks slightly while the husky hops.
    const s = fit * cur.scale;
    shadow.scale.setScalar(s);
    shadow.position.set(0, -(height / 2) * s - 0.002, 0);
    shadowMat.opacity = 0.6 - Math.min(0.25, Math.abs(place.position.y) / VH * 2);

    RIG.uTime.value = performance.now() / 1000;
    RIG.uNod.value = 0;
    RIG.uWag.value = 0;
    RIG.uStep.value = 0;
    RIG.uBreath.value = 1;
    RIG.uBow.value = 0;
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
    bark() { barkT = 0; if (barkA) startOverride(barkA, barkA.getClip().duration); },
    spin() { spinT = 0; },
    resize(nw, nh, nd) { w = Math.max(1, nw); h = Math.max(1, nh); dpr = Math.min(2, Math.max(1, nd)); applySize(); },
    dispose() {
      running = false;
      cancelAnimationFrame(raf);
      io.disconnect();
      canvas.removeEventListener("webglcontextlost", onLost);
      mixer?.stopAllAction();
      shadowGeo.dispose(); shadowMat.dispose(); shadowTex.dispose();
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
