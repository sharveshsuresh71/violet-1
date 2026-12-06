"use client";
/* The sign-in page's 3D part: the gasket model, lit like a product shot.
   It turns slowly, floats gently, leans toward the cursor, and casts a soft contact shadow.
   It is loaded only on the sign-in screen, and it stops animating when it is off screen or motion is reduced. */
import { useEffect, useRef } from "react";
import type * as T from "three";

export function GasketStage() {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let dead = false, raf = 0, visible = true;
    // Animate by default, as requested. Only the Motion toggle set to "off" freezes it.
    const reduce = localStorage.getItem("violet-motion") === "off";
    const pointer = { x: 0, y: 0, sx: 0, sy: 0 };
    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      // Clamped: a pointer far outside the panel must not swing the head past its natural range.
      pointer.x = Math.max(-1, Math.min(1, ((e.clientX - r.left) / Math.max(1, r.width)) * 2 - 1));
      pointer.y = Math.max(-1, Math.min(1, ((e.clientY - r.top) / Math.max(1, r.height)) * 2 - 1));
    };
    let cleanup = () => {};

    (async () => {
      const THREE: typeof T = await import("three");
      const { GLTFLoader } = await import("three/examples/jsm/loaders/GLTFLoader.js");
      const { RoomEnvironment } = await import("three/examples/jsm/environments/RoomEnvironment.js");
      if (dead) return;

      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.1;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      const canvas = renderer.domElement;
      canvas.style.position = "absolute"; canvas.style.inset = "0"; canvas.style.width = "100%"; canvas.style.height = "100%"; canvas.style.display = "block";
      renderer.setClearColor(0x000000, 0);   // transparent background, no dark box
      el.style.position = "relative";
      el.appendChild(canvas);

      const scene = new THREE.Scene();
      const pmrem = new THREE.PMREMGenerator(renderer);
      scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

      const key = new THREE.DirectionalLight(0xfff3e6, 2.1);
      key.position.set(3, 5, 4); key.castShadow = true;
      key.shadow.mapSize.set(1024, 1024); key.shadow.radius = 5; key.shadow.bias = -0.0004;
      scene.add(key);
      const fill = new THREE.DirectionalLight(0xcfe0ff, 0.7); fill.position.set(-4, 2, 3); scene.add(fill);
      const rim = new THREE.DirectionalLight(0xffffff, 1.3); rim.position.set(0, 3, -5); scene.add(rim);

      const THREE_FOV_HALF = (30 * Math.PI) / 360;   // half of the 30 degree vertical field of view
      const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
      camera.position.set(0, 0.8, 9);
      camera.lookAt(0, 0, 0);

      const pivot = new THREE.Group();
      scene.add(pivot);
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: 0x6b6478, roughness: 0.95, metalness: 0 }));
      rock.scale.set(1.25, 0.32, 1.05); rock.receiveShadow = true; rock.castShadow = true;
      scene.add(rock);
      const floor = new THREE.Mesh(new THREE.CircleGeometry(2.2, 64), new THREE.ShadowMaterial({ opacity: 0.22 }));
      floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
      scene.add(floor);

      const gltf = await new GLTFLoader().loadAsync("/models/gasket-v2.glb");
      if (dead) return;
      const model = gltf.scene;
      model.traverse((o) => {
        const m = o as T.Mesh;
        if (!m.isMesh) return;
        m.castShadow = true; m.receiveShadow = true;
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mat of mats) {
          const sm = mat as T.MeshStandardMaterial;
          if (sm && "envMapIntensity" in sm) sm.envMapIntensity = 1.0;
        }
      });
      pivot.add(model);

      // Rigged figure: loop idle, and play the one-shot play clip when tapped.
      let mixer: T.AnimationMixer | null = null;
      let idleAct: T.AnimationAction | null = null;
      let playAct: T.AnimationAction | null = null;
      let lastNow = 0;
      const clips = gltf.animations ?? [];
      const idleClip = clips.find((a) => /idle/i.test(a.name)) ?? clips[0];
      const playClip = clips.find((a) => /play/i.test(a.name));
      if (idleClip) {
        mixer = new THREE.AnimationMixer(model);
        idleAct = mixer.clipAction(idleClip).play();
        if (playClip) {
          playAct = mixer.clipAction(playClip); playAct.setLoop(THREE.LoopOnce, 1); playAct.clampWhenFinished = false;
          // Blend back into idle when a play moment ends, so the move never snaps to the rest pose.
          mixer.addEventListener("finished", (e) => {
            if (playAct && idleAct && e.action === playAct) idleAct.reset().play().crossFadeFrom(playAct, 0.3, false);
          });
        }
      }
      // Measure the figure across its idle and play poses, not only the bind pose. The animated limbs swing
      // outside the bind-pose box, which is what was cropping the figure. Fit to the union, then recentre.
      const size = new THREE.Vector3();
      let s = 1;
      if (mixer && idleClip) {
        const union = new THREE.Box3();
        const part = new THREE.Box3();
        const v = new THREE.Vector3();
        const sample = (clip: T.AnimationClip) => {
          const N = 10;
          mixer!.stopAllAction();
          mixer!.clipAction(clip).play();
          for (let i = 0; i <= N; i++) {
            mixer!.setTime(clip.duration * (i / N));
            model.updateMatrixWorld(true);
            model.traverse((o) => {
              const m = o as T.Mesh & T.SkinnedMesh;
              if (!m.isMesh) return;
              if (m.isSkinnedMesh) {
                m.skeleton?.update();
                m.computeBoundingBox();
                part.copy(m.boundingBox!);
              } else {
                m.geometry.computeBoundingBox();
                part.copy(m.geometry.boundingBox!);
              }
              part.applyMatrix4(m.matrixWorld);
              union.union(part);
            });
            // Bone joints move with the skin, so they belong in the posed extent too.
            model.traverse((o) => {
              const sk = o as T.SkinnedMesh;
              if (!sk.isSkinnedMesh || !sk.skeleton) return;
              for (const b of sk.skeleton.bones) { b.getWorldPosition(v); union.expandByPoint(v); }
            });
          }
        };
        sample(idleClip);
        if (playClip) sample(playClip);
        mixer.stopAllAction();
        mixer.clipAction(idleClip).play();
        union.getSize(size);
        model.position.sub(union.getCenter(new THREE.Vector3()));
      } else {
        const bb = new THREE.Box3().setFromObject(model);
        bb.getSize(size);
        model.position.sub(bb.getCenter(new THREE.Vector3()));
      }
      s = 1.5 / (size.length() / 2);   // fit the bounding sphere, so no corner leaves the frame
      // A play moment blends the idle pose into the play clip; the finished listener blends back.
      const playMoment = () => {
        if (!playAct || !idleAct) return;
        playAct.reset().play();
        idleAct.crossFadeTo(playAct, 0.3, false);
      };
      const onTap = () => playMoment();
      let nextPlay = 7 + Math.random() * 5;   // seconds until the next unprompted play moment
      const autoPlay = (dt: number) => {
        if (!playAct) return;
        nextPlay -= dt;
        if (nextPlay <= 0) { playMoment(); nextPlay = 4 + Math.random() * 4; }
      };
      el.addEventListener("pointerdown", onTap);
      pivot.scale.setScalar(s);
      floor.position.y = -(size.y * s) / 2 - 0.9;
      rock.position.set(0, floor.position.y + 0.62, 0);   // the rock sits under the feet

      // Keep the whole figure in frame: the bounding sphere (radius 1.5 after scaling) must fit both the
      // vertical and the horizontal field of view, so narrow phone canvases pull the camera back.
      const SPHERE_R = 1.5 * 1.15 + 0.35;          // figure radius + 15% margin + the 0.3 side drift of the pivot
      const VFOV = THREE_FOV_HALF;
      const resize = () => {
        const w = Math.max(1, el.clientWidth), h = Math.max(1, el.clientHeight);
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        const hHalf = Math.atan(Math.tan(VFOV) * camera.aspect);
        const halfFov = Math.min(VFOV, hHalf);
        camera.position.set(0, 0.8, SPHERE_R / (Math.sin(halfFov) * 0.92));   // 0.92: the sphere stays inside the frame with room to spare
        camera.lookAt(0, 0, 0);
        camera.updateProjectionMatrix();
      };
      resize();
      const ro = new ResizeObserver(resize); ro.observe(el);
      const io = new IntersectionObserver(([en]) => { visible = en.isIntersecting; });
      io.observe(el);
      window.addEventListener("pointermove", onMove, { passive: true });

      const t0 = performance.now();
      const frame = (now: number) => {
        raf = requestAnimationFrame(frame);
        if (!visible || document.hidden) return;
        try {
        const dt = Math.min(0.05, lastNow ? (now - lastNow) / 1000 : 0); lastNow = now;
        autoPlay(dt);
        mixer?.update(dt);
        const t = (now - t0) / 1000;
        // Frame-rate independent smoothing toward the cursor, so 60 Hz and 120 Hz screens move the same way.
        const follow = 1 - Math.exp(-dt * 5);
        pointer.sx += (pointer.x - pointer.sx) * follow;
        pointer.sy += (pointer.y - pointer.sy) * follow;
        pivot.rotation.y = Math.PI + pointer.sx * 0.25;   // the model's front faces the viewer; turns gently toward the cursor
        pivot.rotation.x = -0.04 + pointer.sy * 0.1;                  // stays upright
        renderer.render(scene, camera);
        } catch (err) { console.error("gasket frame", err); }
      };
      if (reduce) renderer.render(scene, camera);
      else raf = requestAnimationFrame(frame);

      cleanup = () => {
        cancelAnimationFrame(raf);
        ro.disconnect(); io.disconnect();
        window.removeEventListener("pointermove", onMove);
        el.removeEventListener("pointerdown", onTap);
        pmrem.dispose(); renderer.dispose();
        canvas.remove();
      };
    })().catch(() => { /* if WebGL is unavailable, the panel simply stays empty */ });

    return () => { dead = true; cleanup(); };
  }, []);

  return <div ref={host} className="gasket-stage" role="img" aria-label="A gasket part, slowly turning" />;
}
