import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'

// AI modified: only option metadata and compatibility keys are needed at runtime.
const source = resolve(process.argv[2] || '../car-model/references/yu7')
const read = name => readFile(resolve(source, name), 'utf8')
async function table(name) {
  const [header, ...rows] = (await read(name + '.tsv')).trimEnd().split(/\r?\n/)
  const keys = header.split('\t')
  return rows.map(row => {
    const cells = row.split('\t')
    return Object.fromEntries(keys.map((key, i) => [key, cells[i] || '']))
  })
}
const { variants, asOf } = JSON.parse(await read('configurations.json'))
const options = await table('option-crosswalk')
const combos = await table('core-crosswalk')
const equipment = await table('01-specs/equipment')
const tires = await table('01-specs/tires')
const keys = []
const editions = variants.map(({ trim, name, yearFromGallery, versionId, initial, options: parts, coreCandidates }) => {
  const number = new Map()
  options.forEach((row, index) => {
    const id = row[trim]
    if (!id) return
    const part = parts.find(option => option.id === id)
    assert.equal(part.slot, row.slot)
    assert(row.matchCodes.split(' | ').every(code => part.visualCodes.includes(code)))
    number.set(id, index)
  })
  const matches = []
  const approved = new Set(coreCandidates.map(triple => triple.join('|')))
  combos.forEach((row, index) => {
    if (!row[trim]) return
    assert(approved.delete(row[trim]), trim + ' ' + row[trim])
    const numbers = row[trim].split('|').map(id => number.get(id))
    assert(numbers.every(Number.isInteger))
    if (keys[index]) assert.deepEqual(keys[index], numbers)
    else keys[index] = numbers
    matches.push(index)
  })
  assert.equal(approved.size, 0)
  const title = trim === 'gt-custom' ? 'GT 定制' : name.replace('YU7 ', '')
  const screen = equipment.find(row => row['项目'] === '后排移动控制屏')
  // AI modified: use the production GT tire rows only, never the track-extension dimensions.
  const tireSizes = new Map()
  for (const wheel of parts.filter(part => part.slot === '1_LG')) {
    const group = (trim.startsWith('gt') ? 'GT ' : '非GT ') + wheel.name.slice(0, 2)
    const sizes = ['前', '后'].map(axle => tires.find(row => row['轮组'] === group && row['轴'] === axle)?.['规格'])
    assert(sizes.every(Boolean), trim + ' ' + wheel.name)
    tireSizes.set(wheel.id, sizes[0] === sizes[1] ? '前后 ' + sizes[0] : '前 ' + sizes[0] + ' · 后 ' + sizes[1])
  }
  return {
    trim, title, year: yearFromGallery, versionId, initial,
    screenOptional: screen[trim === 'gt-custom' ? 'GT' : title] === '○',
    matches,
    options: parts.map(({ id, name, slot, visible, main, visualCodes, instead, cancelFlag, excludes, unresolved, features }) => ({
      id, name, slot, visible, main, codes: visualCodes, key: number.get(id), tires: tireSizes.get(id),
      previewOnly: instead && cancelFlag === false ? true : undefined,
      instead: instead || undefined, excludes, unresolved, features: features.length ? features : undefined
    }))
  }
})
const target = new URL('../src/yu7-options.json', import.meta.url)
await writeFile(target, JSON.stringify({ asOf, keys, editions }) + '\n')
console.log('YU7', asOf, keys.length, 'shared combinations,', editions.length, 'entry points')
