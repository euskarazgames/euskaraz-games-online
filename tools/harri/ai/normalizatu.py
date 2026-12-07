#!/usr/bin/env python3
"""Tripo GLB gordina → jokorako GLB estatikoa (Blender bpy): eskala, oinak Z=0, zentratua, aurpegia -Y (= +Z glTF),
decimate eta testura txikiagoa. Rig-ik gabe (jokoak animazio prozedurala egiten du: kulunka, makurdura, saltoak).

  <venv-bpy>/bin/python tools/harri/ai/normalizatu.py SRC OUT --mode quad|human --size 1.7 [--yaw 0] [--tex 1024] [--tris 7000] [--look out.png]
quad: luzera horizontal handiena = --size (gorputzaren luzera, Y ardatzean); human: altuera = --size, besoen zabalera X-n.
"""
import argparse, math, sys
import numpy as np


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    ap = argparse.ArgumentParser()
    ap.add_argument('src'); ap.add_argument('out')
    ap.add_argument('--mode', default='human'); ap.add_argument('--size', type=float, default=1.5)
    ap.add_argument('--yaw', type=float, default=0); ap.add_argument('--tex', type=int, default=1024)
    ap.add_argument('--tris', type=int, default=7000); ap.add_argument('--look', default='')
    a = ap.parse_args(argv)
    import bpy
    from mathutils import Vector
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=a.src)
    meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    bpy.ops.object.select_all(action='DESELECT')
    for o in meshes: o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1: bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for o in list(bpy.context.scene.objects):
        if o is not ob: bpy.data.objects.remove(o, do_unlink=True)
    me = ob.data; N = len(me.vertices); V = np.zeros(N * 3); me.vertices.foreach_get('co', V); V = V.reshape(N, 3)
    ex, ey = np.ptp(V[:, 0]), np.ptp(V[:, 1])
    if a.mode == 'quad':
        if ex > ey: V[:, [0, 1]] = np.stack([-V[:, 1], V[:, 0]], 1)  # luzera Y-n
    else:
        if ey > ex: V[:, [0, 1]] = np.stack([V[:, 1], -V[:, 0]], 1)  # zabalera X-n
    if a.yaw:
        c, s = math.cos(math.radians(a.yaw)), math.sin(math.radians(a.yaw))
        V[:, [0, 1]] = np.stack([c * V[:, 0] - s * V[:, 1], s * V[:, 0] + c * V[:, 1]], 1)
    V[:, 2] -= V[:, 2].min()
    k = a.size / (np.ptp(V[:, 1]) if a.mode == 'quad' else V[:, 2].max()); V *= k
    V[:, 0] -= (V[:, 0].min() + V[:, 0].max()) / 2; V[:, 1] -= (V[:, 1].min() + V[:, 1].max()) / 2
    me.vertices.foreach_set('co', V.ravel()); me.update()
    tris = sum(len(p.vertices) - 2 for p in me.polygons)
    if tris > a.tris:
        mod = ob.modifiers.new('dec', 'DECIMATE'); mod.ratio = a.tris / tris; bpy.ops.object.modifier_apply(modifier='dec')
    bpy.ops.object.shade_smooth()
    for im in bpy.data.images:
        if im.size[0] > a.tex: im.scale(a.tex, a.tex)
        im.file_format = 'JPEG'
    print('dims', np.round(np.ptp(V, 0), 3), 'tris', sum(len(p.vertices) - 2 for p in me.polygons), flush=True)
    if a.look:
        sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = 12
        sc.render.resolution_x = 360; sc.render.resolution_y = 360
        w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[1].default_value = 1.2
        cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; cam.ortho_scale = max(np.ptp(V, 0)) * 1.25
        co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); sc.camera = co
        h = V[:, 2].max() / 2; co.location = Vector((0, -6, h)); co.rotation_euler = (Vector((0, 0, h)) - co.location).to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = a.look; bpy.ops.render.render(write_still=True)
        co.location = Vector((6, 0, h)); co.rotation_euler = (Vector((0, 0, h)) - co.location).to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = a.look.replace('.png', '_side.png'); bpy.ops.render.render(write_still=True)
    bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True)
    bpy.ops.export_scene.gltf(filepath=a.out, export_format='GLB', use_selection=True, export_image_format='JPEG', export_jpeg_quality=82, export_draco_mesh_compression_enable=False, export_yup=True)
    import os; print('OUT', a.out, os.path.getsize(a.out) // 1024, 'KB', flush=True)


if __name__ == '__main__':
    main()
