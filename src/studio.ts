import * as T from 'three'

// AI modified: a self-contained HDR light rig gives every paint colour the same reflections, even offline.
function softboxes(renderer: T.WebGLRenderer) {
  const width = 1024,
    height = 512
  const radiance = new Float32Array(width * height * 4)
  const gaussian = (offset: number, size: number) => Math.exp(-((offset / size) ** 2))
  for (let j = 0; j < height; j++) {
    const elevation = (j / height - 0.5) * Math.PI
    const y = Math.sin(elevation)
    for (let i = 0; i < width; i++) {
      const angle = (i / width - 0.5) * Math.PI * 2
      const x = Math.cos(angle) * Math.cos(elevation)
      const z = Math.sin(angle) * Math.cos(elevation)
      // AI modified: keep the horizon dark between long softboxes so the waist and wheel faces read separately.
      const floor = 0.088 + 0.39 * Math.max(0, -y)
      const strip = y - 0.32 + 0.16 * x - 0.018 * z
      const shoulder = (1.24 + 2.35 * z * z) * gaussian(strip, strip < 0 ? 0.025 : 0.14)
      const skylight = 2.35 * gaussian(z + 0.18, 0.48) * gaussian(y - 0.98, 0.2)
      const rim = 4.6 * gaussian(y - 0.72 - 0.13 * x, 0.037) * z * z
      const wall = gaussian(y + 0.19, 0.09) * gaussian(x - 0.12, 0.75)
      const key = 3.6 * gaussian(x + 0.72, 0.28) * gaussian(y - 0.51, 0.24) * Math.max(0, z)
      const panel = 3.75 * gaussian(x - 0.33, 0.53) * gaussian(y - 0.125 + x * 0.052, 0.06) * z * z
      const light = floor + shoulder + skylight + rim + wall + key + panel
      const k = (j * width + i) * 4
      radiance[k] = light * (0.99 - z * 0.04)
      radiance[k + 1] = light
      radiance[k + 2] = light * (1.035 + z * 0.04)
      radiance[k + 3] = 1
    }
  }
  const texture = new T.DataTexture(radiance, width, height, T.RGBAFormat, T.FloatType)
  texture.mapping = T.EquirectangularReflectionMapping
  texture.needsUpdate = true
  const generator = new T.PMREMGenerator(renderer)
  const env = generator.fromEquirectangular(texture)
  generator.dispose()
  texture.dispose()
  return env
}

function backdrop() {
  const sheet = document.createElement('canvas')
  sheet.width = 1800
  sheet.height = 1200
  const ctx = sheet.getContext('2d')!
  const wall = ctx.createLinearGradient(0, 0, 0, 1200)
  for (const [offset, color] of [
    [0, '#e4e9ee'],
    [0.39, '#c2cbd3'],
    [0.497, '#aeb9c1'],
    [0.56, '#c7cfd4'],
    [0.76, '#e4e8eb'],
    [1, '#f6f7f8']
  ] as const)
    wall.addColorStop(offset, color)
  ctx.fillStyle = wall
  ctx.fillRect(0, 0, 1800, 1200)
  ctx.scale(1.7, 1)
  const glow = ctx.createRadialGradient(770, 340, 65, 770, 340, 635)
  glow.addColorStop(0, '#ffffffe5')
  glow.addColorStop(1, '#ffffff00')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, 1100, 1200)
  const texture = new T.CanvasTexture(sheet)
  texture.colorSpace = T.SRGBColorSpace
  return texture
}

// The ground contact stays in vehicle space so wheel shadows follow every camera angle.
function contactPatch() {
  const sheet = document.createElement('canvas')
  sheet.width = 1280
  sheet.height = 800
  const ctx = sheet.getContext('2d')!
  ctx.translate(640, 400)
  ctx.scale(160, 160)
  function shade(x: number, z: number, width: number, depth: number, alpha: number) {
    ctx.save()
    ctx.translate(x, z)
    ctx.scale(width, depth)
    const falloff = ctx.createRadialGradient(0, 0, 0.1, 0, 0, 1)
    for (const [end, a] of [
      [0, alpha],
      [0.52, alpha * 0.81],
      [0.82, alpha * 0.18],
      [1, 0]
    ]) {
      falloff.addColorStop(end, 'rgba(14,18,23,' + a + ')')
    }
    ctx.fillStyle = falloff
    ctx.fillRect(-1, -1, 2, 2)
    ctx.restore()
  }
  // AI modified: the flat undertray occludes a wider area than the two axles. Keep the tyre contacts sharp.
  shade(0.1, -0.08, 3.72, 1.78, 0.29)
  for (const x of [-1.55, -0.78, 0, 0.78, 1.55]) {
    shade(x, 0, 1.38, 1.28, 0.66)
    shade(x, 0, 1.03, 0.96, 0.72)
  }
  for (const x of [-1.5, 1.5]) {
    for (const z of [-0.848, 0.848]) {
      shade(x, z, 0.67, 0.43, 0.52)
      shade(x, z, 0.34, 0.22, 0.86)
      shade(x, z, 0.17, 0.16, 1)
    }
  }
  const ground = new T.Mesh(
    new T.PlaneGeometry(8, 5),
    new T.MeshBasicMaterial({
      map: new T.CanvasTexture(sheet),
      color: 0x343841,
      transparent: true,
      depthWrite: false,
      toneMapped: false
    })
  )
  ground.rotation.x = -Math.PI / 2
  ground.position.y = -0.001
  ground.renderOrder = -1
  return ground
}

export function prepareStudio(renderer: T.WebGLRenderer) {
  const scene = new T.Scene()
  scene.background = backdrop()
  const environment = softboxes(renderer)
  scene.environment = environment.texture
  scene.environmentIntensity = 0.98
  const key = new T.DirectionalLight(0xfffaf3, 0.96)
  key.position.set(-3, 5, 4)
  const fill = new T.DirectionalLight(0xe0edff, 0.31)
  fill.position.set(2, 4, -3)
  // AI modified: only a change of visible car parts invalidates the parked car's shadow.
  renderer.shadowMap.enabled = true
  renderer.shadowMap.autoUpdate = false
  key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  Object.assign(key.shadow.camera, { left: -3, right: 3, bottom: -2, top: 3, near: 3, far: 11 })
  key.shadow.camera.updateProjectionMatrix()
  key.shadow.normalBias = 0.004
  key.shadow.radius = 4
  const ground = contactPatch()
  scene.add(key, fill, ground)
  // AI modified: generated render targets belong to this viewer instance.
  function dispose() {
    key.shadow.dispose()
    environment.dispose()
    if (scene.background instanceof T.Texture) scene.background.dispose()
    ground.material.map?.dispose()
    ground.material.dispose()
    ground.geometry.dispose()
  }
  return { scene, ground, dispose }
}
