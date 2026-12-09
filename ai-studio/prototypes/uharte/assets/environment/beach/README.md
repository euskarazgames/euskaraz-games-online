# UHARTE — Beach basalt rock cluster

Status: **source/build pipeline added; awaiting successful Blender CI export and browser scene review**.

- Asset ID: `uharte.env.beach.basalt-cluster`
- Type: modular low-poly environment set (6 boulders + 10 pebbles).
- Source: original deterministic Blender Python geometry; no external model, image or texture.
- Materials: four original procedural basalt PBR variants; no external texture dependencies.
- Editable source output: `assets/source/environment/beach/rock-cluster.blend`.
- Runtime interchange output: `assets/exports/environment/beach/rock-cluster.glb`.
- Collision proxies: simplified hidden objects retained in the .blend; not exported in the render GLB.
- Scale: metres; footprint pivot centred at ground level.
- Licence: original project-created procedural geometry, no third-party asset licence required.
- Runtime status: **not connected to the game loader**. Keep the existing Three.js beach rocks as fallback until browser scale, collision and mobile performance are reviewed.

Rebuild and validate using `blender/build_beach_rock_cluster.py` and `blender/validate_beach_rock_cluster.py`. The GitHub Actions workflow runs both scripts on the PR branch.
