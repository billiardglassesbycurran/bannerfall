# Bannerfall — project rules for Claude

Bannerfall is a medieval RTS built with **Three.js**. The player commands from an **aerial view**, and can drop into
**1st/3rd-person** ("hero view") as the **hero** or as **any unit**.

## The owner is non-technical
- Explain what you're doing in plain language. Avoid jargon, or explain it in one short phrase.
- Whenever the owner must click, approve, install or sign in to something, give exact step-by-step instructions
  (which website, which button, what it looks like). Never assume they know where a setting lives.
- After each change, tell them how to see it: the live URL and that they may need to wait ~1–2 minutes for
  GitHub Pages to update, then reload (or bump `?v=` on the URL to skip the phone's cache).
- **Accounts & APIs:** free services (GitHub etc.) — just use them, no need to ask. Anything that **costs money or
  credits** (e.g. Tripo API generations) — ask the owner first, saying what it's for and roughly what it costs.
  If the owner must sign in, create a key or approve something themselves, walk them through it click by click.

## Platforms (both are first-class)
- The owner tests on a **Samsung Galaxy S25 Ultra** (high-end; the page is **832×384** held sideways, 384×750 upright: check layouts at that size first, with `--sl: 35px`: the strip for the camera
  at the left; its letters are wider than a Mac's, `WORDS` in test_game.py imitates both). No text may ever be cut off with "…": let it wrap or the box grow; still keep Medium quality smooth on mid-range phones.
- **Android Chrome first**, then desktop browsers (Chrome/Edge/Firefox/Safari). iPhone Safari should not break.
- Every feature must work with **touch** *and* **keyboard/mouse**. No hover-only or right-click-only features;
  give touch an equivalent (tap, long-press, on-screen button).
- On-screen buttons: at least 44×44 px, respect `env(safe-area-inset-*)`, readable in landscape on a phone (740×360 is the smallest we check).
- Performance budget on Medium: at most ~350 draw calls and ~1.3 M triangles a frame, 60 fps (never below 30) on a mid-range Android phone.
  Instance repeated objects, share shapes and materials. No post-processing without a quality setting that turns it off.

## Tech setup (keep it simple)
- **No build step.** Plain ES modules in `src/`, Three.js loaded from the jsDelivr CDN via the import map in
  `index.html`, pinned to an exact version (currently `three@0.170.0`). Upgrade deliberately, never `@latest`.
- No npm/node required to run or deploy. If a build tool ever becomes necessary, discuss it with the owner first.
- Hosting: **GitHub Pages**, deployed automatically by `.github/workflows/pages.yml` on every push to `main`.
  Live URL: https://billiardglassesbycurran.github.io/bannerfall/
- `sw.js` keeps the game on the phone (fast start, works offline): code by version, art by fingerprint. **Run `python3 tools/art.py` after any
  change in `assets/`** (writes `assets/files.json`; the sweep test complains if it is out of date).
- `prototype/Bannerfall-prototype.html` is the original single-file raw-WebGL prototype, kept for reference; don't edit it.

## Git — use it for every change
- Commit every meaningful change with a clear message describing what changed for the player.
- Work in small steps; each commit should leave the game playable.
- Push to `main` on GitHub so the owner can test on their phone (pushing = publishing to the live site).
- Never force-push or rewrite history on `main`. Never commit secrets or tokens.
- **Bump `window.BF_VERSION` in `index.html` on every change you push**: it is shown on the title screen and in the game so the owner can confirm
  their phone has the newest build, and it cache-busts every game file (`file.js?v=VERSION`). New `src/*.js` modules must be added to the `mods`
  list in `index.html`.
- `assets/paid/` is a clone of the PRIVATE repo `billiardglassesbycurran/bannerfall-paid` (git-ignored here; pages.yml copies it into the
  website). Changed something there? Commit and push that repo too. The game must run without it (bought models, wild animals and sounds are optional).

## Code map
Every file in `src/` starts with a comment that explains it: **read that first**. This map says what belongs together and what to watch out for.

**Start, menus, saving**
- `index.html` (page, HUD and menu markup, version, import map, error box) → `boot.js` (loading bar, offline helper, "new version" note; a busy server: `BF_AGAIN` in index.html starts over by itself, twice at most) → `start.js`
  (what this page load is for: `#play=mode,difficulty,civ,enemy`, `#mission=N,civ`, `&map=highland`, `&hero=own|hero|wizard`, `&god`, `#resume`, or a game that was running;
  `SLOTS` = one saved game each for own game, mission, tutorial, online) → `main.js` (renderer, light, `QUALITY` low/med/high/ultra (`HI` = high or ultra),
  title menu, modes, input, main loop). `session.js` = everything round a game: resume, "replace your saved game?", full screen, phone Back gesture (up to three steps kept ready in the history, `depth`),
  `cleanCfg`/`cleanSettings` (old or damaged data can never stop the menu). `save.js` stores plain data only (numbered groups: `app.groups.g`); everybody keeps his number (`id`) in a saved game, or an online guest would lose track of his people when the host reloads. `file()` in util.js fetches a game file and asks
  once more when the signal drops: use it for new files.
- `stage.js` = the living town and the marching army behind the title (`SITES`: one set for each map, `*raise()` puts it up piece by piece behind a dark curtain; `strike()` clears it when a game begins).
- `art.js` = the paintings of the menus (`assets/menu`: `stand_*` heroes of the title page (`stand_own_*` = the power hero of each people), `own_*` their wide button on the setup page, `go_*` its buttons, `back_*` behind the setup page, `mode_`, `map_`, `people_`, `hero_`, `wizard_`, `mission_<index>`): `hang(button, name)`; a button of class `tile`
  (name on a band at its foot) or `side` (words at the right) shows its name alone until, or if ever, its painting comes. They are scenes from our own world, painted over by `tools/paintings` (`scenes.py`, `figures.py` take the pictures into
  `assets/incoming/menu`, `paintings.py` paints them; `studio.py` explains how to set a scene). A new people, map, mode or mission needs one. While a painting covers the page the town behind it is not drawn (`covers()`).
- Styles: `src/style.css` (menus) and `src/hud.css` (in the game; its last parts are the upright phone and "the battlefield first": on every phone no panels, only floating buttons, a short label for what is selected,
  the shortcuts in one column, what a later age brings (`.lock`) left out, no turn buttons, everything fades while a finger pans (`body.panning`)). The owner found that buttons took up too much of the game: `battlefield()` in
  test_game.py measures how much they cover (about a quarter with something selected; it was half) and must stay green. `turn.js` asks to turn an upright phone.
- `window.bannerfall` exposes the app for debugging. Maps are built at page load, so switching maps reloads.

**The world**
- `world.js`: maps (`MAP_LIST`: Riverlands, Highland Pass, Forest Valley, Inland Sea, Random with a seed), heights, walkability, resources, animals, water.
  `SIZE` 256; layouts are written on a 128 grid and stretched (`sc()`); things of a town use `home(x, z)`. Inland Sea = `MAP.sea`; Battle mode uses `FIELD`.
  Animals: `BEASTS` (bear, wolf, boar fight back), `updateAnimals` (rest → pick a spot → walk), tame farm animals behind each Town Hall (they keep out of the crops).
  `fow.js` `S` must equal `SIZE`.
- `scenery.js` draws trees, rocks, grass, ferns, heaps: 8 m squares, only what the camera (or its shadow, or the mirror) sees, light models further off. Use
  `plant` for anything repeated map-wide. `meadow.js` = single blades of grass near the camera in hero view. `nature.js` = photo-scanned rocks (gold veins:
  an instance tint with blue below zero). `bridge.js`, `peaks.js` (mountains round the world; from above the land ends in old map paper: `FOW_RIM` in fow.js), `textures.js` (painted fallbacks), `assets.js` (photo textures).
- `sky.js`: day and night (10-minute day), weather; the clock lives in `game.env`. Night and mist shrink sight, rain weakens archers. `U` in geo.js = shared
  shader values (sun, wind, `glow` 0 day .. 1 night, `depth` of the water).
- `fow.js`: fog of war, patched into three's fog shader for every material, so it must be imported first in main.js. Land nobody has seen, and all beyond the edge of the world (`FOW_RIM`), is one flat sheet of old map: `oldmap.js` draws the ink drawings once into a 4 x 4 picture, the shader strews them (`fowDraw`), `veil` in sky.js is the paper's colour by hour. Things standing on a spot appear once it is half uncovered (`SHOW`); small ground cover at the world's edge goes through `rimmed()` (world.js); `PAPER` tells passes that only know the depth (contact shadows) where the paper is. In hero view unknown land is haze instead.
  `FOW.cut` = the see-through hole round the hero (its last number must be 0 when nothing is cut). Defines `FOW_LAND`, `FOW_RELIEF`, `FOW_FADE`, `FOW_RIM`; anything that must show over unexplored land needs `fog: false`. Enemies out of sight get `fowHidden`.

**Drawing and speed**
- `geo.js`: `Builder` bakes colours into shapes and merges parts; `M` = shared materials (PBR on Medium+, Lambert on Low); `TEXMAT` tags a colour with a photo
  (stone, plaster, tiles, thatch, wood) or with the night glow (0x2a2018 window, 0xd23a22 lantern, 0xd8480e embers: never use these for things that must stay dark).
- `town.js` draws all buildings in batches (`b.mesh` stays out of the scene; a mesh with `userData.solid` is drawn alone). `warm.js` builds shaders ahead of time: something new with its own material needs a stand-in in `later()`, or the
  game freezes for a moment when it first appears.
  `raise.js` = a building goes up from the ground, course by course (a private copy of its shapes; `userData.stage` tells town.js to redo its shadow); walls and fields are stretched instead (`setBuildVisual`).
  `ruins.js` = a destroyed building crashes down and leaves rubble (only for the eye: the ground is free at once; `userData.falls` tells town.js to leave the falling model alone).
  `pace.js` lowers the sharpness when a device can't keep up (Settings "Automatic sharpness"; off in tests unless `?pace`).
- Models arrive in stages (`loadModels`, `loadRest` in gltfmodels.js, `loadAnim`, `loadLazy`): a `standIn` is drawn until then; `app.town()` = promise that the buildings are here.
- Only figures the camera sees are drawn (`VIEW.sees` in anim.js): tests that move the camera must replace `rts.update` / `pov.camera`.
- `effects.js`: particles in two point clouds and a flame cloud (`Cloud.add`, last argument = rotation), blood, ground patches for spells (`zone`). `fx.setHide` keeps them out of the fog.
- Post-processing: none on Low; GTAO (High+; `aoFar`: nothing beyond 90 m, 34 m in hero view, or far slopes get dotted), bloom, colour grade with sharpening. `GRADE.uniforms` is the pass's own copy.

- `moments.js` = the great moments in big letters (`g.big(title, { sub, kind, pic, team, secs, sfx })` in the rules, `app.moments.show`; it blocks no tap and waits behind pages and scenes) and the camera's glide down to the town when a match
  begins (`fly`; any touch, key or somebody else moving the camera ends it). `lastLook()` in main.js = the end of every match: the place that decided it (`app.fell`), then the results; a mission won has its own words (story.js `finish`).

**Soldiers and animals**
- `anim.js`: every frame of every clip is baked into a bone texture and each unit type is one instanced mesh posed on the graphics card (`AnimBatch`, riders `MountBatch`,
  machine crews `CrewBatch`). Tables: `MODELS` (files; `team` = hues dyed in the team colour), `KINDS` (which body, pieces, gear, clips, blows `hits`, deaths, specials), `GEAR` (weapons and
  tools we build ourselves, on the slots handslotr, handslotl, gripr, stafl, chest, head), `MOUNTS`, `CREWS`. `<file>_lo.glb` = light version for far figures and shadows
  (lod.py shares out triangles by size too: check a new one from 9 m and 16 m away, the peasant once lost his trousers).
- **Seen from above everybody is larger than life** (`BOLD` in main.js, 1.32; `g.bold` glides to 1 in hero view): draw, point at and measure to `u.big`, never `u.scale` alone; the rules know nothing of it. `bold: 1 / 2` in `MODELS` = brighter steel / leather, `heavy()` =
  broader weapons, `cape: 3` = a soldier's short cloak. The owner chose this look (big, bright, glowing): don't tone it down.
- `swings.js` = the arc of light behind every blade, on the exact way it goes (`AnimBatch.way`; `BLADE` = where the edge begins and ends: a new weapon needs a line there), and `fx.waves` = rings of light on the ground.
- `XRAY` in anim.js = soldiers behind a tree or a house show as a shape in their side's colour (from above only; Settings switch). It needs the drawing order: land and houses, then the shapes (`renderOrder` 1), then everybody (2): give a new kind of figure
  mesh `renderOrder` 2, or men shine through each other.
- `rig.js`: clip mixes, e.g. `ss_walk*bow_walk|idle%side&L` (legs*arms|left arm, how the weapon is carried, loose arm; the header explains the signs), `~name` = moves we made.
- `live.js` = the one unit you play as, posed bone by bone. `cape.js` = cloaks (real cloth for that one). `horse.js` = coats, manes, tack.
- `regalia.js` = the Commander's own gear (closed helm with mane, wolf's fur, `kingsword`), used through GEAR in anim.js. `helm: 1` in KINDS leaves the model's
  own head out. Look 'regal' (`recolour`) keeps the gilt and turns the rest to dark steel. The owner found the bare-headed golden one dorky: keep him dark and helmeted.
  The Wizard's are here too: `hood` (with burning eyes and beard), `cowl`, `archstaff`; look 'arcane' (dark robes, gilt seams). `userData.glow` on a shape makes it shine by itself (`uv.y = -3`).
- Walking: `tall()` in rig.js straightens the legs of every walk and run (the packs only have a crouched creep). The Commander's `%drag` = blade low and trailing at his right, `level()` = he looks ahead; `sprint` in KINDS = his
  fastest gait in hero view. The owner found the old two-handed charge (bent double, sword before his face) funny-looking.
- Hands: `%bow`, `%staff`, `%cast`, `%stride`, `%trail` at the end of a clip name (`LEFT` in rig.js) put the left hand and what it holds where they belong; `Skel.bow` draws the string to the right
  hand. Bows and staffs hang on `handslotl`; `grasp(def)` bends the fingers round them. The owner notices twisted hands: look at them close up after any change here.
  `~xb_load` is one of them (key poses in `XBOW`): crossbowmen span and load between shots (`LOADED` in anim.js = when they are ready again).
- `recolour()` in anim.js dyes a body's picture in the team colour (plain arithmetic: three.js colour objects froze the game for each new kind of soldier); `coat`/`calm` in `MODELS` lighten dark fur or tone down a loud one.
  Helmet crests: `brush()` in `GEAR.plume`, `crest`, `tallcrest` ('team', 'team-' = darker). `upright` in rig.js straightens a marching back, `handOf`/`fist` close the hands.
- Marks in the shapes: cloth has `uv.x = -1` (never shiny), metal gear `uv.y = -1`.
- Animal files whose clips stand beside their own middle need `fit: 1` in `MODELS` (else they are drawn metres away from where they are hit); `graze` names the neck bones for a head-down movement we make ourselves.
- A death or a blow clip changed? Measure `LANDS` (feel.js: when the body hits the ground) and the "weapon lands" time in `KINDS.hits` again.
- `siege.js` = catapult, bombard, war wagon, battle car. `models.js` = ships (`shipParts`; `scale` in data.js), arrows, `TeamRings`, the
  shape cache `buildingGeo` (shared: clone before editing, never dispose), `figureGroup(team, kind)` = still copy for pictures. `icons.js` = button pictures from the real models.

**Buildings**
- `works.js` = working buildings, walls, gates, towers, the Castle, dock, well, farm (joinery, goods and tools; `wallShape` joins cells by `conn`); `palaces.js` = the five Town Halls, a small fortress for each people (Fortified Hall: `look.fort` = taller and walled); `looks.js` = the five peoples'
  own style (`CIV_LOOK` colours, `peopleShape` = houses and temples in their own shape, `banner`, `runestone`). `SKIP` in looks.js = bought models that are switched off in favour of our
  own shapes: remove a name to bring that model back.  A building whose look changes gets `game.newMesh(b)`. Shapes are drawn at `BD_SIZE` and scaled to the footprint (`growOf`).
- `gltfmodels.js` loads `assets/models/manifest.json`, then `assets/paid/manifest.json` (paid wins). `props.js` = barrels, torches, camp fires, cobbles, ploughed fields, the turning mill sails;
  `firePoints(b)`, `chimneyOf(b, civ)`. Props never block movement.
- **Rooms** (hero view): every building in `ENTERABLE` (13 kinds) has a furnished room for each people. `rooms.js` = `Rooms` (a scene of its own with the same two lights as the world, so no shader changes; put together in slices while the
  picture is dark; keeps three) and `Room` (walking, camera). Fires, candles and daylight are up to eight numbers in one shader: never add three.js lights. `furnish.js` = `Kit` (`block` = he bumps into it, `top` = the camera goes round or
  under it, `light`, `person`), `STYLE` for each people, furniture `F`, and at the end the plan of each kind (x right, z toward the door). Under 30,000 triangles a room. `u.indoors` = nobody can hit or aim at him (the host checks it for the guest).
  People in rooms: `KINDS.watch`, `folk`, `priest`.
- Whose is it? `SIDE` in util.js: **green = yours, red = the enemy**, whatever peoples play: rings (the enemy's have four thorns), life bars, the small map (yours round, theirs diamonds), points over heads in hero view (`marks` in hud.js), shapes behind trees.
  The owner once took enemies for his own men because these marks used the peoples' colours: never do that again. Peoples of too similar colour (`ALIKE` in main.js): the enemy wears purple.
- **Names of the peoples are our own** (the owner wants no real ones): in the code `franks` = **Valeguard**, `romans` = **Ironcrest**, `chinese` = **Sunlantern**, `norse` = **Grimfjord**, `mongols` = **Swiftmane**; their own soldiers: High Knight (`crusader`),
  Crestguard (`legion`), Repeater, Berserker, Storm Rider (`khanguard`). The old words may stand in code and comments, never in anything a player reads.
- Colours follow the people (`CIV_COLOR`: Valeguard blue, Ironcrest red, Sunlantern yellow, Grimfjord green, Swiftmane orange; a mirror match makes the enemy purple). The owner wants no "Blue team" names and no picker.

**Rules of the game**
- `data.js`: stats of units, buildings, ages, techs, peoples (`CIVS`), difficulty (`DIFF`), modes. Always read a unit's numbers through `Game.stat(team, type)`. Peoples are inspired by history, their
  bonuses and special units are our own: don't copy another game's.
- `game.js`: the simulation (runs without graphics). `PACE` = how long fights last, `counterMul` = what beats what, flanking, high ground, charge, braced spears, morale (`shake`, `moraleTick`), `warn(t)` = attack
  warnings, `ABIL` = the heroes' special attacks, `addZone` = burning or frozen ground. `Game.update(0)` runs while paused: never divide by `dt` without a guard.
- With upgrades counted: `bldAtk(team, type)`, `bldName(b)`, `bldMul(team, type)` (tips.js uses the same). `usedUp` tells the player when a mine or a wood is empty. The gold line round a selected building is its plot (`plotLine`).
- No blade reaches past a wall, a gate or a wall tower (`walled(a, b)`; arrows fly over, a fence is low): soldiers go round it or break it down (`breach`), and in hero view the wall itself is the target.
- Group attack (`room`, `rebuildHash` in game.js): only as many men as fit round one enemy strike him; the rest get `task.loose` = take on his comrades, then march on to where he stood.
- An army sent to attack keeps the pace of its slowest man (`pace()`). Men in flight obey nobody: every new order button must go through `heed(units)`. Only siege engines, walls' attackers and heroes do real damage to
  buildings (`RAZE`); a Town Hall takes no more from a hero than from a soldier, or he would win alone in the first minutes. Arrows bite into timber and thatch, hardly into castle and city walls (`damage`); at most 15 peasants
  find a window to shoot from in a Town Hall. `razeTold` = the one message that spears and arrows are the wrong tools for it.
- Soldiers share out their enemies: `room(e, by)` = how many may go for one man (5, more round a horse or a hero, 4 more with bows), `e.onMe` counts them, `nearestEnemy(..., spread)`: 1 = rather somebody with room, 2 = only somebody
  with room (marching, patrolling or attacking a building). `command()` sends an army that is ordered at one man against his comrades as well. Before this, thirty men ran after one swordsman and forgot the Town Hall.
- `path.js`: a "distance map" per destination, connected pieces of land (`pieceAt`, `canReach`), ships on water. Always ask before sending somebody (`g.reaches(u, res)`, `cantReach` tells the player why), and give up after a while (`t.late`). `crowd.js`: nobody stands inside anybody else (a hull is a long oval). In plain sight `findPath` gives a straight line. `fleet.js` = berths: every ship gets her own stretch of water.
- A ship steered by hand never puts more of its hull on land (`aground`), and you board by the distance to the hull (`toHull`), both in fleet.js.
- **Heroes**: `HERO_KINDS` = 'own' (the usual: the power hero of the people, `CIVS[c].champ`), 'hero' (the Commander), 'wizard'; use `g.heroType(team)` wherever a hero is made. The computer always brings its own hero (missions: as scripted).
  The five power heroes, one and only for each people: Dawnwarden (Valeguard), Hammerlord (Ironcrest), Emberdancer (Sunlantern), Thunderaxe (Grimfjord), Galerider (Swiftmane; rides, shoots). `champions.js` = numbers, the 15 special attacks and their rules
  (`championDoes`, `stepRush` = charges and leaps, `champTactics` = how the computer uses them), `champlooks.js` = what they wear and hold, `champfx.js` = light, lanterns, cracks, flying axe (instanced, soft shader). A new one also needs: `KINDS` and `recolour` look (anim.js),
  `BLADE`, `HAFTED` (held.js), medal and line symbol (icons.js), `data-k` colour (style.css), short label (povhud.js), paintings (`figures.py champs`, `paintings.py owns stands`). Strength: `node tools/matches/heroes.mjs` puts all heroes side by side; alone they fell 7 to 10 swordsmen (the Commander 7). One Town Hall and one Castle per side, at most `MAX_POP` people.
- Buildings: `drop` = what may be dropped off, `heal`, `mend`, `one` = one per side. Gates let their own side through (`blocked` = 8, `walkFor`).

**Skyfall: the Skyborn** (a mode of its own: medieval people against high tech; own design, never StarCraft's or Warhammer's shapes, names or logos)
- For the engine it is Skirmish with `game.sky` = 1 and one side of the people `skyborn` (`CIVS.skyborn.sky`; not in `CIV_LIST`). `cfg.civ` stays a medieval people, `cfg.sky` = you play the Skyborn. Link: `#play=sky,1,skyborn` or
  `#play=sky,1,franks` (then they are the enemy). Also online and in the campaign; never on the Inland Sea (they have no ships).
- Online: `cfg.osky` = you bring the Skyborn. Both may; then the other side's buildings are painted violet (`SKYM.twin`, `twinOf` in skylooks.js). The guest glides falling buildings himself (`b.np` in net.js); event `'o'` = Orbital Strike.
- `skydata.js` = their numbers and words, mixed into the tables of data.js. The robot and the Command Ship keep the engine's names `peasant` and `hall`; `UD.miner` and `BD.lander` lie over them. Ore is `g`, energy is `f`.
  `skyborn.js` = their rules (energy by itself, buildings that come down: `dropAt`, `stepDrop`, `dropWhy` = why not here, the Captain's rocket, Stasis Field, Orbital Strike), `skyai.js` = the computer as their commander (only the camp and the hero; the army fights as in
  ai.js), `skylooks.js` = loads the models (only for such a match or the help page), `dropfx.js` = falling, jets, beams, turning pieces, strike. Screen colours: `body.sky` in hud.css.
- `hover` = metres above the ground, `fly` + `high` = no blade reaches it, `mech` = never afraid, `flame`, `rifle`, `skim`, `raze` are explained at the top of skydata.js. A weak blow meets armour hard: +1 armour is worth far more than +12% hit points.
- Models: `tools/blender/forge.py` (shared), `skyborn.py` (troops, robots, machines), `skybase.py` (buildings), then `lod.py`; sounds in `tools/synth.py`.
- Tuned with `tools/matches/run.py MK1x20,FK1x20 NAME`: M = you lead them, F = you fight them, then the strength and the skill as below. Dec 2026: an average player beats Knight in 7 of 20 either way (Skirmish 8 of 20), a good one in
  9 of 10, Warlord about every second time; Squire loses to somebody in their first match ever.

**Commanding from above**
- `rts.js`: camera, picking (by distance on the screen, with a finger margin), selection, orders. Touch: drag pans, hold still then drag = box, two fingers turn and zoom.
  Mouse: a press is still a click if the hand slides up to 24 px within a quarter of a second (10 px later), always while an order is pending; the wheel button only turns the view. While the pause page is open no key reaches the game;
  Ctrl/Cmd belong to the browser, except with A and the digits. `rally.js` flags, `place.js`
  building preview, `groups.js` numbered groups (a guest's are noted in his tab, so a reload of his page or the host's keeps them), `tips.js` info card (hold a button), `help.js` help pages and Settings tabs, `hud.js` bars, panels and command card (buttons have a `grp`).
- One word for the same person everywhere: **peasant** (never "villager"). Text from outside (other players, saved data) never goes into innerHTML.

**Hero view**
- `pov.js` = controls and camera, `duel.js` = the rules of fighting by hand (blows, combos, dodge, block, parry; also run by the online host), `povhud.js` = buttons, target, damage numbers, `held.js` = hands and
  weapon in 1st person. Deck heights of the ships and where you stand in 1st person (`deckY`, `BOW`) are in pov.js: check with a picture when a ship model changes. A horse needs 1.25 m of free ground ahead (no head in a wall).
- Shooting (everybody `shooter` in pov.js: bows, spells, guns, siege engines; not ships): **auto aim** (the usual; `autoAim` marks somebody all round you, Shoot turns you and the view to him, a tap on an enemy picks him) or **manual**
  (`settings.manual`, the button beside Shoot, C): hold, slide the same thumb, let go (`trigger`, `draws`; rifles and flames fire while held). An aimed shot is a `free` shot in game.js: it flies to a spot and hits the first thing in its way
  (`Game.meets`), 1.6 times as hard into the head. Online: `povStrike(..., x, y, z)`, events `'i'` (the shot) and `'l'` (the head).
- Look: forged like the Commander's armour (blackened steel, gilt, enamel). `medal()` in icons.js = the drawn pictures, style.css "hero view" = `--plate`, `--ring`, `--sun`, `--stick` (drawings inside the style sheet), `data-k` = the colour
  of a special attack, `--team`/`--team2` = your people's colour. Lettering is Cinzel, so it is as wide on every phone.
- The round map shows the land about the hero (`NEAR` metres) and turns with him (`--a`, set by povhud.js); what lies further off sits on its rim. A tap opens the whole map.

**Sound**
- `audio.js`: recorded clips (`assets/sfx`, then the private `assets/paid/sfx`, which wins), generated sounds as the fallback; buses `fxb`, `amb`, `duckG`; `LOUD` levels, `GAP` between two of the same.
  Sound may only start on a tap (`init()` on every tap). Music = Kevin MacLeod tracks that cross-fade (menu, calm, war); not kept by sw.js. `settings.mus` = how loud, `settings.music` false = off.
- `feel.js`: what the player is told by sound, vibration or a mark on the map: `alert(x, z, kind, text, pri 0-3, secs, horn)`; `app.lastAlert` = the place to jump to; `app.buzz(ms)`. Guard new sounds of places with
  `feel.unseen(x, z)`. Recorded voices: `assets/voices/<role>_<kind>_<n>.m4a` and the story's `story_<line>.m4a` (tools/voices.py; `sound.line(id)`: the others are quiet while somebody tells the story).

**Online**
- `net.js` = the wire of online 1v1 (WebRTC through PeerJS 1.5.4, loaded on demand; `?loop` = two tabs of one browser). The host runs the game, the guest is a puppet (`game.puppet`), both have `game.pvp`.
  `ORDERS` = every order a guest may give, with its arguments checked: **a new Game method behind a button must be added there** (`NOW` = starts at once on the guest's screen, `ASK` = the rules answer first).
  `HostSync` sends 10 pictures a second with only the numbers that changed; happenings travel as short rows (`GuestSync.event`): every new effect the guest should see needs one. Never trust what arrives.
- `online.js` = lobby, invite link (`#host=CODE&map=ID,SEED`, `#join=...`), waiting panel, the way back into a match, Play again, the computer taking over. A host who waits is kept in sessionStorage `bf.hosting`, so a reload keeps the code.
  Full pictures carry the rally points (`m.y`); the guest's own message says where his figure is and whether it is indoors (`r`).
- Several STUN servers plus relays from `assets/turn.json` (the owner's free Metered "Open Relay" plan, app `bannerfall`, 500 MB a month, dashboard.metered.ca). `?relay` in the URL forces the relay.
- Buildings are turned by `game.puppet`, so each player sees the fronts of his own town; `rts.home` = the view the N button goes back to.

**Modes**
- `MODES` and `DIFF` in data.js (every number is explained there; `desc`, `field`, `quest` = the line on the setup page). Every mode but Battle begins with ONE idle peasant and the hero by each Town Hall:
  what to do first is up to the player.
- Skirmish: burn the enemy Town Hall. Castle: Bronze Age start, hold a finished Castle for `CASTLE_HOLD` (300 s) or wipe them out. Battle (`battle.js`): two armies, reserves and waves, three banners; whoever
  holds all three breaks the other army. Survival: ten waves (`waveSize`; `app.waveText` = the line under the top bar). Online: Skirmish rules, `game.pvp`. `summary.js` = the page
  after a match: why it is over, both sides compared (from `T.sum`, a small tally kept while you play), stars or a tip, what to do next. Online the host sends the guest his numbers (`sum`).
- `ai.js` = the opponent in all of them: a town that grows, bands that march together (`launch`, `march`, `goHome`), `defend`, raids, landings. On Knight and Warlord it picks one of five war plans (`STYLES`; `setStyle` bends
  the `DIFF` numbers into `ai.D`); a Squire takes its measure from the player (`wantArmy`, small `party()`s) and tires after 20 minutes. `sites()` = camps and far
  veins; `late` (0 at minute 20, 1 at minute 35) brings a match to an end; its upgrades stay near yours; `resume()` finds its bands again in a saved game; `awake` = it takes over for a friend who left.
  `feat` = the least time between two special attacks of its hero (Squire: never), `back` = how long he stays away when he has fallen: his blows decide most lost sieges, so these two dials move a lot.
  Tuned with `tools/matches/run.py` (whole matches against simulated people, no graphics, 100 matches in about 3 minutes): somebody in the first match ever beats Squire (all of 16, about 13 minutes); Knight loses 4 of 10
  to an average player and 9 of 10 to a good one (Dec 2026: the computer now always brings its strong own hero, so Knight gathers a little slower; `sky` in `DIFF` = the Skyborn as enemies keep the older numbers); Warlord loses 1 of 3 to a good player and 3 of 5 to an expert. Changing unit numbers, upgrades, `RAZE` or the target rules shifts all of this: measure again.
- Campaign (`campaign.js`): two `CHAPTERS`, The Warlord (seven missions, here) and Skyfall (five, `skymissions.js`), open side by side, each with its own progress (`bf.campaign2`, `bf.campaign3`); `missionkit.js` = what they share: places,
  bands, drop pods (`pod`, `pods`, `drop`), the chosen strength. `me` / `foe: 'skyborn'` = who they are in a mission; `ai.extra` = more soldiers for SkyAI; `b.quiet` = nobody attacks this building by himself; `fow.eyes` = places everybody sees.
  `MISSIONS` = `setup`, `tick`, goals (`done`, and if it helps `n`, `timer`, `at`, `glow`, `keep`); `by()` and `some()` read the chosen strength; `aiOff` = the mission scripts its own enemy;
  `ms.boss` never earns veteran ranks.
  Story: `story.js` plays the scenes (`open` after Begin, `finish` at a win; seen once per phone: `bf.scenes`) and the lines people say in between (`g.onSay('id', place)`), `lines.js` = every word, who says it and where the camera looks.
  Changed a word? Run `tools/voices.py --story`, then `tools/art.py`. While a scene runs `body.cine` hides the buttons and the game goes on; `fow.show` = places a scene lets you see. The player's hero never speaks (he may be the Wizard).
  Villains = unit types with `boss: 1` in data.js / skydata.js (`chief`, `warlord`, `blackknight`, `admiral`; looks in `KINDS`, `dye` = his own colour instead of his side's); `promote(g, type)` in missionkit.js turns the enemy's first hero into one; `boss:` on a
  goal = his life bar in the list. `shoo` moves deer out of enemy camps.
  Each mission also has `learn`, `won`, `star`, `tip`. Stars in `bf.stars` (`starsOf`/`saveStars`); `missions.js` = the cards of the campaign page. `goals.js` = the story card and
  the list of goals (one line in hero view), `guide.js` = the gold arrow over the place a goal, a lesson or a reminder is about and the flag on the small map (both views). Test link: `#mission=N,civ,level&map=…`.
- Tutorial (`tutorial.js`): `STEPS` (words, `done`, `glow` = the button to light up, `mark` = where the arrow points, `always` = set up again after loading); the words follow what the player is doing, and nothing is
  ever in a hurry. `panel('Name')` finds a button by its label: a button renamed in hud.js must be renamed there too.
  `nudge.js` = reminders for beginners in the line at the bottom (Squire and mission I only; one at a time, quiet for 25 s after an alarm; a tap does it; what you have done in three games never comes again: `bf.known`).
- God mode: `game.god` (`cheat`, `cheatAge`, `cheatSpawn`), summoned units (`god: 1` in data.js; their models are `lazy`: only loaded when such a game starts), for yourself or, not online, for the enemy (they go for your nearest man at once; `waitT` = the computer leaves them alone for 45 s). Online only if both ticked it; never in the tutorial or the campaign.
  The dragon, griffon, centaur and barghest are bought models (`../paid/creature_*.glb` in `MODELS`). Without them the free dragon flies instead (`spare`) and the others are left out of the ⚡ page (`need`).
  `ironclad` = the first of the Skyborn (see Skyfall), also to be summoned here. Built by
  `tools/blender/ironclad.py` (shape, pictures, bones, clips; `--look DIR`, `--clips DIR` for pictures; then `lod.py`). `pulse` in data.js = his cannon (shot kind 'pulse' in game.js; `gun` = where the muzzle is: measure
  again when the model changes), `Glow` = material that shines by itself, `maps: 1` = brings its own relief and shine, footfalls in feel.js, `limb()` in anim.js = his arm in 1st person. Meant to beat 5 swordsmen, not 7, and to lose to 3 knights.
  Flyers: `u.air` = metres above the ground right now (`alt` in data.js; claws come down to strike; men with swords who reach one bring it low, `downT`), use it wherever something is aimed at, drawn over or measured to them. `Crash` = their fall, spliced from three clips (`FALL`).

## Art: where it comes from and the tools that make it
Record every asset in `assets/CREDITS.md`; only CC0 or permissively licensed things (never images from Google). Raw downloads go to `assets/incoming/` (git-ignored). Textures ≤ 1K. Budgets: buildings ≤ 10k triangles,
ships ≤ 7k, trees ≤ 700, soldiers ~3.5k with a light version of ~900.
- **Blender 4.5** at `~/Applications/Blender.app`; **Playwright** (Python), Pillow and Chromium in `~/.local/bannerfall-tools` (run scripts with `~/.local/bannerfall-tools/bin/python`); GitHub CLI at `~/.local/bin/gh`.
- **Mixamo** (Adobe; free inside games, *not* CC0: never publish the raw FBX): `tools/blender/mixamo.py char|clips|creature` (`--dress` paints cloth for the team dye) makes `assets/anim/mx_*.glb`; `combat_clips.py`, `lod.py`
  (light versions). The owner signs in to mixamo.com in the browser pane; read the export job's `/monitor` response (network log) for the one-time link and curl it. Viewers: `tools/animview.html`, `animsheet.html`.
- **Animals** (Sketchfab CC BY, Quaternius CC0; wolf, boar, fox are bought and private): `tools/blender/animal.py IN OUT --keep A,B --rename A=Idle --tex 1024 --atlas`.
- **Models**: `tools/models.py prepare <file> <slot> [--yaw 90] [--tex 512] [--keep N] [--drop pattern] [--paid] [--bright 1.4] [--source "credit"]`; `slimglb.py` packs textures. Owner's guide: `docs/MODELS.md`.
  Tripo: the API key is only in `~/.config/bannerfall/tripo_key` (never read, print or commit it); generations cost money: ask first. Sketchfab: Download on the model page, then the one-time link from the network log
  (never call their API with the page's token).
- **Bought packs**: Unreal (Fab) packs live in `~/Documents/Unreal Projects/BannerfallExport`: `tools/unreal/export_fab.py`, `export_bp.py`, `export_anims.py`, then `tools/blender/thumbs.py` + `tools/thumbs_sheet.py` for contact sheets.
  Creatures: `tools/blender/creature.py OUT.glb --tris N --lo N --body body.glb Clip=file.glb ...` joins body, hair and moves into one file with one picture (read its log: Blender exits 0 even when it failed). This Mac has Unreal 5.9.
  Unity (Hivemind) packs: `tools/unity_prefabs.py import <pkg>` / `export list.txt <out>` (close the Unity editor first). `tools/unity.py export` writes our own units and buildings for Unity. Epic's Paragon and sample projects, Viking
  Village and Book of the Dead may only be used in their own engines.
- **Nature, props, cliffs**: Poly Haven CC0 through `tools/blender/nature.py` and `props.py`.
- **Sound**: `tools/sfx.py` (clips can be layered and partly made by `synth.py`; `--music` cuts the battle tracks; running it for the private clips rewrites `assets/paid/sfx/sfx.json`), `animal_sounds.py`, `voices.py` (Piper TTS).

## Testing before you push
- `~/.local/bannerfall-tools/bin/python tools/sweep.py` (presses every button for every unit and building, plays as every unit type, all five peoples and the Skyborn; must say SWEEP CLEAN) and
  `~/.local/bannerfall-tools/bin/python tools/test_game.py` (all modes, hero view, phone layout with the 44 px check, online in two tabs; must say ALL TESTS PASSED). Both run their parts side by side (about 2 minutes; `--one` = one after the other). Pictures go to `tools/test-output/`. `--live` tests GitHub Pages,
  `--soft` uses the slow software renderer. Run them from a frozen copy of the project if you keep editing meanwhile.
- `tools/balance.py`: equal-value armies fight each other; run it after changing unit numbers. `python3 tools/matches/run.py S0x16,K1x20,K2x20,W2x20 NAME`: whole matches against simulated people (`people.js`), needs node; `G8K1x8` = mission 8 on Knight.
- `node --expose-internals tools/undef.cjs` finds names that are used but defined nowhere (a missing import shows only when that line runs): must say ALL NAMES FOUND.
- Local preview: `.claude/launch.json`. macOS blocks the preview server from reading the Desktop folder, so it serves a copy: sync it first with
  `rsync -a --delete --exclude .git --exclude .claude ./ <DocumentRoot from .claude/launch.json>/`. A hidden preview pane pauses animation: drive tests with screenshots or the loop below.
- Fast-forward from the console: `for (let i=0;i<6000;i++){bannerfall.game.update(.05);bannerfall.ai.update(.05)}`.
- Check a phone-sized landscape viewport (740×360, touch) as well as desktop, and look at every new picture yourself.

## Roadmap
Done: Skyfall (the Skyborn; also online and as the second chapter of the campaign), the five peoples, each with a power hero of its own, four ages, economy, naval war, Castle mode, campaign, tutorial, God mode, online 1v1, day and night, hero view with hand-to-hand fighting, day-to-day comfort (saving, help, groups).
Ideas next: a mounted fight worth its own controls, team games online, more maps.
