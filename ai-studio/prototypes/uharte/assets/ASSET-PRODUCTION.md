# UHARTE — asset production contract

## Current baseline
- Runtime character candidate: `sorgin.glb` (368,408 bytes on the inspected main branch); loader fallback remains procedural.
- Environment, foliage, rocks, lighthouse and effects are currently procedural Three.js assets.
- Existing Blender authoring script: `../blender/uharte_sorgin.py`.
- Existing Blender build workflow: `.github/workflows/uharte-blender-build.yml`.
- Do not duplicate the workflow or replace the runtime model until the existing build and re-import checks pass.

## Per-asset record
Record: stable asset ID; category; status (planned/source-created/exported/validated/in-game); author; creation method; prompt/reference; source URL; licence/permission; Blender version; dimensions in metres; forward axis and pivot; mesh/triangle counts; material/texture inventory; LODs; collision proxy; animation clips; export file and SHA-256; QA run URL/date; known limitations.

## Production gates
1. **Concept** — approve silhouette, scale and visual fit; record prompt and references.
2. **Source** — retain editable .blend or procedural source and licence/provenance.
3. **Build** — headless Blender export to GLB; log Blender version and output hash.
4. **Structural QA** — re-import GLB; check non-empty meshes, transforms, materials, rig/actions, bounds and file-size budget.
5. **Runtime QA** — load in UHARTE browser prototype; check scale, orientation, fallback, collisions and animation playback.
6. **Performance QA** — inspect draw calls, triangles, texture memory and frame pacing on mobile and desktop.
7. **Approval** — only then change the game manifest/loader to use the replacement.

## Cost and licensing
Tripo and fal.ai generation is opt-in and requires explicit per-execution spend approval. Without approval, use original Blender procedural work, free tools and authored prompts; do not submit billable jobs. Never assume an upstream gallery includes downloadable binary assets. Record licences for every external model, image, texture and sound.

## Creative continuity
UHARTE is an original island adventure starring Sorgin. Harri is independent. No time travel, era switching or reuse of Leizeen Deia's story.