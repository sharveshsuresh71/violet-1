# Husky motion (0.3.2)

## What changed
- Removed per-vertex warping of the mesh (head nod, tail wag, leg jitter, bow). That warping caused the shearing and shaking.
- Body movement is now rigid and smooth, applied to the whole model: a soft bob, a slight sway, a gentle forward dip for play moments, and a small nudge on bark.
- The only vertex motion left is a tiny chest breath.
- Play moments (tap, happy mood, now and then) use eased rigid motion with a small hop.
- Calmer mood speeds and a gentler spin in happy mood.

## Limits
- The GLB has no skeleton, so a true head turn or tail wag needs a rigged model. Export a rigged husky from Blender (armature, walk, play, bark clips) and load it with three.js AnimationMixer for the best result.
- Reduced-motion users see the husky in its rest pose.

## Check
    cd apps/web && npm ci && npm run typecheck && npm run build
