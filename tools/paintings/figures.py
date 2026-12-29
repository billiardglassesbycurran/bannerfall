"""Cuts the figures of the menu paintings out of the game: both heroes in the colours of every people, each people's own soldier, the villains."""
from studio import *
import sys
which=sys.argv[1:]
WARM="{keep:V.fig(),key:['#ffe6c4',3.0,-.75,.6],rim:['#ff8f34',7.5,2.45,.4],rim2:['#6aa8ff',4.2,-2.5,.3],fill:['#8fa8e0',.7,.6,.1],amb:['#8aa0d0',.45,'#3a241a'],env:.55,exp:1.1}"
FIG="()=>{V.fig=()=>{const f=bannerfall.pov.fig;return [f.mesh,...(f.cape?.meshes||[])]}}"
def enter(g, t, team=0): g.js("([t,m])=>{const g=bannerfall.game,x=g.hero.x||128;const [a,b]=window.SP||(window.SP=V.open(12));const u=window.U=V.put(m,t,a,b,0);bannerfall.enterPOV(u)}",[t,team]); g.wait(1.6)
def snap(g, name, w, h, near, light=WARM): g.js("()=>{%s}"%near); save(g.js("()=>V.cut(%d,%d,%s)"%(w,h,light)), RAW+name+'.png')
if not which or 'heroes' in which:
    for c,e in (('franks','romans'),('romans','franks'),('chinese','franks'),('norse','franks'),('mongols','franks')):
        with stage(f'play=skirmish,1,{c},{e}&god', size=(700,700), dpr=1) as g:
            g.js(MOOD); g.js(CUT); g.js(FIG)
            enter(g,'hero'); N="V.near(U,5.4,.75,%s,1.36,36)"
            snap(g,f'k_{c}_h_idle',1100,1300,N%.45)
            for i,(sp,ang) in enumerate((('leap',.45),('spin',.45))):
                g.js("()=>{U.spec='%s';U.specAt=bannerfall.game.time}"%sp)
                for k in range(8): g.wait(.05); snap(g,f'k_{c}_h_{sp}{k}',1100,1300,N%ang)
                g.wait(2)
            enter(g,'wizard'); snap(g,f'k_{c}_w_idle',1100,1300,N%-.4)
            for sp in ('fireball','chain'):
                g.js("()=>{U.spec='%s';U.specAt=bannerfall.game.time}"%sp)
                for k in range(8): g.wait(.07); snap(g,f'k_{c}_w_{sp}{k}',1100,1300,N%-.4)
                g.wait(2)
if not which or 'villain' in which:
    with stage('play=skirmish,1,franks,romans&god', size=(700,700), dpr=1) as g:
        g.js(MOOD); g.js(CUT); g.js(FIG)
        for t in ('warlord','blackknight','chief'):
            enter(g,t,1); 
            for i,a in enumerate((.45,-.45)): snap(g,f'v_{t}{i}',900,900,f"V.near(U,3.6,1.5,{a},1.45,34)")
        enter(g,'hero',1)
        g.js("()=>{U.spec='leap';U.specAt=bannerfall.game.time}")
        for k in range(8): g.wait(.05); snap(g,f'v_red{k}',1000,1100,"V.near(U,5,.9,-.6,1.3,34)")
L=WARM.replace("keep:V.fig()","keep:V.crew()")
CREW="()=>{V.crew=()=>bannerfall.scene.children.filter(c=>c.renderOrder===2&&c.visible)}"
JOBS=(('romans','franks','legion',((.45,2.7,1.7,1.6),(-.5,2.7,1.7,1.6))),('chinese','franks','repeater',((.45,2.7,1.7,1.5),(-.5,2.7,1.7,1.5))),('franks','romans','crusader',((.6,4.6,2.2,2.15),(-.55,4.6,2.2,2.15),(.3,4.6,2.0,2.1))),
      ('mongols','franks','khanguard',((.6,4.6,2.2,2.15),(-.55,4.6,2.2,2.15),(.3,4.6,2.0,2.1))),
      ('norse','franks','berserker',((.5,2.7,1.7,1.55),(-.5,2.7,1.7,1.55),(.15,2.7,1.5,1.55))),
      ('skyborn','franks','captain',((.5,3.0,1.7,1.7),(-.5,3.0,1.7,1.7),(.2,3.6,1.5,1.6))),
      ('skyborn','franks','trooper',((.5,3.0,1.7,1.7),(-.5,3.0,1.7,1.7),(.2,3.6,1.5,1.6))))
if not which or 'people' in which:
    for c,e,t,V_ in JOBS:
        with stage((f'play=sky,1,{c},{e}&god' if c=='skyborn' else f'play=skirmish,1,{c},{e}&god'), size=(700,700), dpr=1) as g:
            g.js(MOOD); g.js(CUT); g.js(CREW)
            g.js("(t)=>{const [a,b]=V.open(14);window.U=V.put(0,t,a,b,0);if(t==='khanguard'||t==='berserker'){const e=V.put(1,'spear',a+1,b+6,Math.PI)}V.look(a+1,1.8,b+5,a,1.4,b,36)}",t); g.wait(2.2)
            for i,(a,d,h,l) in enumerate(V_):
                g.js(f"()=>{{V.near(U,{d},{h},{a},{l},32)}}"); g.wait(.25); save(g.js("()=>{const c=bannerfall.camera,f=c.far;c.far=11;try{return V.cut(900,900,%s)}finally{c.far=f;c.updateProjectionMatrix()}}"%L), RAW+f'q_{t}{i}.png')
            print(t, len(g.errors))
# the power hero of each people: one at a time (`figures.py champs norse`) or all of them. A pose = (special attack, seconds after it began, how often)
CHAMPS={'franks':('romans','dawnwarden',{'charge':.1,'dawn':.3,'sunfall':.3}),'romans':('franks','hammerlord',{'hammerfall':.2,'rampart':.3,'fault':.25}),'chinese':('franks','emberdancer',{'ember':.1,'lanterns':.3,'fan':.15}),
        'norse':('franks','thunderaxe',{'axethrow':.1,'clap':.3,'rage':.2}),'mongols':('franks','galerider',{'volley':.2,'gale':.3,'tailwind':.15})}
if 'champs' in which:
    for c in (which[1:] or CHAMPS):
        e,t,P=CHAMPS[c]; ride=t=='galerider'; ang=.5; N=f"V.near(U,{8.4 if ride else 5.4},{1.6 if ride else .7},%s,{2.0 if ride else 1.75 if c=='romans' else 1.45},{38 if ride else 44 if c=='romans' else 38})"
        with stage(f'play=skirmish,1,{c},{e}&god&hero=hero', size=(700,700), dpr=1) as g:
            g.js(MOOD); g.js(CUT)
            if ride: g.js(CREW); g.js("(t)=>{const [a,b]=V.open(14);window.U=V.put(0,t,a,b,0);V.look(a+1,1.8,b+5,a,1.4,b,36)}",t); g.wait(2.2)
            else: g.js(FIG); enter(g,t)
            def shot(n,a,o=''):
                g.js("()=>{%s}"%(N%a)); g.wait(.08)
                save(g.js("()=>{const c=bannerfall.camera,f=c.far;c.far=14;U.fowHidden=false;try{return V.cut(1100,1300,%s)}finally{c.far=f;c.updateProjectionMatrix()}}"%(L if ride else WARM)), RAW+n+'.png')
            for i,a in enumerate((ang,-ang)): shot(f'o_{c}_idle{i}',a)
            for sp,dt in P.items():
                g.js("([s,w])=>{U.spec=s;U.specAt=bannerfall.game.time+w}",[sp,.55 if ride and sp!='tailwind' else 0]); g.wait(dt)
                for k in range(6): shot(f'o_{c}_{sp}{k}',ang if k%2 else -ang)
                g.wait(2.6)
            print(t,len(g.errors))
