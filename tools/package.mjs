import assert from 'node:assert/strict'
import { readFile, readdir, writeFile } from 'node:fs/promises'

// AI modified: package exactly the resources Vite built, without a separate model copy in the frontend.
const files = await readdir('dist/assets')
function asset(extension) {
  const matches = files.filter((file) => file.endsWith(extension))
  assert.equal(matches.length, 1, '离线版需要一个 ' + extension + ' 资源，请核对 Vite 打包设置')
  return './assets/' + matches[0]
}
const js = asset('.js')
const css = asset('.css')
const [page, script, styles, model, licenses] = await Promise.all([
  readFile('dist/index.html', 'utf8'),
  readFile('dist/' + js, 'utf8'),
  readFile('dist/' + css, 'utf8'),
  readFile('dist/' + asset('.glb')),
  readFile('dist/licenses.md', 'utf8')
])

// Inline modules defer execution until the HTML and embedded GLB have been read.
const standalone = page
  .replace(
    /<script\b[^>]*\bsrc="[^"]+\.js"[^>]*><\/script>/,
    () =>
      '<script type="application/octet-stream" id="model">' +
      model.toString('base64') +
      '</script>\n' +
      '<script type="text/plain" id="licenses">' +
      licenses.replaceAll('</script', '<\\/script') +
      '</script>\n' +
      '<script type="module">' +
      script.replaceAll('</script', '<\\/script') +
      '</script>'
  )
  .replace(/<link\b[^>]*\bhref="[^"]+\.css"[^>]*>/, () => '<style>' + styles + '</style>')
assert(
  standalone.includes('id="model"') &&
    standalone.includes('<style>') &&
    !standalone.includes('src="' + js + '"') &&
    !standalone.includes('href="' + css + '"')
)
await writeFile('car.html', standalone)
console.log('car.html  ' + (Buffer.byteLength(standalone) / 1048576).toFixed(2) + ' MiB')
