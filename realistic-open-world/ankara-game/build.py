import os

t = open('src/template.html', encoding='utf-8').read()
three = open('vendor/three.min.js', encoding='utf-8').read()
pp = ''.join(
    open('vendor/examples/' + f, encoding='utf-8').read() + '\n'
    for f in [
        'shaders/CopyShader.js',
        'shaders/LuminosityHighPassShader.js',
        'postprocessing/Pass.js',
        'postprocessing/ShaderPass.js',
        'postprocessing/MaskPass.js',
        'postprocessing/EffectComposer.js',
        'postprocessing/RenderPass.js',
        'postprocessing/UnrealBloomPass.js',
    ]
).replace('</script', '<\\/script')

module_order = [
    'src/modules/terrain_assets_perf.js',
    'src/modules/graphics.js',
    'src/modules/city.js',
    'src/modules/character_camera.js',
    'src/modules/vehicles_traffic.js',
    'src/modules/audio_weather_missions.js',
    'src/modules/world_gameplay_v3.js',
    'src/modules/ui_hud_map.js',
]
mods = ''
for mf in module_order:
    if os.path.exists(mf):
        mods += f'\n/* === MODULE: {mf} === */\n' + open(mf, encoding='utf-8').read() + '\n'

game = mods + '\n/* === CORE: src/game.js === */\n' + open('src/game.js', encoding='utf-8').read()
three = three.replace('</script', '<\\/script') + '\n' + pp
game = game.replace('</script', '<\\/script')
out = t.replace('/*THREE*/', three).replace('/*GAME*/', game)
open('ankara-oyun.html', 'w', encoding='utf-8').write(out)
print(f'Built ankara-oyun.html ({len(out)} chars)')
