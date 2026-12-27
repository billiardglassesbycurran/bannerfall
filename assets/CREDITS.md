# Asset credits

All textures here are **CC0 (public domain)** — free for any use, no attribution required. Credited anyway with thanks.
Files were resized/recompressed for phones.

| File | Source |
|---|---|
| aerial_grass_rock, stony_dirt_path, aerial_rocks_02, coast_sand_01, bark_brown_02, castle_wall_slates, clay_plaster, clay_roof_tiles, reed_roof_04 | [Poly Haven](https://polyhaven.com) (diffuse maps, 1K; the four ground textures also use their normal maps `*_nor.jpg`, 512 px, since v0.49) |
| LeafSet016 (oak leaves), LeafSet019 (fir sprigs) | [ambientCG](https://ambientcg.com) (colour + opacity, 1K) |
| forest_leaves_02 (forest floor, 1K), farm_furrows + `_nor` (farm fields, 512 px), mossy_cobblestone + `_nor` (yards round the Town Hall and Castle, 512 px) | [Poly Haven](https://polyhaven.com): [Forest Leaves 02](https://polyhaven.com/a/forest_leaves_02), [Farm Furrows](https://polyhaven.com/a/farm_furrows), [Mossy Cobblestone](https://polyhaven.com/a/mossy_cobblestone) (added v0.52) |
| fern_color, fern_alpha (fern fronds, from the Fern 02 model) | [Poly Haven](https://polyhaven.com/a/fern_02) (colour + opacity, 512px) |

## Voices (assets/voices)

The unit voice lines and the spoken story of the campaign (`story_*.m4a`) were generated offline with **Piper** (open-source text-to-speech, MIT licence, github.com/rhasspy/piper) using
the **LibriTTS-R** voice model (en_US-libritts_r-medium; its dataset, openslr.org/141, is **CC BY 4.0** — speakers from
public-domain LibriVox audiobooks). Made with `tools/voices.py`. Dragon roars and the Battle Car engine are synthesised from
scratch in the same script.

## Animal sounds (assets/sounds)

Cut from free recordings on Wikimedia Commons with `tools/animal_sounds.py` (trimmed, faded, loudness evened, re-encoded):

| Clips | Source | Licence |
|---|---|---|
| sheep_0, sheep_1 | ["Sheep bleating.ogg"](https://commons.wikimedia.org/wiki/File:Sheep_bleating.ogg) by earthcalling | Public domain |
| bear_0–2 | ["Bear growl.ogg"](https://commons.wikimedia.org/wiki/File:Bear_growl.ogg) by Shizhao | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) |
| elk_0 | ["American Elk Bugling.ogg"](https://commons.wikimedia.org/wiki/File:American_Elk_Bugling.ogg) by Jim Pisarowicz | Public domain |
| eagle_0 | ["Yellowstone sound library - Bald Eagle - 003.mp3"](https://commons.wikimedia.org/wiki/File:Yellowstone_sound_library_-_Bald_Eagle_-_003.mp3) by NPS & MSU Acoustic Atlas / Jennifer Jerrett | Public domain |

## Nature models (assets/nature)

Photo-scanned **CC0** models from [Poly Haven](https://polyhaven.com), reduced to a few hundred triangles each with
`tools/blender/nature.py` (colour + normal maps at 512px):

| File | Source |
|---|---|
| rocks.glb (six mossy rocks) | [Rock Moss Set 01](https://polyhaven.com/a/rock_moss_set_01) |
| stump.glb | [Tree Stump 01](https://polyhaven.com/a/tree_stump_01) |
| log.glb (fallen log) | [Dead Tree Trunk](https://polyhaven.com/a/dead_tree_trunk) |
| props.glb (v0.52, made by `tools/blender/props.py`): barrel | [Wooden Barrels 01](https://polyhaven.com/a/wooden_barrels_01) |
| props.glb: crate | [Wooden Crate 01](https://polyhaven.com/a/wooden_crate_01) |
| props.glb: bucket | [Wooden Bucket 01](https://polyhaven.com/a/wooden_bucket_01) |
| props.glb: firepit | [Stone Fire Pit](https://polyhaven.com/a/stone_fire_pit) |
| props.glb: hatchet | [Hatchet](https://polyhaven.com/a/hatchet) |
| props.glb: pick | [Picke Dirty 01](https://polyhaven.com/a/picke_dirty_01) |
| props.glb: door, leaf | [Large Castle Door](https://polyhaven.com/a/large_castle_door) |
| props.glb: shield | [Kite Shield](https://polyhaven.com/a/kite_shield) |
| cliffs.glb (v0.52): boulder, face, cliff | [Boulder 01](https://polyhaven.com/a/boulder_01), [Rock Face 01](https://polyhaven.com/a/rock_face_01), [Mountainside](https://polyhaven.com/a/mountainside) |

## Licensed building models (assets/paid, private)
Bought with the owner's licence and published only inside the game (the raw files live in a private repository, as the
licences require). Town Hall, House, Storehouse, Barracks, Lumber Camp, Mining Camp, Watchtower and the Castle (assembled
from kit pieces) come from "Medieval Fantasy City Kit"; Temple and Market from "Fantasy Kingdom Capital Kit". Both by
LAYA DESIGN, via Fab (Standard License). Exported with tools/unreal/export_fab.py, slimmed with tools/models.py --paid.
Stable, Archery Range, Siege Workshop, Blacksmith, Outpost and Dock come from Hivemind's "Modular Wooden Buildings"
(Unity Asset Store, Single Entity licence), exported with tools/unity_prefabs.py.
v0.46: Mill = "Old Windmills Modular", Mining Camp = "Medieval Fantasy Cave Camp" tent camp, runestones = "Runestone Forest"
(all LAYA DESIGN, Fab Standard License); wolves, wild boars and foxes = "Animal Variety Pack" (Epic Games, Fab).

## Custom 3D models (assets/models)

| File | Source | Licence |
|---|---|---|
| warship.glb (Viking longship, used for every side's warship) | ["Viking longship"](https://sketchfab.com/3d-models/viking-longship-3d649f8373514860b69ff6f874c0efb5) by massive-graphisme (Sketchfab), slimmed to ~7k triangles | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| hall.glb (Town Hall) | ["Medieval house \| Generic Textures \| Game ready"](https://sketchfab.com/3d-models/medieval-house-generic-textures-game-ready-3eb9e3b600264e2f99100fc43619497e) by by__Rx (Sketchfab) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| house.glb (House) | ["Medieval house"](https://sketchfab.com/3d-models/medieval-house-a8ad9d2723444b1b8ac054c232e61f12) by DoniTodorov (Sketchfab), slimmed to ~4.6k triangles | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| store.glb (Storehouse) | ["Medieval Tavern (2k vertices) - free game asset"](https://sketchfab.com/3d-models/medieval-tavern-2k-vertices-free-game-asset-a06dfdc919334bfc95de720ad98f4295) by Andy Woodhead (Sketchfab) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| barracks.glb (Barracks) | ["Romano-British House in Medieval London - free"](https://sketchfab.com/3d-models/romano-british-house-in-medieval-london-free-a13b6ace269945a78918518d69378eef) by Andy Woodhead (Sketchfab), slimmed to ~8k triangles | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| stable.glb (Stable) | ["Old wooden barn"](https://sketchfab.com/3d-models/old-wooden-barn-4887c7e3de244a9db3eb5b4974418b1b) by Elizabeth Watts (Sketchfab), slimmed to ~7k triangles | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| temple.glb (Temple) | ["Medieval house"](https://sketchfab.com/3d-models/medieval-house-904038d693b945d4843decee87fb0eb5) by Vanuartw (Sketchfab), slimmed to ~8k triangles | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| fishboat.glb (Fishing Boat) | ["Rowing Boat"](https://sketchfab.com/3d-models/rowing-boat-4eedc7ec7bac481f957474ecd89f5ba2) by carlcapu9 (Sketchfab) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| transport.glb (Transport Ship) | ["Gislinge Viking Boat"](https://sketchfab.com/3d-models/gislinge-viking-boat-01098ad7973647a9b558f41d2ebc5193) by Opus Poly (Sketchfab) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| fireship.glb (Fire Ship) | ["Dromon medieval ship"](https://sketchfab.com/3d-models/dromon-medieval-ship-740f6d7c5e92476f98d5507ab8422b4c) by Mitro123 (Sketchfab) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| galleon.glb (Cannon Galleon) | ["Empty Ship"](https://sketchfab.com/3d-models/empty-ship-f254f07be1324a138da32833b32486d8) by Liaval (Sketchfab), slimmed to ~10k triangles | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| cog.glb (War Cog) | ["Caravel Ship"](https://sketchfab.com/3d-models/caravel-ship-c9819a0e8a57429f888b74978219fb7a) by Ginny Sutton (Sketchfab), slimmed to ~12k triangles | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |

Models made with Tripo (tripo.com) go here too, with the account/plan they were made under.

## Animated characters

- **Mixamo** (Adobe, mixamo.com): the realistic soldiers and villagers since v0.31 — characters Paladin W/Prop J Nordstrom,
  Erika Archer With Bow/Arrow, Peasant Man, Brute (berserkers, villagers) and Castle Guard 01/02 (Royal Guard, Halberdier), and motion-captured clips (sword & shield, great sword, longbow, rifle, farming,
  sitting). Converted with `tools/blender/mixamo.py` into `assets/anim/mx_*.glb`. **Not CC0**: Mixamo's terms let them be used
  royalty-free inside a game, but not redistributed as standalone assets — please don't reuse these files outside Bannerfall.
- **Commander** (v0.49): Mixamo character Uriel A Plotexia — same Mixamo terms as above (`assets/anim/mx_uriel.glb`).
- **Wizard hero** (v0.48): Mixamo character Ganfaul M Aure and the "Pro Magic Pack" clips — same Mixamo terms as above
  (`assets/anim/mx_wizard.glb`, `assets/anim/mx_magic.glb`).
- **God mode creatures:** Mixamo characters Warrok W Kurniawan (Troll), Demon T Wiezzorek (Demon) and Skeletonzombie
  T Avelange (Skeleton) — same Mixamo terms as above (`assets/anim/mx_warrok|mx_demon|mx_skeleton.glb`).
- **Mountain Dragon, Griffon, Centaur and Barghest** (God mode, v0.60): "Quadruped Fantasy Creatures" by **PROTOFACTOR INC**, via Fab (Standard License: inside the game
  only, so the files are in the private repo). Exported with `tools/unreal/`, joined and slimmed with `tools/blender/creature.py`.
- **Ironclad** (God mode, v0.62): shape, pictures, moves and sounds made for Bannerfall from code (`tools/blender/ironclad.py`, `tools/synth.py`). Our own design.
- **The Skyborn** (Skyfall mode, v0.63): troops, robots, hover machines (`assets/anim/sky_*.glb`), buildings and the drop pod (`assets/sky/`) and sounds made for Bannerfall from code (`tools/blender/forge.py`, `skyborn.py`, `skybase.py`, `tools/synth.py`). Our own design.
- **Dragon** (only drawn when the bought one is missing): "Animated Dragon Three Motion Loops" by **LasquetiSpice** (https://sketchfab.com/LasquetiSpice), from
  https://sketchfab.com/3d-models/animated-dragon-three-motion-loops-eca98cf6cd084c1596cecf716e110c29 — licensed under
  **Creative Commons Attribution 4.0** (http://creativecommons.org/licenses/by/4.0/). Reduced to ~6,500 triangles with
  `tools/blender/mixamo.py creature` → `assets/anim/creature_dragon.glb`.
- **Ultimate Animated Animal Pack** by Quaternius (quaternius.com), CC0. The horse with its walk/gallop/idle/death
  clips in `assets/anim/animal_horse.glb` (licence text in `assets/anim/LICENSE-Quaternius.txt`).

## Animated animals (assets/anim)

| File | Source | Licence |
|---|---|---|
| animal_elk.glb (the wild deer/elk herds) | ["Realistic Animated Elk 3D Model"](https://sketchfab.com/3d-models/realistic-animated-elk-3d-model-787834f9caa2474d9f1814b807c072d7) by WildMesh 3D (Sketchfab), 5 of its 53 clips kept | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| animal_bear.glb (bears in the wilds) | ["Realistic Animated Bear 3D Model"](https://sketchfab.com/3d-models/realistic-animated-bear-3d-model-bffc3c87d2d148ff8533e1cc8a11c9f1) by WildMesh 3D (Sketchfab), 5 of its 81 clips kept, textures packed into one | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| animal_cow.glb (cows grazing by each town) | ["Animated-cow"](https://sketchfab.com/3d-models/animated-cow-a47ed54e35fc4dbfadeadde68219cb70) by emptypen2477 (Sketchfab), 4 of its 27 clips kept | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| animal_sheep.glb (sheep grazing by each town) | ["Sheep anim"](https://sketchfab.com/3d-models/sheep-anim-dfdefe7cb9364b2aa2988321c79db1a9) by blam (Sketchfab) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| animal_eagle.glb (eagles circling overhead) | ["White Eagle Animation Fast Fly"](https://sketchfab.com/3d-models/white-eagle-animation-fast-fly-30203bf39e5145f19c79e83c550139d3) by GremorySaiyan (Sketchfab) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |

## Music (assets/music, v0.56)

Music by **Kevin MacLeod** ([incompetech.com](https://incompetech.com)), licensed under
[Creative Commons: By Attribution 4.0](https://creativecommons.org/licenses/by/4.0/). Re-encoded for phones (AAC 64 kbps).

| File | Track |
|---|---|
| menu | "Teller of the Tales" |
| calm_0, calm_1, calm_2 | "Thatched Villagers", "Village Consort", "Minstrel Guild" |
| war_0, war_1, war_2 | "Five Armies", "Heroic Age", "Crusade" (shortened: they start where the drums come in) |

## Sound effects (assets/sfx, v0.56)

Cut, trimmed and re-encoded with `tools/sfx.py` (raw downloads in `assets/incoming/sfx/`, git-ignored).

| Clips | Source | Licence |
|---|---|---|
| clang, thud, arrow, splash, zap, ambience loops (wind, forest, rain) | Sound effects by **Gravity Sound** ([gravitysound.studio](https://www.gravitysound.studio/)) on [Wikimedia Commons](https://commons.wikimedia.org/wiki/Category:Audio_files_by_Gravity_Sound): Sword Clash 1–5, Block, Punch Flesh, Sword Swipe, Slice, Jump into Water, Spell Attack, Crash hit, Dropping rocks on ground, Wind in forest, Forest ambience, Rain on leaves | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| clang, chop, stone, whoosh, zap, gold | ["80 CC0 RPG SFX"](https://opengameart.org/content/80-cc0-rpg-sfx) by rubberduck (OpenGameArt) | CC0 |
| knock, splash, cannon, boom, hoof | ["100 CC0 SFX"](https://opengameart.org/content/100-cc0-sfx) by rubberduck (OpenGameArt) | CC0 |
| chop, step, hoof | ["50 RPG sound effects"](https://opengameart.org/content/50-rpg-sound-effects) by Kenney (OpenGameArt) | CC0 |
| thunder | ["Rhumphries - rbh-thunder-storm.ogg"](https://commons.wikimedia.org/wiki/File:Rhumphries_-_rbh-thunder-storm.ogg) by RHumphries | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) |

The horn, the fanfares and the tunes for victory and defeat were made for the game (`tools/synth.py`). The cow and many battle sounds are bought
clips (Fusehive library, GameDev Market); the ring of heavy metal in the fighting is from "METALLIC - 50 Impact Sound Effects" by Dark Fantasy Studio
(Fab, Standard License). They are not in this repository.

## Font (assets/fonts)

**Cinzel** by The Cinzel Project Authors (Natanael Gama), from [Google Fonts](https://fonts.google.com/specimen/Cinzel),
[SIL Open Font License 1.1](fonts/OFL-Cinzel.txt) (licence text in `assets/fonts/OFL-Cinzel.txt`). Subset to Latin, WOFF2.

## Menu paintings (assets/menu)

Made for the game: scenes staged in its own world and painted over by our own tools (`tools/paintings`). The figures in them are the soldiers, heroes and
animals listed above.
