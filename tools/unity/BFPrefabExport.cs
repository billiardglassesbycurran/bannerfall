// Bannerfall: export whole-building prefabs from Unity Asset Store kits as plain .obj + .mtl (world space, LOD0 only).
// Copied into ~/BannerfallUnity/Assets/Editor/ by tools/unity_prefabs.py, which runs Unity in batch mode:
//   Unity -batchmode -projectPath ~/BannerfallUnity -executeMethod BFPrefabExport.Run -bfList list.txt -bfOut <folder> -quit
// list.txt = one prefab asset path per line (e.g. Assets/Hivemind/.../PF_House_01.prefab).
// Materials are read from their saved properties (works even when the pack's HDRP shaders are missing in this URP project);
// the base-colour texture's full path goes into the .mtl so Blender can find it.
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Text;
using UnityEditor;
using UnityEngine;

public static class BFPrefabExport
{
    static readonly CultureInfo C = CultureInfo.InvariantCulture;
    static readonly string[] BaseNames = { "basecolor", "albedo", "maintex", "basemap", "diffuse", "basetex", "colormap", "_color" };

    static string Arg(string name)
    {
        var a = System.Environment.GetCommandLineArgs();
        for (int i = 0; i < a.Length - 1; i++) if (a[i] == name) return a[i + 1];
        return null;
    }

    public static void Run()
    {
        string list = Arg("-bfList"), outDir = Arg("-bfOut");
        Directory.CreateDirectory(outDir);
        foreach (var line in File.ReadAllLines(list))
        {
            var path = line.Trim(); if (path.Length == 0) continue;
            var prefab = AssetDatabase.LoadAssetAtPath<GameObject>(path);
            if (prefab == null) { Debug.Log("BF missing " + path); continue; }
            var go = (GameObject)PrefabUtility.InstantiatePrefab(prefab);
            go.transform.position = Vector3.zero; go.transform.rotation = Quaternion.identity;
            try { Export(go, Path.Combine(outDir, prefab.name)); Debug.Log("BF exported " + prefab.name); }
            catch (System.Exception e) { Debug.Log("BF failed " + prefab.name + ": " + e.Message); }
            Object.DestroyImmediate(go);
        }
    }

    static HashSet<Renderer> SkipLods(GameObject go)
    {
        var skip = new HashSet<Renderer>();
        foreach (var g in go.GetComponentsInChildren<LODGroup>(true))
        {
            var lods = g.GetLODs();
            for (int i = 1; i < lods.Length; i++) foreach (var r in lods[i].renderers) if (r) skip.Add(r);
        }
        return skip;
    }

    static void Export(GameObject go, string stem)
    {
        var obj = new StringBuilder(); var mtl = new StringBuilder(); var mats = new Dictionary<Material, string>();
        obj.Append("mtllib ").Append(Path.GetFileName(stem)).Append(".mtl\n");
        int vbase = 1, parts = 0; var skip = SkipLods(go);
        foreach (var mf in go.GetComponentsInChildren<MeshFilter>(false))
        {
            var mr = mf.GetComponent<MeshRenderer>(); var mesh = mf.sharedMesh;
            if (!mr || !mr.enabled || !mesh || skip.Contains(mr) || mr.shadowCastingMode == UnityEngine.Rendering.ShadowCastingMode.ShadowsOnly) continue;
            var m = mf.transform.localToWorldMatrix; var v = mesh.vertices; var n = mesh.normals; var uv = mesh.uv;
            bool flip = m.determinant < 0;
            obj.Append("o ").Append(mf.name.Replace(' ', '_')).Append('_').Append(parts++).Append('\n');
            foreach (var p in v) { var w = m.MultiplyPoint3x4(p); obj.AppendFormat(C, "v {0:0.#####} {1:0.#####} {2:0.#####}\n", -w.x, w.y, w.z); }
            for (int i = 0; i < v.Length; i++) { var t = i < uv.Length ? uv[i] : Vector2.zero; obj.AppendFormat(C, "vt {0:0.#####} {1:0.#####}\n", t.x, t.y); }
            for (int i = 0; i < v.Length; i++) { var w = i < n.Length ? m.MultiplyVector(n[i]).normalized : Vector3.up; obj.AppendFormat(C, "vn {0:0.####} {1:0.####} {2:0.####}\n", -w.x, w.y, w.z); }
            var sm = mr.sharedMaterials;
            for (int s = 0; s < mesh.subMeshCount; s++)
            {
                var mat = s < sm.Length ? sm[s] : null; if (mesh.GetTopology(s) != MeshTopology.Triangles) continue;
                obj.Append("usemtl ").Append(MatName(mat, mats, mtl)).Append('\n');
                var tri = mesh.GetTriangles(s);
                for (int i = 0; i < tri.Length; i += 3)
                {
                    int a = tri[i] + vbase, b = tri[i + 1] + vbase, c = tri[i + 2] + vbase;
                    if (!flip) { var tmp = b; b = c; c = tmp; } // mirroring x flips the winding back
                    obj.AppendFormat("f {0}/{0}/{0} {1}/{1}/{1} {2}/{2}/{2}\n", a, b, c);
                }
            }
            vbase += v.Length;
        }
        File.WriteAllText(stem + ".obj", obj.ToString()); File.WriteAllText(stem + ".mtl", mtl.ToString());
    }

    static string MatName(Material mat, Dictionary<Material, string> mats, StringBuilder mtl)
    {
        if (mat == null) return "none";
        if (mats.TryGetValue(mat, out var name)) return name;
        name = "m" + mats.Count + "_" + mat.name.Replace(' ', '_'); mats[mat] = name;
        string tex = null; Color col = Color.white; int best = 99;
        var so = new SerializedObject(mat);
        var envs = so.FindProperty("m_SavedProperties.m_TexEnvs");
        for (int i = 0; envs != null && i < envs.arraySize; i++)
        {
            var e = envs.GetArrayElementAtIndex(i); var key = e.FindPropertyRelative("first").stringValue.ToLowerInvariant();
            var t = e.FindPropertyRelative("second.m_Texture").objectReferenceValue as Texture; if (!t) continue;
            for (int k = 0; k < BaseNames.Length && k < best; k++)
                if (key.Contains(BaseNames[k]) && !key.Contains("mask") && !key.Contains("normal") && !key.Contains("emiss")) { best = k; tex = AssetDatabase.GetAssetPath(t); }
        }
        var cols = so.FindProperty("m_SavedProperties.m_Colors");
        for (int i = 0; cols != null && i < cols.arraySize; i++)
        {
            var e = cols.GetArrayElementAtIndex(i); var key = e.FindPropertyRelative("first").stringValue;
            if (key == "_BaseColor" || key == "_Color") { col = e.FindPropertyRelative("second").colorValue; break; }
        }
        mtl.Append("newmtl ").Append(name).Append('\n').AppendFormat(C, "Kd {0:0.###} {1:0.###} {2:0.###}\n", col.r, col.g, col.b);
        if (tex != null) mtl.Append("map_Kd ").Append(Path.GetFullPath(tex)).Append('\n');
        mtl.Append('\n');
        return name;
    }
}
