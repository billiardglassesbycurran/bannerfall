"""Takes the scenes of the menu paintings: the kinds of battle, the maps, the missions. All of them, or only those named:  python scenes.py castle m4"""
from studio import *
import sys
which = sys.argv[1:] or ['battle', 'skirmish', 'castle', 'survival', 'skyfall', 'maps', 'missions', 'tutorial', 'ink']
Z=(1600,720)
def cams(g, name, L):
    for i,(w,c) in enumerate(L): g.js("()=>{%s}"%c); big(g,f'{name}{i}',w)
SWEEP="const g=bannerfall.game;for(const u of [...g.units]){if(u.d.hero){u.x=u.team?210:44;u.z=52}else{u.x=u.team?212:42;u.z=50}}g.field?.flags.forEach(f=>{});V.hide=()=>bannerfall.scene.children.filter(o=>o.userData&&o.userData.cloth);"
if 'battle' in which:
    with stage('play=skirmish,1,franks,romans&god', size=Z, dpr=1) as g:
        g.js(MOOD); mood(g, SUNSET, .69)
        g.js("()=>{"+SWEEP+"""const [x,z]=V.open(26);window.FX=[x,z];
          const A=V.army(0,[['knight','crusader','knight','crusader','knight','crusader','knight'],['crusader','lightcav','knight','crusader','knight','crusader'],['sword','spear','sword','spear','sword','spear','sword','spear','sword'],['spear','sword','spear','sword','spear','sword','spear','sword'],['spear','spear','spear','spear','spear','spear','spear','spear','spear']],x-6,z,Math.PI/2,1.75), B=V.army(1,[['lightcav','knight','lightcav','knight','lightcav','knight','lightcav'],['knight','lightcav','knight','lightcav','knight','lightcav'],['legion','legion','legion','legion','legion','legion','legion','legion','legion'],['legion','sword','legion','sword','legion','sword','legion','sword'],['spear','spear','spear','spear','spear','spear','spear','spear','spear']],x+6,z,-Math.PI/2,1.75);
          for(const u of [...A,...B])u.stance=undefined;for(const u of A)g.amove(u,x+9,u.z);for(const u of B)g.amove(u,x-9,u.z);}""")
        cams(g,'battle',[(1.5,"V.look(FX[0]-1,1.7,FX[1]+9.5,FX[0],1.7,FX[1],50)"),(.4,"V.look(FX[0]-7,2.6,FX[1]+9,FX[0]+1,1.5,FX[1]-1,48)"),(.4,"V.look(FX[0]+1,1.3,FX[1]+8.5,FX[0]-1,1.9,FX[1]-1,52)"),(.4,"V.look(FX[0]-2,3.4,FX[1]+12,FX[0]+1,1.0,FX[1]-2,44)")])
if 'skirmish' in which:
    with stage('play=skirmish,1,franks,romans&god', size=Z, dpr=1) as g:
        g.js(MOOD); mood(g, BLOOD, .69)
        g.js("()=>{"+SWEEP+"""const [x,z]=V.open(26);window.FX=[x,z];const B=[];for(const [t,dx,dz] of [['hall',0,-6],['house',-11,-3],['house',11,-5],['house',-9,-13],['temple',10,-15],['smith',-15,-10]]){const b=g.placeBuilding(1,t,Math.round(x+dx),Math.round(z+dz),true);b.hp=b.maxHp*.24;B.push(b)}setInterval(()=>B.forEach(b=>{b.hitT=g.time}),300);
          V.army(0,[['sword','spear','sword','spear','sword','spear'],['spear','sword','spear','sword','spear'],['crusader','knight','crusader','knight']],x,z+8.5,Math.PI,1.8).forEach(u=>g.amove(u,u.x,z+2));V.army(1,[['legion','legion','legion','legion','legion']],x,z+2,0,1.9);}""")
        cams(g,'skirmish',[(3.0,"V.look(FX[0]+5,2.7,FX[1]+16,FX[0]-1,3.4,FX[1]-4,50)"),(.5,"V.look(FX[0]-7,1.6,FX[1]+14,FX[0]+1,3.6,FX[1]-5,52)"),(.5,"V.look(FX[0]+1,2.0,FX[1]+17,FX[0],3.6,FX[1]-5,46)")])
if 'castle' in which:
    with stage('play=castle,1,franks,romans&god', size=Z, dpr=1) as g:
        g.js(MOOD); mood(g, GOLD, .69,'cloud:.1')
        g.js("()=>{"+SWEEP+"""const [x,z]=V.open(26);window.FX=[x,z];g.applyTech(0,'castleage');g.placeBuilding(0,'castle',x-3,z-3,true);for(const [t,dx,dz] of [['tower',13,2],['tower',-14,3],['house',12,-10],['house',-15,-9],['temple',4,-16]])g.placeBuilding(0,t,Math.round(x+dx),Math.round(z+dz),true);
          V.army(0,[['knight','crusader'],['crusader','knight'],['knight','crusader'],['guard','guard'],['guard','guard'],['sword','sword'],['spear','spear'],['spear','spear']],x+4,z+12,-Math.PI*.42,1.9).forEach(u=>g.moveTo(u,x-30,z+15));}""")
        cams(g,'castle',[(1.6,"V.look(FX[0]+10,1.8,FX[1]+22,FX[0]-3,5.6,FX[1]-3,48)"),(.4,"V.look(FX[0]-3,1.5,FX[1]+22,FX[0]-3,5.6,FX[1]-3,50)"),(.4,"V.look(FX[0]+17,5,FX[1]+20,FX[0]-3,4.4,FX[1]-3,46)")])
if 'survival' in which:
    with stage('play=survival,1,franks,mongols&god', size=Z, dpr=1) as g:
        g.js(MOOD); mood(g, NIGHT, .72,'mist:.3')
        g.js("()=>{"+SWEEP+"""const [x,z]=V.open(26);window.FX=[x,z];g.applyTech(0,'castleage');try{g.applyTech(0,'stonewalls')}catch{};for(let i=-8;i<=8;i++){if(Math.abs(i)<2)continue;g.placeBuilding(0,'wall',Math.round(x)+i,Math.round(z)+2,true)}for(const i of [-10,10])g.placeBuilding(0,'tower',Math.round(x)+i,Math.round(z)+2,true);
          const P=(X,Y,Z,I,D)=>{const l=new V.T.PointLight('#ff6a1a',I*.32,D,1.7);l.position.set(X,V.y(X,Z)+Y,Z);bannerfall.scene.add(l)};P(x-3,3,z+4,60,16);P(x+4,3,z+3.5,60,16);P(x-6,3,z-9,90,18);P(x+7,3,z-10,90,18);
          V.army(0,[['spear','sword','spear','sword'],['sword','spear','sword','spear','sword'],['archer','archer','archer','archer','archer','archer']],x,z+4.5,Math.PI,1.5);const B=V.army(1,[['lightcav','horsearcher','lightcav','horsearcher','lightcav','horsearcher','lightcav'],['lightcav','horsearcher','lightcav','horsearcher','lightcav','horsearcher','lightcav','horsearcher'],['sword','sword','sword','sword','sword','sword','sword','sword']],x,z-9,0,2);for(const u of B)g.amove(u,u.x,z+4);}""")
        cams(g,'survival',[(.5,"V.look(FX[0]+3,2.5,FX[1]+12,FX[0]-1,1.7,FX[1]-6,48)"),(.3,"V.look(FX[0]-5,3.4,FX[1]+12,FX[0]+1,1.3,FX[1]-5,48)"),(.3,"V.look(FX[0]+4,1.6,FX[1]-15,FX[0]-1,2.6,FX[1]+2,50)")])
if 'skyfall' in which:
    with stage('play=sky,1,franks,romans&god', size=Z, dpr=1) as g:
        g.js(MOOD); mood(g, TEAL, .69)
        print(g.js("()=>{"+SWEEP+"""const [x,z]=V.open(26);window.FX=[x,z];for(const [t,dx,dz] of [['sentry',5,-12],['reactor',12,-10],['sentry',-13,-9]])g.placeBuilding(1,t,Math.round(x+dx),Math.round(z+dz),true);const L=window.L0=g.placeBuilding(1,'dropbay',Math.round(x-3),Math.round(z-13),false);
          V.army(1,[['trooper','ironclad','trooper','trooper','ironclad','trooper'],['trooper','trooper','scorcher','trooper','trooper']],x+1,z-5.5,0,2);V.put(1,'gunship',x+7,z-8,.2);V.put(1,'gunship',x-9,z-7,.3);V.put(1,'hovertank',x+9,z-4,0);const A=V.army(0,[['knight','crusader','knight','crusader'],['sword','spear','sword','spear','sword']],x-1,z+6,Math.PI,2);import(new URL('src/skyborn.js',location.href).href).then(S=>{const a=S.airFrom(L);setInterval(()=>{L.progress=a+(1-a)*.5},30)})}"""))
        cams(g,'skyfall',[(1.8,"V.look(FX[0]+3,1.7,FX[1]+13,FX[0],3.8,FX[1]-6,54)"),(.5,"V.look(FX[0]-7,1.5,FX[1]+12,FX[0]+1,3.9,FX[1]-6,54)"),(.5,"V.look(FX[0]+1,1.4,FX[1]+12,FX[0]-1,4.6,FX[1]-6,56)")])
# ---- battlefields from the air
MAPS={'riverlands':("river",DAY,.62,[ "V.look(128+30,26,128+34,126,0,124,42)","V.look(128-34,24,128+30,130,0,126,44)" ]),
 'highland':("highland",GOLD,.68,["V.look(128+34,30,128+36,124,4,122,44)","V.look(128-6,20,128+48,126,6,120,46)"]),
 'forest':("forest",GOLD,.66,["V.look(70,15,150,96,1,120,46)","V.look(150,13,180,160,1,146,46)"]),
 'sea':("sea",DAY,.6,["V.look(128+30,20,128+36,122,0,118,46)","V.look(96,18,160,128,0,124,46)"])}
for k,(m,md,tod,L) in MAPS.items():
    if 'maps' in which or k in which:
        with stage(f'play=skirmish,1,franks,romans&map={k}&god', size=(1440,640), dpr=1) as g:
            g.js(MOOD); mood(g, md, tod); g.js("()=>{"+SWEEP+"}")
            if k=='sea': g.js("()=>{for(const [t,x,z,y,q] of [['warship',124,128,.6,0],['galleon',134,122,.9,0],['transport',118,136,.4,0],['cog',140,132,.8,0]]){try{const u=V.put(0,t,x,z,y)}catch(e){}}}")
            cams(g,'map_'+k,[(1.2,c) for c in L])
# ---- tutorial: a morning on the farm
if 'tutorial' in which:
    with stage('play=skirmish,1,franks,romans&god', size=Z, dpr=1) as g:
        g.js(MOOD); mood(g, DAY, .1)
        g.js("()=>{"+SWEEP+"""const [x,z]=V.open(24);window.FX=[x,z];g.placeBuilding(0,'hall',x-4,z-8,true);g.placeBuilding(0,'house',x+8,z-9,true);g.placeBuilding(0,'mill',x+13,z-2,true);const f=g.placeBuilding(0,'farm',x+4,z+1,true),f2=g.placeBuilding(0,'farm',x-5,z+2,true);
          const p=V.put(0,'peasant',x+5,z+4,Math.PI);g.farm?.(p,f);const q=V.put(0,'peasant',x-5,z+5,Math.PI);g.farm?.(q,f2);V.put(0,'peasant',x+1,z+3,.4);V.put(0,'peasant',x-1,z-1,-.4);}""")
        cams(g,'tutorial',[(3,"V.look(FX[0]+3,1.9,FX[1]+11,FX[0]+1,1.6,FX[1]-3,50)"),(.5,"V.look(FX[0]-8,2.4,FX[1]+10,FX[0]+2,1.4,FX[1]-3,48)")])

OPEN="const [x,z]=V.open(26);window.FX=[x,z];"
def scene(name, hash_, md, tod, js, L, w=''):
    if name not in which and 'missions' not in which: return
    with stage(hash_, size=Z, dpr=1) as g:
        g.js(MOOD); mood(g, md, tod, w)
        try: r = g.js("async ()=>{"+SWEEP+OPEN+js+"}"); r and print(name, r)
        except Exception as e: print(name, str(e)[:300])
        cams(g, name, L)
F='play=skirmish,1,franks,romans&god'
if __name__=='__main__':
    # I. The Muster: a new barracks, the first soldiers fall in
    scene('m0', F, DAY, .12, "g.placeBuilding(0,'hall',x-9,z-9,true);g.placeBuilding(0,'barracks',x+2,z-8,true);g.placeBuilding(0,'house',x+13,z-7,true);V.army(0,[['sword','spear','sword','spear','sword'],['spear','sword','spear','sword','spear'],['archer','archer','archer','archer','archer']],x+3,z+2,0,1.9);V.put(0,'peasant',x-5,z+2,.6);V.put(0,'peasant',x-7,z-1,.2);",
      [(1.5,"V.look(FX[0]-6,2.2,FX[1]+12,FX[0]+2,2.4,FX[1]-4,48)"),(.4,"V.look(FX[0]+8,2.0,FX[1]+12,FX[0]-1,2.6,FX[1]-5,50)")])
    # II. Hold the Ford: a line of spears at the water
    scene('m1', F, GOLD, .68, "const f=V.W.FORDS[1];window.FX=[f[0],f[1]];V.clear(f[0],f[1],24);const A=V.army(0,[['spear','spear','spear','spear','spear','spear'],['sword','archer','sword','archer','sword'],['archer','archer','archer','archer']],f[0]-7,f[1]+7,Math.PI*.75,1.6),B=V.army(1,[['legion','legion','legion','legion'],['lightcav','knight','lightcav','knight'],['legion','legion','legion','legion']],f[0]+4,f[1]-4,-Math.PI*.25,1.9);B.forEach(u=>{u.stance=undefined;g.amove(u,f[0]-5,f[1]+5)});return f.join()",
      [(1.1,"V.look(FX[0]+4,2.2,FX[1]+13,FX[0]-1,1.0,FX[1],50)"),(.4,"V.look(FX[0]-14,3.4,FX[1]+10,FX[0]+1,.8,FX[1]-1,48)"),(.3,"V.look(FX[0]-12,3,FX[1]+3,FX[0]+2,.8,FX[1]-1,50)")])
    # IV. The Pirate Isle
    scene('m3', 'play=skirmish,1,franks,romans&map=sea&god', SUNSET, .69, "window.FX=[128,150];V.put(0,'galleon',122,150,2.2);V.put(0,'warship',134,144,2.4);V.put(1,'warship',146,132,-.7);V.put(1,'cog',136,128,-.8);V.put(0,'transport',114,142,2.2);return g.units.filter(u=>u.d.ship).map(u=>u.type+(u.x|0)+','+(u.z|0)).join(' ')",
      [(1.2,"V.look(FX[0]-20,3.4,FX[1]+16,FX[0]+4,3.0,FX[1]-10,50)"),(.4,"V.look(FX[0]+18,4,FX[1]+14,FX[0]-2,3.0,FX[1]-6,50)"),(.4,"V.look(FX[0]-4,2.4,FX[1]+22,FX[0],3.4,FX[1]-6,46)")])
    # V. The Highland Pass: catapults against towers
    scene('m4', F, GOLD, .68, "g.applyTech(1,'castleage');for(const [t,dx,dz] of [['tower',-7,-12],['tower',6,-13],['tower',14,-9]])g.placeBuilding(1,t,Math.round(x+dx),Math.round(z+dz),true);for(let i=-6;i<=5;i++)g.placeBuilding(1,'wall',Math.round(x)+i,Math.round(z)-12,true);const C=[V.put(0,'catapult',x-4,z+4,Math.PI),V.put(0,'catapult',x+3,z+5,Math.PI),V.put(0,'catapult',x+9,z+3,Math.PI)];const T=g.blds.filter(b=>b.team===1&&b.type==='tower'&&Math.hypot(b.x-x,b.z-z)<30);C.forEach((c,i)=>{c.stance=undefined;g.attack(c,T[i%T.length])});V.army(0,[['guard','sword','guard','sword','guard','sword']],x-1,z+1,Math.PI,2.2);",
      [(2.2,"V.look(FX[0]+4,2.0,FX[1]+13,FX[0],3.0,FX[1]-8,50)"),(.6,"V.look(FX[0]-9,2.2,FX[1]+12,FX[0]+2,2.8,FX[1]-8,50)")])
    # VI. The King's Castle: at blue hour
    scene('m5', 'play=castle,1,franks,romans&god', NIGHT.replace("'#0a1230'","'#27305e'").replace("'#1f3560'","'#7a5a7c'").replace("'#3f5f8c'","'#f0a070'").replace("2.1]","3.0]"), .7, "g.applyTech(0,'castleage');g.placeBuilding(0,'castle',x-3,z-5,true);for(const [t,dx,dz] of [['tower',11,-1],['tower',-15,-1],['house',14,-13],['house',-17,-12]])g.placeBuilding(0,t,Math.round(x+dx),Math.round(z+dz),true);V.army(0,[['guard',null,null,'guard'],['guard',null,null,'guard'],['guard',null,null,'guard'],['guard',null,null,'guard']],x+2,z+13,0,2.2);const h=g.hero;h.x=x+2;h.z=z+7;h.yaw=Math.PI;",
      [(1.4,"V.look(FX[0]+2,1.7,FX[1]+17,FX[0]-1,5.0,FX[1]-5,54)"),(.4,"V.look(FX[0]+9,1.8,FX[1]+17,FX[0]-2,5.0,FX[1]-5,52)")])
    # VII. Bannerfall: the whole army on the last field
    scene('m6', F, BLOOD, .69, "const A=V.army(0,[['knight','crusader','knight','crusader','knight','crusader','knight','crusader'],['guard','guard','guard','guard','guard','guard','guard'],['sword','spear','sword','spear','sword','spear','sword','spear']],x,z+7,Math.PI,1.7),B=V.army(1,[['legion','legion','legion','legion','legion','legion','legion','legion','legion'],['knight','lightcav','knight','lightcav','knight','lightcav','knight'],['spear','spear','spear','spear','spear','spear','spear','spear']],x,z-7,0,1.8);for(const u of [...A,...B])u.stance=undefined;for(const u of A)g.amove(u,u.x,z-6);for(const u of B)g.amove(u,u.x,z+6);",
      [(1.3,"V.look(FX[0]+2,2.6,FX[1]+12,FX[0],1.3,FX[1]-3,50)"),(.4,"V.look(FX[0]-10,3.0,FX[1]+8,FX[0]+2,1.2,FX[1]-2,50)"),(.4,"V.look(FX[0]-9,1.5,FX[1]+1,FX[0]+2,1.5,FX[1]-.5,52)")])
    S='play=sky,1,franks,romans&god'
    # VIII. Falling Stars: pods come down on a night field
    scene('m7', S, NIGHT, .72, "for(const [t,dx,dz] of [['reactor',7,-12],['sentry',-3,-13],['reactor',-12,-11]])g.placeBuilding(1,t,Math.round(x+dx),Math.round(z+dz),true);V.army(1,[['trooper','trooper','ironclad','trooper']],x+1,z-6,0,2.2);V.army(0,[['sword','spear','archer','sword']],x-1,z+6,Math.PI,2);",
      [(1.2,"V.look(FX[0]+2,1.6,FX[1]+11,FX[0],3.6,FX[1]-7,54)"),(.4,"V.look(FX[0]-7,1.6,FX[1]+9,FX[0]+1,3.4,FX[1]-7,54)")])
    # IX. The Long Night: towers and archers against what flies
    scene('m8', S, NIGHT, .72, "g.applyTech(0,'castleage');for(const [t,dx,dz] of [['tower',-9,-5],['tower',9,-5]])g.placeBuilding(0,t,Math.round(x+dx),Math.round(z+dz),true);const A=V.army(0,[['archer','archer','archer','archer','archer'],['archer','archer','archer','archer']],x,z+3,Math.PI,1.8),G=[V.put(1,'gunship',x-4,z-9,.1),V.put(1,'gunship',x+4,z-11,-.1),V.put(1,'gunship',x+11,z-14,-.3)];A.forEach((a,i)=>{a.stance=undefined;g.attack(a,G[i%2])});G.forEach(q=>{q.hp=q.maxHp=9e4});V.army(1,[['trooper','trooper','trooper','trooper']],x,z-13,0,2.4);",
      [(1.6,"V.look(FX[0]+3,1.5,FX[1]+10,FX[0],3.8,FX[1]-6,56)"),(.5,"V.look(FX[0]-5,1.5,FX[1]+10,FX[0]+1,4.0,FX[1]-6,56)")])
    # X. Stranded: the ship has landed, robots dig
    scene('m9', 'play=sky,1,skyborn,franks&god', TEAL, .69, "g.placeBuilding(0,'hall',x-3,z-9,true);g.placeBuilding(0,'reactor',x+9,z-7,true);g.placeBuilding(0,'dropbay',x-15,z-8,true);for(const [dx,dz,y] of [[2,2,.6],[-4,1,-.5],[6,0,1.2],[-8,2,.3]])V.put(0,'peasant',x+dx,z+dz,y);V.army(0,[['trooper','captain','trooper']],x,z-1,0,2);",
      [(1.4,"V.look(FX[0]+5,1.8,FX[1]+12,FX[0]-1,3.4,FX[1]-6,54)"),(.4,"V.look(FX[0]-6,1.8,FX[1]+12,FX[0],3.4,FX[1]-6,54)")])
    # XII. Two Worlds: knights and Skyborn, side by side
    scene('m11', S, GOLD, .68, "const A=V.army(0,[['knight','crusader','knight'],['sword','spear','sword','spear']],x-4.5,z+1,0,1.9);V.army(0,[['ironclad','trooper','ironclad'],['trooper','trooper','trooper','trooper']],x+4.5,z+1,0,1.9);V.put(0,'gunship',x+7,z-6,0);V.put(0,'hovertank',x+12,z-3,-.2);g.placeBuilding(0,'tower',x-14,z-9,true);",
      [(1.0,"V.look(FX[0]+1,1.5,FX[1]+11,FX[0],2.4,FX[1],52)"),(.4,"V.look(FX[0]-6,1.6,FX[1]+10,FX[0]+1,2.2,FX[1],52)")])
    # III. The Commander's Road and XI. The Lost Crews: one man, seen from behind
    for nm,h,md,t in (('m2','play=skirmish,1,franks,romans&map=forest&god',GOLD,.69),):
        if nm not in which and 'missions' not in which: continue
        with stage(h, size=Z, dpr=1) as g:
            g.js(MOOD); mood(g, md, t, 'mist:.2'); g.js("()=>{"+SWEEP+("""const u=g.hero;u.x=112;u.z=134;u.yaw=Math.PI*.8;window.FX=[u.x,u.z];V.army(1,[['sword','sword']],122,121,-.6,2);""" if nm=='m2' else OPEN+"""const u=g.hero;u.x=x;u.z=z+3;u.yaw=Math.PI;V.put(0,'gunship',x+5,z-8,Math.PI+.4);g.placeBuilding(1,'house',x-9,z-13,true);g.placeBuilding(1,'house',x+3,z-16,true);V.army(1,[['sword','spear','sword','spear']],x,z-10,0,2);V.army(0,[['trooper','trooper']],x+3,z+1,Math.PI,2.2);""")+"bannerfall.enterPOV(u)}")
            g.wait(1.6); cams(g,nm,[(.6,"const u=bannerfall.pov.unit;V.look(u.x-Math.sin(u.yaw-.35)*4.2,1.9,u.z-Math.cos(u.yaw-.35)*4.2,u.x+Math.sin(u.yaw)*5,1.7,u.z+Math.cos(u.yaw)*5,52)"),(.4,"const u=bannerfall.pov.unit;V.look(u.x-Math.sin(u.yaw+.5)*4.6,1.3,u.z-Math.cos(u.yaw+.5)*4.6,u.x+Math.sin(u.yaw)*4,2.0,u.z+Math.cos(u.yaw)*4,54)")])
    scene('m10', 'play=sky,1,skyborn,franks&god', TEAL, .69, "const u=window.U=V.put(0,'captain',x-1,z+3,Math.PI);for(const [t,dx,dz] of [['house',-9,-11],['house',6,-14],['barracks',-1,-16]])g.placeBuilding(1,t,Math.round(x+dx),Math.round(z+dz),true);V.army(1,[['sword','spear','sword','spear','sword']],x-1,z-9,0,2);V.army(0,[['trooper',null,null,'trooper']],x-1,z+2,Math.PI,2.2);V.put(0,'gunship',x+5,z-4,Math.PI)",
      [(1.0,"V.look(FX[0]+1.5,2.2,FX[1]+9,FX[0]-.5,2.4,FX[1]-4,50)"),(.3,"V.look(FX[0]-4,1.6,FX[1]+8.5,FX[0]+.5,2.6,FX[1]-4,52)")])
    if 'ink' in which:
        with stage('play=skirmish,1,franks,romans&map=highland&god', size=(1440,640), dpr=1, store={'bf.settings':'{"fog":true,"rings":false,"xray":false,"auto":false}'}) as g:
            g.js(MOOD); g.js("()=>{V.m=%s;V.sky(.35*600,{});}"%DAY.replace("fog:'#c6d8dc'","fog:'#c8b48a'")); g.js("()=>{bannerfall.game.fow.refresh?.()}")
            for i,c in enumerate(["V.look(128,62,150,128,0,122,44)","V.look(110,46,140,110,0,118,44)"]): g.js("()=>{%s}"%c); big(g,f'ink{i}',.6)
