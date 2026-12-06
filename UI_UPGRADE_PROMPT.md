# Violet — pinned 3D husky scroll page: exact recreation prompt

Build the signed-out landing page for a product called Violet (an AI personal assistant and business receptionist). It is a four-section scroll story on a saturated violet stage. One real 3D object, a husky dog model, is rendered with three.js in a fixed full-screen transparent canvas. It turns continuously like a turntable and glides between four poses as the page scrolls, so the same husky is the hero of every section. Everything below must be matched exactly.

## 1. Assets
| Asset | File | Use |
|---|---|---|
| 3D husky model | `public/models/husky-dog.glb` (12.5 MB, meshopt-compressed glTF binary with KHR_mesh_quantization, one static mesh, one PBR material with three textures, about 527k vertices, no skeleton or animation) | The pinned, spinning hero |
| Icons | `app/icons.tsx` (`phone`, `calendar`, `brain`, `check`, `plus`) | Floating tiles and the sign-up disc |

## 2. Fonts (already installed, no new dependencies)
| Role | Family | Weight |
|---|---|---|
| Display: headlines, pills, buttons, stat, ribbon text, wordmark | Bricolage Grotesque Variable (`--font-display`) | 800, letter-spacing −0.01em (class `.d`) |
| Body, UI labels | Geist Variable (`--font-ui`) | 400–700 |

## 3. Colour tokens
| Token | Hex | Used for |
|---|---|---|
| --stage | #5A2FE0 | Main violet stage |
| glow | rgba(150,112,255,.95) → rgba(130,92,250,.55) → transparent | Soft centre glow |
| --deep | #1B0F45 | Page background, loading screen edge |
| --side | #3A1B9E | Left and right edge vignette, 0–24% and 76–100% of width |
| --cream | #F4F0FF | Ribbon and wave bands |
| --lp-ink | #140B36 | Dark pills, buttons, handle |
| --mark | #5A2FE0 | Ribbon marquee text |
| text | #FFFFFF | All headlines and copy (paragraphs at 94% opacity) |

## 4. Scaling system
- Desktop unit: `--u = min(100vw/1440, 100vh/900)`.
- Small-screen unit (below 820 px wide or aspect ratio below 4/5): `--u = min(100vw/390, 100vh/844)`.
- Every size is written in u. Each section is 100vh tall, min-height 620 px (560 px on small screens). Overflow is hidden for the hero and section 4, visible for sections 2 and 3.
- Sections set no z-index. Stacking: section backgrounds (auto), ring (5), ribbon and wave (4), the canvas (fixed, 6), text and UI (7), nav (8), drag handle (9).

## 5. Section backgrounds (vertically seamless)
Three layers per section: a radial glow, a horizontal side vignette (#3A1B9E at 0%, transparent 24–76%, #3A1B9E at 100%), and a flat #5A2FE0 base.
| Section | Glow size and centre |
|---|---|
| Hero | 48% 60% at 50% 46% |
| Section 2 | 44% 62% at 70% 58% |
| Section 3 | 44% 60% at 28% 48% |
| Section 4 | 44% 62% at 70% 55% |

## 6. DOM and desktop layout (1440×900)
**Canvas:** `#gl`, fixed, z 6, pointer-events none, transparent, square, side S = min(1000, 0.95 × viewport height). It is moved only with CSS `transform` (translate, rotate, scale), never resized per frame.

**Hero** (starts blurred and transparent, see section 8)
- Nav (top 40u, 50u tall, side padding 56u): logo "Violet" in display 46u with a white swash underneath; centre pills "Assistant" (white, ink text) and "Trust" (ink, white text), 50u tall, 19u display; right: "LOG IN" pill (Geist 700, 16u, letter-spacing .04em) and a 50u ink disc with a plus icon that opens sign-up.
- Vertical headline (display 76u, line-height .9): "Not just / an assistant." rotated −90° then translateY(100%), left 40u, bottom 28vh, origin left bottom.
- Four floating glass tiles (rounded 28%, white 34%→10% gradient, 1.5 px white 45% border, blur 10 px, shadow 0 16u 18u rgba(20,8,70,.35)): Calls (22.5%, 15.5%, 140u, −8°), Calendar (69.2%, 23%, 144u, 14°), Memory (73.6%, 43.5%, 126u, −6°, scaleY .92), Tasks (22%, 61.5%, 140u, −24°). Each shows an icon and a display label.
- Orbit ring: SVG ellipse (viewBox 900×130, rx 447, ry 62, stroke rgba(255,255,255,.55), 1.6 px non-scaling), 900u × 130u, centred at 50% / 70.5%.
- Drag handle: 34u ink circle at 50% / 76%, z 9, grab cursor, two white triangles. Dragging spins the husky.
- Thumbnails at left 48u, top 78%, gap 12u: two 80u squares, radius 16u, 3u border (white when active), labelled "Front" and "Side" in display 15u. They hold a view.
- Caption at left 48u, top 88%, 390u wide, Geist 16u: changes with the chips ("Personal", "Business", "Both").
- Stat "24/7" in display 92u centred at 49.5% / 85.5%, with a small "ALWAYS ON" label.
- Arrows at right 100u, top 75.5%: two 66u circles (outlined left, filled-white right) that turn the husky a quarter turn left or right.
- Chips at right 52u, top 84%: "Personal", "Business" (active, ink), "Both"; 44u tall, 18u padding, .35s colour transitions.
- CTA "Meet Violet": ink pill 64u tall, display 26u, right 80u, top 93%. It opens sign-up.

**Section 2:** cream ribbon (SVG 1440×260, path `M-260 70 C 120 30, 380 210, 760 190 S 1300 40, 1700 70`, stroke 150, top −30u, 260u tall) with the phrase "your calm second pair of hands — " repeated five times in display 800 82 px, #5A2FE0, flowing along it at 70 units/s. Copy block at left 56u, top 54%, 520u wide: h2 "Your day, / handled / quietly." (display 78u, line-height .95), paragraph (Geist 19u, max 430u), button "See the assistant" (ink pill 58u, display 22u).

**Section 3:** copy block at left 56.5%, top 47%, 600u wide: h2 "Every call, / answered kindly.", paragraph about teaching Violet a business, button "Try business mode". Cream wave (SVG 1440×300, path `M-80 150 C 140 60, 330 40, 560 110 S 980 250, 1180 170 S 1420 40, 1540 80`, stroke 130, round caps) at bottom −150u, 300u tall, so it straddles the section 3 / 4 boundary.

**Section 4:** copy block at left 56u, top 55%, 520u wide: h2 "Built on / trust. Not / guesswork.", paragraph about the Trust Center, approvals and revocable sessions, button "Meet Violet" (scrolls to the hero). A small centred line at the bottom: "created by Sharvesh from Sharkwebs".

All in-page links scroll smoothly (instant under reduced motion).

## 7. The 3D husky
- three.js 0.160 (`three` and `@types/three` in package.json), loaded on demand with dynamic imports so the signed-in app never pays for it. GLTFLoader with MeshoptDecoder; RoomEnvironment through PMREMGenerator.fromScene(…, 0.04); key DirectionalLight #fff at 1.2 from (2, 3, 4); rim DirectionalLight #B79CFF at 0.9 from (−3, 1.5, −2). WebGLRenderer with antialias, alpha, high-performance; SRGB output, ACES Filmic tone mapping, exposure 1.15; pixel ratio min(devicePixelRatio, 2), lowered by .25 (floor 1) whenever a second of rendering averages below 40 fps. PerspectiveCamera fov 28 at (0, 0, 10). Material envMapIntensity 1.1, texture anisotropy up to 8.
- Hierarchy: a "place" group (screen position, scale, roll = rotation z, pitch = rotation x) holds a "spin" group (turntable, rotation y) holds the model. The model is centred on its bounding-box centre; its height is modelH. `FRONT_YAW` (default 0) is the spin angle at which the face points at the camera; the husky arrives at that angle.
- Poses (x, y = centre as a fraction of the viewport, h = height as a fraction of viewport height, roll in degrees, pitch in degrees):
| Anchor | Desktop x | y | h | roll | pitch (degrees) | Small x | y | h |
|---|---|---|---|---|---|---|---|---|
| Hero | .50 | .47 | .50 | 7 | 10 | .60 | .33 | .27 |
| Section 2 | .73 | .60 | .74 | 12 | 6 | .55 | .74 | .34 |
| Section 3 | .27 | .50 | .56 | −5 | 0 | .45 | .72 | .31 |
| Section 4 | .70 | .55 | .66 | 20 | −4 | .55 | .75 | .34 |
- Scroll mapping every frame: find segment i between the section tops; u = clamp((y − top[i]) / (top[i+1] − top[i])); k = easeInOutCubic(clamp((u − .04) / .68)); interpolate every value; past section 4's top subtract (y − top[3]) / innerHeight from y; damp the shown pose with factor 1 − exp(−dt × 7.5). World conversion: visible height vh = 2 × tan(fov/2) × 10, vw = vh × aspect; place.position = ((x − .5) × vw, −(y − .5) × vh, 0); place.scale = h × vh / modelH; place.rotation = (pitch, 0, roll) in radians. Everything is scrubbed, so scrolling up reverses it.
- Turntable: one turn every 6 s (speed eases toward the target with factor 1 − exp(−dt × 2.2)); the arrows add a ±90° nudge (factor 1 − exp(−dt × 6)); dragging the handle adds dx × 0.012 radians and sets the speed to dx × 0.012 × 60 so it coasts and settles back; dt is capped at 0.05 s. The "Front" and "Side" thumbnails hold the husky at FRONT_YAW or FRONT_YAW + 90° (clicking an active thumbnail resumes the spin).
- If WebGL or the model fails to load, hide the canvas and show the page without it.

## 8. Opening animation (once the husky is ready, failsafe after 6 s)
| Time (s) | Element | Motion |
|---|---|---|
| 0 → 0.48 | Hero section | opacity 0 → 1 and blur 24 px → 0 |
| 0.30 → 1.05 | Husky | rises (already spinning) from 0.95 viewport heights below its hero pose, easeOutCubic |
| 0.35 → 0.80 | Nav, headline, ring, handle, thumbnails, caption, arrows, chips, CTA | opacity 0 → 1, .45 s |
| 0.70 → 1.25 | Four tiles | opacity 0 → 1 and scale .6 → 1 with a soft overshoot |
| 1.15 → 1.65 | "24/7" stat | slides up 40u and fades in |
Until the app knows whether the user is signed in, show the loading screen: a thinking orb, "Violet" in display 44px, and "created by Sharvesh from Sharkwebs" underneath, on the violet gradient.

## 9. Other motion and interactions
- Section text reveals: h2, paragraph and button start at opacity 0, translateY 26u, blur 8 px; when 45% of the copy block is visible (once) they transition to normal over 1 s, delays 0, .12 and .24 s.
- Buttons, pills and the CTA scale 1.04 on hover over .5 s.
- Every call-to-action ("LOG IN", the plus disc, "Meet Violet", "See the assistant", "Try business mode") opens the existing sign-in or create-account screen, which has a "Back to home" button.

## 10. Small-screen layout (below 820 px wide, or portrait aspect below 4/5; u of the 390×844 frame)
- Nav: top 18u, 36u tall, padding 16u, logo 24u, pills 30u tall with 11.5u text.
- Headline: left 14u, bottom 38vh, 50u. Tiles: Calls (38%, 12.5%, 70u), Calendar (79%, 15%, 66u), Memory (80%, 41%, 58u), Tasks (31%, 44%, 66u).
- Ring at 62% / 50.5%, 250u × 56u; handle at 62% / 54%, 28u; stat at 60% / 60.5%, 50u.
- Thumbnails left 16u, top 74%, 50u squares; caption left 16u, top 82.5%, 175u wide, 12u text.
- Arrows right 16u, top 74%, 44u; chips right 16u, top 82%, 30u tall; CTA right 16u, top 91.5%, 46u tall, 18u text.
- Ribbon top −8u, 80u tall; wave bottom −50u, 100u tall.
- Section copy: full width between 22u insets, top 110u / 120u / 140u, h2 44u, paragraph 14.5u, button 46u tall with 17u text. The husky sits in the lower half using the small poses.

## 11. Reduced motion
No intro (everything visible at once), no transitions, no spin, no marquee movement, no rise. The husky still moves to each section's pose as you scroll.

## 12. Dashboard polish (signed-in app)
Keep every feature and API call (the dashboard keeps its existing procedural husky). Restyle only: pill buttons, 24px cards, a violet glow on the home hero card, a gradient "hot" stat, a solid violet active nav item, display weight 800 on headings and the brand.

## 13. Acceptance checklist
- The husky renders crisp at desktop, 768×1024 and 390×844, lit by the violet rim light.
- Load order: stage blur-in, husky rising, UI, tile pop, stat last.
- Scrolling glides the husky hero → large right → left → tilted right and fully reverses on scroll up. It never covers section text.
- The ribbon text flows continuously; the wave straddles sections 3 and 4.
- Dragging the handle spins the husky; the arrows give quarter turns; the thumbnails hold front and side views.
- No seams between sections; nothing overlaps or leaves the viewport on the three sizes.
- Sign-in, sign-up, workspaces, assistant, tasks, memory, voice and the Trust Center all still work.
