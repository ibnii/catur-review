"""Membuat latar bawaan public/bg.webp: bidak dan papan dimodelkan di sini, tanpa aset dari luar.

Jalankan: blender -b --factory-startup -P scripts/backdrop.py -- bg.png
Lalu:     cwebp -q 82 bg.png -o public/bg.webp
"""
import math
import os
import sys

import bpy
from mathutils import Vector

OUT = os.path.abspath(sys.argv[sys.argv.index('--') + 1])
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# Siluet (jari-jari, tinggi) dari bawah ke atas; diputar mengelilingi sumbu tegak.
FOOT = [(0, 0), (.40, 0), (.42, .05), (.40, .13), (.33, .17), (.34, .22), (.27, .30)]
SHAPES = {
    'pawn': FOOT + [(.17, .45), (.13, .68), (.23, .74), (.23, .78), (.13, .82)]
            + [(.21 * math.cos(a), .98 + .21 * math.sin(a)) for a in [math.radians(d) for d in range(-50, 91, 14)]] + [(0, 1.19)],
    'rook': FOOT + [(.22, .45), (.20, .92), (.30, 1.0), (.31, 1.28), (.22, 1.28), (.21, 1.18), (0, 1.18)],
    'bishop': FOOT + [(.17, .50), (.13, 1.0), (.25, 1.07), (.25, 1.11), (.14, 1.16), (.21, 1.30), (.19, 1.45), (.08, 1.62), (.07, 1.66), (.07, 1.72), (0, 1.77)],
    'queen': FOOT + [(.19, .55), (.14, 1.22), (.28, 1.30), (.28, 1.35), (.16, 1.41), (.29, 1.80), (.24, 1.84), (.10, 1.90), (.09, 1.98), (0, 2.03)],
    'king': FOOT + [(.20, .55), (.15, 1.32), (.30, 1.40), (.30, 1.46), (.17, 1.52), (.28, 1.90), (.25, 1.97), (.07, 2.05), (0, 2.06)],
}


def material(name, color, rough):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = rough
    return m


IVORY = material('gading', (.50, .47, .43), .32)
EBONY = material('eboni', (.012, .011, .012), .22)
LIGHT = material('petak terang', (.17, .16, .15), .30)
DARK = material('petak gelap', (.016, .015, .016), .24)


def add(name, verts, faces, mats, smooth=False):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    for m in mats:
        me.materials.append(m)
    if smooth:
        me.polygons.foreach_set('use_smooth', [True] * len(faces))
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    return ob


def piece(kind, x, y, mat, n=72):
    pts = SHAPES[kind]
    verts = [(r * math.cos(2 * math.pi * i / n), r * math.sin(2 * math.pi * i / n), z) for r, z in pts for i in range(n)]
    faces = [(j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i) for j in range(len(pts) - 1) for i in range(n)]
    ob = add(kind, verts, faces, [mat], True)
    ob.location = (x, y, 0)
    bevel = ob.modifiers.new('halus', 'SUBSURF')
    bevel.render_levels = 1
    if kind == 'king':
        for sx, sz, z in ((.055, .17, 2.21), (.14, .05, 2.24)):
            cube = [(a * sx, b * .045, z + c * sz) for a in (-1, 1) for b in (-1, 1) for c in (-1, 1)]
            cross = add('salib', cube, [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)], [mat])
            cross.location = (x, y, 0)


# Papan: x -8..8, y -3..13, satu petak satu satuan.
verts, faces, tint = [], [], []
for ix in range(-9, 9):
    for iy in range(-4, 14):
        k = len(verts)
        verts += [(ix, iy, 0), (ix + 1, iy, 0), (ix + 1, iy + 1, 0), (ix, iy + 1, 0)]
        faces.append((k, k + 1, k + 2, k + 3))
        tint.append((ix + iy) % 2)
floor = add('papan', verts, faces, [LIGHT, DARK])
floor.data.polygons.foreach_set('material_index', tint)

for kind, x, y, mat in [
    ('queen', 2.5, 1.5, IVORY), ('pawn', 3.5, .5, EBONY), ('rook', 4.5, 3.5, IVORY), ('bishop', 1.5, 4.5, EBONY),
    ('king', -3.5, 4.5, EBONY), ('pawn', -2.5, 2.5, IVORY), ('pawn', -4.5, 3.5, EBONY), ('rook', -5.5, 6.5, EBONY),
    ('pawn', -.5, 6.5, IVORY), ('bishop', 4.5, 7.5, EBONY), ('pawn', .5, 8.5, EBONY), ('queen', -1.5, 9.5, IVORY),
]:
    piece(kind, x, y, mat)


def aim(ob, target):
    ob.rotation_euler = (Vector(target) - ob.location).to_track_quat('-Z', 'Y').to_euler()


def lamp(loc, target, power, size, color):
    data = bpy.data.lights.new('lampu', 'AREA')
    data.energy, data.size, data.color = power, size, color
    ob = bpy.data.objects.new('lampu', data)
    ob.location = loc
    scene.collection.objects.link(ob)
    aim(ob, target)


lamp((7, 7, 6), (1, 3, .5), 520, 3, (1, .93, .85))
lamp((-7, 0, 5), (-2, 4, .8), 260, 4, (.85, .92, 1))
lamp((0, 13, 5), (0, 5, 0), 260, 6, (1, 1, 1))

world = bpy.data.worlds.new('gelap')
world.use_nodes = True
world.node_tree.nodes['Background'].inputs[0].default_value = (.021, .019, .020, 1)
scene.world = world

cam = bpy.data.cameras.new('kamera')
cam.lens = 34
cam.dof.use_dof = True
cam.dof.focus_distance = 5.4
cam.dof.aperture_fstop = .35
ob = bpy.data.objects.new('kamera', cam)
ob.location = (.3, -3.6, 1.55)
scene.collection.objects.link(ob)
aim(ob, (0, 4, .95))
scene.camera = ob

r = scene.render
r.engine = 'CYCLES'
r.resolution_x, r.resolution_y, r.resolution_percentage = 2240, 1400, 100
r.image_settings.file_format = 'PNG'
r.filepath = OUT
scene.cycles.samples = int(os.environ.get('SAMPLES', 96))
scene.cycles.use_denoising = True
scene.view_settings.view_transform = 'Standard'
if os.environ.get('SCALE'):
    r.resolution_percentage = int(os.environ['SCALE'])
bpy.ops.render.render(write_still=True)
