# UHARTE assets

This directory is the runtime asset root used by `ai-studio/prototypes/uharte/index.html`.

## Sorgin character

The game optionally loads `assets/sorgin.glb` through the Three.js r128 GLTFLoader. If the file is absent or fails to load, the existing procedural Sorgin remains playable.

The GLB loader:
- normalizes the model to approximately 2.75 world units high;
- applies a 180-degree Y rotation because the game character faces +Z while the Blender export convention is -Z;
- reads embedded animation clips and blends Idle, Walk, Cast and Dodge;
- does not block the game from starting if the GLB is unavailable.

## Generate the first GLB with Blender 4.x

From the repository root:

```bash
blender --background --python ai-studio/prototypes/uharte/blender/uharte_sorgin.py -- --output ai-studio/prototypes/uharte/assets/sorgin.glb
```

Open the result in Blender and check the armature, materials, feet-at-ground placement and all four animation clips before committing the binary. The current procedural rig is a first-pass asset generator, not yet a production-quality deformation rig.

## Other assets

The island, trees, rocks, lighthouse and magic effects currently use procedural Three.js geometry. The manifest records their status and planned asset replacements. Keep textures optimized (WebP, 1K props, 2K terrain) and reuse meshes/materials for mobile performance.

Do not copy the missing binary asset packs from upstream gallery examples; their READMEs say those files are not included. Create original UHARTE assets and retain source/provenance notes.
