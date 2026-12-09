# UHARTE — Beach basalt rock cluster

Status: **Blender build and GLB re-import QA passed; browser asset smoke test added; runtime integration remains gated**.

- Asset ID: `uharte.env.beach.basalt-cluster`
- Type: modular low-poly environment set (6 boulders + 10 pebbles).
- Source: original deterministic Blender Python geometry; no external model, image or texture.
- Materials: four original procedural basalt PBR variants; no external texture dependencies.
- Editable source output: `assets/source/environment/beach/rock-cluster.blend`.
- Runtime interchange output: `assets/exports/environment/beach/rock-cluster.glb` (82,748 bytes).
- Collision proxies: simplified hidden objects retained in the .blend; not exported in the render GLB.
- Scale: metres; individual mesh origins are centred on each object's geometry.
- Licence: original project-created procedural geometry, no third-party asset licence required.
- Blender: build and re-import validation passed in GitHub Actions run 48413935032.
- Browser: the mobile smoke test now loads this GLB through Three.js GLTFLoader and checks mesh count, triangle budget, materials and bounds. Awaiting this updated test run.
- Runtime status: **not connected to the game loader**. Existing Three.js environment geometry remains the gameplay fallback until device performance and collision behaviour are reviewed.

Rebuild and validate using `blender/build_beach_rock_cluster.py` and `blender/validate_beach_rock_cluster.py`. The GitHub Actions workflow runs both scripts on the PR branch.
