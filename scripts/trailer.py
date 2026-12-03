"""Render the original Enigma teaser. Requires Pillow, numpy and an ffmpeg with MJPEG, H264 and AAC."""
import os,subprocess,sys,io,wave,tempfile,math
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
import numpy as np
root=Path(__file__).resolve().parents[1]; W,H=1280,720;fps=24;duration=18
def font(n,s):
 base=Path('/System/Library/Fonts/Supplemental')/(n+'.ttf')
 return ImageFont.truetype(str(base) if base.exists() else ('DejaVuSerif.ttf' if n=='Georgia' else 'DejaVuSansMono.ttf'),s)
from functools import lru_cache
font=lru_cache(None)(font)
ink=(23,26,20);paper=(229,220,196);orange=(251,124,72);grey=(151,151,130);f=Path(sys.argv[1])
def text(x,y,s,size=20,col=paper,family='Courier New',anchor='la'):
 d.text((int(x),int(y)),s,font=font(family,size),fill=col,anchor=anchor)
def line(a,b,c,w=1):d.line([a,b],fill=c,width=w)
def dial(x,y,r,turn):
 for radius,c in [(r+20,(44,46,37)),(r+16,(113,111,90)),(r+12,(31,33,28)),(r+5,(177,171,145)),(r,(48,51,40)),(r*.69,(22,25,20)),(r*.655,(116,112,86)),(r*.62,(33,36,28))]:
  d.ellipse((x-radius,y-radius,x+radius,y+radius),fill=c)
 for i in range(120):
  a=(i*3+turn-90)*math.pi/180; c,s=math.cos(a),math.sin(a)
  rr=r*(.90 if i%5==0 else .965);line((x+rr*c,y+rr*s),(x+(r-4)*c,y+(r-4)*s),paper if i%5==0 else grey,4 if i%5==0 else 2)
  if i%10==0:text(x+r*.8*c,y+r*.8*s,f'{i//2:02}',int(r*.067),paper,anchor='mm')
 for i in range(3):
  a=(i*120+turn)*math.pi/180; xx=x+r*.48*math.cos(a);yy=y+r*.48*math.sin(a)
  d.ellipse((xx-7,yy-7,xx+7,yy+7),fill=(127,124,102));line((xx-4,yy+3),(xx+4,yy-3),ink,2)
 text(x,y,'MK. I',int(r*.12),paper,'Georgia','mm')
 d.polygon([(x-11,y-r-38),(x+11,y-r-38),(x,y-r-19)],fill=orange)
def trim(t,n):
 text(55,34,'E N I G M A     /     SIGNALS BUREAU',18);text(1225,34,f'REEL 01   {n}/04',18,grey,anchor='ra')
 for x,y,sx,sy in [(39,67,1,1),(1241,67,-1,1),(39,657,1,-1),(1241,657,-1,-1)]:
  line((x,y),(x+22*sx,y),grey);line((x,y),(x,y+14*sy),grey)
 text(55,671,'FIELD RECORDING     /     02:11 UTC',16,grey);text(1225,671,f'00:00:{int(t):02}:{int((t%1)*24):02}',16,grey,anchor='ra')
rng=np.random.default_rng(84);noise=rng.normal(0,1.7,(H,W,1)).astype(np.int16)
with tempfile.TemporaryDirectory() as tmp:
 wav=Path(tmp)/'sound.wav';rate=44100;t=np.arange(duration*rate)/rate;audio=(np.sin(2*np.pi*46*t)*.045+np.sin(2*np.pi*138*t)*.013)*(1-np.exp(-t*3))
 for ts in [1.2,1.32,1.44,2.4,2.52,3.4,4.3,4.49,5.22,5.57,6.2,7.15,8.1,9.2,9.45,9.77,10.2,10.45,10.9,11.3,11.8,12.6,13.5]:
  j=int(ts*rate);q=np.arange(int(.18*rate))/rate; audio[j:j+len(q)]+=(np.sin(2*np.pi*(920 if ts<4 else 240)*q)*.14+rng.normal(0,.10,len(q)))*np.exp(-q*(32 if ts<4 else 67))
 j=int(13.8*rate);q=np.arange(rate)/rate;audio[j:j+rate]+=.23*np.sin(2*np.pi*(66*q+6*(1-np.exp(-q*8))))*np.exp(-5*q)
 audio*=np.clip((duration-t)*1.2,0,1)
 with wave.open(str(wav),'wb') as wf:wf.setparams((1,2,rate,0,'NONE','not compressed'));wf.writeframes((audio*32767).astype('<i2').tobytes())
 proc=subprocess.Popen([str(f),'-loglevel','error','-y','-f','image2pipe','-framerate',str(fps),'-vcodec','mjpeg','-i','-','-i',str(wav),'-c:v','libx264','-crf','19','-pix_fmt','yuv420p','-c:a','aac','-movflags','+faststart',str(root/'public/transmission.mp4')],stdin=subprocess.PIPE)
 for i in range(fps*duration):
  t=i/fps;im=Image.new('RGB',(W,H),ink);d=ImageDraw.Draw(im);sc=1 if t<4 else 2 if t<9 else 3 if t<14 else 4
  if sc==1:
   text(85,162,'01    /    INTERCEPT',23,orange);text(80,210,'The night shift',85,paper,'Georgia');text(80,305,'went quiet.',85,paper,'Georgia')
   for z in range(12):line((650,130+z*38),(1195,130+z*38),(45,51,37))
   for x in range(650,1195,25):line((x,130),(x,548),(45,51,37))
   pts=[(x,345+(15+80*math.exp(-((x-925)/100)**2))*math.sin(x*.10+t*8)*math.cos(x*.05+t*.7)) for x in range(650,1195)]
   d.line(pts,fill=(190,202,132),width=3);text(85,530,'CARRIER FOUND  /  02:11',20,grey)
  elif sc==2:
   u=t-4;text(84,98,'02    /    PAPER TAPE',22,orange);text(83,153,'Five packets. Two forgeries.',59,paper,'Georgia')
   for k,bits in enumerate(['01010','10100','01101','10010','00010']):
    x=55+k*244-int(23*u); y=294;d.rectangle((x,y,x+238,y+176),fill=(196,181,148))
    for z in range(10):
     for yy in [y+12,y+163]:d.ellipse((x+6+z*24,yy-3,x+12+z*24,yy+3),fill=ink)
    text(x+12,y+29,f'RX   02:{11+k*7:02}',17,ink)
    for z,bit in enumerate(bits):
     xx=x+24+z*44;d.ellipse((xx-11,y+80,xx+11,y+102),fill=ink if bit=='1' else (177,162,131))
    if u>2.3 and k in [2,4]:line((x+14,y+134),(x+205,y+120),(145,56,32),4)
   text(84,549,'COUNT THE HOLES. KEEP THE EVEN PACKETS.',20,grey)
  elif sc==3:
   u=t-9; text(83,147,'03    /    COMBINATION',22,orange);text(80,210,'One click',77,paper,'Georgia');text(80,300,'left.',95,paper,'Georgia')
   dial(910+int(11*u),390,225+5*u, -150+140*(1-math.exp(-u*.7)));text(84,548,'ISOLATED CHANNEL    /    MK. I',20,grey)
  else:
   text(640,157,'FIELD ARCHIVE     /     CASE 001',20,orange,anchor='ma');text(640,220,'Crack the Enigma.',105,paper,'Georgia','ma');line((425,392),(855,392),grey);text(640,436,'THE LAST TRANSMISSION',27,paper,anchor='ma');text(640,492,'PLAY THE PRACTICE CASE',17,orange,anchor='ma')
  trim(t,sc);im=Image.fromarray(np.uint8(np.clip(np.asarray(im).astype(np.int16)+np.roll(noise,i%40,0),0,255)));buf=io.BytesIO();im.save(buf,'JPEG',quality=88);proc.stdin.write(buf.getvalue())
 proc.stdin.close();sys.exit(proc.wait())
