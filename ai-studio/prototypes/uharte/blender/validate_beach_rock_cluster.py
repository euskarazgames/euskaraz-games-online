"""Re-import and validate the UHARTE beach basalt cluster GLB in Blender 4.x."""
import bpy
import os
import sys
from mathutils import Vector

args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
try:
    path = os.path.abspath(args[args.index("--input") + 1])
except (ValueError, IndexError):
    path = os.path.abspath("ai-studio/prototypes/uharte/assets/exports/environment/beach/rock-cluster.glb")
assert os.path.isfile(path), "Missing beach rock GLB: " + path
size = os.path.getsize(path)
assert 5_000 <= size <= 2_000_000, "GLB size outside mobile asset budget: %d" % size
with open(path, "rb") as stream:
    header = stream.read(12)
assert header[:4] == b"glTF" and int.from_bytes(header[4:8], "little") == 2, "Invalid GLB header"
assert int.from_bytes(header[8:12], "little") == size, "GLB length mismatch"

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=path)
meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
assert len(meshes) >= 12, "Expected boulders and pebbles; found %d meshes" % len(meshes)
triangles = sum(sum(max(0, len(p.vertices) - 2) for p in o.data.polygons) for o in meshes)
assert 500 <= triangles <= 5000, "Unexpected mobile triangle count: %d" % triangles
materials = {s.material.name for o in meshes for s in o.material_slots if s.material}
assert len(materials) >= 3, "Expected at least three basalt PBR variants"
points = []
for obj in meshes:
    assert len(obj.data.vertices) > 0 and len(obj.data.polygons) > 0, "Empty mesh: " + obj.name
    points.extend(obj.matrix_world @ Vector(v) for v in obj.bound_box)
mins = [min(v[i] for v in points) for i in range(3)]
maxs = [max(v[i] for v in points) for i in range(3)]
dims = [maxs[i] - mins[i] for i in range(3)]
assert 5.5 <= dims[0] <= 9.0, "Unexpected cluster width: %.2fm" % dims[0]
assert 2.5 <= dims[2] <= 5.0, "Unexpected cluster depth: %.2fm" % dims[2]
assert 1.2 <= dims[1] <= 3.0, "Unexpected cluster height: %.2fm" % dims[1]
print("UHARTE_BEACH_ROCK_QA_PASS")
print("file_bytes=%d meshes=%d triangles=%d materials=%d" % (size, len(meshes), triangles, len(materials)))
print("dimensions_m=%.3f,%.3f,%.3f" % tuple(dims))
