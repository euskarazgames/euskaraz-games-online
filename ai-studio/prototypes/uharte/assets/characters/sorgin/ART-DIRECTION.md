# UHARTE — Sorgin character production brief

Status: **concept specification ready; no new model generated**.

## Canonical visual direction
Sorgin is the sole protagonist of UHARTE: an original island-fantasy adventure. Design her as a capable young adult traveller and practical spell-user, not a generic princess, witch caricature or copied game character.

- Silhouette: readable at 20–30 metres; compact travel-ready proportions, layered short mantle, asymmetrical shoulder wrap and a clear waist silhouette.
- Palette: deep pine/teal cloth, weathered charcoal leather, muted sea-glass accents and restrained aged-brass details.
- Face and hair: expressive, grounded features; dark chestnut hair with a few wind-loosened strands; no exaggerated anime eyes.
- Signature prop: a small sea-glass focus worn at the belt or wrist. It emits a cool cyan light only during spell casting.
- Materials: mostly matte cloth and worn leather; subtle roughness variation; metal only on small fasteners.
- Avoid: high-gloss plastic, excessive ornaments, huge shoulder armour, exposed undergarment emphasis, modern weapons, logos, recognisable copyrighted character designs.

## Text-to-3D prompt (draft; do not submit to paid services without per-run approval)
Create one original stylised-realistic full-body 3D game character named Sorgin for a third-person fantasy island adventure. Neutral A-pose, feet shoulder-width, hands slightly separated from the hips, fingers relaxed and clearly modelled. Young adult island traveller and practical spell-user, compact athletic proportions, layered deep pine-green travel clothing, asymmetrical weathered charcoal short mantle, restrained aged-brass fasteners, small sea-glass cyan magical focus at the belt, dark chestnut wind-tousled hair, expressive grounded face, sturdy boots and readable silhouette. High-quality hand-authored game-art feel, clean quad-dominant topology where possible, deformation-friendly shoulders/elbows/hips/knees, separate eyes and mouth geometry, no pedestal, no scenery, no text, no watermark. Full body entirely inside frame, front three-quarter view, neutral studio lighting.

## Multiview reference checklist
1. Front orthographic: face, mantle asymmetry, belt focus, boot silhouette.
2. Side orthographic: mantle thickness, nose profile, pack/prop clearance.
3. Back orthographic: hair shape, mantle attachment and cloth layering.
4. Rear three-quarter: verify that the focus and fasteners do not float.
All views must depict the exact same design, scale, outfit and hairstyle.

## Blender acceptance gate
- Apply transforms; metric units; character height target 1.68 m (±0.04 m); sole contact at Z=0; forward axis documented as -Y for Blender source and converted consistently by the exporter.
- Separate named objects/material slots; no hidden internal geometry or floating accessories.
- Humanoid armature with deform bones for spine, neck/head, clavicles, upper/lower arms, hands, pelvis, upper/lower legs and feet; consistent left/right naming.
- Skin weights: no detached vertices, no severe shoulder/hip collapse, elbows/knees bend without visible gaps.
- Required actions: Idle, Walk, Run, Jump, Cast, Dodge, Hurt, Interact. Each action starts at frame 1 in its own NLA strip or is clearly documented.
- Mobile budget target: ≤35k triangles for body + outfit, ≤2 material slots where practical, ≤2K texture sets, no unnecessary transparent layers. Provide a lower LOD target ≤15k triangles.
- GLB must re-import into a clean Blender scene; verify bounds, transforms, materials, armature and named actions.
- Browser gate: load in UHARTE with procedural fallback retained; test scale, foot grounding, locomotion clips, spell/dodge transitions and iPhone frame pacing before switching the runtime loader.

## Provenance and spend
This is an original project brief. No external images or models are bundled or claimed as licensed. Tripo/fal.ai text-to-3D, image-to-3D, multiview and remesh are intentionally **not submitted**; require explicit approval for each billable execution. Free Blender procedural/blockout work may proceed independently.

## Deliverables still outstanding
- Approved concept sheet / multi-view reference.
- Editable .blend source and rig.
- GLB export with animation clips and LODs.
- Blender re-import report and browser/mobile runtime QA.
