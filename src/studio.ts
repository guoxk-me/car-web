import * as T from 'three'
import { GroundedSkybox } from 'three/addons/objects/GroundedSkybox.js'
import courtyardUrl from './courtyard.jpg?url'

// AI modified: project the unoccupied courtyard onto the ground plane, so the horizon moves
// with camera height and all windows and metal reflect the same surrounding architecture.
export async function loadCourtyard() {
  const courtyard = new Image()
  courtyard.src = courtyardUrl
  await courtyard.decode()
  return courtyard
}

function daylight(renderer: T.WebGLRenderer, courtyard: HTMLImageElement) {
  const sheet = document.createElement('canvas')
  sheet.width = 1024
  sheet.height = 512
  const ctx = sheet.getContext('2d')!
  // Shift panorama azimuth by +0.18 (~65 deg) so the wrap edge sits well away from straight ahead (-X)
  // while keeping the sunlit courtyard wall and trees framed behind the car in exterior 3/4 views.
  const shiftU = 0.18
  const shiftPx = Math.round(sheet.width * shiftU)
  ctx.translate(0, sheet.height)
  ctx.scale(1, -1)
  ctx.drawImage(courtyard, -shiftPx, 0, sheet.width, sheet.height)
  ctx.drawImage(courtyard, sheet.width - shiftPx, 0, sheet.width, sheet.height)
  const pixels = ctx.getImageData(0, 0, sheet.width, sheet.height).data
  const radiance = new Float32Array(pixels.length)
  const linear = Array.from({ length: 256 }, (_, i) => new T.Color(i / 255, 0, 0).convertSRGBToLinear().r)
  // AI modified: expand the sky's highlights separately from the shaded walls. This is
  // a visual estimate of daylight, not a measured radiance capture.
  for (let k = 0; k < pixels.length; k += 4) {
    const sky = T.MathUtils.smoothstep(k / pixels.length, .54, .68)
    const horizon = T.MathUtils.smoothstep(k / pixels.length, .465, .512)
    const gain = 1.04 + .48 * horizon + sky * (1.24 + 2.4 * linear[pixels[k]] ** 4)
    for (let ch = 0; ch < 3; ch++) radiance[k + ch] = linear[pixels[k + ch]] * gain
    radiance[k + 3] = 1
  }
  const panorama = new T.Texture(courtyard)
  panorama.colorSpace = T.SRGBColorSpace
  panorama.wrapS = T.RepeatWrapping
  panorama.needsUpdate = true
  const sky = new GroundedSkybox(panorama, 2.65, 22, 80)
  sky.position.y = 2.646
  sky.rotation.y = shiftU * Math.PI * 2
  sky.renderOrder = -3
  sky.material.customProgramCacheKey = () => 'yu7-courtyard-sky'
  sky.material.onBeforeCompile = shader => {
    // AI modified: lock fine aggregate to the floor and fade it out below the pixel footprint.
    const groundVarying = 'varying vec2 groundPoint;\n'
    shader.vertexShader = groundVarying + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\n groundPoint = position.xz;'
    )
    shader.fragmentShader = groundVarying + shader.fragmentShader.replace('#include <map_fragment>', `
      float garden = smoothstep(.35, .465, vMapUv.y);
      float lod = mix(0., 1.25, garden);
      vec3 courtyard = textureLod(map, vMapUv, lod).rgb;
      float edge = min(vMapUv.x, 1. - vMapUv.x);
      if (edge < .014) {
        vec3 wrapSample = textureLod(map, vec2(fract(vMapUv.x + .014), vMapUv.y), lod + 1.0).rgb;
        courtyard = mix(wrapSample, courtyard, smoothstep(0., .014, edge));
      }
      float aggregate = (1. - garden) * (1. - smoothstep(.0012, .0045, length(fwidth(groundPoint))));
      if (aggregate > 0.) {
        vec3 seed = fract(floor(groundPoint.xyx * 215.) * vec3(.1031, .11369, .13787));
        seed += dot(seed, seed.yzx + 31.32);
        float grain = fract((seed.x + seed.y) * seed.z);
        courtyard *= 1. + aggregate * (grain - .5) * .26;
      }
      diffuseColor.rgb *= mix(courtyard, vec3(dot(courtyard, vec3(.2126,.7152,.0722))), .14);
    `)
  }
  return { sky, panorama, environment: prefilter(renderer, radiance, sheet.width, sheet.height) }
}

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
      const floor = .028 + .14 * Math.max(0, -y)
      // AI modified: the nearly vertical doors return a lower strip than the curved roof rails.
      const strip = y + .014 + .025 * x
      const shoulder = 6.3 * gaussian(strip, .049) * T.MathUtils.smoothstep(Math.abs(z), .28, .59)
      const skylight = .63 * gaussian(z + .18, .56) * gaussian(y - .98, .2)
      const rim = 5.4 * gaussian(y - .72 - .13 * x, .032) * z * z
      const wall = .28 * gaussian(y + .29, .156) * gaussian(x - .12, .75)
      const key = 2.6 * gaussian(x + .72, .28) * gaussian(y - .51, .22) * Math.max(0, z)
      const panel = 2.6 * gaussian(x - .35, .62) * gaussian(y - .38 + x * .042, .096) * z * z
      const upper = 1.25 * gaussian(y - .74 + .046 * x, .11) * gaussian(z, .59)
      const lower = 1.25 * gaussian(y + .32 - .08 * x, .101) * gaussian(x - .63, .39) * z * z
      const light = floor + shoulder + skylight + rim + wall + key + panel + upper + lower
      const k = (j * width + i) * 4
      radiance[k] = light * (0.975 - z * 0.04) + shoulder * .057
      radiance[k + 1] = light
      radiance[k + 2] = light * (1.055 + z * 0.04) - shoulder * .092
      radiance[k + 3] = 1
    }
  }
  return prefilter(renderer, radiance, width, height)
}

function prefilter(renderer: T.WebGLRenderer, radiance: Float32Array, width: number, height: number) {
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
    [0, '#0a0d12'],
    [0.39, '#10141a'],
    [0.497, '#151b23'],
    [0.56, '#20262f'],
    [0.76, '#212730'],
    [1, '#13171d']
  ] as const)
    wall.addColorStop(offset, color)
  ctx.fillStyle = wall
  ctx.fillRect(0, 0, 1800, 1200)
  ctx.scale(1.7, 1)
  const glow = ctx.createRadialGradient(770, 340, 65, 770, 340, 635)
  glow.addColorStop(0, '#a2acb613')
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
  const texture = new T.CanvasTexture(sheet)
  let frontWheelId: number | undefined
  // AI modified: repaint the same texture when the axle assembly changes, using its actual track and tyre widths.
  function updateContacts(wheels: T.Group) {
    const front = wheels.children[0]
    if (!front || frontWheelId === front.id) return
    frontWheelId = front.id
    ctx.clearRect(-4, -2.5, 8, 5)
    shade(0.1, -0.08, 3.38, 1.52, 0.18)
    for (const x of [-1.55, -0.78, 0, 0.78, 1.55]) {
      shade(x, 0, 1.31, 1.18, 0.54)
      shade(x, 0, 1.03, 0.96, 0.72)
    }
    for (const wheel of wheels.children) {
      const { x, z } = wheel.position
      const halfWidth = Number(wheel.userData.width) / 2
      shade(x, z, 0.67, halfWidth + 0.30, 0.52)
      shade(x, z, 0.34, halfWidth + 0.09, 0.86)
      shade(x, z, 0.17, halfWidth + 0.03, 1)
    }
    texture.needsUpdate = true
  }
  const ground = new T.Mesh(
    new T.PlaneGeometry(8, 5),
    new T.MeshBasicMaterial({
      map: texture,
      color: 0x202c38,
      transparent: true,
      depthWrite: false,
      toneMapped: false
    })
  )
  ground.rotation.x = -Math.PI / 2
  ground.position.y = -0.001
  ground.renderOrder = -1
  return { ground, updateContacts }
}

export function prepareStudio(renderer: T.WebGLRenderer, courtyard: HTMLImageElement) {
  const scene = new T.Scene()
  const day = daylight(renderer, courtyard)
  const wall = backdrop()
  let boxes: T.WebGLRenderTarget | undefined
  const key = new T.DirectionalLight(0xfff4e8, 2.4)
  key.position.set(-3.9, 5.6, 2.9)
  const fill = new T.DirectionalLight(0xe0edff, 0.26)
  fill.position.set(2, 4, -3)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.autoUpdate = false
  renderer.shadowMap.type = T.PCFShadowMap
  key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  Object.assign(key.shadow.camera, { left: -3.2, right: 3.2, bottom: -3, top: 3.4, near: 3, far: 12 })
  key.shadow.camera.updateProjectionMatrix()
  key.shadow.normalBias = .018
  key.shadow.bias = -.0002
  key.shadow.radius = 4.5
  const { ground, updateContacts } = contactPatch()
  // AI modified: keep the studio pool of light fixed to the wheels when orbiting or zooming.
  const floor = new T.Mesh(new T.PlaneGeometry(16, 16), new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: `
      varying vec2 floorPoint;
      void main() {
        floorPoint = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      varying vec2 floorPoint;
      void main() {
        float radius = length(floorPoint * vec2(.8, 1.));
        float edge = 1. - smoothstep(3.4, 6.3, radius);
        float pool = exp(-.16 * dot(floorPoint, floorPoint));
        float bounce = exp(-.60 * pow(abs(floorPoint.x - 1.5), 2.));
        vec3 seed = fract(floor(floorPoint.xyx * 95.) * vec3(.1031, .11369, .13787));
        seed += dot(seed, seed.yzx + 31.32);
        float grain = fract((seed.x + seed.y) * seed.z) - .5;
        float fade = 1. - smoothstep(.004, .018, length(fwidth(floorPoint)));
        float light = (.023 + .074 * pool + .045 * bounce) * (1. + grain * fade * .42);
        gl_FragColor = vec4(vec3(.86, .93, 1.06) * light, edge);
        #include <colorspace_fragment>
      }`
  }))
  floor.position.z = -.002
  floor.renderOrder = -3
  ground.add(floor)
  // AI modified: cast each equipped silhouette onto the pavement in addition to tyre contact occlusion.
  const shadow = new T.Mesh(new T.PlaneGeometry(10, 8), new T.ShadowMaterial({ color: 0x172033 }))
  shadow.receiveShadow = true
  shadow.material.depthWrite = false
  shadow.renderOrder = -2
  shadow.position.z = -.001
  ground.add(shadow)
  scene.add(key, fill, ground, day.sky)
  const neutral = new T.Color(0xdce1e5)
  let dark = false
  let isolated = false
  function updateBackground() {
    // AI modified: show removed seats and luggage cutaways on an inspection background.
    scene.background = dark ? wall : isolated ? neutral : null
    day.sky.visible = !dark && !isolated
  }
  function setDark(isDark: boolean) {
    if (isDark) boxes ??= softboxes(renderer)
    scene.environment = isDark && boxes ? boxes.texture : day.environment.texture
    scene.environmentIntensity = isDark ? .87 : 1.04
    dark = isDark
    floor.visible = dark
    updateBackground()
    key.intensity = isDark ? .68 : 2.4
    shadow.material.opacity = isDark ? .35 : .58
    renderer.shadowMap.needsUpdate = true
  }
  setDark(false)
  // AI modified: meter the bright surroundings through the windscreen from inside the cabin.
  function setInterior(inside: boolean, cutaway = false) {
    isolated = cutaway
    updateBackground()
    day.sky.material.color.setScalar(inside ? 1.65 : 1)
  }
  function dispose() {
    key.shadow.dispose()
    boxes?.dispose()
    day.environment.dispose()
    day.panorama.dispose()
    day.sky.geometry.dispose()
    day.sky.material.dispose()
    wall.dispose()
    shadow.geometry.dispose()
    shadow.material.dispose()
    floor.geometry.dispose()
    floor.material.dispose()
    ground.material.map?.dispose()
    ground.material.dispose()
    ground.geometry.dispose()
  }
  return { scene, ground, sky: day.sky, setDark, setInterior, updateContacts, dispose }
}
