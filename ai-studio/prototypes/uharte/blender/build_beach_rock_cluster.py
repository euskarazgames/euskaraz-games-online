"""Build the original UHARTE beach basalt cluster in Blender 4.x.

Usage:
  blender --background --python build_beach_rock_cluster.py -- --root .
Outputs:
  assets/source/environment/beach/rock-cluster.blend
  assets/exports/environment/beach/rock-cluster.glb
"""
import bpy, math, os, sys
from mathutils import Vector

args = sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else []
def arg(flag, default):
    try: return args[args.index(flag)+1]
    except (ValueError, IndexError): return default
ROOT = os.path.abspath(arg("--root", os.getcwd()))
ASSET = os.path.join(ROOT, "ai-studio/prototypes/uharte/assets")
SRC = os.path.join(ASSET, "source/environment/beach")
OUT = os.path.join(ASSET, "exports/environment/beach")
os.makedirs(SRC, exist_ok=True); os.makedirs(OUT, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = "METRIC"
render = bpy.data.collections.new("RENDER_BasaltCluster")
collision = bpy.data.collections.new("COLLISION_Proxies_hidden")
scene.collection.children.link(render); scene.collection.children.link(collision)

def material(name, color, roughness, metallic=0.0):
    m=bpy.data.materials.new(name); m.diffuse_color=(*color,1); m.use_nodes=True
    p=m.node_tree.nodes.get("Principled BSDF")
    p.inputs["Base Color"].default_value=(*color,1)
    p.inputs["Roughness"].default_value=roughness
    p.inputs["Metallic"].default_value=metallic
    return m
mats=[
 material("Basalt_Deep_Charcoal",(0.075,0.09,0.095),0.92),
 material("Basalt_Cool_Grey",(0.19,0.22,0.22),0.88),
 material("Basalt_Wet_Sea_Grey",(0.12,0.17,0.18),0.38,0.08),
 material("Basalt_Sand_Worn",(0.29,0.27,0.22),0.96)]
def move_to(obj, collection):
    for c in list(obj.users_collection): c.objects.unlink(obj)
    collection.objects.link(obj)
def make_rock(name, loc, scale, material_index, seed):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=1, location=loc)
    o=bpy.context.object; o.name=name; o.scale=scale
    # Deterministic irregularity; no random global state.
    for i,v in enumerate(o.data.vertices):
        wobble=1.0+0.075*math.sin((i+1)*(seed+2)*1.71)+0.035*math.cos((i+3)*2.37)
        v.co *= wobble
    o.data.materials.append(mats[material_index])
    for p in o.data.polygons: p.use_smooth=False
    move_to(o,render)
    return o
# Six larger basalt boulders in a shallow crescent; ten scattered pebbles.
rocks=[
 (-3.0,0.05,-0.6,(1.25,0.85,0.92),0),
 (-1.75,0.0,0.55,(0.95,0.7,0.72),1),
 (-0.15,0.02,0.85,(1.15,0.82,0.78),2),
 (1.55,0.0,0.48,(0.88,0.72,0.86),0),
 (2.8,0.03,-0.45,(1.3,0.86,0.98),1),
 (0.05,0.02,-1.15,(0.78,0.58,0.62),3)]
for i,(x,y,z,s,mi) in enumerate(rocks):
    make_rock("Basalt_Boulder_%02d"%(i+1),(x,y,z),s,mi,i+1)
pebbles=[
 (-3.7,-0.8,-1.5,.23,3),(-2.5,-0.9,1.35,.18,1),(-1.1,-0.9,-1.7,.2,0),
 (-.2,-0.9,1.8,.22,2),(1.2,-0.9,-1.55,.17,3),(2.5,-0.9,1.3,.24,1),
 (3.55,-0.9,-1.1,.2,0),(-3.8,-0.9,.7,.16,2),(2.0,-0.9,-1.9,.19,3),(.55,-0.9,-2.0,.16,0)]
for i,(x,y,z,r,mi) in enumerate(pebbles):
    make_rock("Basalt_Pebble_%02d"%(i+1),(x,y,z),(r*1.35,r*.8,r),mi,i+20)
# Simplified collision proxies are stored in the .blend but never exported.
for i,(x,y,z,s,mi) in enumerate(rocks):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=8, ring_count=4, radius=1, location=(x,y,z))
    o=bpy.context.object; o.name="COL_Boulder_%02d"%(i+1); o.scale=(s[0]*.9,s[1]*.8,s[2]*.9)
    move_to(o,collision); o.hide_render=True; o.hide_viewport=True; o.display_type="WIRE"
# Save editable source, including hidden collision proxies.
bpy.ops.object.select_all(action="DESELECT")
blend_path=os.path.join(SRC,"rock-cluster.blend")
bpy.ops.wm.save_as_mainfile(filepath=blend_path)
# Export render collection only, leaving collision proxies in the source .blend.
for obj in render.objects: obj.select_set(True)
bpy.context.view_layer.objects.active=next(iter(render.objects))
glb_path=os.path.join(OUT,"rock-cluster.glb")
bpy.ops.export_scene.gltf(filepath=glb_path, export_format="GLB", use_selection=True,
                          export_apply=True, export_materials="EXPORT")
print("UHARTE_BEACH_BUILD_PASS")
print("render_meshes=%d collision_proxies=%d blend=%s glb=%s bytes=%d" %
      (len(render.objects),len(collision.objects),blend_path,glb_path,os.path.getsize(glb_path)))
