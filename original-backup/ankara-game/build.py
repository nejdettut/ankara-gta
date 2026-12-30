import re
t=open('src/template.html',encoding='utf-8').read()
three=open('vendor/three.min.js',encoding='utf-8').read()
pp=''.join(open('vendor/examples/'+f,encoding='utf-8').read()+'\n' for f in ['shaders/CopyShader.js','shaders/LuminosityHighPassShader.js','postprocessing/Pass.js','postprocessing/ShaderPass.js','postprocessing/MaskPass.js','postprocessing/EffectComposer.js','postprocessing/RenderPass.js','postprocessing/UnrealBloomPass.js']).replace('</script','<\\/script')
game=open('src/game.js',encoding='utf-8').read()
three=three.replace('</script','<\\/script')+'\n'+pp
game=game.replace('</script','<\\/script')
out=t.replace('/*THREE*/',three).replace('/*GAME*/',game)
open('ankara-oyun.html','w',encoding='utf-8').write(out)
print(len(out))
