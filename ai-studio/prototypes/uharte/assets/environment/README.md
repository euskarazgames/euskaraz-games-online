# Environment assets

Organise by island biome: `beach/`, `forest/`, `caves/`, `station/`, `village/`, `tower/`. Store modular terrain pieces, cliffs, foliage clusters, rocks and architecture with documented dimensions, pivots, collision strategy and LODs.

Mobile budgets: reuse materials/atlases, prefer instancing for repeated foliage/rocks, use simplified collision meshes, and avoid unique high-resolution textures for small props. Existing procedural Three.js scenery remains the fallback.