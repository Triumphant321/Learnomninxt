import { readFileSync, writeFileSync } from 'node:fs'
const read = (f) => readFileSync('dist/' + f, 'utf8')
const html = read('index.html')
  .replace(
    /<script type="module"[^>]*src="\/?([^"]+)"[^>]*><\/script>/g,
    (_, f) => '<script type="module">' + read(f).replace(/<\/script/gi, '<\\/script') + '</script>',
  )
  .replace(
    /<link rel="stylesheet"[^>]*href="\/?([^"]+)"[^>]*>/g,
    (_, f) => '<style>' + read(f) + '</style>',
  )
if (html.includes('src="/assets/') || html.length < 300000) throw Error('未完整内联')
const notices = ['three', 'react', 'react-dom', 'scheduler', 'lucide-react']
  .map((name) => name + '\n' + readFileSync('node_modules/' + name + '/LICENSE', 'utf8'))
  .join('\n\n')
for (const path of ['../', 'release/'])
  writeFileSync(
    path + 'OmniNxt Stereo.html',
    html + '\n<!--\n' + notices.replaceAll('-->', '-- >') + '\n-->\n',
  )
