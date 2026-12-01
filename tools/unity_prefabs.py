"""Turn finished-building prefabs from Unity Asset Store kits (e.g. Hivemind) into .obj models Blender can slim.

  ~/.local/bannerfall-tools/bin/python tools/unity_prefabs.py import <pack.unitypackage> [...]
  ~/.local/bannerfall-tools/bin/python tools/unity_prefabs.py export <list.txt> <out folder>

import: Unity (batch mode, no window) imports the packages into the helper project ~/BannerfallUnity, then the packs' own
        demo scripts are removed (they need HDRP and would stop Unity's script compiler).
export: list.txt has one prefab path per line (Assets/...prefab); each becomes <out>/<name>.obj + .mtl
        (tools/unity/BFPrefabExport.cs). Then: models.py prepare <out>/<name>.obj <slot> --paid
Close the Unity editor first: batch mode can't open a project that is already open.
Licensed files: keep the outputs in assets/incoming/ (git-ignored) and the slimmed models in assets/paid/ only.
"""
import pathlib, shutil, subprocess, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
PROJECT = pathlib.Path.home() / 'BannerfallUnity'
UNITY = pathlib.Path('/Applications/Unity/Hub/Editor/6000.3.29f1/Unity.app/Contents/MacOS/Unity')
LOG = ROOT / 'assets' / 'incoming' / 'unity_batch.log'


def unity(*args):
    LOG.parent.mkdir(parents=True, exist_ok=True)
    r = subprocess.run([str(UNITY), '-batchmode', '-nographics', '-projectPath', str(PROJECT), '-logFile', str(LOG), *args, '-quit'])
    lines = LOG.read_text(errors='replace').splitlines()
    for l in lines:
        if l.startswith('BF ') or 'error CS' in l: print(l[:200])
    if r.returncode: print(f'Unity exited with code {r.returncode} (see {LOG})')
    return r.returncode


def strip_scripts():
    """The kits' sample scripts depend on HDRP; this project is URP, so they would block compiling our exporter."""
    n = 0
    for d in [PROJECT / 'Assets' / 'Hivemind', PROJECT / 'Assets' / 'HIVEMIND']:
        if not d.exists(): continue
        for f in list(d.rglob('*.cs')) + list(d.rglob('*.asmdef')):
            f.unlink(); m = f.with_name(f.name + '.meta'); m.unlink(missing_ok=True); n += 1
    print(f'removed {n} sample scripts')


def main():
    if len(sys.argv) >= 3 and sys.argv[1] == 'import':
        for pkg in sys.argv[2:]:
            print('importing', pathlib.Path(pkg).name); unity('-importPackage', str(pathlib.Path(pkg).expanduser()))
            strip_scripts()
    elif len(sys.argv) == 4 and sys.argv[1] == 'export':
        ed = PROJECT / 'Assets' / 'Editor'; ed.mkdir(parents=True, exist_ok=True)
        shutil.copy(ROOT / 'tools' / 'unity' / 'BFPrefabExport.cs', ed / 'BFPrefabExport.cs')
        strip_scripts()
        out = pathlib.Path(sys.argv[3]).resolve(); out.mkdir(parents=True, exist_ok=True)
        unity('-executeMethod', 'BFPrefabExport.Run', '-bfList', str(pathlib.Path(sys.argv[2]).resolve()), '-bfOut', str(out))
    else:
        print(__doc__); sys.exit(1)


if __name__ == '__main__':
    main()
