const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

const t = read('src/template.html');
const three = read('vendor/three.min.js');
const ppFiles = [
  'shaders/CopyShader.js',
  'shaders/LuminosityHighPassShader.js',
  'postprocessing/Pass.js',
  'postprocessing/ShaderPass.js',
  'postprocessing/MaskPass.js',
  'postprocessing/EffectComposer.js',
  'postprocessing/RenderPass.js',
  'postprocessing/UnrealBloomPass.js',
];
const pp = ppFiles.map((f) => read('vendor/examples/' + f)).join('\n').replace(/<\/script/gi, '<\\/script');

const modFiles = [
  'src/modules/terrain_assets_perf.js',
  'src/modules/graphics.js',
  'src/modules/city.js',
  'src/modules/character_camera.js',
  'src/modules/vehicles_traffic.js',
  'src/modules/audio_weather_missions.js',
  'src/modules/world_gameplay_v3.js',
  'src/modules/ui_hud_map.js',
];
let mods = '';
for (const mf of modFiles) {
  const full = path.join(root, mf);
  if (fs.existsSync(full)) {
    mods += `\n/* === MODULE: ${mf} === */\n` + fs.readFileSync(full, 'utf8') + '\n';
  }
}

const game = (mods + '\n/* === CORE: src/game.js === */\n' + read('src/game.js')).replace(/<\/script/gi, '<\\/script');
const threeFull = three.replace(/<\/script/gi, '<\\/script') + '\n' + pp;
const out = t.replace('/*THREE*/', threeFull).replace('/*GAME*/', game);

fs.writeFileSync(path.join(root, 'ankara-oyun.html'), out, 'utf8');
console.log(`Built ankara-oyun.html (${out.length} chars)`);
