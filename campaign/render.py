"""Render the 30-second film from the repository root using Pillow, numpy and FFmpeg.
Pass preview to render the review sheet. Set NEAR_FONT to a bold TrueType font to override the macOS default."""
from PIL import Image, ImageDraw, ImageFont,ImageFilter
import numpy as np,sys,os,subprocess
from functools import lru_cache
from math import pi,sin,cos
W,H=1920,1080
ivory='#f8fbf9';dark='#071b17';mint='#89f6c4';green='#00765c'
def unit(v):return min(1,max(0,v))
def ease(v):return 1-(1-unit(v))**4
def ramp(v):return (1-cos(pi*unit(v)))/2
def blend(a,b,k):return a+(b-a)*k
def color(c):return np.array(list(bytes.fromhex(c[1:])))
@lru_cache(None)
def bg(name):
    c1,c2={'night':('#115341','#030e0d'),'day':('#ffffff','#e3f1eb'),'purple':('#463b76','#0c0a19'),'bright':('#d3ffeb','#66e4ad')}[name]
    y,x=np.mgrid[:H,:W]
    k=np.clip(1-np.hypot(x-W*.72,y-H*.42)/1350,0,1)[:,:,None]**1.6
    noise=np.random.default_rng(92).normal(0,1,(H,W,1))
    return Image.fromarray(np.clip(color(c1)*k+color(c2)*(1-k)+noise,0,255).astype('uint8'))
@lru_cache(160)
def label(text,size,fill):
    font=ImageFont.truetype(os.getenv("NEAR_FONT","/System/Library/Fonts/HelveticaNeue.ttc"),size,index=0 if os.getenv("NEAR_FONT") else 1)
    im=Image.new('RGBA',(int(size*len(text)*1.4),size*2))
    d=ImageDraw.Draw(im)
    pos=0
    for c in text:
        d.text((pos,0),c,font=font,fill=fill)
        pos+=font.getlength(c)-size*(.041 if size>64 else .016)
    return im.crop(im.getbbox())
def paste(im,asset,x,y,w=None,alpha=1,angle=0):
    if alpha<=0:return
    if w is not None:
        if w<1:return
        asset=asset.resize((int(w),max(1,round(w*asset.height/asset.width))),Image.Resampling.BILINEAR)
    if angle:asset=asset.rotate(angle,expand=True,resample=Image.Resampling.BILINEAR)
    mask=asset.getchannel('A')
    if alpha<1:mask=mask.point(lambda i:i*alpha)
    im.paste(asset,(round(x-asset.width/2),round(y-asset.height/2)),mask)
def title(im,txt,x,y,size,fill,t=1,left=False,scale=1):
    if t<=0:return
    stamp=label(txt,size,fill)
    k=ease(t/.48)
    w=stamp.width*scale
    paste(im,stamp,x+(w/2 if left else 0),y+80*(1-k),w,unit(t/.22))
def handset(name):
    # Use screen area from a real 1080 x 2400 emulator capture, inside a custom machined rim.
    shot=Image.open('campaign/'+name+'.png').convert('RGB').crop((0,96,1080,2274))
    im=Image.new('RGBA',(1160,2280))
    d=ImageDraw.Draw(im)
    for x,y,h in [(1137,583,300),(8,367,143),(8,552,230)]:
        d.rounded_rectangle((x,y,x+14,y+h),7,'#61716b')
    for i,c in [(12,'#151e1d'),(15,'#c9d0cd'),(19,'#606b67'),(23,'#192320'),(27,'#050808')]:
        d.rounded_rectangle((i,i,1160-i,2280-i),154-i,c)
    mask=Image.new('L',shot.size)
    ImageDraw.Draw(mask).rounded_rectangle((0,0,1079,2177),114,255)
    im.paste(shot,(40,51),mask)
    d.ellipse((513,68,547,102),'#111416')
    return im
phones={k:handset(k) for k in ['home','group','maya','arjun','private']}
def phone(im,k,x,y,width,a=0):
    paste(im,phones[k],x,y,width,1,a)
def rings(im,x,y,t,light=False):
    d=ImageDraw.Draw(im,'RGBA')
    for i in range(6):
        r=(i*151+t*78)%906
        d.ellipse((x-r,y-r,x+r,y+r),outline=(20,108,79,int(90*(1-r/906))) if light else (136,255,197,int(120*(1-r/906))),width=3)
def balloonSurface():
    y,x=np.mgrid[-1:1:1300j,-1:1:1150j]
    x=x/(.94-.15*y)
    v=1-x*x-y*y
    z=np.sqrt(np.maximum(0,v))
    lam=np.clip(-x*.48-y*.64+z*.48,0,1)
    channels=np.stack([158+94*lam+33*z,4+49*lam,21+41*lam],-1)
    def spec(a,b,c,d):return np.exp(-(((x-a)/c)**2+((y-b)/d)**2))
    shine=spec(-.36,-.61,.11,.18)*.72+spec(-.48,-.53,.025,.12)*.55+spec(.74,.25,.08,.42)*.22+spec(-.37,-.48,.42,.39)*.15
    rim=(1-z)**3
    rgb=channels+(255-channels)*(shine+.52*rim)[:,:,None]
    return Image.fromarray(np.dstack([rgb,v.clip(0,.01)*25500]).clip(0,255).astype('uint8'))
ball=balloonSurface()
def balloon(im,x,y,w,t):
    base=y+w*.56
    d=ImageDraw.Draw(im)
    d.line([(x+.048*w*sin(i/80+t*2)*min(i/140,1),base+i) for i in range(0,1500,4)],fill='#b58981',width=max(1,int(w/200)))
    d.polygon([(x,base-10),(x-.036*w,base+.03*w),(x+.036*w,base+.03*w)],'#ba1b20')
    paste(im,ball,x,y,w)
def bubble(im,txt,x,y,size,fill,ink,t):
    if t<=0:return
    a=label(txt,size,ink)
    w=a.width+size;h=int(size*1.9)
    im2=Image.new('RGBA',(w,h))
    d=ImageDraw.Draw(im2);d.rounded_rectangle((0,0,w-1,h-1),int(size*.77),fill)
    paste(im2,a,w/2,h/2)
    paste(im,im2,x,y+60*(1-ease(t/.35)),w*(.78+.22*ease(t/.35)),unit(t/.16))
def frame(t):
    if t<4:
        im=bg('night').copy()
        # Signal bars lose height in sequence.
        d=ImageDraw.Draw(im)
        for i in range(4):
            height=(56+39*i)*(1-.91*ramp((t-.44-(3-i)*.22)/.34))
            d.rounded_rectangle((859+i*54,365-height,899+i*54,365),8,mint)
        title(im,'No signal.',960,520,155,ivory,t-.08)
        title(im,'Still together.',960,710,155,mint,t-1.45)
        if t>3.32:
            r=1300*ramp((t-3.32)/.68)
            d.ellipse((960-r,540-r,960+r,540+r),mint)
    elif t<7:
        s=t-4;im=bg('bright').copy()
        rings(im,1380,532,s,True)
        phone(im,'home',1370,660+935*(1-ease(s/.7)),595+29*s,-7+2*s)
        title(im,'NearTalk',142,380,158,dark,s,True)
        title(im,'Chat over Bluetooth.',148,562,70,green,s-.42,True)
        title(im,'No Wi-Fi or data needed.',150,660,51,dark,s-.67,True)
    elif t<12:
        s=t-7;im=bg('day').copy()
        title(im,'Group chat',135,181,82,dark,s,True)
        title(im,'Maya, Sam & Arjun',140,280,40,green,s-.16,True)
        bubble(im,'Where are you?',520,473,65,green,ivory,s-.34)
        bubble(im,'By the main stage',777,652,60,'#ffffff',dark,s-1.5)
        bubble(im,'Look for the red balloon',675,825,61,'#ffffff',dark,s-2.95)
        balloon(im,1500+40*sin(1.6*s),blend(1460,435,ease((s-2.82)/1.55))+40*sin(s*2),493,s)
    elif t<16:
        s=t-12;im=bg('night').copy()
        rings(im,960,540,s)
        for i,(k,x,a) in enumerate([('maya',465,8),('group',1455,-8),('arjun',960,0)]):
            phone(im,k,blend(960,x,ease((s-.1)/.9)),(538 if i==2 else 591)+1050*(1-ease((s-.084*i)/.64))-s*8,(470 if i==2 else 408)+s*6,a)
        balloon(im,1270+30*sin(2*s),1200-540*s,300,s)
    elif t<20:
        s=t-16;im=bg('purple').copy()
        phone(im,'private',510,975-45*s+925*(1-ease(s/.77)),837,-4+1.7*s)
        title(im,'Just you',1040,392,133,ivory,s+.02,True)
        title(im,'and me.',1040,536,133,'#c7baff',s-.46,True)
        title(im,'End-to-end encrypted',1044,708,53,ivory,s-.96,True)
        title(im,'private chats.',1044,778,53,ivory,s-1.10,True)
    elif t<23:
        s=t-20;im=bg('day').copy()
        d=ImageDraw.Draw(im)
        for i in range(3):
            x=390+570*i; k=ease((s-i*.27)/.4)
            if i<2:d.line((x,359,x+570*ease((s-.23-.4*i)/.62),359),fill='#71dbab',width=12)
            r=95*k
            d.ellipse((x-r,359-r,x+r,359+r),fill=['#073c2f','#00765c','#073c2f'][i])
            title(im,'MSA'[i],x,357,80,ivory,s-.27*i)
        for i in range(2):
            x=390+570*i+570*ramp((s-.3-.48*i)/.48)
            if .3+.48*i<s<.78+.48*i:d.ellipse((x-22,337,x+22,381),fill=green)
        title(im,'One extra hop.',960,648,132,dark,s-.38)
        title(im,'With a nearby Android relay.',960,803,56,green,s-.86)
    elif t<26:
        s=t-23;im=bg('bright').copy()
        rings(im,1365,523,s,True)
        balloon(im,1375+32*sin(2*s),blend(1350,465,ease(s/1.02))-s*25,538,s)
        bubble(im,'I see you!',620,535,127,dark,ivory,s-.38)
    else:
        s=t-26;im=bg('night').copy()
        paste(im,logo,960,245,174*ease(s/.54))
        title(im,'NearTalk',960,467,182,ivory,s-.12)
        title(im,'Talk nearby. Even offline.',960,636,70,mint,s-.4)
        title(im,'Get the Android preview on GitHub',960,831,46,ivory,s-.7)
        title(im,'praveenchourasia01.github.io/NearTalk',960,905,37,'#add5c8',s-.8)
    return im
logo=Image.open('public/icon-512.png').convert('RGBA')
mask=Image.new("L",logo.size)
ImageDraw.Draw(mask).rounded_rectangle((0,0,511,511),146,255)
logo.putalpha(mask)
os.makedirs('artifacts',exist_ok=True)
if 'preview' in sys.argv:
    sheet=Image.new('RGB',(1440,1080))
    for i,t in enumerate([.95,2.6,5.8,8.2,11.4,13.75,15.2,18,21.9,24.6,27.3,29.9]):
        sheet.paste(frame(t).resize((480,270)),(i%3*480,i//3*270))
    sheet.save('artifacts/storyboard.jpg',quality=94)
else:
    import score
    proc=subprocess.Popen(['ffmpeg','-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s','1920x1080','-r','30','-i','-','-i','artifacts/score.wav','-c:v','libx264','-crf','17','-preset','fast','-pix_fmt','yuv420p','-c:a','aac','-b:a','192k','-movflags','+faststart','artifacts/NearTalk-30s.mp4'],stdin=subprocess.PIPE)
    for i in range(900):
        im=frame(i/30)
        if i==170:im.save('website/poster.jpg',quality=93)
        proc.stdin.write(im.tobytes())
    proc.stdin.close()
    if proc.wait():raise RuntimeError('encode failed')
