"""Structural QA for exported UHARTE GLB assets; run inside Blender 4.x.

Usage:
  blender --background --python validate_uharte_glb.py -- --input assets/sorgin.glb
"""
import bpy
import os
import sys
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
def arg_value(flag, default):
    try:
        return argv[argv.index(flag) + 1]
    except (ValueError, IndexError):
        return default

path = os.path.abspath(arg_value("--input", "ai-studio/prototypes/uharte/assets/sorgin.glb"))
assert os.path.isfile(path), "GLB does not exist: " + path
size = os.path.getsize(path)
assert size >= 10_000, "GLB unexpectedly small: %d bytes" % size
with open(path, "rb") as stream:
    header = stream.read(12)
assert len(header) == 12 and header[:4] == b"glTF", "Invalid GLB magic/header"
assert int.from_bytes(header[4:8], "little") == 2, "Expected glTF 2.0"
assert int.from_bytes(header[8:12], "little") == size, "GLB declared length mismatch"

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=path)
meshes = [obj for obj in bpy.context.scene.objects if obj.type == "MESH"]
rigs = [obj for obj in bpy.context.scene.objects if obj.type == "ARMATURE"]
assert meshes, "GLB contains no mesh objects"
assert len(rigs) == 1, "Expected exactly one armature; found %d" % len(rigs)

triangles = 0
vertices = 0
material_slots = set()
world_points = []
for obj in meshes:
    assert len(obj.data.vertices) > 0, "Empty mesh: " + obj.name
    assert len(obj.data.polygons) > 0, "Mesh has no polygons: " + obj.name
    triangles += sum(max(0, len(poly.vertices) - 2) for poly in obj.data.polygons)
    vertices += len(obj.data.vertices)
    material_slots.update(slot.material.name for slot in obj.material_slots if slot.material)
    for vertex in obj.bound_box:
        world_points.append(obj.matrix_world @ Vector(vertex))
    if obj.parent == rigs[0] or any(mod.type == "ARMATURE" for mod in obj.modifiers):
        assert len(obj.vertex_groups) > 0, "Skinned mesh lacks vertex groups: " + obj.name

assert triangles > 0, "No triangles found"
assert triangles <= 25_000, "Mobile triangle budget exceeded: %d" % triangles
assert vertices <= 40_000, "Mobile vertex budget exceeded: %d" % vertices
assert material_slots, "No materials found"
assert world_points, "Could not compute model bounds"
mins = [min(p[i] for p in world_points) for i in range(3)]
maxs = [max(p[i] for p in world_points) for i in range(3)]
dimensions = [maxs[i] - mins[i] for i in range(3)]
assert all(d > 0.01 for d in dimensions), "Degenerate model bounds: %r" % dimensions
assert 1.0 <= dimensions[2] <= 4.0, "Expected humanoid height in metres; got %.3fm" % dimensions[2]

bone_names = {bone.name for bone in rigs[0].data.bones}
for required in ("root", "spine", "head", "upper_arm.L", "upper_arm.R", "thigh.L", "thigh.R"):
    assert required in bone_names, "Missing expected rig bone: " + required

action_names = [action.name.lower() for action in bpy.data.actions]
for token in ("idle", "walk", "cast", "dodge"):
    assert any(token in name for name in action_names), "Missing animation %s; found %r" % (token, action_names)

print("UHARTE_GLTF_QA_PASS")
print("file_bytes=%d meshes=%d vertices=%d triangles=%d materials=%d" %
      (size, len(meshes), vertices, triangles, len(material_slots)))
print("dimensions_m=%.3f,%.3f,%.3f" % tuple(dimensions))
print("armatures=%d bones=%d actions=%s" % (len(rigs), len(bone_names), ",".join(action_names)))
