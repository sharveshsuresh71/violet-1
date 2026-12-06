"use client";
import "./landing.css";
import { useEffect, useRef, useState } from "react";
import { Icon, type IconName } from "./icons";
import { rigMaterials, updateRigIdle } from "./husky/glb";

/* Screen-space poses. x, y = husky centre as a fraction of the viewport, h = height as a fraction of viewport height,
   roll in degrees. PITCH tips the head toward (+) or away from (-) the camera. */
type Pose = { x: number; y: number; h: number; roll: number };
const DESK: Pose[] = [
  { x: 0.5, y: 0.47, h: 0.5, roll: 7 }, { x: 0.73, y: 0.6, h: 0.74, roll: 12 },
  { x: 0.27, y: 0.5, h: 0.56, roll: -5 }, { x: 0.7, y: 0.55, h: 0.66, roll: 20 },
];
const SMALL: Pose[] = [
  { x: 0.6, y: 0.33, h: 0.27, roll: 7 }, { x: 0.55, y: 0.74, h: 0.34, roll: 12 },
  { x: 0.45, y: 0.72, h: 0.31, roll: -5 }, { x: 0.55, y: 0.75, h: 0.34, roll: 20 },
];
const PITCH = [10, 6, 0, -4];
/** Model file and the yaw (radians) at which the husky’s face points at the camera. If it arrives facing sideways or away, change only this. */
const MODEL_URL = "/models/husky-dog-v2.glb";
const FRONT_YAW = 0;
const VIEWS = [{ label: "Front", yaw: FRONT_YAW }, { label: "Side", yaw: FRONT_YAW + Math.PI / 2 }];
const TILES: { icon: IconName; label: string }[] = [
  { icon: "phone", label: "Calls" }, { icon: "calendar", label: "Calendar" }, { icon: "brain", label: "Memory" }, { icon: "check", label: "Tasks" },
];
const CAPTIONS = [
  "Plans your day, remembers what matters and keeps every task moving.",
  "Answers your customers, books follow-ups and hands off to a human when it matters.",
  "One assistant for your life and your business, with every sensitive step approved by you.",
];
const KINDS = ["Personal", "Business", "Both"];
const PHRASE = "your calm second pair of hands — ";

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);

export function Landing({ onAuth }: { onAuth: (m: "login" | "register") => void }) {
  const root = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const secs = useRef<(HTMLElement | null)[]>([null, null, null, null]);
  const phrase = useRef<SVGTextElement>(null);
  const path = useRef<SVGTextPathElement>(null);
  const ctl = useRef({ hold: null as number | null, drag: 0, nudge: 0, speed: 0, poke: 0 });
  const dragging = useRef({ on: false, x: 0 });
  const [view, setView] = useState<number | null>(null);
  const [kind, setKind] = useState(1);
  const [fail, setFail] = useState(false);

  const jump = (id: string) => {
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.getElementById(id)?.scrollIntoView({ behavior: reduce ? "auto" : "smooth" });
  };

  useEffect(() => {
    const canvas = cv.current, el = root.current; if (!canvas || !el) return;
    // Same switch as the other pets: animate by default, freeze only when the Motion setting is "off".
    let reduce = false;
    try { reduce = localStorage.getItem("violet-motion") === "off"; } catch { /* storage blocked: keep animating */ }
    let dead = false, raf = 0, started = false, cleanup = () => {};
    const begin = () => { if (started) return; started = true; el.classList.add("go"); };
    // Show the hero at once. The 3D husky loads in the background and never holds the page back.
    begin();
    const failsafe = setTimeout(begin, 0);

    let vw = innerWidth, vh = innerHeight, small = false, tops = [0, 0, 0, 0];
    let setSize: () => void = () => {};
    const measure = () => {
      vw = innerWidth; vh = innerHeight; small = vw < 820 || vw / vh < 0.8;
      tops = secs.current.map((s) => (s ? s.offsetTop : 0));
      setSize();
    };
    measure();
    const ro = new ResizeObserver(measure); ro.observe(el);
    addEventListener("resize", measure);

    let len = 0, off = 0;
    void document.fonts?.ready.then(() => { const t = phrase.current; if (t) len = t.getComputedTextLength() / 5; measure(); });

    // Reveal text when 45% of a copy block is visible.
    const io = new IntersectionObserver((list) => list.forEach((en) => { if (en.isIntersecting) { en.target.classList.add("in"); io.unobserve(en.target); } }), { threshold: 0.45 });
    el.querySelectorAll(".copy").forEach((c) => (reduce ? c.classList.add("in") : io.observe(c)));

    (async () => {
      // three.js and the decoders are loaded on demand so the signed-in app never pays for them.
      const THREE = await import("three");
      const { GLTFLoader } = await import("three/examples/jsm/loaders/GLTFLoader.js");
      const { MeshoptDecoder } = await import("three/examples/jsm/libs/meshopt_decoder.module.js");
      const { RoomEnvironment } = await import("three/examples/jsm/environments/RoomEnvironment.js");
      if (dead) return;

      const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15;
      renderer.setClearColor(0x000000, 0);
      let dpr = Math.min(devicePixelRatio || 1, 2);
      const scene = new THREE.Scene();
      const pmrem = new THREE.PMREMGenerator(renderer);
      scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      const key = new THREE.DirectionalLight(0xffffff, 1.2); key.position.set(2, 3, 4); scene.add(key);
      const rim = new THREE.DirectionalLight(0xb79cff, 0.9); rim.position.set(-3, 1.5, -2); scene.add(rim);
      const FOV = 28, camera = new THREE.PerspectiveCamera(FOV, vw / vh, 0.1, 100); camera.position.set(0, 0, 10);
      const place = new THREE.Group(), spin = new THREE.Group(); place.add(spin); scene.add(place);
      const sway = new THREE.Group(); spin.add(sway);   // natural idle sway lives here; spin stays for drag and arrows
      spin.rotation.y = FRONT_YAW; place.visible = false;
      setSize = () => { renderer.setPixelRatio(dpr); renderer.setSize(vw, vh, false); camera.aspect = vw / vh; camera.updateProjectionMatrix(); };
      setSize();

      let modelH = 1;
      let mixer: import("three").AnimationMixer | null = null;
      let idleAct: import("three").AnimationAction | null = null;
      let playAct: import("three").AnimationAction | null = null;
      let nextPlay = 6 + Math.random() * 4;   // seconds until the next play moment
      try {
        const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
        const gltf = await loader.loadAsync(MODEL_URL);
        if (dead) { renderer.dispose(); return; }
        const model = gltf.scene;
        // Rigged GLBs play their own clips. The breath shader moves vertices before skinning, so skip it there.
        if (gltf.animations.length === 0) rigMaterials(model);
        const box = new THREE.Box3().setFromObject(model);
        const c = box.getCenter(new THREE.Vector3()); modelH = box.getSize(new THREE.Vector3()).y || 1;
        model.position.sub(c); sway.add(model);
        const idleClip = gltf.animations.find((a) => /idle/i.test(a.name)) ?? gltf.animations[0];
        if (idleClip) {
          mixer = new THREE.AnimationMixer(model);
          // Walk as the base motion, so the hero keeps moving from the moment the page opens.
          const baseClip = gltf.animations.find((a) => /walk/i.test(a.name)) ?? idleClip;
          idleAct = mixer.clipAction(baseClip).play();
          const playClip = gltf.animations.find((a) => /play/i.test(a.name));
          if (playClip) {
            playAct = mixer.clipAction(playClip); playAct.setLoop(THREE.LoopOnce, 1); playAct.clampWhenFinished = false;
            // When the play moment ends, blend back into idle.
            mixer.addEventListener("finished", (e) => {
              if (e.action === playAct && idleAct) idleAct.reset().play().crossFadeFrom(playAct, 0.3, false);
            });
          }
        }
        // Size the hero from the animated extent (idle and walk), not the rest pose, so the big v2 rig fits the frame.
        if (mixer) {
          const union = new THREE.Box3(); const part = new THREE.Box3();
          const walkC = gltf.animations.find((a) => /walk/i.test(a.name));
          for (const clip of [idleClip, walkC].filter(Boolean) as import("three").AnimationClip[]) {
            mixer.stopAllAction(); mixer.clipAction(clip).play();
            for (let i = 0; i <= 8; i++) {
              mixer.setTime(clip.duration * (i / 8));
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
          mixer.stopAllAction(); mixer.clipAction(idleClip!).play();
          if (!union.isEmpty()) {
            modelH = union.getSize(new THREE.Vector3()).y || modelH;
            model.position.sub(union.getCenter(new THREE.Vector3()));
          }
        }
        const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
        model.traverse((o) => {
          const m = (o as import("three").Mesh).material as import("three").MeshStandardMaterial | undefined;
          if (!m) return;
          m.envMapIntensity = 1.1;
          for (const t of [m.map, m.normalMap, m.roughnessMap, m.metalnessMap]) if (t) t.anisotropy = aniso;
        });
      } catch { setFail(true); renderer.dispose(); begin(); return; }
      place.visible = true;

      const cur = { x: 0, y: 0, h: 0, roll: 0, pitch: 0, init: false };
      let start = 0, last = 0, slowT = 0, slowN = 0, speed = 0;
      const TARGET_SPEED = 0;   // no constant turntable: Violet sways like a living dog
      const vH = 2 * Math.tan((FOV * Math.PI) / 360) * 10;
      const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

      const loop = (now: number) => {
        raf = requestAnimationFrame(loop);
        if (document.hidden) { last = now; return; }
        if (!start) { start = now; begin(); }
        const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016); last = now;
        const t = (now - start) / 1000;

        // Scroll mapping: segment, eased progress, interpolated pose, damped.
        const poses = small ? SMALL : DESK;
        const y = scrollY;
        let i = 0; for (let k = 0; k < 3; k++) if (y >= tops[k]) i = k;
        const a = tops[i], b = tops[i + 1];
        const u = b > a ? clamp((y - a) / (b - a)) : 0;
        const k = easeInOut(clamp((u - 0.04) / 0.68));
        const A = poses[i], B = poses[i + 1];
        let ty = lerp(A.y, B.y, k);
        if (y > tops[3]) ty -= (y - tops[3]) / vh;
        const tgt = { x: lerp(A.x, B.x, k), y: ty, h: lerp(A.h, B.h, k), roll: lerp(A.roll, B.roll, k), pitch: lerp(PITCH[i], PITCH[i + 1], k) };
        if (!cur.init) Object.assign(cur, tgt, { init: true });
        const d = 1 - Math.exp(-dt * 7.5);
        cur.x += (tgt.x - cur.x) * d; cur.y += (tgt.y - cur.y) * d; cur.h += (tgt.h - cur.h) * d; cur.roll += (tgt.roll - cur.roll) * d; cur.pitch += (tgt.pitch - cur.pitch) * d;
        const rise = reduce ? 0 : (1 - easeOut(clamp((t - 0.3) / 0.75))) * 0.95;
        const vWd = vH * (vw / vh);
        // Wander sideways on its own, so it guides the eye across the page without any click.
        const wander = reduce ? 0 : Math.sin(t * 0.22) * vWd * 0.12;
        place.position.set((cur.x - 0.5) * vWd + wander, -(cur.y + rise - 0.5) * vH, 0);
        place.scale.setScalar((cur.h * vH) / modelH);
        place.rotation.set((cur.pitch * Math.PI) / 180, 0, (cur.roll * Math.PI) / 180);

        // Turntable: constant spin, arrow nudges (±90°), handle drag that coasts, or a held view.
        // Smoothly turn and tilt toward the cursor, on top of the natural sway.
        // Gentle yaw: a small sway plus a capped cursor turn, so the head never swings far enough to look like it snaps back.
        ptr.sx += (ptr.x - ptr.sx) * (1 - Math.exp(-dt * 3));
        ptr.sy += (ptr.y - ptr.sy) * (1 - Math.exp(-dt * 3));
        sway.rotation.y = Math.sin(t * 0.55) * 0.16 + Math.sin(t * 1.3) * 0.04 + (reduce ? 0 : ptr.sx * 0.22);
        sway.rotation.x = Math.sin(t * 0.9) * 0.04 + (reduce ? 0 : ptr.sy * 0.08);
        const c = ctl.current;
        if (c.hold !== null) {
          spin.rotation.y += wrap(c.hold - spin.rotation.y) * (1 - Math.exp(-dt * 5)); speed = 0;
        } else {
          speed += (TARGET_SPEED - speed) * (1 - Math.exp(-dt * 2.2));
          spin.rotation.y += speed * dt;
        }
        const step = c.nudge * (1 - Math.exp(-dt * 6)); spin.rotation.y += step; c.nudge -= step;
        if (c.drag) { spin.rotation.y += c.drag; speed = c.drag * 60; c.drag = 0; }

        if (!reduce && len > 0 && path.current) { off = (off + 70 * dt) % len; path.current.setAttribute("startOffset", String(-off)); }
        updateRigIdle(now);
        if (playAct && idleAct) {
          nextPlay -= dt;
          if (nextPlay <= 0) {
            playAct.reset().play(); idleAct.crossFadeTo(playAct, 0.3, false);
            nextPlay = 9 + Math.random() * 6;
          }
        }
        mixer?.update(dt);
        renderer.render(scene, camera);

        // Adapt resolution on slow devices (≈ below 40 fps for a second).
        slowT += dt; slowN++;
        if (slowT >= 1) { if (slowN < 40 && dpr > 1) { dpr = Math.max(1, dpr - 0.25); setSize(); } slowT = 0; slowN = 0; }
      };
      const ptr = { x: 0, y: 0, sx: 0, sy: 0 };
      const onPtr = (e: PointerEvent) => { ptr.x = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1; ptr.y = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1; };
      window.addEventListener("pointermove", onPtr, { passive: true });
      raf = requestAnimationFrame(loop);
      const onLost = (ev: Event) => { ev.preventDefault(); cancelAnimationFrame(raf); };
      canvas.addEventListener("webglcontextlost", onLost);
      cleanup = () => {
        window.removeEventListener("pointermove", onPtr);
        cancelAnimationFrame(raf); canvas.removeEventListener("webglcontextlost", onLost);
        scene.traverse((o) => { const m = o as import("three").Mesh; m.geometry?.dispose?.(); const mat = m.material as import("three").Material | undefined; mat?.dispose?.(); });
        pmrem.dispose(); renderer.dispose(); renderer.forceContextLoss();
      };
    })().catch(() => { setFail(true); begin(); });

    return () => { dead = true; cancelAnimationFrame(raf); clearTimeout(failsafe); ro.disconnect(); io.disconnect(); removeEventListener("resize", measure); cleanup(); };
  }, []);

  const step = (dir: 1 | -1) => { ctl.current.hold = null; setView(null); ctl.current.nudge += dir * (Math.PI / 2); };
  const pick = (n: number) => { const c = ctl.current; if (view === n) { c.hold = null; setView(null); } else { c.hold = VIEWS[n].yaw; setView(n); } };
  const sec = (n: number) => (el: HTMLElement | null) => { secs.current[n] = el; };

  return (
    <div ref={root} className="lp">
      <canvas id="gl" ref={cv} aria-hidden="true" style={fail ? { display: "none" } : undefined} />

      {/* Hero */}
      <section id="hero" className="sec" ref={sec(0)} aria-label="Meet Violet">
        <div className="nav2 fx">
          <a className="logo d" href="#hero" onClick={(ev) => { ev.preventDefault(); jump("hero"); }} aria-label="Violet">
            Violet
            <svg viewBox="0 0 200 14" preserveAspectRatio="none" aria-hidden="true"><path d="M2 11 C60 3 120 2 198 6 C140 5 70 7 6 13 Z" /></svg>
          </a>
          <div className="mid">
            <a className="pillb w d" href="#s2" onClick={(ev) => { ev.preventDefault(); jump("s2"); }}>Assistant</a>
            <a className="pillb k d" href="#s4" onClick={(ev) => { ev.preventDefault(); jump("s4"); }}>Trust</a>
          </div>
          <div className="rt">
            <button className="pillb w login" onClick={() => onAuth("login")}>LOG IN</button>
            <button className="disc" aria-label="Create an account" onClick={() => onAuth("register")}><Icon name="plus" /></button>
          </div>
        </div>

        <h1 className="vh1 d fx">Not just<br />an assistant.</h1>

        {TILES.map((t, n) => (
          <div key={t.label} className={`tile t${n + 1} pop d`} aria-hidden="true"><Icon name={t.icon} />{t.label}</div>
        ))}

        <div className="ring fx" aria-hidden="true">
          <svg viewBox="0 0 900 130" preserveAspectRatio="none"><ellipse cx="450" cy="65" rx="447" ry="62" fill="none" stroke="rgba(255,255,255,.55)" strokeWidth="1.6" vectorEffect="non-scaling-stroke" /></svg>
        </div>
        <div className="handle fx" role="slider" aria-label="Turn Violet’s head" aria-valuemin={-1} aria-valuemax={1} aria-valuenow={0} tabIndex={0}
          onPointerDown={(ev) => { ev.currentTarget.setPointerCapture(ev.pointerId); dragging.current = { on: true, x: ev.clientX }; ctl.current.hold = null; setView(null); }}
          onPointerMove={(ev) => { const g = dragging.current; if (!g.on) return; ctl.current.drag += (ev.clientX - g.x) * 0.012; g.x = ev.clientX; }}
          onPointerUp={() => { dragging.current.on = false; }} onPointerCancel={() => { dragging.current.on = false; }}
          onKeyDown={(ev) => { if (ev.key === "ArrowLeft") step(-1); if (ev.key === "ArrowRight") step(1); }}>
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M7.5 5.5 3 10l4.5 4.5zM12.5 5.5 17 10l-4.5 4.5z" /></svg>
        </div>

        <div className="thumbs fx" role="group" aria-label="Husky view">
          {VIEWS.map((v, n) => <button key={v.label} className="thumb d" aria-pressed={view === n} aria-label={`Hold ${v.label.toLowerCase()} view`} onClick={() => pick(n)}>{v.label}</button>)}
        </div>
        <p className="cap fx">{CAPTIONS[kind]}</p>

        <div className="stat2 d rise">24/7<small>always on</small></div>

        <div className="arrows fx">
          <button className="arr" aria-label="Turn left" onClick={() => step(-1)}><svg viewBox="0 0 24 24"><path d="M15 5 8 12l7 7" /></svg></button>
          <button className="arr f" aria-label="Turn right" onClick={() => step(1)}><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7" /></svg></button>
        </div>
        <div className="chips2 fx" role="group" aria-label="Workspace type">
          {KINDS.map((k, n) => <button key={k} className="sz" aria-pressed={kind === n} onClick={() => setKind(n)}>{k}</button>)}
        </div>
        <button className="cta d fx" onClick={() => onAuth("register")}>Meet Violet</button>
      </section>

      {/* Section 2 */}
      <section id="s2" className="sec" ref={sec(1)}>
        <div className="ribbon" aria-hidden="true">
          <svg viewBox="0 0 1440 260" preserveAspectRatio="none">
            <defs><path id="rb" d="M-260 70 C 120 30, 380 210, 760 190 S 1300 40, 1700 70" /></defs>
            <use href="#rb" fill="none" stroke="#f4f0ff" strokeWidth="150" />
            <text ref={phrase} dy="29" fontFamily="var(--font-display)" fontWeight="800" fontSize="82" fill="#5a2fe0"><textPath ref={path} href="#rb" startOffset="0">{PHRASE.repeat(5)}</textPath></text>
          </svg>
        </div>
        <div className="copy c2">
          <h2 className="rv">Your day,<br />handled<br />quietly.</h2>
          <p className="rv">Violet plans your day, remembers what matters and keeps your tasks moving. Ask in plain words and she gets on with it.</p>
          <button className="btn2 d rv" onClick={() => onAuth("register")}>See the assistant</button>
        </div>
      </section>

      {/* Section 3 */}
      <section id="s3" className="sec" ref={sec(2)}>
        <div className="copy c3">
          <h2 className="rv">Every call,<br />answered kindly.</h2>
          <p className="rv">Teach Violet your business once. She answers customers, books follow-ups and hands the tricky ones to a human, with the whole conversation attached.</p>
          <button className="btn2 d rv" onClick={() => onAuth("register")}>Try business mode</button>
        </div>
        <div className="wave" aria-hidden="true">
          <svg viewBox="0 0 1440 300" preserveAspectRatio="none"><path d="M-80 150 C 140 60, 330 40, 560 110 S 980 250, 1180 170 S 1420 40, 1540 80" fill="none" stroke="#f4f0ff" strokeWidth="130" strokeLinecap="round" /></svg>
        </div>
      </section>

      {/* Section 4 */}
      <section id="s4" className="sec" ref={sec(3)}>
        <div className="copy c4">
          <h2 className="rv">Built on<br />trust. Not<br />guesswork.</h2>
          <p className="rv">Every sensitive action waits for your approval in the Trust Center. Sessions can be revoked and secrets never reach the browser.</p>
          <a className="btn2 d rv" href="#hero" onClick={(ev) => { ev.preventDefault(); jump("hero"); }}>Meet Violet</a>
        </div>
        <div className="credit">created by Sharvesh from Sharkwebs</div>
      </section>
    </div>
  );
}
