"""Studio lighting for the 3D viewer, rendered in Blender as an equirectangular HDR (Radiance .hdr).
A warm plaster room (the site's #ebe5dc), light grey floor, a large softbox key front-left and high, a weaker fill
front-right, a soft top light. Seen from about table height in the middle of the room, as the product renders are lit.
Usage: python make_studio_hdr.py OUT.hdr WIDTH SAMPLES

public/3d/env/studio.hdr (4 Dec 2026, "lighting and shadows like a Blender render") was made with:
  WALL=#2f2e2c FLOOR=#4a4845 CEIL=#3a3936 KEY=0.5 PANEL=3 KEYC=#ffffff KAZ=-35 KEL=40 FILL=0.2 TOP=0.35 FAZ=95 \
    python make_studio_hdr.py studio.hdr 1024 64
A dark room so the softboxes do the lighting: key front-left and high (the viewer's camera opens front-right, so the
visible side falls into a soft shadow and the shapes read), weak fill on the right, soft top and rim. Azimuths in
degrees from the front (Blender -Y, the model's front), positive to the right (+X).
Viewer: tone-mapping neutral (keeps the finish colours; AgX and ACES wash the light woods out), exposure 0.95.
Needs bpy (pip install bpy), no GPU."""
import sys, math
import bpy

out, W, samples = sys.argv[-3], int(sys.argv[-2]), int(sys.argv[-1])
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = samples; sc.cycles.use_denoising = True
sc.render.resolution_x, sc.render.resolution_y = W, W // 2
sc.render.image_settings.file_format = 'HDR'
sc.view_settings.view_transform = 'Standard'
sc.world = bpy.data.worlds.new('w'); sc.world.use_nodes = True
sc.world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.0


def srgb(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c] + [1]


def mat(name, color, emit=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = srgb(color); b.inputs['Roughness'].default_value = 0.9
    if emit:
        b.inputs['Emission Color'].default_value = srgb(color); b.inputs['Emission Strength'].default_value = emit
    return m


def box(name, size, loc, m):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    o = bpy.context.active_object; o.name = name; o.scale = size; o.data.materials.append(m)
    return o


# Room 9 x 9 x 4.5 m, the camera (the product) in the middle at 0.6 m
R, H = 9.0, 4.5
import os
WALL = os.environ.get('WALL', '#6b665f')
walls = mat('plaster', WALL); floor = mat('floor', os.environ.get('FLOOR', '#8a857d')); ceil = mat('ceiling', os.environ.get('CEIL', '#77736c'))
box('floor', (R, R, 0.1), (0, 0, -0.05), floor)
box('ceiling', (R, R, 0.1), (0, 0, H + 0.05), ceil)
for i, (x, y, sx, sy) in enumerate([(R / 2, 0, 0.1, R), (-R / 2, 0, 0.1, R), (0, R / 2, R, 0.1), (0, -R / 2, R, 0.1)]):
    box(f'wall{i}', (sx, sy, H), (x, y, H / 2), walls)


def softbox(name, size, az, el, dist, power, color='#fff6ea'):
    a, e = math.radians(az), math.radians(el)
    loc = (dist * math.cos(e) * math.sin(a), -dist * math.cos(e) * math.cos(a), 0.6 + dist * math.sin(e))
    bpy.ops.object.light_add(type='AREA', location=loc)
    l = bpy.context.active_object; l.name = name
    l.data.shape = 'RECTANGLE'; l.data.size, l.data.size_y = size
    l.data.energy = power; l.data.color = srgb(color)[:3]
    # aim at the product
    d = [0 - loc[0], 0 - loc[1], 0.6 - loc[2]]
    l.rotation_euler = (0, 0, 0)
    from mathutils import Vector
    l.rotation_euler = Vector(d).to_track_quat('-Z', 'Y').to_euler()
    # a visible panel so the HDR holds the softbox (model-viewer lights from the image, not from lamps)
    bpy.ops.mesh.primitive_plane_add(size=1, location=loc)
    p = bpy.context.active_object; p.scale = (size[0], size[1], 1); p.rotation_euler = l.rotation_euler
    p.data.materials.append(mat(name + '_panel', color, emit=power / (size[0] * size[1]) / 9 * float(os.environ.get('PANEL', '1'))))
    return l


# Key: front-left, high, large (the camera opens at -30 deg, so this lights the front and the left side)
K = float(os.environ.get('KEY', '1'))
KAZ = float(os.environ.get('KAZ', '-40')); KEL = float(os.environ.get('KEL', '42'))
softbox('key', (2.2, 1.6), KAZ, KEL, 3.4, 900 * K, os.environ.get('KEYC', '#fff6ea'))
# Fill: front-right, lower, weaker and a touch cooler
None if os.environ.get('ONLY_KEY') else softbox('fill', (1.8, 1.4), float(os.environ.get('FAZ', '55')), 18, 3.6, 220 * K * float(os.environ.get('FILL', '1')), '#f3f4f6')
# Top: soft overhead, lifts the tops of the pieces
None if os.environ.get('ONLY_KEY') else softbox('top', (2.4, 2.4), 0, 88, 3.4, 260 * K * float(os.environ.get('TOP', '1')))
# Rim: behind-right, small, separates the back edge from the wall
None if os.environ.get('ONLY_KEY') else softbox('rim', (1.0, 1.4), 150, 30, 3.6, 140 * K)

bpy.ops.object.camera_add(location=(0, 0, 0.6), rotation=(math.radians(90), 0, 0))
cam = bpy.context.active_object; sc.camera = cam
cam.data.type = 'PANO'
try:
    cam.data.panorama_type = 'EQUIRECTANGULAR'
except AttributeError:
    cam.data.cycles.panorama_type = 'EQUIRECTANGULAR'
sc.render.filepath = out
bpy.ops.render.render(write_still=True)
print('ok', out)
