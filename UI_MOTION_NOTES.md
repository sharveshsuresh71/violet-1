# Husky motion upgrade (0.3.1)

## Fixed
- The head no longer shakes. The old rig ran a constant sine nod on the head, plus a bark pump that repeated three times. Now the head only drifts slowly, dips once on a bark, and lowers during a play bow.
- Play moments look like a real dog: eased play bow (chest drops, rear lifts, legs stay planted), a small hop, a bright tail wave that travels from root to tip, then a settle.
- Plays happen when you tap the husky, often in happy mood, now and then otherwise, and on the landing page about every 11 seconds.
- The tail wave is a travelling wave instead of a side-to-side tick.

## Unchanged
- Layout, colours, sizes, props and exports (`HuskyPet`, `HuskyAvatar`, `useHuskyMode`, `ModeSwitch`, `updateRigIdle`, `mountHusky`, `huskySnapshot`).
- Double tap still spins. Mood colours and the pup and medium modes are unchanged.

## Limits
- The GLB has no skeleton, so all motion is a shader approximation applied to the static mesh. It is smooth and natural for an idle companion, but it cannot match a properly rigged, animated model. For frame-perfect animation, export the husky from Blender with an armature and its walk and play clips, then load it with three.js `AnimationMixer`.
- `prefers-reduced-motion` still freezes the husky in its rest pose.

## Check
    cd apps/web && npm ci && npm run typecheck && npm run build && npm run dev

Then open the landing page and the chat, tap the husky, and watch for the play bow.
