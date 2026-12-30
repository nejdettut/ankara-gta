param(
  [string]$Url = 'http://localhost:8088/ankara-oyun.html',
  [int]$DebugPort = 9223
)
$ErrorActionPreference = 'Stop'

# Find Chrome or Edge
$browser = @(
  'C:\Program Files\Google\Chrome\Application\chrome.exe',
  'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe',
  'C:\Program Files\Microsoft\Edge\Application\msedge.exe'
) | Where-Object { Test-Path $_ } | Select-Object -First 1

if (-not $browser) { throw "Neither Chrome nor Edge found for automated testing." }
Write-Host "[AutoTest] Using browser: $browser"

$userData = Join-Path $env:TEMP ("ankara_autotest_" + [Guid]::NewGuid().ToString("N").Substring(0,8))
New-Item -ItemType Directory -Force -Path $userData | Out-Null

$proc = Start-Process -FilePath $browser -ArgumentList @(
  "--headless=new",
  "--remote-debugging-port=$DebugPort",
  "--user-data-dir=`"$userData`"",
  "--no-first-run",
  "--no-default-browser-check",
  "--disable-gpu-sandbox",
  "--enable-webgl",
  "--use-gl=angle",
  "--use-angle=swiftshader",
  "--enable-unsafe-swiftshader",
  "--window-size=1280,720",
  $Url
) -PassThru

$csharp = @'
using System;
using System.Net.WebSockets;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Collections.Generic;
using System.Web.Script.Serialization;

public class CdpClient {
    ClientWebSocket ws = new ClientWebSocket();
    int nextId = 1;
    JavaScriptSerializer ser = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };
    public List<string> ConsoleErrors = new List<string>();
    public List<string> PageErrors = new List<string>();

    public void Connect(string wsUrl) {
        ws.ConnectAsync(new Uri(wsUrl), CancellationToken.None).GetAwaiter().GetResult();
    }

    public Dictionary<string, object> Send(string method, object paramObj) {
        int id = nextId++;
        var payload = new Dictionary<string, object> { { "id", id }, { "method", method } };
        if (paramObj != null) payload["params"] = paramObj;
        byte[] bytes = Encoding.UTF8.GetBytes(ser.Serialize(payload));
        ws.SendAsync(new ArraySegment<byte>(bytes), WebSocketMessageType.Text, true, CancellationToken.None).GetAwaiter().GetResult();

        var buf = new byte[65536];
        var sb = new StringBuilder();
        while (true) {
            sb.Clear();
            WebSocketReceiveResult res;
            do {
                res = ws.ReceiveAsync(new ArraySegment<byte>(buf), CancellationToken.None).GetAwaiter().GetResult();
                sb.Append(Encoding.UTF8.GetString(buf, 0, res.Count));
            } while (!res.EndOfMessage);

            var msg = ser.Deserialize<Dictionary<string, object>>(sb.ToString());
            if (msg.ContainsKey("method")) {
                string m = (string)msg["method"];
                if (m == "Runtime.exceptionThrown") {
                    PageErrors.Add(sb.ToString());
                } else if (m == "Runtime.consoleAPICalled") {
                    var prm = msg["params"] as Dictionary<string, object>;
                    if (prm != null && prm.ContainsKey("type") && (string)prm["type"] == "error") {
                        ConsoleErrors.Add(sb.ToString());
                    }
                }
                continue;
            }
            if (msg.ContainsKey("id") && Convert.ToInt32(msg["id"]) == id) {
                return msg;
            }
        }
    }

    public string Eval(string expr, bool awaitPromise) {
        var r = Send("Runtime.evaluate", new Dictionary<string, object> {
            { "expression", expr },
            { "returnByValue", true },
            { "awaitPromise", awaitPromise }
        });
        if (r.ContainsKey("result")) {
            var r1 = r["result"] as Dictionary<string, object>;
            if (r1 != null && r1.ContainsKey("exceptionDetails")) {
                throw new Exception("JS Exception: " + ser.Serialize(r1["exceptionDetails"]));
            }
            if (r1 != null && r1.ContainsKey("result")) {
                var r2 = r1["result"] as Dictionary<string, object>;
                if (r2 != null && r2.ContainsKey("value") && r2["value"] != null) {
                    return r2["value"].ToString();
                }
            }
        }
        return "";
    }

    public void Close() {
        try { ws.CloseAsync(WebSocketCloseStatus.NormalClosure, "done", CancellationToken.None).GetAwaiter().GetResult(); } catch {}
    }
}
'@

Add-Type -TypeDefinition $csharp -ReferencedAssemblies System.Web.Extensions

try {
  # Wait for CDP target
  $wsUrl = $null
  for ($i = 0; $i -lt 30; $i++) {
    Start-Sleep -Milliseconds 500
    try {
      $tabs = Invoke-RestMethod "http://127.0.0.1:$DebugPort/json" -TimeoutSec 2
      $page = $tabs | Where-Object { $_.type -eq 'page' -and $_.webSocketDebuggerUrl } | Select-Object -First 1
      if ($page) { $wsUrl = $page.webSocketDebuggerUrl; break }
    } catch {}
  }
  if (-not $wsUrl) { throw "Could not connect to browser CDP on port $DebugPort" }

  $cdp = New-Object CdpClient
  $cdp.Connect($wsUrl)
  [void]$cdp.Send("Runtime.enable", $null)

  # Wait until window.__ready
  $ready = $false
  for ($i = 0; $i -lt 60; $i++) {
    Start-Sleep -Milliseconds 500
    $val = $cdp.Eval("Boolean(window.__ready && window.__ankara)", $false)
    if ($val -eq 'True' -or $val -eq 'true') { $ready = $true; break }
  }
  if (-not $ready) { throw "Timed out waiting for window.__ready" }

  $testJs = @'
(async () => {
  const results = [];
  const check = (name, ok, detail) => results.push({ name, ok: !!ok, detail: String(detail || '') });
  const A = window.__ankara;
  const WT = A.modules.WORLDTECH;
  const WV3 = A.modules.WORLDV3;
  const VT = A.modules.VEHTRAF;
  const UI = A.modules.UI_MOD;

  // 1. Core API & Expanded OSM Tile Index
  const tc = A.tileCount();
  check('1. Expanded OSM Tile Count (>= 1800)', tc >= 1800, 'tiles=' + tc);

  // 2. DEM Topographic Elevation
  const hKiz = A.groundHeight(0, 0);
  const hAtk = A.groundHeight(1420, 3150);
  const hKal = A.groundHeight(1020, -2420);
  const hAir = A.groundHeight(-10200, -1560);
  check('2. DEM Elevation Profile', Math.abs(hKiz) < 1 && hAtk > 25 && hKal > 20 && Math.abs(hAir) < 1,
    `Kizilay=${hKiz.toFixed(1)}m Atakule=${hAtk.toFixed(1)}m Kale=${hKal.toFixed(1)}m Airport=${hAir.toFixed(1)}m`);

  // 3. GLTF / GLB 2.0 Binary Loader
  let gltfOk = false, gltfMsg = '';
  try {
    const sampleBuf = WT.GLTFManager.createSampleGLB();
    const parsed = await WT.GLTFManager.parseArrayBuffer(THREE, sampleBuf, location.href);
    gltfOk = !!(parsed && parsed.scene && parsed.scene.children.length > 0);
    gltfMsg = 'meshes=' + parsed.scene.children.length;
  } catch (e) { gltfMsg = String(e); }
  check('3. GLTF/GLB 2.0 Binary Loader', gltfOk, gltfMsg);

  // 4. Web Worker Tile Pre-Compiler
  check('4. Web Worker Tile Pre-Compiler', WT.TileWorkerPool.workers.length > 0 && WT.TileWorkerPool.compiledCount > 0,
    `workers=${WT.TileWorkerPool.workers.length}, compiled=${WT.TileWorkerPool.compiledCount}`);

  // 5. Adaptive Resolution Scaling (PerformanceManager)
  const ps = A.perfStats();
  check('5. Adaptive Resolution (DRS)', !!(ps && ps.enabled && ps.drsPct >= 60 && ps.drsPct <= 100), JSON.stringify(ps));

  // 6. Horizon Skyline Impostor Ring
  check('6. Distant Horizon Skyline Ring', !!(WT.HorizonSkyline.mesh && WT.HorizonSkyline.items.length > 500),
    'blocks=' + (WT.HorizonSkyline.items ? WT.HorizonSkyline.items.length : 0));

  // 7. Start Game & Player DEM Grounding
  await A.start(0);
  A.step(0.05);
  check('7. Start Game (Deniz)', A.G.state === 'play' && !!A.player.ch && !A.G.dead, 'char=' + A.player.ch.name);

  // 8. Kizilay Metro / Vehicle E-key Priority
  A.tp(-2.4, 11.9); // exact Kizilay metro entrance
  const testCar = A.vehicles.find(v => !v.rail && !v.fly && v !== A.player.veh);
  if (testCar) { testCar.x = -2.4 + 5.6; testCar.z = 11.9; testCar.ai = null; }
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE' }));
  check('8. Kizilay Metro vs Vehicle E-Priority', !!A.player.veh && !A.player.ug, 'inVeh=' + !!A.player.veh + ' ug=' + !!A.player.ug);

  // 9. Vehicle Damage Deformation & Repair
  const v = A.player.veh;
  v.hp = 30;
  VT.applyVehicleDamageVisuals(v, THREE, A.scene);
  const dmgOk = !!(v.dmgState && v.dmgState.leftBroken && v.dmgState.rightBroken && v.dmgState.hoodBent && v.dmgState.flatTire >= 0);
  VT.repairVehicleDamageVisuals(v);
  const repOk = !!(v.dmgState && !v.dmgState.leftBroken && !v.dmgState.hoodBent && v.dmgState.flatTire === -1);
  check('9. Vehicle Damage Deformation & Repair', dmgOk && repOk, `dmg=${dmgOk} rep=${repOk}`);

  // 10. Cockpit Rearview Mirror
  A.modules.camSys.state.vehMode = 3;
  A.step(0.03); A.step(0.03);
  const rig = A.modules.camSys.getCockpitRig();
  check('10. Live Cockpit Rearview Mirror', !!(rig && rig.visible && rig.userData.mirrorRT && rig.userData.mirrorCam), 'mirrorRT=256x96');
  A.modules.camSys.state.vehMode = 0;

  // 11. Garage Economy, Upgrades & Wardrobe
  A.G.money = 10000;
  const buyRes = WV3.GarageEconomy.buyVehicle('sport', A.G);
  const upgRes = WV3.GarageEconomy.buyUpgrade('engine', A.G);
  const mults = WV3.GarageEconomy.getPhysicsMultipliers();
  const outRes = WV3.GarageEconomy.applyOutfit(A.player, 'agucu');
  check('11. Garage Economy, Upgrades & Wardrobe',
    buyRes.ok && upgRes.ok && mults.speedMul > 1.05 && outRes.id === 'agucu',
    `speedMul=${mults.speedMul.toFixed(2)} outfit=${outRes.name}`);

  // 12. Interactive Cafes & Heal
  const cafe = WV3.InteractiveSpots.spots.find(s => s.kind === 'cafe');
  if (A.player.veh) window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE' }));
  A.player.hp = 45;
  A.tp(cafe.x, cafe.z);
  const healed = WV3.InteractiveSpots.tryInteract(A.player, A.G, () => {}, () => {});
  check('12. Interactive Cafe Heal Spot', healed && A.player.hp === 100, `spots=${WV3.InteractiveSpots.spots.length}, hp=${A.player.hp}`);

  // 13. Street Race (Checkpoints + AI Rival)
  const raceStarted = A.startRace('race_ataturk');
  A.step(0.05);
  const raceOk = raceStarted && !!WV3.StreetEvents.activeRace && !!WV3.StreetEvents.rivalCar && WV3.StreetEvents.gateMesh.visible;
  WV3.StreetEvents.stopRace({ scene: A.scene, vehicles: A.vehicles });
  check('13. Ankara Street Race + AI Rival', raceOk, 'race=Ataturk Bulvari Sprint');

  // 14. 3* Roadblock + 4* Police Helicopter w/ Spotlight
  A.G.heat = 95; // 4-5 stars
  WV3.AdvancedPolice.rbTimer = 0;
  for (let i = 0; i < 6; i++) A.step(0.05);
  const rbOk = WV3.AdvancedPolice.roadblocks.length >= 1;
  const heliOk = !!(WV3.AdvancedPolice.heliActive && WV3.AdvancedPolice.heli && WV3.AdvancedPolice.heli.group.visible && WV3.AdvancedPolice.heli.spotCone);
  check('14. 3* Roadblock & 4* Police Helicopter', rbOk && heliOk, `roadblocks=${WV3.AdvancedPolice.roadblocks.length}, heli=${heliOk}`);

  // 15. YAKALANDIN (BUSTED) Mechanic & Emniyet Respawn
  A.triggerBusted(4);
  const bustedShown = A.G.busted && document.getElementById('dead').classList.contains('busted');
  for (let i = 0; i < 80; i++) A.step(0.05); // finish 3.6s timer -> respawn at Ankara Emniyet
  const emn = A.LL(39.9462, 32.8152);
  const nearEmn = Math.hypot(A.player.x - emn.x, A.player.z - emn.z) < 60;
  check('15. YAKALANDIN (BUSTED) & Emniyet Respawn', bustedShown && !A.G.dead && nearEmn,
    `bustedUI=${bustedShown} respawnDist=${Math.round(Math.hypot(A.player.x - emn.x, A.player.z - emn.z))}m`);

  // 16. New OSM Region: Esenboga Airport Tile Load
  const esb = A.LL(40.1281, 32.9951);
  await A.primeTiles(esb.x, esb.z, 1);
  const esbTiles = Array.from(A.tiles.values()).filter(t => t.state === 'built' && Math.hypot(t.cx - esb.x, t.cz - esb.z) < 2200).length;
  check('16. Esenboga Airport Real OSM Tiles', esbTiles >= 3, 'builtTiles=' + esbTiles);

  // 17. New OSM Region: Mogan Lake (Golbasi) Tile Load
  const mog = A.LL(39.7760, 32.7960);
  await A.primeTiles(mog.x, mog.z, 1);
  const mogTiles = Array.from(A.tiles.values()).filter(t => t.state === 'built' && Math.hypot(t.cx - mog.x, t.cz - mog.z) < 2200).length;
  check('17. Mogan Lake (Golbasi) Real OSM Tiles', mogTiles >= 3, 'builtTiles=' + mogTiles);

  // 18. New OSM Region: Sincan Real OSM Tiles
  const sin = A.LL(39.9740, 32.5810);
  await A.primeTiles(sin.x, sin.z, 1);
  const sinTiles = Array.from(A.tiles.values()).filter(t => t.state === 'built' && Math.hypot(t.cx - sin.x, t.cz - sin.z) < 2200).length;
  check('18. Sincan Real OSM Tiles', sinTiles >= 3, 'builtTiles=' + sinTiles);

  // 19. Big Map (M) & Expanded Bounds
  A.toggleBig();
  const bmVisible = !document.getElementById('bigmap').classList.contains('hidden');
  A.toggleBig();
  check('19. Big Map Toggle & Render', bmVisible, 'bigmap OK');

  // 20. All 7 Menu Tabs Render Cleanly
  let tabsOk = 0;
  for (const tb of ['play', 'chars', 'garage', 'missions', 'map', 'settings', 'controls']) {
    UI.setMenuTab(tb);
    const p = document.querySelector('#menuPanels [data-panel="' + tb + '"]');
    if (p && !p.classList.contains('hidden')) tabsOk++;
  }
  check('20. All 7 AAA Menu Tabs', tabsOk === 7, 'tabs=' + tabsOk + '/7');

  return JSON.stringify(results);
})()
'@

  $jsonOut = $cdp.Eval($testJs, $true)
  $results = $jsonOut | ConvertFrom-Json
  $passed = 0; $failed = 0
  Write-Host "`n================ ANKARA GTA v3.0 AUTOTEST REPORT ================"
  foreach ($r in $results) {
    if ($r.ok) { $passed++; Write-Host ("[PASS] {0} -- {1}" -f $r.name, $r.detail) -ForegroundColor Green }
    else       { $failed++; Write-Host ("[FAIL] {0} -- {1}" -f $r.name, $r.detail) -ForegroundColor Red }
  }
  Write-Host "-----------------------------------------------------------------"
  Write-Host ("Console Errors: {0} | Page Exceptions: {1}" -f $cdp.ConsoleErrors.Count, $cdp.PageErrors.Count)
  if ($cdp.ConsoleErrors.Count -gt 0) { Write-Host "ConsoleErr[0]: $($cdp.ConsoleErrors[0].Substring(0, [Math]::Min(300, $cdp.ConsoleErrors[0].Length)))" -ForegroundColor Yellow }
  if ($cdp.PageErrors.Count -gt 0)    { Write-Host "PageErr[0]: $($cdp.PageErrors[0].Substring(0, [Math]::Min(300, $cdp.PageErrors[0].Length)))" -ForegroundColor Red }
  Write-Host ("TOTAL: {0}/{1} PASSED" -f $passed, ($passed + $failed))
  $cdp.Close()
  if ($failed -gt 0 -or $cdp.PageErrors.Count -gt 0) { exit 1 }
} finally {
  if ($proc -and -not $proc.HasExited) { Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue }
  Remove-Item -Recurse -Force $userData -ErrorAction SilentlyContinue
}
