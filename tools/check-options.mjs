import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { editions, defaultSpec, preset, factorySpec, chooseEdition, chooseOption, coreSlots, upholstery } from '../src/options.ts'
import catalog from '../src/yu7-options.json' with { type: 'json' }

// AI modified: compare to the independent row-per-combination export, including the fallback states.
const source = resolve(process.argv[2] || '../car-model/references/yu7')
async function table(name) {
  const text = await readFile(resolve(source, name + '.tsv'), 'utf8')
  const [header, ...rows] = text.trimEnd().split(/\r?\n/)
  const keys = header.split('\t')
  return rows.map(row => {
    const cells = row.split('\t')
    return Object.fromEntries(keys.map((key, i) => [key, cells[i] || '']))
  })
}
const reference = await table('core-combinations')
const conflicts = await table('option-conflicts')
const options = await table('options')
const switches = {
  techComfortPackage: 'comfort', outerKit: 'sport', steerWheelMaterial: 'steering',
  '2_BX': 'fridge', '2_YX': 'audio', '2_HSJ': 'carbonMirror', scuffPlate: 'scuff', puddleLight: 'puddle'
}
const paints = new Set(), rims = new Set(), cabins = new Set()
let checked = 0
const active = state => coreSlots.map(slot => state.fitted[slot].id).join('|')
function check(state) {
  const parts = Object.values(state.fitted)
  const ids = new Set(parts.map(part => part.id))
  for (const { trim, id, conflictsWith } of conflicts) {
    if (trim === state.edition.trim && ids.has(id)) assert(!ids.has(conflictsWith), trim + ' ' + id + ' vs ' + conflictsWith)
  }
  const spec = factorySpec(state)
  assert.match(spec.paint, /^#[a-f\d]{6}$/i)
  assert(upholstery[spec.theme])
  assert(spec.rearScreen)
  assert.match(state.fitted['1_LG'].tires, /R(19|20|21)$/)
  assert.equal(spec.matte, ['23', '30'].includes(spec.paintCode))
  for (const prefix of ['WheelRimStyle-', 'FrontTireSpec-', 'RearTireSpec-']) {
    assert.equal(spec.wheelCodes.filter(code => code.startsWith(prefix)).length, 1)
  }
  if (spec.trim === 'standard') {
    assert(!spec.fridge)
    assert(['38', '02'].includes(spec.wheelCodes[0].slice(-2)) && spec.paintCode !== '25')
    if (spec.paintCode === '08') assert.equal(spec.theme, '11')
  }
  if (spec.wheelCodes.includes('WheelRimStyle-10')) assert(['08', '26', '01'].includes(spec.paintCode))
  if (spec.theme === '18') {
    assert(spec.features.includes('IPboard-04'))
    assert(!spec.driverZero && !spec.passengerZero && !spec.wood && !spec.quilt)
  }
  if (spec.wood) assert(['19', '20', '30'].includes(spec.theme))
  if (spec.trim.startsWith('gt') && spec.theme !== '18') assert(spec.driverZero && spec.passengerZero)
  if (spec.sport) {
    assert(spec.features.includes('SteeringWheelMaterial-03'))
    if (spec.trim === 'gt') assert.equal(spec.badge, 'black')
  }
  if (spec.comfort) assert(spec.driverZero && spec.passengerZero && spec.quilt)
  if (spec.trim === 'max') assert(spec.passengerZero && spec.quilt)
  paints.add(spec.paintCode)
  cabins.add(spec.theme)
  rims.add(state.fitted['1_LG'].key)
}
for (const edition of editions) {
  const { trim } = edition
  const start = preset(edition)
  const lookup = new Map(edition.options.map(o => [o.key, o]))
  for (const row of options.filter(r => r.trim === trim)) {
    const part = edition.options.find(o => o.id === row.id)
    assert.equal(part.name, row.name)
    assert.equal(part.slot, row.slot)
    assert.equal(part.codes.join(' | '), row.visualCodes)
    assert.equal(part.visible, row.visible === '1')
    assert.equal(part.main, row.main === '1')
    assert.equal(part.instead || '', row.instead)
    if (part.instead) assert(edition.options.some(o => o.id === part.instead && !o.main && o.slot === part.slot))
    if (part.visible && row.preselected === '1' && start.fitted[part.slot]) assert.equal(start.fitted[part.slot].id, row.id)
    const blocked = conflicts.filter(r => r.trim === trim && r.id === row.id)
    assert.deepEqual([...part.excludes, ...part.unresolved].sort(), blocked.map(r => r.conflictsWith).sort())
  }
  const expected = reference.filter(row => row.trim === trim).map(row => [row.paintId, row.wheelId, row.interiorId].join('|'))
  const obtained = edition.matches.map(i => catalog.keys[i].map(key => lookup.get(key).id).join('|'))
  assert.equal(new Set(obtained).size, obtained.length)
  assert.deepEqual(obtained.sort(), expected.sort())
  const allowed = new Set(expected)
  const core = edition.options.filter(o => o.key !== undefined)
  for (const triple of expected) {
    const state = triple.split('|').reduce(chooseOption, start)
    assert.equal(active(state), triple)
    check(state)
    checked++
    for (const part of core) {
      const chosen = chooseOption(state, part.id)
      assert.equal(chosen.fitted[part.slot].id, part.id)
      assert(allowed.has(active(chosen)))
    }
    for (const other of editions) {
      const changed = chooseEdition(state, other.trim)
      check(changed)
      for (const selected of Object.values(changed.fitted)) assert(other.options.includes(selected))
      const signature = coreSlots.map(slot => state.fitted[slot].key)
      if (other.matches.some(i => catalog.keys[i].every((k, j) => k === signature[j]))) {
        assert.deepEqual(coreSlots.map(slot => changed.fitted[slot].key), signature)
      }
      if (other.options.some(o => o.key === state.preferredKey)) assert.equal(changed.preferredKey, state.preferredKey)
    }
    for (const option of edition.options.filter(o => o.visible && o.instead && o.slot in switches)) {
      for (const [id, isEnabled] of [[option.id, true], [option.instead, false]]) {
        const changed = chooseOption(state, id)
        assert.equal(changed.fitted[option.slot].id, id)
        check(changed)
        const spec = factorySpec(changed)
        const flag = switches[option.slot]
        assert.equal(flag === 'audio' ? spec.features.includes('Speaker-02') : spec[flag], isEnabled)
      }
    }
  }
  console.log(trim, obtained.length, 'unique combinations')
}
assert.deepEqual([checked, paints.size, rims.size, cabins.size], [1217, 14, 17, 10])
assert.deepEqual([defaultSpec.trim, defaultSpec.paintCode, defaultSpec.theme], ['long-range', '25', '11'])
assert(defaultSpec.wheelCodes.includes('WheelRimStyle-09'))
assert.throws(() => chooseOption(preset(editions[0]), editions[1].initial['1_WG']))

// AI modified: cherry red and turquoise grey conflict only after switching to Standard.
const range = preset(editions.find(e => e.trim === 'long-range'))
const latestPaint = ['600019733', '600129506'].reduce(chooseOption, range)
const latestInterior = ['600129506', '600019733'].reduce(chooseOption, range)
assert.equal(factorySpec(chooseEdition(latestPaint, 'standard')).paintCode, '37')
assert.equal(factorySpec(chooseEdition(latestInterior, 'standard')).theme, '10')
const custom = preset(editions.find(e => e.trim === 'gt-custom'))
for (const [slot, property] of [['autoFilm', 'film'], ['caliperColor', 'caliper'], ['carLogo', 'badge']]) {
  const variants = custom.edition.options.filter(o => o.slot === slot)
  const colors = new Set()
  for (const option of variants) {
    const start = option.id === '600143300' ? chooseOption(custom, '600143320') : custom
    const installed = chooseOption(start, option.id)
    assert.equal(installed.fitted[slot].id, option.id)
    check(installed)
    colors.add(factorySpec(installed)[property])
  }
  assert.equal(colors.size, 4)
}
for (const interior of custom.edition.options.filter(o => o.slot === '1_NSYS')) {
  const installed = chooseOption(chooseOption(custom, interior.id), '600143313')
  const spec = factorySpec(installed)
  assert.equal(spec.wood, ['19', '20', '30'].includes(spec.theme))
  check(installed)
}
console.log(checked, 'configurations, 14 paints, 17 wheel/tire combinations, 10 interiors,', conflicts.length, 'conflicts verified')
