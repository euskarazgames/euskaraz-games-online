from pathlib import Path
import math, subprocess
import numpy as np
from PIL import Image,ImageDraw,ImageFont,ImageFilter,ImageOps
A=Path('public/media/gau'); O=Path('public/media'); W,H=960,540; fps=24; duration=10.5
font='/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'; bold='/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
def F(size, kind='sans'): return ImageFont.truetype(bold if kind=='bold' else font,size)
assets={k:Image.open(A/(k+'.webp')).convert('RGBA') for k in ['amaiur','irati','izar','foe_itzala','foe_orein','foe_otso','eguzkilore']}
x=np.linspace(0,1,W)[None,:];y=np.linspace(0,1,H)[:,None]; vign=np.clip(((x-.68)**2)*.92+((y-.50)**2)*.66,0,.8); left=np.clip((.55-x)*1.8,0,.9); fade=np.clip(vign+left,0,.94)
shade=np.zeros((H,W,4),dtype=np.uint8);shade[:,:,:3]=[8,9,16];shade[:,:,3]=(fade*220).astype('uint8'); SHADE=Image.fromarray(shade,'RGBA')
def smooth(x):x=max(0,min(1,x));return x*x*(3-2*x)
def crop(im,w,h):return ImageOps.fit(im,(int(w),int(h)),method=Image.Resampling.LANCZOS,centering=(.5,.46))
def card(can,key,cx,cy,w,h,ang=0):
 im=crop(assets[key],w,h); mask=Image.new('L',im.size); ImageDraw.Draw(mask).rounded_rectangle((0,0,im.width-1,im.height-1),radius=10,fill=255);im.putalpha(mask)
 layer=Image.new('RGBA',(im.width+16,im.height+16));d=ImageDraw.Draw(layer);d.rounded_rectangle((4,4,layer.width-5,layer.height-5),radius=13,fill=(10,11,19,255),outline=(226,194,111,125),width=1);layer.alpha_composite(im,(8,8))
 if ang: layer=layer.rotate(ang,resample=Image.Resampling.BICUBIC,expand=True)
 px=int(cx-layer.width/2);py=int(cy-layer.height/2); shadow=Image.new('RGBA',can.size);ImageDraw.Draw(shadow).rounded_rectangle((px+6,py+13,px+layer.width+6,py+layer.height+13),radius=15,fill=(0,0,0,135));can.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(14)));can.alpha_composite(layer,(px,py))
def base(key):
 bg=crop(assets[key],W,H).filter(ImageFilter.GaussianBlur(26)); a=np.asarray(bg).astype('float32');a[:,:,:3]=a[:,:,:3]*.28+np.array([6,7,17]);a[:,:,3]=255;return Image.fromarray(a.clip(0,255).astype('uint8'),'RGBA')
base_cache={k:base(k) for k in ['amaiur','irati','foe_itzala','eguzkilore']}
def scene(i,p):
 t=smooth(p); can=base_cache[['amaiur','irati','foe_itzala','eguzkilore'][i]].copy()
 if i==0:
  card(can,'amaiur',692+10*(1-t),270,285+17*t,378+22*t,-2)
  eg=assets['eguzkilore'].resize((135,135),Image.Resampling.LANCZOS);eg.putalpha(eg.getchannel('A').point(lambda a:int(a*.86)));can.alpha_composite(eg,(840,20))
  caption='AMAIUR'; sub='BERE OROIMENAREN BILA'
 elif i==1:
  card(can,'izar',805+18*(1-t),243,235,315,5);card(can,'irati',620-10*(1-t),292,255+12*t,340+16*t,-4)
  caption='IRATI  ·  IZAR';sub='EGIAREN ETA ITZALAREN ARTEAN'
 elif i==2:
  card(can,'foe_orein',823,234,205,274,6);card(can,'foe_otso',527,237,192,256,-7);card(can,'foe_itzala',686+7*(1-t),291,252+10*t,336+14*t)
  caption='ITZALAK';sub='EZ FIDATU IKUSTEN DUZUNAZ'
 else:
  eg=assets['eguzkilore'].resize((int(300+24*t),int(300+24*t)),Image.Resampling.LANCZOS).rotate(-10+20*t,resample=Image.Resampling.BICUBIC,expand=True);can.alpha_composite(eg,(int(705-eg.width/2),int(235-eg.height/2)))
  caption='GAU BELTZA';sub='ZAZPI NEGU, ZAZPI ARGI'
 can.alpha_composite(SHADE);d=ImageDraw.Draw(can);d.line((482,462,902,462),fill=(226,194,111,115),width=1);d.text((489,480),caption,font=F(20,'bold'),fill=(244,239,226,255),anchor='lm');d.text((489,508),sub,font=F(10),fill=(220,196,135,255),anchor='lm');d.text((902,483),f'0{i+1} / 04',font=F(10),fill=(219,197,143),anchor='rm')
 return can.convert('RGB')
cmd=['ffmpeg','-hide_banner','-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s',f'{W}x{H}','-r',str(fps),'-i','-','-an','-vf','scale=768:-2','-c:v','libx264','-preset','fast','-crf','25','-pix_fmt','yuv420p','-movflags','+faststart',str(O/'gau-beltza.mp4')]
p=subprocess.Popen(cmd,stdin=subprocess.PIPE); cuts=[0,2.7,5.4,8.0,10.5]
for f in range(round(duration*fps)):
 time=f/fps;i=next((j for j in range(4) if time<cuts[j+1]),3);local=time-cuts[i];length=cuts[i+1]-cuts[i];im=scene(i,local/length)
 if i>0 and local<.36: im=Image.blend(scene(i-1,1),im,smooth(local/.36))
 if f==int(.6*fps):im.save(O/'gau-beltza-poster.webp',quality=91)
 p.stdin.write(im.tobytes())
p.stdin.close();assert p.wait()==0
assert (O/'gau-beltza.mp4').stat().st_size>10000
print('Gau Beltza promotional teaser:',(O/'gau-beltza.mp4').stat().st_size)
