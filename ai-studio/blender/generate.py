import bpy, math, os
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
def material(name,color):
 m=bpy.data.materials.new(name);m.diffuse_color=(*color,1);return m
wool=material('Wool',(0.86,0.82,0.7))
dark=material('Face',(0.12,0.09,0.07))
def part(name,loc,scale,mat):
 bpy.ops.mesh.primitive_uv_sphere_add(segments=16,ring_count=8,location=loc)
 o=bpy.context.object;o.name=name;o.scale=scale;o.data.materials.append(mat)
 for p in o.data.polygons:p.use_smooth=True
 return o
part('Body',(0,0,0.8),(.65,.38,.42),wool)
part('Head',(.65,0,1.05),(.25,.22,.28),dark)
for x in [-.38,.38]:
 for y in [-.23,.23]:part('Leg',(x,y,.3),(.09,.09,.3),dark)
for y in [-.24,.24]:part('Ear',(.64,y,1.19),(.12,.17,.07),dark)
os.makedirs('generated',exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath('generated/sheep.blend'))
bpy.ops.export_scene.gltf(filepath=os.path.abspath('generated/sheep.glb'),export_format='GLB')
