import bpy as b, math as m, os
from mathutils import Vector
b.ops.wm.read_factory_settings(use_empty=True)
s=b.context.scene
s.render.engine='CYCLES'
s.cycles.samples=40
s.cycles.max_bounces=4
s.cycles.use_denoising=False
s.render.film_transparent=True
s.render.resolution_x=s.render.resolution_y=192
s.render.resolution_percentage=100
s.view_settings.view_transform='Khronos PBR Neutral'
s.world=b.data.worlds.new('Studio')
s.world.color=(.6,.67,.88)
b.ops.object.camera_add(location=(2,-9,2.5))
cam=b.context.object;s.camera=cam;cam.data.type='ORTHO';cam.data.ortho_scale=3.08
def aim(o):o.rotation_euler=(-o.location).to_track_quat('-Z','Y').to_euler()
aim(cam)
for loc,p,size in [((-3,-4,5),470,4),((4,2,3),670,3),((1,-4,-2),100,3)]:
 b.ops.object.light_add(type='AREA',location=loc)
 o=b.context.object;o.data.energy=p;o.data.shape='DISK';o.data.size=size;aim(o)
def mat(hex,metal=.14):
 a=b.data.materials.new(hex);a.use_nodes=True
 sh=a.node_tree.nodes.get('Principled BSDF')
 sh.inputs['Base Color'].default_value=[(int(hex[i:i+2],16)/255)**2.2 for i in (0,2,4)]+[1]
 sh.inputs['Metallic'].default_value=metal;sh.inputs['Roughness'].default_value=.285
 return a
W,B,G,Y,R,P,T,N,L,S,A=[mat(x) for x in 'e8f5ff 0964e5 009973 ffaa12 f33154 6734d1 00b7ce 173465 e31678 7286b2 ff6711'.split()]
def finish(c,bevel=0):
 o=b.context.object;o.data.materials.append(c)
 if bevel:
  mod=o.modifiers.new('round','BEVEL');mod.width=bevel;mod.segments=6
  o.modifiers.new('normals','WEIGHTED_NORMAL')
 else:
  for f in o.data.polygons:f.use_smooth=True
 return o
def box(x,y,z,w,d,h,c,r=.09):
 b.ops.mesh.primitive_cube_add(size=1,location=(x,y,z))
 o=b.context.object;o.scale=(w,d,h);b.ops.object.transform_apply(location=False,rotation=False,scale=True)
 return finish(c,r)
def ball(x,y,z,r,c,h=None,d=None):
 b.ops.mesh.primitive_uv_sphere_add(segments=40,ring_count=24,location=(x,y,z))
 o=finish(c);o.scale=(r,d or r,h or r);return o
def cone(x,y,z,r,t,h,c):
 b.ops.mesh.primitive_cone_add(vertices=64,radius1=r,radius2=t,depth=h,location=(x,y,z))
 return finish(c,min(.075,h*.27))
def cross(x,y,z,c,a=.8):
 box(x,y,z,a,.17,a*.31,c);box(x,y,z,a*.31,.17,a,c)
def star(x,y,z,r,c):
 pts=[]
 for j in range(8):
  t=m.pi*j/4;k=r if j%2==0 else .38*r
  pts.append((x+k*m.cos(t),y,z+k*m.sin(t)))
 mesh=b.data.meshes.new('star');mesh.from_pydata(pts,[],[list(range(8))]);o=b.data.objects.new('star',mesh);s.collection.objects.link(o);b.context.view_layer.objects.active=o
 o.modifiers.new('depth','SOLIDIFY').thickness=r*.37;finish(c,.06)
def render(name):
 s.render.filepath=os.path.abspath('icons/'+name+'.png')
 b.ops.render.render(write_still=True)
 for o in list(s.objects):
  if o.type=='MESH':b.data.objects.remove(o,do_unlink=True)
for col,id in [(B,'appointments'),(P,'calendar')]:
 box(0,0,-.05,2.12,.64,1.93,col,.22);box(0,-.295,-.2,1.97,.23,1.47,W,.12)
 for x in [-.56,.56]:box(x,-.16,.94,.21,.44,.58,Y,.1)
 if col==B:
  for x,z,a,w in [(-.33,-.3,.76,.67),(.23,-.18,-.82,1.16)]:box(x,-.48,z,w,.18,.24,B).rotation_euler.y=a
 else:
  for x in [-.57,0,.57]:
   for z in [-.47,.06]:box(x,-.45,z,.32,.13,.32,L if x==0 and z>0 else P)
 render(id)
box(0,.19,.15,2.04,.32,1.45,Y,.14).rotation_euler.y=-.18
box(0,-.18,-.14,2.32,.56,1.5,G,.21);box(.67,-.5,-.07,.96,.21,.55,N,.1);ball(.43,-.64,-.07,.13,Y);box(-.57,-.48,.28,.66,.075,.1,W);render('finance')
box(0,0,-.12,1.91,.52,2.1,T,.22);box(0,-.26,-.11,1.7,.17,1.87,W,.12);box(0,-.35,.88,.93,.22,.38,Y)
ball(0,-.48,.21,.36,B);ball(0,-.48,-.49,.62,N,.34,.26);render('patients')
box(0,0,.5,1.15,.42,.98,N,.18);box(0,0,-.22,2.18,1,1.68,A,.24);box(0,-.53,-.21,1.89,.16,1.37,Y,.1);cross(0,-.68,-.22,W,1.08);render('inventory')
ball(0,0,1,.24,Y);ball(0,0,-.76,.35,Y)
ball(0,0,.24,.74,R,.68);cone(0,0,-.09,.89,.74,.8,R);cone(0,0,-.55,1.07,.95,.28,R);ball(.72,-.36,.65,.36,Y);render('reminders')
cone(0,0,.69,.36,.36,.85,T);cone(0,0,1.06,.52,.52,.22,B);cone(0,0,.15,.68,.35,.54,T);cone(0,0,-.54,1.09,.68,.86,L);cone(0,0,-.99,1.06,1.09,.16,P)
for x,z,r in [(-.14,-.42,.15),(.27,-.77,.12),(.11,-.17,.085)]:ball(x,-.81,z,r,W)
render('lab')
ball(0,0,.1,1.18,T,.91,.61);cone(-.62,0,-.82,.03,.39,.55,T).rotation_euler.y=.39
for x in [-.56,0,.56]:ball(x,-.58,.14,.15,W)
render('messages')
box(-.39,0,-.58,.41,.5,1.14,N,.13).rotation_euler.y=-.3
box(-.76,0,.18,.78,.79,.92,Y,.22);cone(.15,0,.18,.4,.98,1.48,L).rotation_euler.y=1.57
cone(.9,0,.18,1,1,.22,R).rotation_euler.y=1.57;ball(1.02,0,.18,.075,N,.81,.81);render('marketing')
star(-.22,0,-.16,1.27,P);star(.7,-.2,.76,.56,Y);star(.89,-.25,-.66,.36,T);render('ai')
for x,z,c in [(-.4,.73,B),(.54,0,Y),(-.16,-.73,T)]:
 box(0,0,z,2.19,.35,.33,N,.15);ball(x,-.22,z,.36,c)
render('settings')
for id,col in [('treatments',P),('implant',T)]:
 if id=='implant':
  cone(0,0,-.46,.24,.49,1.55,S)
  for i in range(6):cone(0,0,-.05-i*.2,.57-.044*i,.41-.04*i,.17,T if i%2==0 else N).rotation_euler.y=-.12
  cone(0,0,.26,.61,.61,.21,Y)
  box(0,0,.7,1.65,1.19,1,W,.43)
 else:
  box(0,0,.43,1.93,1.33,1.37,W,.57)
  for x in [-.49,.49]:ball(x,0,-.35,.36,W,.89,.46).rotation_euler.y=x*-.17
  star(.76,-.52,.68,.57,Y);star(-.39,-.68,.28,.56,P)
 render(id)

