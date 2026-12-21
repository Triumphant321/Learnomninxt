import {readFileSync,writeFileSync} from 'node:fs'
const read = f=>readFileSync('dist/'+f,'utf8')
const html=read('index.html')
.replace(/<script type="module"[^>]*src="\/?([^"]+)"[^>]*><\/script>/g,(_,f)=>'<script type="module">'+read(f).replace(/<\/script/gi,'<\\/script')+'</script>')
.replace(/<link rel="stylesheet"[^>]*href="\/?([^"]+)"[^>]*>/g,(_,f)=>'<style>'+read(f)+'</style>')
if(html.includes('src="/assets/') || html.length<300000)throw Error('未完整内联')
writeFileSync('../OmniNxt Stereo.html',html)
