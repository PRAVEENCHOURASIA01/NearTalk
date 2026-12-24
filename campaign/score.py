"""NearTalk • original 120 bpm score. Run via render.py."""
import numpy as np, wave
from math import pi
rate=48000
audio=np.zeros((30*rate,2))
rng=np.random.default_rng(21)
def place(start,x,pan=0):
    i=round(start*rate)
    if i>=len(audio):return
    n=min(len(x),len(audio)-i)
    audio[i:i+n]+=x[:n,None]*np.sqrt([1-pan,1+pan])
def clock(d):return np.arange(int(d*rate))/rate
def key(start,note,level,pan=0,kind='bell',dur=1.6):
    t=clock(dur)
    p=440*2**((note-69)/12)*2*pi*t
    if kind=='pad':
        x=(np.sin(p)+.42*np.sin(p*1.003)+.19*np.sin(p*2.001)+.065*np.sin(p*3.003))
        x*=np.minimum(1,t*3)*np.minimum(1,(dur-t)*1.8)
    elif kind=='bass':
        x=(np.sin(p)+.33*np.sin(2*p)+.11*np.sin(3*p))*np.minimum(1,t*90)*np.exp(-3*t)
    else:
        x=np.sin(p+.62*np.sin(2*p)*np.exp(-12*t))+.24*np.sin(2.004*p)+.09*np.sin(4.01*p)*np.exp(-18*t)
        x*=np.minimum(t*240,1)*np.exp(-4*t)
    x*=np.minimum(1,(dur-t)*15)*level
    place(start,x,pan)
    if kind=='bell':
        for k in range(1,5):place(start+.375*k,x*(.29**k),(-1)**k*.55)
chords=[(38,[54,57,61,64]),(33,[52,56,59,61]),(40,[56,59,62,66]),(35,[54,57,61,62])]
for n in range(15):
    root,ch=chords[n%4]
    a=n*2
    for i,m in enumerate(ch):key(a,m,.029 if n<2 else .043,(i-1.5)*.34,'pad',2.45)
    if 2<=n<13:
        for k in [0,.75,1.5]:key(a+k,root+(12 if k==.75 else 0),.22,0,'bass',.48)
        for k in [0,1,1.75] if n%2 else [0,1]:
            t=clock(.32)
            place(a+k,np.sin(2*pi*(49*t+2.3*(1-np.exp(-49*t))))*.63*np.exp(-14*t)*np.minimum(t*700,1))
        for k in [.5,1.5]:
            t=clock(.16)
            x=rng.normal(size=len(t))
            place(a+k,(.069*(x-np.roll(x,2))+.13*np.sin(t*2*pi*182))*np.exp(-30*t))
        for i in range(8):
            t=clock(.11)
            x=rng.normal(size=len(t))
            place(a+.25*i,(x-np.roll(x,1))*.044*np.exp(-t*(42 if i%2 else 90)),(-1)**i*.34)
    pattern=[(0,1),(.375,3),(.75,2),(1.25,0),(1.5,1)] if n%2==0 else [(0,2),(.5,1),(.875,2),(1.25,3)]
    if n<2:pattern=pattern[:1]
    if n>=13:pattern=[(0,0),(.25,1),(.5,3)] if n==13 else [(0,2)]
    for k,i in pattern:key(a+k,ch[i]+12,.127+(i%2)*.017,.38*np.sin(n+i))
for start in [1,2,3.5,7,8.5,10,11.5,14,16,18,19,21,22.5,26]:
    t=clock(.17)
    place(start,.105*np.sin(2*pi*(510*t-3*(1-np.exp(-70*t))))*np.exp(-28*t)*np.minimum(1,500*t))
for a in [4,7,12,16,20,23,26]:
    t=clock(.62)
    x=rng.normal(size=len(t))
    place(a-.47,np.convolve(x,np.ones(12)/12,'same')*.16*np.sin(pi*t/.62)**4,-.25)
audio=np.tanh(audio*1.32)
audio[-48000:]*=np.linspace(1,0,48000)[:,None]
with wave.open('artifacts/score.wav','wb') as f:
    f.setparams((2,2,rate,0,'NONE','NONE'))
    f.writeframes((audio*31000).astype('<i2').tobytes())
