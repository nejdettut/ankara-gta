$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
$t = [System.IO.File]::ReadAllText("$PSScriptRoot\src\template.html", $utf8NoBom)
$three = [System.IO.File]::ReadAllText("$PSScriptRoot\vendor\three.min.js", $utf8NoBom)

$ppFiles = @(
  'shaders\CopyShader.js',
  'shaders\LuminosityHighPassShader.js',
  'postprocessing\Pass.js',
  'postprocessing\ShaderPass.js',
  'postprocessing\MaskPass.js',
  'postprocessing\EffectComposer.js',
  'postprocessing\RenderPass.js',
  'postprocessing\UnrealBloomPass.js'
)
$ppBuilder = New-Object System.Text.StringBuilder
foreach ($f in $ppFiles) {
  [void]$ppBuilder.Append([System.IO.File]::ReadAllText("$PSScriptRoot\vendor\examples\$f", $utf8NoBom))
  [void]$ppBuilder.Append("`n")
}
$pp = $ppBuilder.ToString().Replace('</script', '<\/script')

$modFiles = @(
  'src\modules\terrain_assets_perf.js',
  'src\modules\graphics.js',
  'src\modules\city.js',
  'src\modules\character_camera.js',
  'src\modules\vehicles_traffic.js',
  'src\modules\audio_weather_missions.js',
  'src\modules\world_gameplay_v3.js',
  'src\modules\ui_hud_map.js'
)
$gameBuilder = New-Object System.Text.StringBuilder
foreach ($mf in $modFiles) {
  $full = "$PSScriptRoot\$mf"
  if (Test-Path $full) {
    [void]$gameBuilder.Append("`n/* === MODULE: $mf === */`n")
    [void]$gameBuilder.Append([System.IO.File]::ReadAllText($full, $utf8NoBom))
    [void]$gameBuilder.Append("`n")
  }
}
[void]$gameBuilder.Append("`n/* === CORE: src\game.js === */`n")
[void]$gameBuilder.Append([System.IO.File]::ReadAllText("$PSScriptRoot\src\game.js", $utf8NoBom))

$threeFull = $three.Replace('</script', '<\/script') + "`n" + $pp
$gameFull = $gameBuilder.ToString().Replace('</script', '<\/script')

$out = $t.Replace('/*THREE*/', $threeFull).Replace('/*GAME*/', $gameFull)
[System.IO.File]::WriteAllText("$PSScriptRoot\ankara-oyun.html", $out, $utf8NoBom)
Write-Host "Built ankara-oyun.html ($($out.Length) chars)"
