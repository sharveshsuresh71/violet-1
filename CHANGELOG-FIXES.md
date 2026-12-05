# Partial fixes (untested)

- apps/web/app/husky/glb.ts: skip the breath vertex patch on rigged GLBs (it runs before skinning); warn when clips have no idle clip; comment fix.
- apps/web/app/model/GasketStage.tsx: camera distance now fits the figure's bounding sphere for both vertical and horizontal field of view (phone widths).

NOT fixed yet: colorless Blendy Tasks page, dark box around figures, home card crop, landing gasket crop, Memory dark-mode select/pill, Calls/Calendar/Automations checks, 409 message on register.
Not verified: no build, tests, or browser run were possible in the authoring environment.
