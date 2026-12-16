import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { readFile, readdir } from 'node:fs/promises'
import { createHash } from 'node:crypto'

const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
const errors = []
function monitor(page) {
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  page.setDefaultTimeout(18000)
}
try {
  const page = await browser.newPage({ viewport: { width: 1120, height: 710 }, reducedMotion: 'reduce' })
  monitor(page)
  await page.route(/^https?:/, (route) => {
    errors.push(route.request().url())
    return route.abort()
  })
  await page.goto(pathToFileURL(resolve('car.html')).href)
  await page.waitForSelector('main[aria-busy=false]')
  const click = (selector) => page.locator(selector).click()
  const text = (selector) => page.locator(selector).innerText()
  // AI modified: compare the actual rendered car, excluding labels and buttons.
  async function capture() {
    await page.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(true))))
    )
    const png = await page.screenshot({ clip: { x: 70, y: 176, width: 980, height: 360 } })
    return createHash('sha256').update(png).digest('hex')
  }
  const green = await capture()
  await click('[title=熔岩红]')
  const red = await capture()
  assert.notEqual(red, green)
  await click('[data-part=wheels]')
  await click('[title=香槟金]')
  const gold = await capture()
  assert.notEqual(red, gold)
  await click('#lights')
  const dark = await capture()
  assert.notEqual(gold, dark)
  await click('#lights')
  await page.mouse.move(472, 322)
  await page.mouse.down()
  await page.mouse.move(708, 351, { steps: 3 })
  await page.mouse.up()
  const moved = await capture()
  assert.notEqual(moved, gold)
  await page.mouse.wheel(0, -250)
  const zoom = await capture()
  assert.notEqual(zoom, moved)
  await click('#reset')
  assert.equal(await capture(), gold)
  // AI modified: identical zoom steps should frame different parts when pointed at the lamp and front wheel.
  await page.mouse.move(402, 392)
  await page.mouse.wheel(0, -250)
  const headlight = await capture()
  await click('#reset')
  assert.equal(await capture(), gold)
  await page.mouse.move(553, 446)
  await page.mouse.wheel(0, -250)
  const wheel = await capture()
  assert.notEqual(headlight, gold)
  assert.notEqual(wheel, gold)
  assert.notEqual(headlight, wheel)
  await click('#reset')
  assert.equal(await capture(), gold)
  await click('#spin')
  const spinning = await capture()
  assert.notEqual(spinning, await capture())
  await click('#spin')
  await click('#reset')
  assert.equal(await capture(), gold)
  const download = page.waitForEvent('download')
  await click('#save')
  const png = await readFile(await (await download).path())
  assert.equal(png.readUInt32BE(0), 0x89504e47)
  assert(png.length > 50000)
  if (await page.locator('#fullscreen').isVisible()) {
    await click('#fullscreen')
    await page.waitForSelector('#fullscreen[aria-pressed=true]')
    await click('#fullscreen')
    await page.waitForSelector('#fullscreen[aria-pressed=false]')
  }
  console.log('Offline: paint, rims, DRLs, drag, zoom, reset, orbit, PNG, fullscreen OK')
  const shots = new Set()
  for (const [mode, count] of [
    ['exterior', 5],
    ['cabin', 3],
    ['space', 4]
  ]) {
    await click('[data-mode=' + mode + ']')
    if (mode === 'cabin') {
      const ivory = await capture()
      await click('[title=马鞍棕]')
      assert.notEqual(ivory, await capture())
    }
    if (mode === 'space') assert.equal(await text('#choice'), '马鞍棕')
    const first = await text('#angle')
    for (let i = 0; i < count; i++) {
      const hash = await capture()
      shots.add(hash)
      if (process.env.SHOTS) await page.screenshot({ path: resolve(process.env.SHOTS, mode + i + '.png') })
      await click('#next')
    }
    assert.equal(await text('#angle'), first)
  }
  assert.equal(shots.size, 12)
  await click('[data-mode=exterior]')
  assert.equal(await text('#choice'), '熔岩红')
  await click('[data-part=wheels]')
  assert.equal(await text('#choice'), '香槟金')
  const before = await capture()
  // AI modified: rebuilding shadows for a cutaway must leave the restored full car unchanged.
  await click('[data-mode=space]')
  await capture()
  await click('[data-mode=exterior]')
  await click('[data-part=wheels]')
  assert.equal(await capture(), before)
  await page.locator('#custom input').fill('#d890b4')
  assert.equal(await text('#choice'), '#D890B4')
  assert.notEqual(before, await capture())
  await click('#previous')
  assert.equal(await text('#angle'), '正后')
  console.log('12 different renders, upholstery, mode retention, custom picker and previous/next OK')
  await page.close()

  // Serve build artifacts from local files via interception, without opening a network port.
  const mobile = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true
  })
  monitor(mobile)
  // AI modified: test deployment under a subpath and reject accidental copies outside the submodule.
  const assets = (await readdir('dist/assets')).map((file) => 'assets/' + file)
  const models = assets.filter((file) => file.endsWith('.glb'))
  assert.equal(models.length, 1)
  const master = await readFile('model/assets/yu7.glb')
  assert((await readFile('dist/' + models[0])).equals(master))
  assert((await readFile('car.html', 'utf8')).includes(master.toString('base64')))
  const expected = ['index.html', ...assets]
  const requests = []
  await mobile.route('**/*', (route) => {
    const url = new URL(route.request().url())
    const path = url.pathname.slice('/car/'.length)
    if (
      url.origin !== 'https://showroom.test' ||
      !url.pathname.startsWith('/car/') ||
      !expected.includes(path)
    )
      return route.abort()
    requests.push(path)
    return route.fulfill({ path: resolve('dist', path) })
  })
  await mobile.goto(
    'https://showroom.test/car/index.html?mode=cabin&paint=15b1ca&wheels=656a71&leather=802e36'
  )
  await mobile.waitForSelector('main[aria-busy=false]')
  assert.deepEqual(requests.sort(), expected.sort())
  assert.equal(await mobile.locator('#choice').innerText(), '酒红')
  await mobile.tap('[data-mode=exterior]')
  assert.equal(await mobile.locator('#choice').innerText(), '#15B1CA')
  await mobile.tap('[data-part=wheels]')
  assert.equal(await mobile.locator('#choice').innerText(), '钨钢灰')
  await mobile.tap('[data-part=paint]')
  await mobile.tap('[title=珍珠白]')
  assert.equal(await mobile.locator('#choice').innerText(), '珍珠白')
  const cdp = await mobile.context().newCDPSession(mobile)
  const touch = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
  const carShot = () => mobile.screenshot({ clip: { x: 5, y: 240, width: 380, height: 300 } })
  const original = await carShot()
  await touch('touchStart', [
    { x: 120, y: 375, id: 1 },
    { x: 240, y: 375, id: 2 }
  ])
  await touch('touchMove', [
    { x: 85, y: 375, id: 1 },
    { x: 284, y: 375, id: 2 }
  ])
  await touch('touchEnd', [])
  assert.notDeepEqual(original, await carShot())
  await mobile.tap('#reset')
  await touch('touchStart', [{ x: 105, y: 395, id: 3 }])
  await touch('touchMove', [{ x: 288, y: 355, id: 3 }])
  await touch('touchEnd', [])
  assert.notDeepEqual(original, await carShot())
  for (const [width, height] of [
    [320, 620],
    [390, 844],
    [760, 390],
    [820, 1000],
    [960, 640]
  ]) {
    await mobile.setViewportSize({ width, height })
    const clipped = await mobile.evaluate(() =>
      [...document.querySelectorAll('button,#custom')]
        .filter((control) => {
          const bounds = control.getBoundingClientRect()
          return (
            bounds.width &&
            (bounds.x < 0 ||
              bounds.right > innerWidth + 0.5 ||
              bounds.y < 0 ||
              bounds.bottom > innerHeight + 0.5)
          )
        })
        .map((control) => control.title || control.textContent)
    )
    assert.deepEqual(clipped, [], width + 'px')
  }
  assert.deepEqual(errors, [])
  console.log('dist: GLB request, URL settings, mobile touch drag, pinch, tap and 5 viewport sizes OK')
} finally {
  await browser.close()
}
