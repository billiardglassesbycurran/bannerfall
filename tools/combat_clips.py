"""Pack the fighting, dodging and reaction clips into assets/anim/mx_combat.glb (Mixamo packs already downloaded to
assets/incoming/mixamo/, never published raw).   ~/.local/bannerfall-tools/bin/python tools/combat_clips.py"""
import pathlib, subprocess, sys
ROOT = pathlib.Path(__file__).resolve().parent.parent; M = ROOT / 'assets/incoming/mixamo'
GS, SS, MG = 'greatsword/great sword ', 'sword_shield/sword and shield ', 'magic/Standing '
CLIPS = {
    # great sword: an overhead chop, a leaping smash, the blade driven into the ground, a kick, guard + blow on the guard, flinches, death, cheer
    'gs_over': GS + 'slash (3)', 'gs_leap': GS + 'jump attack', 'gs_plant': GS + 'casting', 'gs_kick': GS + 'kick',
    'gs_guard_idle': GS + 'blocking (2)', 'gs_guardhit': GS + 'impact', 'gs_hit1': GS + 'impact (2)', 'gs_hit2': GS + 'impact (3)',
    'gs_death2': 'greatsword/two handed sword death (2)', 'gs_cheer': GS + 'power up',
    # sword and shield: raising the shield
    'ss_guardup': SS + 'block',
    # legs for moving sideways and backwards, sprint
    'walk_b': MG + 'Walk Back', 'walk_l': MG + 'Walk Left', 'walk_r': MG + 'Walk Right', 'run_b': MG + 'Run Back', 'run_l': MG + 'Run Left', 'run_r': MG + 'Run Right', 'sprint_run': MG + 'Sprint Forward',
    # flinches and falls by the side the blow came from
    'h_front': MG + 'React Small From Front', 'h_back': MG + 'React Small From Back', 'h_left': MG + 'React Small From Left', 'h_right': MG + 'React Small From Right',
    'd_back': MG + 'React Death Backward', 'd_fwd': MG + 'React Death Forward', 'd_left': MG + 'React Death Left', 'd_right': MG + 'React Death Right',
    # the Wizard's other two bolts and his guard
    'm_bolt2': MG + '1H Magic Attack 02', 'm_bolt3': MG + '1H Magic Attack 03', 'm_guard_idle': MG + 'Block Idle',
}
if __name__ == '__main__':
    pairs = [f'{n}={M / (p + ".fbx")}' for n, p in CLIPS.items()]
    miss = [p for p in pairs if not pathlib.Path(p.split('=', 1)[1]).exists()]
    if miss: sys.exit('missing (unzip the packs in assets/incoming/mixamo first): ' + ', '.join(miss))
    r = subprocess.run([str(pathlib.Path.home() / 'Applications/Blender.app/Contents/MacOS/Blender'), '-b', '--factory-startup', '-P', str(ROOT / 'tools/blender/mixamo.py'), '--', 'clips', str(ROOT / 'assets/anim/mx_combat.glb'), *pairs], capture_output=True, text=True)
    print('\n'.join(l for l in (r.stdout + r.stderr).splitlines() if 'MIXAMO' in l or 'Error' in l))
