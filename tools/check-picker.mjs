import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { resolve } from 'node:path'

// AI modified: keep independent IDs for the six reference cars, even when a trim's preset differs.
const examples = [
  ['standard',   '600132409', '600132406', '600132431'],
  ['long-range', '600019706', '600019703', '600019734'],
  ['pro',        '600019761', '600129513', '600019782'],
  ['max',        '600019811', '600019807', '600019838'],
  ['gt',         '600127506', '600127504', '600143268'],
  ['gt-custom',  '600143338', '600143332', '600143350']
]
const controls = ['trim', 'paint', 'wheel', 'interior']

export async function checkPicker(page) {
  const narrow = page.viewportSize().width === 390
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const click = selector => narrow ? page.locator(selector).tap() : page.locator(selector).click()
  const select = (id, option) => page.locator('#' + id).selectOption(option)
  const current = () => page.evaluate(keys => keys.map(key => document.querySelector('main').dataset[key]), controls)
  async function capture(clip, name) {
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(true)))))
    const path = process.env.CASES && name && !narrow ? resolve(process.env.CASES, name + '.png') : undefined
    const png = await page.screenshot({ clip, path })
    return createHash('sha256').update(png).digest('hex')
  }
  const frame = narrow ? { x: 10, y: 270, width: 370, height: 250 } : { x: 38, y: 166, width: 1044, height: 394 }
  // Compare the car above the equipment sheet, excluding the checkboxes and confirmation toast.
  const detail = narrow ? frame : { x: 60, y: 190, width: 1000, height: 290 }
  async function verifyToggle(selector, name) {
    const original = await capture(detail)
    await click(selector)
    assert(await page.locator(selector).isChecked())
    if (selector === '#sport') assert.match(await page.locator('#message').innerText(), /熏黑车标/)
    assert.notEqual(await capture(detail, name), original, name + ' did not change the car')
    await click(selector)
    assert.equal(await capture(detail), original, name + ' left stale parts after removal')
  }
  await click('[data-mode=exterior]')
  await click('#extras')
  await click('#preset')
  assert.deepEqual(await current(), ['long-range', '600129505', '600019700', '600019732'])
  const exteriors = new Set(), cabins = new Set()
  for (const example of examples) {
    const [trim] = example
    for (const [index, control] of controls.entries()) await select(control, example[index])
    assert.deepEqual(await current(), example)
    assert.equal(await page.locator('#angle').innerText(), '前侧')
    exteriors.add(await capture(frame, trim + '-front'))
    await click('[data-mode=cabin]')
    assert.deepEqual(await current(), example)
    cabins.add(await capture(frame, trim + '-cabin'))
    if (trim !== 'gt-custom') await click('[data-mode=exterior]')
    if (trim === 'long-range' || trim === 'max') await click('#previous')
    await click('#extras')
    const sheet = await page.locator('#equipment').innerText()
    if (trim === 'standard') {
      assert.doesNotMatch(await page.locator('#paint').textContent(), /宝石绿/)
      assert.doesNotMatch(await page.locator('#wheel').textContent(), /21英寸/)
      assert.equal(await page.locator('#fridge,#rearScreen').count(), 0)
    } else if (trim === 'long-range' || trim === 'max') {
      assert.match(sheet, trim === 'max' ? /舒享套装\(3项\)/ : /舒享套装\(8项\)/)
      await verifyToggle('#comfort', trim + '-halo')
    } else if (trim === 'gt') {
      assert.match(sheet, /运动座椅、碳纤维饰板，前排不配零重力/)
      await verifyToggle('#sport', 'gt-sport')
    } else if (trim === 'gt-custom') {
      await verifyToggle('#wood', 'gt-custom-wood')
      await click('#wood')
      assert(await page.locator('#wood').isChecked())
      await click('#sport')
      assert.equal(await page.locator('#badge').inputValue(), '600143300')
      await click('#sport')
      assert.equal(await page.locator('#badge').inputValue(), '600143299')
    }
    await click('#close-extras')
    if (trim === 'long-range' || trim === 'max' || trim === 'gt-custom') await click('[data-mode=exterior]')
    if (trim === 'pro') {
      await select('paint', '600019756')
      assert.deepEqual(await current(), ['pro', '600019756', '600019750', '600019782'])
      assert.match(await page.locator('#message').innerText(), /钻石/)
    }
    if (trim === 'gt-custom') {
      await select('interior', '600143348')
      assert.match(await page.locator('#message').innerText(), /取消双零重力/)
      await click('#extras')
      assert(await page.locator('#wood').isDisabled())
      assert(!await page.locator('#wood').isChecked())
      await click('#close-extras')
    }
  }
  assert.equal(exteriors.size, examples.length)
  // The first two share a factory theme. Check each of the five distinct cabin themes.
  assert(cabins.size >= 5)
  for (const [index, control] of controls.entries()) await select(control, examples[1][index])

  // AI modified: isolate the front rim and an unchanged windshield crop in the same camera.
  const wheel = narrow ? { x: 149, y: 396, width: 68, height: 80 } : { x: 461, y: 345, width: 132, height: 166 }
  const glass = narrow ? { x: 135, y: 345, width: 71, height: 19 } : { x: 437, y: 226, width: 116, height: 36 }
  const original = await capture(frame)
  const blade = await capture(wheel)
  const windshield = await capture(glass)
  await select('wheel', '600019700')
  assert.notEqual(await capture(wheel), blade)
  assert.equal(await capture(glass), windshield)
  await select('wheel', '600019703')
  assert.equal(await capture(frame), original)
  await select('trim', 'pro')
  assert.deepEqual(await current(), ['pro', '600019756', '600019753', '600019784'])
  await select('trim', 'long-range')
  assert.deepEqual(await current(), examples[1])
  assert.equal(await capture(frame), original)

  // Exercise several choices before Vue's next render. The final one must also reach WebGL.
  await select('paint', '600019711')
  const white = await capture(frame)
  assert.notEqual(white, original)
  await select('paint', '600019706')
  await page.evaluate(() => {
    const paint = document.querySelector('#paint')
    for (const id of ['600019711', '600129506', '600019709', '600019711']) {
      paint.value = id
      paint.dispatchEvent(new Event('change', { bubbles: true }))
    }
  })
  assert.deepEqual(await current(), ['long-range', '600019711', '600019703', '600019734'])
  assert.equal(await capture(frame), white)
  await select('paint', '600019706')
  assert.equal(await capture(frame), original)
  console.log(narrow ? 'Mobile' : 'Desktop', 'six trims inside/outside, packages, conflicts, same-view wheel swap, round trip and rapid picks OK')
}
