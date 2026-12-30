param(
  [switch]$SkipDownload,
  [switch]$MergeOnly
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$cacheDir = Join-Path $PSScriptRoot 'osm_cache'
$tilesDir = Join-Path $root 'data\tiles'
$backupDir = Join-Path $root 'data\tiles_backup_326'
New-Item -ItemType Directory -Force -Path $cacheDir | Out-Null

# Backup index/overview/poi once before first merge
if (-not (Test-Path $backupDir)) {
  New-Item -ItemType Directory -Force -Path $backupDir | Out-Null
  foreach ($f in @('index.json', 'overview.json', 'poi.json')) {
    $src = Join-Path $tilesDir $f
    if (Test-Path $src) { Copy-Item $src (Join-Path $backupDir $f) -Force }
  }
  Write-Host "[Backup] Backed up index/overview/poi to $backupDir"
}

$endpoints = @(
  'https://overpass-api.de/api/interpreter',
  'https://lz4.overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter'
)

function Build-AreaQuery([double]$s, [double]$w, [double]$n, [double]$e) {
  $bb = ("{0:F4},{1:F4},{2:F4},{3:F4}" -f $s, $w, $n, $e).Replace(',', ',')
  $inv = [System.Globalization.CultureInfo]::InvariantCulture
  $bb = [string]::Format($inv, "{0:F4},{1:F4},{2:F4},{3:F4}", $s, $w, $n, $e)
  return @"
[out:xml][timeout:180];
(
  way["highway"]["highway"!~"proposed|construction|corridor|elevator|bus_stop|platform"]($bb);
  way["building"]($bb);
  way["landuse"]($bb);
  way["leisure"~"park|garden|pitch|playground|stadium|sports_centre"]($bb);
  way["natural"~"water|wood|scrub"]($bb);
  way["waterway"~"river|stream|canal"]($bb);
  way["railway"~"rail|subway|light_rail|tram|platform"]($bb);
  way["amenity"~"university|college|hospital|school|marketplace|bus_station"]($bb);
  way["aeroway"]($bb);
  node["place"~"suburb|neighbourhood|quarter|town|village"]($bb);
  node["tourism"~"attraction|museum|monument"]($bb);
  node["historic"]($bb);
  node["railway"~"station|subway_entrance"]($bb);
  node["aeroway"~"aerodrome|helipad|terminal"]($bb);
);
out body geom;
"@
}

function Fetch-Overpass([string]$query, [string]$outFile) {
  if ((Test-Path $outFile) -and (Get-Item $outFile).Length -gt 5000) {
    Write-Host "[Cache] Skipping existing $(Split-Path -Leaf $outFile) ($([Math]::Round((Get-Item $outFile).Length / 1MB, 2)) MB)"
    return $true
  }
  $body = "data=" + [System.Uri]::EscapeDataString($query)
  for ($attempt = 1; $attempt -le 2; $attempt++) {
    foreach ($ep in $endpoints) {
      try {
        Write-Host "[Fetch] $(Split-Path -Leaf $outFile) via $ep (try $attempt)..."
        $tmp = "$outFile.tmp"
        $wc = New-Object System.Net.WebClient
        $wc.Headers.Add("User-Agent", "ankara-gta-openworld/3.0")
        $wc.Headers.Add("Content-Type", "application/x-www-form-urlencoded")
        $bytes = [System.Text.Encoding]::UTF8.GetBytes($body)
        $resp = $wc.UploadData($ep, "POST", $bytes)
        if ($resp.Length -gt 200) {
          $head = [System.Text.Encoding]::UTF8.GetString($resp, 0, [Math]::Min(400, $resp.Length))
          if ($head -match '<osm') {
            [System.IO.File]::WriteAllBytes($tmp, $resp)
            Move-Item -Force $tmp $outFile
            Write-Host "   OK: $([Math]::Round($resp.Length / 1MB, 2)) MB"
            Start-Sleep -Seconds 4
            return $true
          }
        }
        Write-Warning "   Non-OSM response from $ep"
      } catch {
        Write-Warning "   Failed $ep : $($_.Exception.Message)"
        Start-Sleep -Seconds 6
      }
    }
  }
  return $false
}

$regions = @(
  @{ name = 'esenboga'; s = 40.07; w = 32.92; n = 40.19; e = 33.08; grid = 1 },
  @{ name = 'kuzey';    s = 39.984; w = 32.62; n = 40.10; e = 33.06; grid = 2 },
  @{ name = 'guney';    s = 39.72;  w = 32.55; n = 39.857; e = 33.00; grid = 2 },
  @{ name = 'bati';     s = 39.84;  w = 32.30; n = 40.05;  e = 32.62; grid = 2 }
)

if (-not $SkipDownload -and -not $MergeOnly) {
  foreach ($reg in $regions) {
    $gridN = [int]$reg.grid
    for ($i = 0; $i -lt $gridN; $i++) {
      for ($j = 0; $j -lt $gridN; $j++) {
        $latS = $reg.s + ($reg.n - $reg.s) * $i / $gridN
        $latN = $reg.s + ($reg.n - $reg.s) * ($i + 1) / $gridN
        $lonW = $reg.w + ($reg.e - $reg.w) * $j / $gridN
        $lonE = $reg.w + ($reg.e - $reg.w) * ($j + 1) / $gridN
        $idxNum = $i * $gridN + $j + 1
        $outFile = Join-Path $cacheDir "$($reg.name)_$idxNum.osm"
        $q = Build-AreaQuery $latS $lonW $latN $lonE
        [void](Fetch-Overpass $q $outFile)
      }
    }
  }
}

$osmFiles = Get-ChildItem -Path $cacheDir -Filter "*.osm" | Where-Object { $_.Length -gt 2000 } | Select-Object -ExpandProperty FullName
if (-not $osmFiles -or $osmFiles.Count -eq 0) {
  Write-Host "[Merge] No .osm files found in $cacheDir"
  exit 1
}

Write-Host "[Merge] Converting and merging $($osmFiles.Count) OSM files into $tilesDir..."

$csharp = @'
using System;
using System.IO;
using System.Xml;
using System.Text;
using System.Globalization;
using System.Collections.Generic;
using System.Web.Script.Serialization;

public static class OsmMerger {
    const double LAT0 = 39.9208;
    const double LON0 = 32.8541;
    const double KZ = 110574.0;
    static readonly double KX = 111320.0 * Math.Cos(LAT0 * Math.PI / 180.0);
    const double TILE = 1000.0;

    static readonly Dictionary<string, int[]> ROAD = new Dictionary<string, int[]> {
        {"motorway", new[]{1,14}}, {"motorway_link", new[]{1,7}},
        {"trunk", new[]{2,13}}, {"trunk_link", new[]{2,7}},
        {"primary", new[]{3,12}}, {"primary_link", new[]{3,7}},
        {"secondary", new[]{4,10}}, {"secondary_link", new[]{4,6}},
        {"tertiary", new[]{5,8}}, {"tertiary_link", new[]{5,6}},
        {"residential", new[]{6,7}}, {"unclassified", new[]{6,6}},
        {"living_street", new[]{7,5}}, {"service", new[]{8,4}},
        {"pedestrian", new[]{9,5}}, {"footway", new[]{10,2}},
        {"steps", new[]{10,2}}, {"cycleway", new[]{10,3}},
        {"path", new[]{10,2}}, {"track", new[]{11,3}}
    };

    static readonly Dictionary<string, double> BHEIGHT = new Dictionary<string, double> {
        {"apartments",18},{"residential",12},{"house",7},{"detached",7},{"commercial",14},{"office",24},
        {"industrial",9},{"warehouse",8},{"retail",9},{"school",11},{"university",14},{"hospital",20},
        {"hotel",25},{"mosque",14},{"church",10},{"garage",3},{"garages",3},{"shed",3},{"roof",4},{"service",4},{"hut",3}
    };

    static readonly Dictionary<string, int> BCAT = new Dictionary<string, int> {
        {"industrial",1},{"warehouse",1},{"factory",1},{"commercial",2},{"retail",2},{"office",2},{"hotel",2},
        {"school",3},{"university",3},{"college",3},{"hospital",4},{"mosque",5},{"house",6},{"detached",6},{"residential",7},{"apartments",7}
    };

    class TileBucket {
        public List<object[]> r = new List<object[]>();
        public List<object[]> b = new List<object[]>();
        public List<object[]> a = new List<object[]>();
        public List<object[]> l = new List<object[]>();
    }

    static double Rnd(double v) { return Math.Round(v, 1); }

    public static string MergeFiles(string[] files, string outDir) {
        var inv = CultureInfo.InvariantCulture;
        var seenWays = new HashSet<string>();
        var tiles = new Dictionary<string, TileBucket>();
        var names = new List<object[]>();
        var pois = new List<object[]>();
        var ovR = new List<object[]>(); var ovRK = new List<string>();
        var ovA = new List<object[]>(); var ovAK = new List<string>();
        var ovL = new List<object[]>(); var ovLK = new List<string>();

        int cntB = 0, cntR = 0, cntA = 0, cntL = 0, cntP = 0, cntRW = 0;

        foreach (var fp in files) {
            using (var reader = XmlReader.Create(fp, new XmlReaderSettings { IgnoreWhitespace = true })) {
                while (reader.Read()) {
                    if (reader.NodeType != XmlNodeType.Element) continue;
                    if (reader.Name == "node") {
                        string latS = reader.GetAttribute("lat");
                        string lonS = reader.GetAttribute("lon");
                        if (string.IsNullOrEmpty(latS) || reader.IsEmptyElement) continue;
                        var nt = new Dictionary<string, string>();
                        using (var sub = reader.ReadSubtree()) {
                            while (sub.Read()) {
                                if (sub.NodeType == XmlNodeType.Element && sub.Name == "tag") {
                                    string k = sub.GetAttribute("k"), v = sub.GetAttribute("v");
                                    if (k != null && v != null) nt[k] = v;
                                }
                            }
                        }
                        string nm;
                        if (nt.TryGetValue("name", out nm) && !string.IsNullOrEmpty(nm)) {
                            double lat = double.Parse(latS, inv), lon = double.Parse(lonS, inv);
                            double x = (lon - LON0) * KX, z = (LAT0 - lat) * KZ;
                            string ty = null;
                            string rv, st, pt, pl, av, tr, hi, am;
                            nt.TryGetValue("railway", out rv); nt.TryGetValue("station", out st);
                            nt.TryGetValue("public_transport", out pt); nt.TryGetValue("place", out pl);
                            nt.TryGetValue("aeroway", out av); nt.TryGetValue("tourism", out tr);
                            nt.TryGetValue("historic", out hi); nt.TryGetValue("amenity", out am);
                            if (rv == "station" || rv == "halt" || rv == "tram_stop" || rv == "subway_entrance" || st == "subway" || st == "light_rail" || pt == "station") ty = "st";
                            else if (pl == "suburb" || pl == "neighbourhood" || pl == "quarter" || pl == "town" || pl == "village" || pl == "city" || pl == "locality") ty = "pl";
                            else if (av == "aerodrome" || av == "helipad" || av == "terminal") ty = "av";
                            else if (tr == "attraction" || tr == "museum" || tr == "hotel" || !string.IsNullOrEmpty(hi) || am == "university" || am == "hospital" || am == "place_of_worship") ty = "hi";
                            if (ty != null) {
                                pois.Add(new object[] { ty, nm, Rnd(x), Rnd(z), st ?? rv ?? pl ?? av ?? am ?? "" });
                                cntP++;
                            }
                        }
                    } else if (reader.Name == "way") {
                        string wid = reader.GetAttribute("id");
                        if (wid == null || seenWays.Contains(wid) || reader.IsEmptyElement) continue;
                        seenWays.Add(wid);
                        var t = new Dictionary<string, string>();
                        var pts = new List<double>();
                        using (var sub = reader.ReadSubtree()) {
                            while (sub.Read()) {
                                if (sub.NodeType != XmlNodeType.Element) continue;
                                if (sub.Name == "nd") {
                                    string latS = sub.GetAttribute("lat"), lonS = sub.GetAttribute("lon");
                                    if (!string.IsNullOrEmpty(latS) && !string.IsNullOrEmpty(lonS)) {
                                        double lat = double.Parse(latS, inv), lon = double.Parse(lonS, inv);
                                        pts.Add((lon - LON0) * KX);
                                        pts.Add((LAT0 - lat) * KZ);
                                    }
                                } else if (sub.Name == "tag") {
                                    string k = sub.GetAttribute("k"), v = sub.GetAttribute("v");
                                    if (k != null && v != null) t[k] = v;
                                }
                            }
                        }
                        int np = pts.Count / 2;
                        if (np < 2) continue;
                        double cx = 0, cz = 0;
                        for (int i = 0; i < np; i++) { cx += pts[i * 2]; cz += pts[i * 2 + 1]; }
                        cx /= np; cz /= np;
                        int ti = (int)Math.Floor(cx / TILE), tj = (int)Math.Floor(cz / TILE);
                        string key = ti + "," + tj;
                        TileBucket bucket;
                        if (!tiles.TryGetValue(key, out bucket)) { bucket = new TileBucket(); tiles[key] = bucket; }

                        string bval, hval, aval;
                        if (t.TryGetValue("building", out bval) && np >= 4) {
                            double h = -1;
                            string hs, ls;
                            if (t.TryGetValue("height", out hs)) {
                                double parsed;
                                if (double.TryParse(hs.Split(' ')[0].Replace(',', '.'), NumberStyles.Float, inv, out parsed)) h = parsed;
                            } else if (t.TryGetValue("building:levels", out ls)) {
                                double parsed;
                                if (double.TryParse(ls.Replace(',', '.'), NumberStyles.Float, inv, out parsed)) h = parsed * 3.2 + 1.0;
                            }
                            if (h <= 0) { if (!BHEIGHT.TryGetValue(bval, out h)) h = 10.0; }
                            int cat = 0; BCAT.TryGetValue(bval, out cat);
                            var arr = new object[2 + pts.Count];
                            arr[0] = Rnd(h); arr[1] = cat;
                            for (int i = 0; i < pts.Count; i++) arr[2 + i] = Rnd(pts[i]);
                            bucket.b.Add(arr); cntB++;
                            string nm; if (t.TryGetValue("name", out nm) && !string.IsNullOrEmpty(nm)) names.Add(new object[] { nm, Rnd(cx), Rnd(cz), "b" });
                        } else if (t.TryGetValue("highway", out hval) && ROAD.ContainsKey(hval)) {
                            int[] cw = ROAD[hval];
                            int c = cw[0]; double w = cw[1];
                            string ws, lns;
                            if (t.TryGetValue("width", out ws)) { double pw; if (double.TryParse(ws.Split(' ')[0].Replace(',', '.'), NumberStyles.Float, inv, out pw) && pw > 1) w = pw; }
                            else if (t.TryGetValue("lanes", out lns)) { int pln; if (int.TryParse(lns, out pln) && pln > 0) w = Math.Max(w, pln * 3.4); }
                            string ow, br, tn, ly, nm;
                            t.TryGetValue("oneway", out ow); t.TryGetValue("bridge", out br); t.TryGetValue("tunnel", out tn);
                            int fl = (ow == "yes" ? 1 : 0) | ((br == "yes" || br == "viaduct") ? 2 : 0) | ((tn == "yes" || tn == "building_passage") ? 4 : 0);
                            int lay = 0; if (t.TryGetValue("layer", out ly)) int.TryParse(ly, out lay);
                            t.TryGetValue("name", out nm);
                            var arr = new object[5 + pts.Count];
                            arr[0] = c; arr[1] = Rnd(w); arr[2] = fl; arr[3] = lay; arr[4] = nm ?? "";
                            for (int i = 0; i < pts.Count; i++) arr[5 + i] = Rnd(pts[i]);
                            bucket.r.Add(arr);
                            if (c <= 5) {
                                int step = np > 8 ? 2 : 1;
                                var ov = new List<object> { c };
                                for (int i = 0; i < np; i += step) { ov.Add(Rnd(pts[i * 2])); ov.Add(Rnd(pts[i * 2 + 1])); }
                                if (np > 8 && (np - 1) % 2 != 0) { ov.Add(Rnd(pts[(np - 1) * 2])); ov.Add(Rnd(pts[(np - 1) * 2 + 1])); }
                                ovR.Add(ov.ToArray()); ovRK.Add(key); cntR++;
                                if (!string.IsNullOrEmpty(nm)) names.Add(new object[] { nm, Rnd(cx), Rnd(cz), "r" });
                            }
                        } else if (t.TryGetValue("aeroway", out aval) && (aval == "runway" || aval == "taxiway")) {
                            double w = aval == "runway" ? 45 : 18;
                            string ws; if (t.TryGetValue("width", out ws)) { double pw; if (double.TryParse(ws.Split(' ')[0].Replace(',', '.'), NumberStyles.Float, inv, out pw)) w = pw; }
                            var arr = new object[2 + pts.Count];
                            arr[0] = aval == "runway" ? 30 : 31; arr[1] = (int)Math.Round(w);
                            for (int i = 0; i < pts.Count; i++) arr[2 + i] = Rnd(pts[i]);
                            bucket.l.Add(arr); cntRW++;
                        } else {
                            int kind = 0;
                            string nat, ww, lu, ls, am;
                            t.TryGetValue("natural", out nat); t.TryGetValue("waterway", out ww);
                            t.TryGetValue("landuse", out lu); t.TryGetValue("leisure", out ls); t.TryGetValue("amenity", out am);
                            if (nat == "water" || ww == "riverbank" || lu == "reservoir" || lu == "basin") kind = 1;
                            else if (ls == "park" || ls == "garden" || ls == "playground" || ls == "recreation_ground" || ls == "golf_course" || ls == "pitch") kind = 2;
                            else if (lu == "forest" || lu == "grass" || lu == "meadow" || lu == "cemetery" || lu == "village_green" || lu == "orchard" || lu == "vineyard" || nat == "wood" || nat == "scrub" || nat == "grassland") kind = 3;
                            else if (lu == "industrial" || lu == "quarry") kind = 4;
                            else if (lu == "commercial" || lu == "retail") kind = 5;
                            else if (lu == "residential") kind = 6;
                            else if (lu == "farmland" || lu == "farmyard") kind = 7;
                            else if (am == "university" || am == "college" || am == "school") kind = 8;
                            else if (aval == "aerodrome" || aval == "apron") kind = 9;
                            if (kind > 0 && np >= 3) {
                                var arr = new object[1 + pts.Count];
                                arr[0] = kind;
                                for (int i = 0; i < pts.Count; i++) arr[1 + i] = Rnd(pts[i]);
                                bucket.a.Add(arr); cntA++;
                                if (kind == 1 || kind == 2 || kind == 3 || kind == 9) {
                                    double x0 = 1e18, x1 = -1e18, z0 = 1e18, z1 = -1e18;
                                    for (int i = 0; i < np; i++) {
                                        double x = pts[i * 2], z = pts[i * 2 + 1];
                                        if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z;
                                    }
                                    if ((x1 - x0) * (z1 - z0) > 30000) {
                                        int step = Math.Max(1, np / 40);
                                        var ov = new List<object> { kind };
                                        for (int i = 0; i < np; i += step) { ov.Add(Rnd(pts[i * 2])); ov.Add(Rnd(pts[i * 2 + 1])); }
                                        ovA.Add(ov.ToArray()); ovAK.Add(key);
                                    }
                                }
                                string nm; if ((kind == 2 || kind == 8) && t.TryGetValue("name", out nm) && !string.IsNullOrEmpty(nm)) names.Add(new object[] { nm, Rnd(cx), Rnd(cz), "a" });
                            } else {
                                string rw, tn; t.TryGetValue("railway", out rw); t.TryGetValue("tunnel", out tn);
                                if (rw == "rail" || rw == "subway" || rw == "light_rail" || rw == "tram" || rw == "narrow_gauge") {
                                    int k = (rw == "subway" || rw == "light_rail") ? 1 : (rw == "tram" ? 2 : 0);
                                    if (tn == "yes") k += 10;
                                    var arr = new object[1 + pts.Count]; arr[0] = k;
                                    for (int i = 0; i < pts.Count; i++) arr[1 + i] = Rnd(pts[i]);
                                    bucket.l.Add(arr); cntL++;
                                    int step = np > 9 ? 3 : 1;
                                    var ov = new List<object> { k };
                                    for (int i = 0; i < np; i += step) { ov.Add(Rnd(pts[i * 2])); ov.Add(Rnd(pts[i * 2 + 1])); }
                                    ovL.Add(ov.ToArray()); ovLK.Add(key);
                                } else if (ww == "river" || ww == "stream" || ww == "canal") {
                                    var arr = new object[1 + pts.Count]; arr[0] = 20;
                                    for (int i = 0; i < pts.Count; i++) arr[1 + i] = Rnd(pts[i]);
                                    bucket.l.Add(arr); cntL++;
                                }
                            }
                        }
                    }
                }
            }
        }

        var ser = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };
        var utf8 = new UTF8Encoding(false);
        string idxPath = Path.Combine(outDir, "index.json");
        var oldIdx = ser.Deserialize<Dictionary<string, object>>(File.ReadAllText(idxPath, utf8));
        var tileIdx = (Dictionary<string, object>)oldIdx["tiles"];
        var existingKeys = new HashSet<string>(tileIdx.Keys);

        string ovPath = Path.Combine(outDir, "overview.json");
        var ovObj = ser.Deserialize<Dictionary<string, object>>(File.ReadAllText(ovPath, utf8));
        var ovRList = new List<object>(); foreach (var x in (System.Collections.IEnumerable)ovObj["r"]) ovRList.Add(x);
        var ovAList = new List<object>(); foreach (var x in (System.Collections.IEnumerable)ovObj["a"]) ovAList.Add(x);
        var ovLList = new List<object>(); foreach (var x in (System.Collections.IEnumerable)ovObj["l"]) ovLList.Add(x);
        for (int i = 0; i < ovR.Count; i++) if (!existingKeys.Contains(ovRK[i])) ovRList.Add(ovR[i]);
        for (int i = 0; i < ovA.Count; i++) if (!existingKeys.Contains(ovAK[i])) ovAList.Add(ovA[i]);
        for (int i = 0; i < ovL.Count; i++) if (!existingKeys.Contains(ovLK[i])) ovLList.Add(ovL[i]);
        ovObj["r"] = ovRList; ovObj["a"] = ovAList; ovObj["l"] = ovLList;
        File.WriteAllText(ovPath, ser.Serialize(ovObj), utf8);

        int added = 0;
        foreach (var kv in tiles) {
            if (existingKeys.Contains(kv.Key)) continue;
            var parts = kv.Key.Split(',');
            string fn = Path.Combine(outDir, "t_" + parts[0] + "_" + parts[1] + ".json");
            var obj = new Dictionary<string, object> {
                {"r", kv.Value.r}, {"b", kv.Value.b}, {"a", kv.Value.a}, {"l", kv.Value.l}
            };
            File.WriteAllText(fn, ser.Serialize(obj), utf8);
            tileIdx[kv.Key] = new int[] { kv.Value.b.Count, kv.Value.r.Count };
            added++;
        }

        var oldNames = new List<object>();
        if (oldIdx.ContainsKey("names")) foreach (var x in (System.Collections.IEnumerable)oldIdx["names"]) oldNames.Add(x);
        foreach (var nm in names) oldNames.Add(nm);
        oldIdx["tiles"] = tileIdx;
        oldIdx["names"] = oldNames;
        File.WriteAllText(idxPath, ser.Serialize(oldIdx), utf8);

        string poiPath = Path.Combine(outDir, "poi.json");
        var p0 = new List<object>();
        if (File.Exists(poiPath)) foreach (var x in (System.Collections.IEnumerable)ser.DeserializeObject(File.ReadAllText(poiPath, utf8))) p0.Add(x);
        var seenPoi = new HashSet<string>();
        foreach (var item in p0) {
            var q = new List<object>(); foreach (var el in (System.Collections.IEnumerable)item) q.Add(el);
            if (q.Count >= 4) seenPoi.Add(q[1] + "|" + Math.Round(Convert.ToDouble(q[2])) + "|" + Math.Round(Convert.ToDouble(q[3])));
        }
        int addedPoi = 0;
        foreach (var q in pois) {
            string pk = q[1] + "|" + Math.Round(Convert.ToDouble(q[2])) + "|" + Math.Round(Convert.ToDouble(q[3]));
            if (!seenPoi.Contains(pk)) { seenPoi.Add(pk); p0.Add(q); addedPoi++; }
        }
        File.WriteAllText(poiPath, ser.Serialize(p0), utf8);

        return string.Format("Merged OK: +{0} new tiles (total {1}), b={2}, r={3}, a={4}, l={5}, rw={6}, +{7} pois",
            added, tileIdx.Count, cntB, cntR, cntA, cntL, cntRW, addedPoi);
    }
}
'@

Add-Type -TypeDefinition $csharp -ReferencedAssemblies System.Web.Extensions, System.Xml
$res = [OsmMerger]::MergeFiles([string[]]$osmFiles, $tilesDir)
Write-Host $res
