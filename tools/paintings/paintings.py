"""Paints the pictures of the menus (assets/menu) from what scenes.py and figures.py have taken. All of them, or only some:  python paintings.py maps back_castle"""
import sys, warnings; warnings.filterwarnings('ignore')
from paint import *
import os, pathlib
ROOT=pathlib.Path(__file__).resolve().parents[2]; R=(os.environ.get('BF_RAW') or str(ROOT/'assets/incoming/menu'))+'/'; O=str(ROOT/'assets/menu')+'/'; os.makedirs(O, exist_ok=True)
W,H=1280,576
def bg(n, cx=.5, cy=.5, zoom=1., w=W, h=H): return arr(fit(Image.open(R+n+'.png'), w, h, cx, cy, zoom))
def cut(n): return Image.open(R+n+'.png').convert('RGBA')
def out(n, a, q=72): img(a).save(O+n+'.webp', quality=q, method=6)
ORANGE=(1.,.5,.18); CYAN=(.3,.85,1.); GOLDC=(1.,.78,.4)
def battle():
    a=bg('battle1',.5,.6,1.08); a=light(a,.62,.32,.75,ORANGE,.55); a=blur(a,1.2)*.9
    a=put(a,cut('v_red5'),.80,1.12,.86,(.5,.12,.05),.12,flip=True); a=put(a,cut('k_franks_h_leap3'),.30,1.16,1.12,(.45,.2,.1),.08)
    a=light(a,.55,.62,.35,ORANGE,.35); a=finish(a,3.4,vig=.5); return embers(a,90,ORANGE,4)
def skirmish():
    a=bg('skirmish0',.5,.45,1.05); a=light(a,.62,.35,.6,ORANGE,.5); a=light(a,.25,.4,.4,ORANGE,.4); a=put(a,cut('k_franks_h_idle'),.24,1.35,1.32,(.4,.12,.06),.12)
    a=finish(a,3.4,vig=.5); return embers(a,120,ORANGE,7)
def castle():
    a=bg('castle0',.4,.3,1.04); a=light(a,.12,.3,.8,GOLDC,.4); a=finish(a,3.4,vig=.42); return a
def survival():
    a=bg('survival0',.5,.5,1.05); a=a*np.array([.8,.85,1.05],np.float32); a=light(a,.52,.42,.4,ORANGE,.55); a=light(a,.05,.5,.35,ORANGE,.5); a=light(a,.96,.5,.35,ORANGE,.45)
    a=put(a,cut('k_franks_w_chain4'),.27,1.22,1.18,(.1,.16,.4),.15); a=light(a,.3,.5,.55,(.5,.7,1.),.3); a=light(a,.325,.12,.32,CYAN,.75); a=finish(a,3.4,vig=.55); return embers(a,90,ORANGE,9,top=.3)
def skyfall():
    a=bg('skyfall1',.5,.4,1.04); a=light(a,.45,.45,.5,CYAN,.35); a=put(a,cut('q_captain2'),.78,1.02,.92,(.1,.35,.5),.12); a=put(a,cut('k_franks_h_idle'),.23,1.3,1.2,(.1,.2,.35),.15)
    a=finish(a,3.4,vig=.5); return embers(a,60,CYAN,5)
def online():
    a=bg('m60',.5,.5,1.05); a=blur(a,2)*.8; a=light(a,.5,.4,.7,GOLDC,.55); a=put(a,cut('v_red4'),.72,1.25,1.2,(.5,.1,.05),.08,flip=False); a=put(a,cut('k_franks_h_leap3'),.28,1.22,1.2,(.1,.14,.4),.08,flip=True)
    a=light(a,.5,.28,.3,(1.,.9,.6),.9); a=finish(a,3.4,vig=.5); return embers(a,130,GOLDC,11,x0=.3,x1=.7)
def warlord():
    a=bg('skirmish1',.5,.45,1.05); a=blur(a,1.5)*.85; a=light(a,.5,.45,.7,ORANGE,.5); a=put(a,cut('v_blackknight0'),.70,1.18,1.14,(.4,.08,.04),.1); a=put(a,cut('v_warlord0'),.42,1.12,1.18,(.4,.1,.05),.08)
    a=finish(a,3.4,vig=.5); return embers(a,150,ORANGE,13)
def skychapter():
    a=bg('m70',.5,.4,1.05); a=light(a,.3,.5,.4,CYAN,.35); a=light(a,.7,.5,.4,CYAN,.3); a=put(a,cut('q_captain0'),.6,1.05,1.0,(.08,.2,.45),.12); a=finish(a,3.4,vig=.5); return embers(a,70,CYAN,15)
ALL=dict(back_battle=battle,back_skirmish=skirmish,back_castle=castle,back_survival=survival,back_sky=skyfall,back_online=online,back_camp0=warlord,back_camp1=skychapter)
FONT='/System/Library/Fonts/Supplemental/Georgia Bold.ttf'
def small(a, w, h): return arr(img(a).resize((w, h), Image.LANCZOS))
def save(n, a, w, h, q=78): img(small(a, w, h)).save(O+n+'.webp', quality=q, method=6)
def night(a):
    """At night the far hills must not shine like at noon."""
    h=a.shape[0]; y=np.linspace(0,1,h,dtype=np.float32)[:,None,None]; k=np.clip((.5-y)*6,0,1)*np.clip((a[...,:1]-a[...,2:]+.08)*5,0,1); return a*(1-k)+(lum(a)*np.array([.32,.42,.66],np.float32))*k
def maps():
    for k,n,cx,cy,z in (('riverlands','map_riverlands0',.5,.85,1.32),('highland','map_highland0',.6,.35,1.25),('forest','map_forest0',.35,.35,1.2),('sea','map_sea0',.5,.75,1.4)):
        a=bg(n,cx,cy,z,960,400); a=finish(a,2.6,vig=.35,con=1.15,sat=1.2); save('map_'+k,a,480,200)
    a=bg('ink0',.5,.5,1.35,960,400); a=np.clip((a-.36)*1.75+.42,0,1)*np.array([1.06,.95,.74],np.float32); im=img(a).convert('RGBA'); L=Image.new('RGBA',im.size); d=ImageDraw.Draw(L)
    from PIL import ImageFont
    f=ImageFont.truetype(FONT,215) if os.path.exists(FONT) else ImageFont.load_default(); d.text((480,140),'?',font=f,fill=(74,38,14,235),anchor='mm'); a=arr(Image.alpha_composite(im,L)); a=finish(a,2.2,vig=.6,con=1.05,sat=1.1); save('map_random',a,480,200)
PEOPLE=dict(franks=('q_crusader0',(.16,.3,.85),.44,1.24,1.18),romans=('q_legion0',(.8,.12,.08),.5,1.5,1.42),chinese=('q_repeater0',(.85,.62,.1),.5,1.62,1.56),norse=('q_berserker1',(.12,.5,.18),.47,1.42,1.62),mongols=('q_khanguard0',(.9,.4,.08),.46,1.3,1.24),skyborn=('q_captain1',(.08,.55,.7),.47,1.2,1.12))
def ground(col, w, h, seed, src='m60'):
    a=bg(src,.5,.35,1.4,w,h); a=blur(a,9); l=lum(a); c=np.array(col,np.float32); a=l*c*1.25+.02; a=light(a,.5,.36,.95,np.clip(c*1.1+.16,0,1),.85); return a
def bright(im, k):
    q=np.asarray(im,np.float32)/255; c=1-(1-np.clip(q[...,:3],0,1))**k; return Image.fromarray((np.dstack([c,q[...,3:]])*255+.5).astype(np.uint8),'RGBA')
def people():
    for i,(k,(n,c,x,y,h)) in enumerate(PEOPLE.items()):
        a=ground(c,600,480,i); a=put(a,bright(cut(n),1.75 if k=='romans' else 1.2),x,y,h); a=finish(a,2.6,vig=.4,con=1.12,sat=1.12); save('people_'+k,a,240,192)
def heroes():
    for i,k in enumerate(('franks','romans','chinese','norse','mongols')):
        c=PEOPLE[k][1]
        for t,n,x,y,h in (('hero',f'k_{k}_h_idle',.125,2.02,1.98),('wizard',f'k_{k}_w_idle',.20,2.16,2.42)):
            a=ground(c,900,360,i,'m70' if t=='wizard' else 'm60')*.9; a=light(a,.17,.4,.9,(.45,.75,1.) if t=='wizard' else (1.,.72,.4),.5); a=put(a,cut(n),x,y,h)
            if t=='wizard': a=light(a,.32,.12,.35,CYAN,.5)
            a=finish(a,2.8,vig=.35,con=1.14); save(f'{t}_{k}',a,480,192)
# the power heroes: which picture (figures.py champs), its colour of light, how it stands on the wide button, and for the title page
OWN=dict(franks=('o_franks_sunfall0',(1.,.78,.35),.30,2.05,2.0,False),romans=('o_romans_fault0',(1.,.42,.14),.30,2.1,2.05,False),chinese=('o_chinese_ember0',(1.,.5,.14),.30,1.72,1.62,False),norse=('o_norse_axethrow1',(.45,.8,1.),.30,1.95,1.95,False),mongols=('o_mongols_gale0',(.75,.92,1.),.30,2.35,2.3,False))
OWN_STAND=dict(franks=('o_franks_sunfall0',False),romans=('o_romans_fault0',False),chinese=('o_chinese_ember3',True),norse=('o_norse_axethrow2',False),mongols=('o_mongols_gale0',False))
def owns():
    for i,(k,(n,c,x,y,h,fl)) in enumerate(OWN.items()):
        a=ground(PEOPLE[k][1],1500,330,i+7,'m60'); a=light(a,x,.3,1.7,c,.75); a=light(a,.62,.9,1.2,c,.25); a=put(a,bright(cut(n),1.35 if k=='romans' else 1.12),x,y,h,flip=fl); a=embers(a,120,c,i+3,size=3.); a=finish(a,2.8,vig=.35,con=1.14); save('own_'+k,a,720,158)
def missions():
    J=dict(_0=('m00',.45,.55,1.15,0),_1=('m11',.6,.6,1.1,0),_2=('m21',.5,.55,1.3,0),_3=('m32',.3,.4,1.2,0),_4=('m40',.5,.6,1.35,0),_5=('m50',.5,.35,1.05,0),_6=('m61',.55,.55,1.25,0),_7=('m71',.3,.6,1.35,1),_8=('m80',.55,.4,1.3,1),_9=('m90',.55,.5,1.4,0),_10=('m101',.5,.35,1.15,0),_11=('m110',.6,.4,1.2,0))
    for k,(n,cx,cy,z,nt) in J.items():
        if not os.path.exists(R+n+'.png'): print('missing',n); continue
        a=bg(n,cx,cy,z,960,360); a=night(a) if nt else a
        if k=='_7': a=light(a,.13,.45,.8,CYAN,.35)
        if k=='_8': a=light(a,.5,.25,.7,CYAN,.3)
        a=finish(a,2.8,vig=.4,con=1.14,sat=1.15); save('mission'+k,a,480,180)
def modes():
    for k,cx,cy,z in (('battle',.3,.35,1.35),('skirmish',.35,.1,1.25),('castle',.6,.25,1.3),('survival',.3,.1,1.35),('sky',.75,.15,1.45),('camp0',.45,.05,1.3),('camp1',.62,.05,1.25)):
        im=Image.open(O+'back_'+k+'.webp').convert('RGB'); im=fit(im,480,300,cx,cy,z).resize((240,150),Image.LANCZOS); im.save(O+'mode_'+k+'.webp',quality=78,method=6)
def strips():
    a=bg('battle3',.55,.55,1.15,1200,300); a=light(a,.55,.3,.9,ORANGE,.4); a=put(a,cut('k_franks_h_leap3'),.80,1.7,1.95,(.4,.2,.1),.06,flip=True); a=finish(a,2.8,vig=.3); save('go_play',embers(a,70,ORANGE,3),640,160)
    a=bg('skirmish1',.6,.42,1.3,1200,300); a=blur(a,1.4)*.85; a=light(a,.7,.4,1.1,ORANGE,.5); a=put(a,cut('v_warlord0'),.74,2.25,2.35,(.4,.1,.05),.06); a=put(a,cut('v_blackknight1'),.90,2.0,2.05,(.4,.08,.04),.12); a=finish(a,2.8,vig=.3); save('go_camp',embers(a,90,ORANGE,6),640,160)
    a=bg('m60',.5,.4,1.3,1200,300); a=blur(a,2)*.75; a=light(a,.755,.4,1.1,GOLDC,.6); a=put(a,cut('v_red4'),.87,1.95,2.0,(.5,.1,.05),.06); a=put(a,cut('k_franks_h_leap3'),.63,1.9,2.0,(.1,.14,.4),.06,flip=True); a=light(a,.755,.35,.5,(1.,.9,.6),.9); a=finish(a,2.8,vig=.3); save('go_online',embers(a,80,GOLDC,8,x0=.5),640,160)
    a=bg('tutorial1',.55,.55,1.1,1200,300); a=light(a,.7,.2,.9,GOLDC,.35); a=finish(a,2.8,vig=.3,con=1.1); save('go_learn',a,640,160)
def bleed(im):
    """Colour runs out over the edge of a cut-out, so painting it leaves no dark seam."""
    q=np.asarray(im,np.float32)/255; m=q[...,3:]; c=q[...,:3]; out=c*m; w=m.copy()
    for r in (2,6,18,50):
        b=arr(img(c*m).filter(ImageFilter.GaussianBlur(r))); k=blur(m[...,0],r)[...,None]; f=b/np.maximum(k,1e-3); g=(1-w)*np.clip(k*8,0,1); out=out+f*g; w=w+g
    return out+(1-w)*.1, m
def stands():
    """The figures of the title page: free-standing, one pair for each people."""
    for k in ('franks','romans','chinese','norse','mongols'):
        for t,n,h,fl in (('own',OWN_STAND[k][0],1000,OWN_STAND[k][1]),('hero',f'k_{k}_h_leap'+('4' if k=='mongols' else '5'),1000,True),('wizard',f'k_{k}_w_chain4',1000,False)):
            c=cut(n); c=c.crop(c.getbbox()); c=c.transpose(Image.FLIP_LEFT_RIGHT) if fl else c; P=12; b=Image.new('RGBA',(c.width+2*P,c.height+2*P)); b.paste(c,(P,P)); c=b.resize((round(b.width*h/b.height),h),Image.LANCZOS)
            a,m=bleed(c); a=kuwahara(a,2.6); a=relief(a,.3); a=tone(a,con=1.1,sat=1.12); a=canvas(a,.018)
            r=Image.fromarray((np.dstack([np.clip(a,0,1),blur(m[...,0],.7)[...,None]])*255+.5).astype(np.uint8),'RGBA'); r.save(O+f'stand_{t}_{k}.webp',quality=76,method=6,alpha_quality=80); print(n,r.size,os.path.getsize(O+f'stand_{t}_{k}.webp')//1024)
def goon():
    a=bg('m21',.5,.5,1.05,1200,300); a=light(a,.7,.2,1.1,GOLDC,.4); a=finish(a,2.8,vig=.3); save('go_on',a,640,160)
ALL2=dict(goon=goon,stands=stands,maps=maps,people=people,heroes=heroes,owns=owns,missions=missions,modes=modes,strips=strips)
if __name__=='__main__':
    for n in (sys.argv[1:] or [*ALL, *ALL2]): ALL2[n]() if n in ALL2 else out(n, ALL[n]())
