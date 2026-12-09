"""Build an original low-poly basalt rock cluster for UHARTE.

Run:
  blender --background --python build_beach_rock_cluster.py -- \
    --blend-output assets/source/environment/beach/rock-cluster.blend \
    --glb-output assets/exports/environment/beach/rock-cluster.glb

No external assets, network calls or paid generation are used.
"""
import bpy
import math
import os
import random
import sys
from mathutils import Vector

args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
def arg(flag, default):
    try:
        return args[args.index(flag) + 1]
    except (ValueError, IndexError):
        return default

blend_path = os.path.abspath(arg("--blend-output", "ai-studio/prototypes/uharte/assets/source/environment/beach/rock-cluster.blend"))
glb_path = os.path.abspath(arg("--glb-output", "ai-studio/prototypes/uharte/assets/exports/environment/beach/rock-cluster.glb"))
os.makedirs(os.path.dirname(blend_path), exist_ok=True)
os.makedirs(os.path.dirname(glb_path), exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = "METRIC"
scene.unit_settings.scale_length = 1.0
root = bpy.data.collections.new("UHARTE_ENV_BEACH_ROCK_CLUSTER")
scene.collection.children.link(root)
colliders = bpy.data.collections.new("COLLISION_PROXIES_NOT_EXPORTED")
scene.collection.children.link(colliders)

def material(name, color, roughness):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color, 1.0)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    return mat

basalt = [
    material("Basalt_Deep_Charcoal", (0.105, 0.125, 0.125), 0.94),
    material("Basalt_Cool_Grey", (0.19, 0.215, 0.205), 0.91),
    material("Basalt_Wet_Sea_Grey", (0.145, 0.18, 0.18), 0.78),
    material("Basalt_Sand_Worn", (0.28, 0.265, 0.225), 0.96),
]

# The deterministic layout makes CI exports byte-stable enough for review
# (Blender may still encode metadata differently between patch releases).
rocks = [
    (-2.45, 0.00, -0.10, (1.18, 0.78, 0.94), 0),
    (-1.20, 0.00,  0.55, (0.92, 1.02, 0.86), 1),
    ( 0.05, 0.00, -0.25, (1.28, 0.91, 1.05), 2),
    ( 1.42, 0.00,  0.40, (1.02, 0.84, 0.92), 0),
    ( 2.55, 0.00, -0.30, (0.82, 0.70, 0.78), 3),
    (-0.10, 0.00,  1.55, (0.72, 0.62, 0.66), 1),
]
for index, (x, _, z, scale, mat_index) in enumerate(rocks):
    random.seed(4100 + index)
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=1.0, location=(x, scale[1] * 0.82, z))
    obj = bpy.context.object
    obj.name = "ENV_Beach_Basalt_Boulder_%02d" % (index + 1)
    for vertex in obj.data.vertices:
        v = vertex.co
        noise = random.uniform(0.91, 1.09)
        v.x *= noise
        v.y *= random.uniform(0.94, 1.06)
        v.z *= random.uniform(0.91, 1.09)
        # Slightly broaden the base and flatten the top for an eroded shoreline silhouette.
        if v.y < -0.35:
            v.y *= 0.78
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(basalt[mat_index])
    for poly in obj.data.polygons:
        poly.use_smooth = False
    for collection in list(obj.users_collection):
        collection.objects.unlink(obj)
    root.objects.link(obj)
    obj["asset_id"] = "uharte.env.beach.basalt-cluster"
    obj["role"] = "render_mesh"
    obj["source"] = "original_procedural_blender_python"
    # Separate simplified collision proxy is kept in the editable .blend only.
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=1.0, location=obj.location)
    proxy = bpy.context.object
    proxy.name = "COL_Beach_Boulder_%02d" % (index + 1)
    proxy.scale = (scale[0] * 0.88, scale[1] * 0.68, scale[2] * 0.88)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    proxy.display_type = "WIRE"
    proxy.hide_render = True
    proxy["collision_proxy_for"] = obj.name
    for collection in list(proxy.users_collection):
        collection.objects.unlink(proxy)
    colliders.objects.link(proxy)
    proxy.hide_set(True)

# Small shoreline stones provide a readable scale transition around the boulders.
for index in range(10):
    random.seed(8200 + index)
    x = -3.1 + (index % 5) * 1.52 + random.uniform(-0.18, 0.18)
    z = -1.35 if index < 5 else 2.15 + random.uniform(-0.16, 0.16)
    sx = random.uniform(0.22, 0.38)
    sy = random.uniform(0.13, 0.24)
    sz = random.uniform(0.20, 0.34)
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=1.0, location=(x, sy * 0.78, z))
    obj = bpy.context.object
    obj.name = "ENV_Beach_Pebble_%02d" % (index + 1)
    obj.scale = (sx, sy, sz)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(basalt[(index + 1) % len(basalt)])
    for poly in obj.data.polygons:
        poly.use_smooth = False
    for collection in list(obj.users_collection):
        collection.objects.unlink(obj)
    root.objects.link(obj)
    obj["asset_id"] = "uharte.env.beach.basalt-cluster"
    obj["role"] = "render_mesh"

# Set the asset pivot to the centre of its footprint at ground level.
render_objects = list(root.objects)
for obj in render_objects:
    obj.select_set(True)
bpy.context.view_layer.objects.active = render_objects[0]
bpy.ops.object.origin_set(type="ORIGIN_GEOMETRY", center="BOUNDS")
for obj in render_objects:
    obj.select_set(False)

# Save the editable source including hidden collision proxies.
bpy.ops.wm.save_as_mainfile(filepath=blend_path)

# Export only visible render meshes; collision proxies stay editable but are not rendered.
bpy.ops.object.select_all(action="DESELECT")
for obj in render_objects:
    obj.select_set(True)
bpy.context.view_layer.objects.active = render_objects[0]
bpy.ops.export_scene.gltf(
    filepath=glb_path,
    export_format="GLB",
    use_selection=True,
    export_apply=True,
    export_yup=True,
    export_materials="EXPORT",
)
assert os.path.isfile(glb_path) and os.path.getsize(glb_path) > 5000, "GLB export missing or too small"
assert os.path.isfile(blend_path) and os.path.getsize(blend_path) > 5000, "Blend source missing or too small"
print("UHARTE_BEACH_ROCK_BUILD_PASS")
print("render_meshes=%d collision_proxies=%d glb_bytes=%d blend_bytes=%d" % (
    len(render_objects), len(colliders.objects), os.path.getsize(glb_path), os.path.getsize(blend_path)))
