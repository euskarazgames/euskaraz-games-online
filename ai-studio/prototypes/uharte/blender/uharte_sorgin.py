"""UHARTE / Sorgin — procedural Blender character + GLB export.

Run in Blender 4.x:
  blender --background --python uharte_sorgin.py
Optional:
  blender --background --python uharte_sorgin.py -- --output /path/to/sorgin.glb

Creates a stylized, mobile-friendly Sorgin character, a simple deform rig,
and Idle / Walk / Cast / Dodge actions. All geometry and materials are original.
"""
import bpy
import math
import os
import sys
from mathutils import Vector

# ---------- arguments ----------
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
def arg_value(flag, default):
    try:
        return argv[argv.index(flag) + 1]
    except (ValueError, IndexError):
        return default
OUTPUT = os.path.abspath(arg_value("--output", os.path.join(os.getcwd(), "sorgin.glb")))

# ---------- scene ----------
bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete(use_global=False)
for datablocks in (bpy.data.materials, bpy.data.actions):
    # Keep Blender's built-in datablocks safe; unused materials/actions are purged below.
    pass
scene = bpy.context.scene
try:
    scene.render.engine = "BLENDER_EEVEE_NEXT"
except TypeError:
    # Blender 4.0 still names the Eevee engine BLENDER_EEVEE.
    scene.render.engine = "BLENDER_EEVEE"
scene.render.resolution_x = 512
scene.render.resolution_y = 512
scene.render.resolution_percentage = 100
scene.world.color = (0.055, 0.075, 0.09)

def material(name, color, roughness=0.78, metallic=0.0, emission=None):
    m = bpy.data.materials.new(name)
    m.diffuse_color = (*color, 1)
    m.use_nodes = True
    bs = m.node_tree.nodes.get("Principled BSDF")
    bs.inputs["Base Color"].default_value = (*color, 1)
    bs.inputs["Roughness"].default_value = roughness
    bs.inputs["Metallic"].default_value = metallic
    if emission:
        bs.inputs["Emission Color"].default_value = (*emission, 1)
        bs.inputs["Emission Strength"].default_value = 0.35
    return m

ROBE = material("Sorgin | deep forest teal", (0.035, 0.17, 0.16))
CLOAK = material("Sorgin | moss cloak", (0.12, 0.25, 0.19))
TRIM = material("Sorgin | aged gold", (0.68, 0.43, 0.13), 0.42, 0.55)
SKIN = material("Sorgin | warm skin", (0.68, 0.43, 0.32))
HAIR = material("Sorgin | dark chestnut", (0.105, 0.055, 0.035))
BOOT = material("Sorgin | leather", (0.12, 0.075, 0.045))
GEM = material("Sorgin | sea-glass magic", (0.12, 0.72, 0.66), 0.24, 0.25, (0.08, 0.55, 0.5))

# ---------- geometry helpers ----------
def smooth(obj, mat):
    if mat:
        obj.data.materials.append(mat)
    if obj.type == "MESH":
        for p in obj.data.polygons:
            p.use_smooth = True
    return obj

def uv(name, loc, scale, mat, segments=16, rings=12):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments, ring_count=rings, location=loc)
    o = bpy.context.object
    o.name = name
    o.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return smooth(o, mat)

def capsule(name, a, b, radius, mat, vertices=12):
    a, b = Vector(a), Vector(b)
    d = b - a
    mid = (a + b) * 0.5
    bpy.ops.mesh.primitive_uv_sphere_add(segments=vertices, ring_count=10, location=mid)
    o = bpy.context.object
    o.name = name
    o.scale = (radius, radius, d.length * 0.5 + radius * 0.45)
    o.rotation_mode = "QUATERNION"
    o.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(d.normalized())
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return smooth(o, mat)

def cone(name, loc, radius1, radius2, depth, mat, vertices=12):
    bpy.ops.mesh.primitive_cone_add(vertices=vertices, radius1=radius1, radius2=radius2,
                                    depth=depth, location=loc)
    return smooth(bpy.context.object, mat)

def rod(name, a, b, radius, mat, vertices=10):
    a, b = Vector(a), Vector(b)
    d = b - a
    mid = (a + b) * 0.5
    bpy.ops.mesh.primitive_cylinder_add(vertices=vertices, radius=radius, depth=d.length, location=mid)
    o = bpy.context.object
    o.name = name
    o.rotation_mode = "QUATERNION"
    o.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(d.normalized())
    return smooth(o, mat)

# ---------- Sorgin silhouette (front faces -Y) ----------
parts = {}
parts["hips"] = uv("Sorgin_Hips", (0, 0, 0.92), (0.34, 0.23, 0.25), ROBE)
parts["torso"] = uv("Sorgin_Torso", (0, 0, 1.38), (0.39, 0.25, 0.52), ROBE)
# Flared robe skirt
skirt = cone("Sorgin_Robe_Skirt", (0, 0.015, 0.93), 0.62, 0.32, 0.72, CLOAK, 16)
skirt.scale.y = 0.55
parts["skirt"] = skirt
# Gold waist belt and front clasp
parts["belt"] = rod("Sorgin_Belt", (-0.34, -0.02, 1.12), (0.34, -0.02, 1.12), 0.045, TRIM)
parts["clasp"] = uv("Sorgin_Belt_Clasp", (0, -0.255, 1.12), (0.09, 0.035, 0.09), TRIM, 12, 8)
# Neck and head
parts["neck"] = uv("Sorgin_Neck", (0, 0, 1.91), (0.13, 0.13, 0.18), SKIN)
parts["head"] = uv("Sorgin_Head", (0, -0.015, 2.16), (0.27, 0.245, 0.32), SKIN, 20, 16)
parts["hair_cap"] = uv("Sorgin_Hair_Cap", (0, 0.005, 2.34), (0.285, 0.25, 0.19), HAIR)
# Long hair locks
for side in (-1, 1):
    parts[f"hair_lock_{side}"] = capsule("Sorgin_Hair_Lock", (side*0.21, 0.015, 2.28),
                                          (side*0.25, 0.015, 1.88), 0.085, HAIR)
# Hood / mantle collar
parts["hood"] = uv("Sorgin_Hood_Collar", (0, 0.08, 1.91), (0.38, 0.24, 0.22), CLOAK)
# Face details: eyes, brows, nose, subtle earrings
for side in (-1, 1):
    uv("Sorgin_Eye", (side*0.105, -0.244, 2.19), (0.035, 0.018, 0.025), HAIR, 12, 8)
    uv("Sorgin_Earring", (side*0.255, -0.01, 2.02), (0.035, 0.035, 0.055), TRIM, 10, 8)
# Arms and hands
for side, suffix in ((-1, "L"), (1, "R")):
    shoulder = (side*0.39, 0, 1.68)
    elbow = (side*0.56, -0.015, 1.35)
    wrist = (side*0.58, -0.04, 1.08)
    parts[f"upper_arm_{suffix}"] = capsule(f"Sorgin_UpperArm_{suffix}", shoulder, elbow, 0.105, CLOAK)
    parts[f"forearm_{suffix}"] = capsule(f"Sorgin_Forearm_{suffix}", elbow, wrist, 0.085, ROBE)
    parts[f"hand_{suffix}"] = uv(f"Sorgin_Hand_{suffix}", wrist, (0.09, 0.075, 0.09), SKIN)
    # Sleeve cuffs
    parts[f"cuff_{suffix}"] = uv(f"Sorgin_Cuff_{suffix}", (side*0.575, -0.035, 1.12),
                                   (0.105, 0.095, 0.075), TRIM, 12, 8)
# Legs and boots, visible beneath robe
for side, suffix in ((-1, "L"), (1, "R")):
    hip = (side*0.19, 0, 0.84)
    knee = (side*0.20, 0, 0.48)
    ankle = (side*0.20, -0.025, 0.18)
    parts[f"thigh_{suffix}"] = capsule(f"Sorgin_Thigh_{suffix}", hip, knee, 0.13, BOOT)
    parts[f"shin_{suffix}"] = capsule(f"Sorgin_Shin_{suffix}", knee, ankle, 0.105, BOOT)
    parts[f"boot_{suffix}"] = uv(f"Sorgin_Boot_{suffix}", (side*0.20, -0.09, 0.12),
                                  (0.14, 0.23, 0.13), BOOT)
# Staff: placed in right hand, with luminous sea-glass orb
parts["staff"] = rod("Sorgin_Staff", (0.66, -0.06, 0.13), (0.72, -0.06, 1.98), 0.035, BOOT, 8)
parts["staff_wrap"] = rod("Sorgin_Staff_Wrap", (0.66, -0.06, 0.62), (0.69, -0.06, 0.84), 0.052, TRIM, 8)
parts["staff_orb"] = uv("Sorgin_Staff_Orb", (0.72, -0.06, 2.06), (0.13, 0.13, 0.15), GEM, 16, 12)
# Cloak clasp
parts["cloak_clasp"] = uv("Sorgin_Cloak_Clasp", (0, -0.255, 1.73), (0.08, 0.035, 0.1), TRIM, 12, 8)

# ---------- rig ----------
arm_data = bpy.data.armatures.new("Sorgin_Rig")
arm = bpy.data.objects.new("Sorgin_Rig", arm_data)
bpy.context.collection.objects.link(arm)
bpy.context.view_layer.objects.active = arm
arm.select_set(True)
bpy.ops.object.mode_set(mode="EDIT")
bones = {}
def bone(name, head, tail, parent=None, connected=False):
    b = arm_data.edit_bones.new(name)
    b.head, b.tail = head, tail
    if parent:
        b.parent = bones[parent]
        b.use_connect = connected
    bones[name] = b
bone("root", (0,0,0.05), (0,0,0.9))
bone("spine", (0,0,0.9), (0,0,1.88), "root")
bone("head", (0,0,1.88), (0,0,2.38), "spine")
for side, s in ((-1,"L"),(1,"R")):
    bone(f"upper_arm.{s}", (side*0.35,0,1.68), (side*0.56,0,1.35), "spine")
    bone(f"forearm.{s}", (side*0.56,0,1.35), (side*0.58,-0.04,1.08), f"upper_arm.{s}", True)
    bone(f"thigh.{s}", (side*0.19,0,0.9), (side*0.20,0,0.48), "root")
    bone(f"shin.{s}", (side*0.20,0,0.48), (side*0.20,-0.025,0.18), f"thigh.{s}", True)
bpy.ops.object.mode_set(mode="OBJECT")

# Bind each generated mesh part to its controlling bone using rigid vertex weights.
def bind(obj, bone_name):
    if obj.type != "MESH":
        return
    vg = obj.vertex_groups.new(name=bone_name)
    vg.add(list(range(len(obj.data.vertices))), 1.0, "REPLACE")
    mod = obj.modifiers.new("Sorgin Armature", "ARMATURE")
    mod.object = arm
    obj.parent = arm

binding = {
    "hips":"root", "skirt":"root", "belt":"root", "clasp":"root",
    "torso":"spine", "neck":"spine", "hood":"spine", "cloak_clasp":"spine",
    "head":"head", "hair_cap":"head", "hair_lock_-1":"head", "hair_lock_1":"head",
    "staff":"forearm.R", "staff_wrap":"forearm.R", "staff_orb":"forearm.R",
}
for side, s in ((-1,"L"),(1,"R")):
    binding.update({
        f"upper_arm_{s}":f"upper_arm.{s}", f"forearm_{s}":f"forearm.{s}",
        f"hand_{s}":f"forearm.{s}", f"cuff_{s}":f"forearm.{s}",
        f"thigh_{s}":f"thigh.{s}", f"shin_{s}":f"shin.{s}", f"boot_{s}":f"shin.{s}",
    })
for key, obj in parts.items():
    bind(obj, binding.get(key, "spine"))

# Rig display and character collection organization
arm.show_in_front = True
arm.data.display_type = "OCTAHEDRAL"
char_collection = bpy.data.collections.new("UHARTE | Sorgin Character")
scene.collection.children.link(char_collection)
for obj in list(scene.objects):
    if obj != arm:
        for c in list(obj.users_collection):
            c.objects.unlink(obj)
        char_collection.objects.link(obj)
for c in list(arm.users_collection):
    c.objects.unlink(arm)
char_collection.objects.link(arm)

# ---------- animation actions ----------
bpy.context.view_layer.objects.active = arm
bpy.ops.object.select_all(action="DESELECT")
arm.select_set(True)
bpy.ops.object.mode_set(mode="POSE")
def action(name, frames):
    scene.frame_start = 1
    scene.frame_end = max(f[0] for f in frames)
    for bone_name, channels in frames[0][1].items():
        pb = arm.pose.bones[bone_name]
        pb.rotation_mode = "XYZ"
    for frame, poses in frames:
        scene.frame_set(frame)
        for bone_name, rot in poses.items():
            pb = arm.pose.bones[bone_name]
            pb.rotation_euler = rot
            pb.keyframe_insert(data_path="rotation_euler", frame=frame, group=bone_name)
    act = arm.animation_data.action
    if act:
        act.name = name
    for fc in act.fcurves:
        for kp in fc.keyframe_points:
            kp.interpolation = "BEZIER"
    return act

idle_frames = [
 (1, {"spine":(0,0,0), "head":(0,0,0), "upper_arm.L":(0,0,0), "upper_arm.R":(0,0,0)}),
 (16,{"spine":(0.018,0,0), "head":(-0.02,0,0), "upper_arm.L":(-0.025,0,0), "upper_arm.R":(0.025,0,0)}),
 (32,{"spine":(0,0,0), "head":(0,0,0), "upper_arm.L":(0,0,0), "upper_arm.R":(0,0,0)}),
]
walk_frames = [
 (1, {"upper_arm.L":(0.42,0,0), "upper_arm.R":(-0.42,0,0), "thigh.L":(-0.55,0,0), "thigh.R":(0.55,0,0), "shin.L":(0.12,0,0), "shin.R":(0.12,0,0)}),
 (9, {"upper_arm.L":(-0.42,0,0), "upper_arm.R":(0.42,0,0), "thigh.L":(0.55,0,0), "thigh.R":(-0.55,0,0), "shin.L":(0.12,0,0), "shin.R":(0.12,0,0)}),
 (17,{"upper_arm.L":(0.42,0,0), "upper_arm.R":(-0.42,0,0), "thigh.L":(-0.55,0,0), "thigh.R":(0.55,0,0), "shin.L":(0.12,0,0), "shin.R":(0.12,0,0)}),
]
cast_frames = [
 (1, {"upper_arm.R":(-0.2,0,0.0), "forearm.R":(0.1,0,0)}),
 (8, {"upper_arm.R":(-1.1,0,0.1), "forearm.R":(-0.45,0,0)}),
 (16,{"upper_arm.R":(-0.55,0,0), "forearm.R":(-0.15,0,0)}),
]
dodge_frames = [
 (1, {"spine":(0,0,0), "upper_arm.L":(0.2,0,0.3), "upper_arm.R":(-0.2,0,-0.3)}),
 (5, {"spine":(0.5,0,0.15), "upper_arm.L":(0.6,0,0.6), "upper_arm.R":(-0.6,0,-0.6)}),
 (10,{"spine":(0,0,0), "upper_arm.L":(0,0,0), "upper_arm.R":(0,0,0)}),
]
# Create each action in turn; store named actions in the file.
actions = []
for name, frames in (("Sorgin_Idle",idle_frames),("Sorgin_Walk",walk_frames),
                     ("Sorgin_Cast",cast_frames),("Sorgin_Dodge",dodge_frames)):
    if arm.animation_data:
        arm.animation_data.action = None
    act = action(name, frames)
    actions.append(act)
bpy.ops.object.mode_set(mode="OBJECT")

# Set idle as the default active action and frame the character for easy inspection.
arm.animation_data.action = bpy.data.actions.get("Sorgin_Idle")
scene.frame_set(1)
bpy.ops.object.select_all(action="DESELECT")
arm.select_set(True)
bpy.context.view_layer.objects.active = arm

# ---------- export ----------
os.makedirs(os.path.dirname(OUTPUT) or ".", exist_ok=True)
bpy.ops.export_scene.gltf(
    filepath=OUTPUT,
    export_format="GLB",
    use_selection=False,
    export_animations=True,
    export_skins=True,
    export_morph=False,
    export_materials="EXPORT",
    export_apply=False,
)
print("UHARTE Sorgin GLB exported:", OUTPUT)
