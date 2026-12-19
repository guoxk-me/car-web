import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { build } from 'vite'

// AI modified: isolate the single-file export so it never reads or replaces the deployed site.
const bundle = await build({
  build: {
    write: false,
    modulePreload: false,
    cssCodeSplit: false,
    // AI modified: embed both the mesh and the original reflection environment for offline viewing.
    assetsInlineLimit: (filename) => /\.glb$|courtyard\.jpg$/.test(filename) ? true : undefined,
    rolldownOptions: { output: { codeSplitting: false } }
  }
})
const files = [bundle].flat().flatMap((output) => output.output)
function content(extension) {
  const matches = files.filter((file) => file.fileName.endsWith(extension))
  assert.equal(matches.length, 1, '离线版需要一个 ' + extension + ' 资源，请核对 Vite 打包设置')
  const [file] = matches
  return file.type === 'chunk' ? file.code : Buffer.from(file.source).toString('utf8')
}
const page = content('index.html')
const script = content('.js')
const styles = content('.css')
const licenses = content('licenses.md')
assert.equal(files.length, 4, '离线版存在未嵌入的外部资源')

const standalone = page
  .replace(
    /<script\b[^>]*\bsrc="[^"]+\.js"[^>]*><\/script>/,
    () =>
      '<script type="text/plain" id="licenses">' +
      licenses.replaceAll('</script', '<\\/script') +
      '</script>\n' +
      '<script type="module">' +
      script.replaceAll('</script', '<\\/script') +
      '</script>'
  )
  .replace(/<link\b[^>]*\bhref="[^"]+\.css"[^>]*>/, () => '<style>' + styles + '</style>')
assert(standalone.includes('id="licenses"') && standalone.includes('<style>'))
await writeFile('car.html', standalone)
console.log('car.html  ' + (Buffer.byteLength(standalone) / 1048576).toFixed(2) + ' MiB')
