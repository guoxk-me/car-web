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
      const floor = 0.07 + Math.max(0, -y) * 0.45
      const ceiling = 0.065 + 0.38 * y + 1.8 * gaussian(z - 0.27, 0.27) * gaussian(y - 0.85, 0.42)
      const wall = 1.8 * gaussian(y - 0.24, 0.15) * (0.18 + x * x)
      const ribbon = 3.2 * gaussian(y - 0.47 - x * 0.18, 0.065) * (1 - x * x)
      const rim = 1.8 * gaussian(y + 0.28, 0.044) * z * z
      const key = 4.9 * gaussian(x + 0.59, 0.22) * gaussian(y - 0.57, 0.23) * Math.max(z, 0)
      const light = (y < 0 ? floor : ceiling) + wall + ribbon + rim + key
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
  shade(-0.12, 0.18, 3.81, 1.95, 0.36)
  shade(0, 0, 3.03, 1.28, 0.72)
  for (const x of [-1.5, 1.5]) {
    shade(x, 0, 1.22, 1.27, 0.51)
    for (const z of [-0.848, 0.848]) {
      shade(x, z, 0.75, 0.48, 0.54)
      shade(x, z, 0.3, 0.2, 0.92)
    }
  }
  const ground = new T.Mesh(
    new T.PlaneGeometry(8, 5),
    new T.MeshBasicMaterial({
      map: new T.CanvasTexture(sheet),
      color: 0x10151b,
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
  scene.environmentIntensity = 1.05
  const key = new T.DirectionalLight(0xfffaf3, 1.07)
  key.position.set(-3, 5, 4)
  const fill = new T.DirectionalLight(0xe0edff, 0.77)
  fill.position.set(2, 4, -3)
  const ground = contactPatch()
  scene.add(key, fill, ground)
  // AI modified: generated render targets belong to this viewer instance.
  function dispose() {
    environment.dispose()
    if (scene.background instanceof T.Texture) scene.background.dispose()
    ground.material.map?.dispose()
    ground.material.dispose()
    ground.geometry.dispose()
  }
  return { scene, ground, dispose }
}
