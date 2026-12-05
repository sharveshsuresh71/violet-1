# Fixes (untested: no build, test or browser run was possible)

- apps/web/app/husky/glb.ts: skip breath vertex patch on rigged GLBs; warn when no idle clip; husky fit 0.76 of canvas height.
- apps/web/app/Landing.tsx: skip rigMaterials() when the GLB has clips, so idle drives the husky.
- apps/web/app/model/GasketStage.tsx: camera fits figure (vertical and horizontal FOV); canvas pinned; transparent clear; idle loop plus play every 7-12 s and on tap.
- apps/web/app/globals.css: Blendy studio pages get layered gradient backgrounds (light) and a deep-violet gradient (dark), with a slow drift animation unless reduced motion is set.

Still open: landing gasket crop, Memory dark-mode select/pill, Calls/Calendar/Automations checks, register 409 message, Tasks page content effects beyond background.
