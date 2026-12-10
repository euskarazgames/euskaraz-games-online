"""Re-import and validate the exported UHARTE beach basalt GLB in Blender 4.x."""
import bpy, os, sys
from mathutils import Vector
args=sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else []
def arg(flag,default):
    try:return args[args.index(flag)+1]
    except (ValueError,IndexError):return default
path=os.path.abspath(arg("--input","ai-studio/prototypes/uharte/assets/exports/environment/beach/rock-cluster.glb"))
assert os.path.isfile(path), "Missing beach GLB: "+path
size=os.path.getsize(path)
assert 1000 < size < 2_000_000, "Unexpected GLB size: %d"%size
with open(path,"rb") as f: header=f.read(12)
assert header[:4]==b"glTF" and int.from_bytes(header[4:8],"little")==2
assert int.from_bytes(header[8:12],"little")==size
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=path)
meshes=[o for o in bpy.context.scene.objects if o.type=="MESH"]
assert len(meshes)==16, "Expected 16 render meshes, got %d"%len(meshes)
triangles=sum(sum(max(0,len(p.vertices)-2) for p in o.data.polygons) for o in meshes)
materials={s.material.name for o in meshes for s in o.material_slots if s.material}
points=[]
for o in meshes:
    assert len(o.data.vertices)>0 and len(o.data.polygons)>0, "Empty mesh: "+o.name
    points += [o.matrix_world @ Vector(v) for v in o.bound_box]
mins=[min(p[i] for p in points) for i in range(3)]
maxs=[max(p[i] for p in points) for i in range(3)]
dims=[maxs[i]-mins[i] for i in range(3)]
assert 500 <= triangles <= 5000, "Triangle budget: %d"%triangles
assert len(materials)>=3, "Missing material variants"
assert 5.5<=dims[0]<=9.0 and 1.0<=dims[1]<=3.0 and 3.0<=dims[2]<=5.0, "Unexpected dimensions: %r"%dims
print("UHARTE_BEACH_GLTF_QA_PASS")
print("bytes=%d meshes=%d triangles=%d materials=%d dimensions_m=%s"%(size,len(meshes),triangles,len(materials),dims))
