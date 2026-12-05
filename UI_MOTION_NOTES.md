# Husky 3D and motion (0.4.0)

## Current model
public/models/husky-dog.glb is a photogrammetry scan (grab3d, CC0): one static mesh, no skeleton, no animation clips. The husky uses gentle rigid motion with a soft ground shadow. It will never look like a real animal walking or playing.

## To get a real animated husky
Use a rigged GLB (a skeleton with animation clips). Options:
- Export a husky with an armature from Blender, adding Idle, Play (bow), Walk and Bark actions.
- Download a CC0 animated dog or animal pack that includes a husky-like dog, then rename it to husky-dog.glb.

Name the clips so the code can find them:
- contains "idle" → standing idle (required; otherwise the first clip is used)
- contains "play", "bow", "jump", "dance" or "attack" → play moment
- contains "walk" → (reserved, not yet used)

Then replace public/models/husky-dog.glb and run npm run build. The code switches to clip playback automatically and uses the rigid fallback only when no clips exist.

## Notes
- The scan is about 12.5 MB and 800k triangles. On phones, a lighter rigged model (about 20–50k triangles) loads faster and runs smoother.
- Reduced-motion users see the husky frozen in its rest pose.
