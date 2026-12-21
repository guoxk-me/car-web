import * as T from 'three'
import type { prepareStudio } from './studio'
import { setWindowView, windowTints } from './finishes'

const wallpapers: Record<string, [string, string, string]> = {
  '09': ['#8896b8', '#42527a', '#1d253d'],
  '10': ['#d5dfd8', '#7fa090', '#2b473e'],
  '11': ['#eee0ed', '#bf8bb4', '#603d70'],
  '12': ['#ead7cb', '#b37a60', '#402925'],
  '18': ['#57313d', '#2b1820', '#120c11'],
  '19': ['#5d6f99', '#2b395c', '#13192b'],
  '20': ['#525760', '#2b2f37', '#13161c'],
  '26': ['#484d57', '#242830', '#101218'],
  '27': ['#eee0ed', '#bf8bb4', '#603d70'],
  '30': ['#5c6f9c', '#293961', '#121a2f']
}

// Keep the home screen clock aligned with the instrument strip and match the interior theme palette.
function paintWallpaper(canvas: HTMLCanvasElement, theme: string) {
  const ctx = canvas.getContext('2d')!
  const [inner, mid, outer] = wallpapers[theme] ?? wallpapers['11']
  const glow = ctx.createRadialGradient(534, 372, 42, 531, 469, 610)
  glow.addColorStop(0, inner)
  glow.addColorStop(.52, mid)
  glow.addColorStop(1, outer)
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = '#fff'
  ctx.font = '500 54px system-ui'
  ctx.fillText('08:16', 35, 79)
  ctx.font = '500 35px system-ui'
  ctx.fillText('FRI', 36, 124)
  ctx.fillText('6/27', 36, 168)
}

// AI modified: render the two in-cabin images from the equipped 3D scene. Refresh on
// equipment or lighting changes only, never on every pointer move.
export function cabinViews(car: T.Group, studio: ReturnType<typeof prepareStudio>, renderer: T.WebGLRenderer) {
  function face(name: string) {
    const mesh = car.children.find(node => node instanceof T.Mesh && node.material.name === name)
    if (!(mesh instanceof T.Mesh) || !(mesh.material instanceof T.MeshStandardMaterial))
      return
    return mesh as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>
  }
  const mirror = face('Mirror | rearview')
  const screen = face('LCD | Front')
  // Older standalone GLBs can still be viewed without independent optical faces.
  if (!mirror || !screen) return
  const rear = new T.WebGLRenderTarget(384, 192, { type: T.HalfFloatType })
  const preview = new T.WebGLRenderTarget(640, 400, { type: T.HalfFloatType, samples: 2 })
  const wallpaperCanvas = document.createElement('canvas')
  wallpaperCanvas.width = 1024
  wallpaperCanvas.height = 544
  let activeTheme = '11'
  paintWallpaper(wallpaperCanvas, activeTheme)
  const wallpaper = new T.CanvasTexture(wallpaperCanvas)
  wallpaper.colorSpace = T.SRGBColorSpace
  const rearCamera = new T.PerspectiveCamera(46, 2, .06, 40)
  const modelCamera = new T.PerspectiveCamera(29, 1.6, .1, 30)
  modelCamera.position.set(-5.47, 3.93, 5.21)
  modelCamera.lookAt(-.25, .72, 0)
  const isInterior = { value: false }
  const isMap = { value: false }
  // AI modified: a courtyard reflection alone omits the rear doors and haunches.
  // Capture the equipped body from each mirror when the cabin configuration changes.
  const sideCamera = new T.PerspectiveCamera(31, 1.8, .045, 40)
  const sideViews = ['Mirror | driver', 'Mirror | passenger'].flatMap(name => {
    const glass = face(name)
    if (!glass) return []
    const target = new T.WebGLRenderTarget(324, 180, { type: T.HalfFloatType })
    const center = new T.Vector3()
    const size = new T.Vector3()
    glass.material.customProgramCacheKey = () => 'yu7-door-mirror'
    glass.material.onBeforeCompile = shader => {
      shader.uniforms.sideView = { value: target.texture }
      shader.uniforms.mirrorCenter = { value: center }
      shader.uniforms.mirrorSize = { value: size }
      shader.uniforms.interiorView = isInterior
      const varying = 'varying vec2 mirrorUv;\n'
      shader.vertexShader = varying + 'uniform vec3 mirrorCenter, mirrorSize;\n' +
        shader.vertexShader.replace('#include <project_vertex>', `
          #include <project_vertex>
          vec3 offset = (modelMatrix * vec4(transformed, 1.)).xyz - mirrorCenter;
          mirrorUv = .5 + offset.zy / max(mirrorSize.zy, vec2(.001));`)
      shader.fragmentShader = varying + 'uniform sampler2D sideView; uniform bool interiorView;\n' +
        shader.fragmentShader.replace('#include <opaque_fragment>', `
          if (interiorView) {
            vec2 uv = mirrorUv - .5;
            uv *= .92 + .16 * dot(uv, uv);
            vec3 reflection = texture2D(sideView, .5 + uv).rgb;
            outgoingLight = reflection * vec3(.61, .65, .69) + outgoingLight * .09;
          }
          #include <opaque_fragment>`)
    }
    return [{ glass, target, center, size }]
  })
  mirror.material.customProgramCacheKey = () => 'yu7-rearview-mirror'
  mirror.material.onBeforeCompile = shader => {
    shader.uniforms.rearView = { value: rear.texture }
    shader.uniforms.interiorView = isInterior
    shader.fragmentShader = 'uniform sampler2D rearView; uniform bool interiorView;\n' +
      shader.fragmentShader.replace('#include <opaque_fragment>', `
        if (interiorView) {
          vec3 ray = transformDirectionByInverseViewMatrix(-normalize(vViewPosition), viewMatrix);
          vec3 aim = reflect(ray, vec3(.96314, -.269, 0.));
          vec2 uv = clamp(.5 + vec2(aim.z / 1.32, (aim.y + .155) / .65) / max(.25, aim.x), .02, .98);
          outgoingLight = texture2D(rearView, uv).rgb * vec3(.72, .76, .79);
        }
        #include <opaque_fragment>`)
  }
  screen.material.customProgramCacheKey = () => 'yu7-lcd-preview'
  screen.material.onBeforeCompile = shader => {
    shader.uniforms.carPreview = { value: preview.texture }
    shader.uniforms.wallpaper = { value: wallpaper }
    shader.uniforms.interiorView = isInterior
    shader.uniforms.showMap = isMap
    shader.fragmentShader = 'uniform sampler2D carPreview, wallpaper; uniform bool interiorView, showMap;\n' +
      shader.fragmentShader.replace('#include <emissivemap_fragment>', `
        #include <emissivemap_fragment>
        vec2 uv = vEmissiveMapUv;
        if (interiorView && !showMap && uv.y > .131 && uv.y < .94) {
          vec3 backdrop = texture2D(wallpaper, vec2(uv.x, (uv.y - .131) / .809)).rgb;
          vec4 model = texture2D(carPreview, (uv - vec2(.105,.133)) / vec2(.84,.82));
          totalEmissiveRadiance = mix(backdrop * 1.15, model.rgb * 1.05, clamp(model.a, 0., 1.));
        }`)
  }

  // Track vehicle meshes whose visibility/glass opacity should temporarily match exterior appearance for LCD preview.
  const carMeshes: T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>[] = []
  const glassMats: { m: T.MeshStandardMaterial; extOpacity: number }[] = []
  const seenGlass = new Set<T.Material>()
  car.traverse(node => {
    if (!(node instanceof T.Mesh) || !(node.material instanceof T.MeshStandardMaterial)) return
    if (Number.isInteger(node.userData.sceneMask)) carMeshes.push(node)
    const tint = windowTints.get(node.material.name.split(' ')[0])
    if (tint && !seenGlass.has(node.material)) {
      seenGlass.add(node.material)
      glassMats.push({ m: node.material, extOpacity: tint.exterior })
    }
  })

  const refresh = (inside: boolean, theme?: string) => {
    isInterior.value = inside
    if (theme && theme !== activeTheme) {
      activeTheme = theme
      paintWallpaper(wallpaperCanvas, activeTheme)
      wallpaper.needsUpdate = true
    }
    if (!inside) return
    const { scene, ground, sky } = studio
    const background = scene.background
    const skyScalar = sky.material.color.r
    const target = renderer.getRenderTarget()
    const wheels = car.getObjectByName('YU7/Wheels')
    const receivers: T.Object3D[] = wheels ? [mirror, screen, ground, sky, wheels] : [mirror, screen, ground, sky]
    const visible = receivers.map(mesh => mesh.visible)
    const meshVisible = carMeshes.map(m => m.visible)
    const glassViews = glassMats.map(({ m }) => ({ opacity: m.opacity, side: m.side }))
    const clear = renderer.getClearColor(new T.Color())
    const alpha = renderer.getClearAlpha()
    // Suppress both receivers and reset skybox boost so rearview mirror doesn't clip to blown-out white.
    mirror.visible = screen.visible = ground.visible = false
    sky.material.color.setScalar(1)
    try {
      // AI modified: the mirror cameras must not sample each other's previous frame.
      isInterior.value = false
      for (const { glass } of sideViews) glass.visible = false
      new T.Box3().setFromObject(mirror).getCenter(rearCamera.position)
      rearCamera.lookAt(1.8, 1.142, 0)
      renderer.setRenderTarget(rear)
      renderer.render(scene, rearCamera)

      // The small cameras share a complete car even from a cutaway view.
      if (wheels) wheels.visible = true
      for (const m of carMeshes) {
        if (m === mirror || m === screen) continue
        // AI modified: exclude cutaway-only parts from the car shown on the LCD.
        m.visible = m.userData.mounted !== false && !!(m.userData.sceneMask & 1)
      }
      for (const g of glassMats) setWindowView(g.m, g.extOpacity, T.FrontSide)
      for (const { glass } of sideViews) glass.visible = false
      ground.visible = true
      for (const { glass, target, center, size } of sideViews) {
        const bounds = new T.Box3().setFromObject(glass)
        bounds.getCenter(center)
        bounds.getSize(size)
        sideCamera.position.copy(center)
        sideCamera.lookAt(center.x + 1, center.y - .14, center.z + .26 * Math.sign(center.z))
        renderer.setRenderTarget(target)
        renderer.render(scene, sideCamera)
      }
      for (const { glass } of sideViews)
        glass.visible = glass.userData.mounted !== false && !!(glass.userData.sceneMask & 1)
      scene.background = null
      sky.visible = ground.visible = false
      renderer.setClearColor(0, 0)
      renderer.setRenderTarget(preview)
      renderer.render(scene, modelCamera)
    } finally {
      isInterior.value = inside
      carMeshes.forEach((m, index) => { m.visible = meshVisible[index] })
      glassMats.forEach(({ m }, index) => setWindowView(m, glassViews[index].opacity, glassViews[index].side))
      receivers.forEach((mesh, index) => { mesh.visible = visible[index] })
      sky.material.color.setScalar(skyScalar)
      scene.background = background
      renderer.setClearColor(clear, alpha)
      renderer.setRenderTarget(target)
      renderer.shadowMap.needsUpdate = true
    }
  }

  function dispose() {
    for (const { target } of sideViews) target.dispose()
    wallpaper.dispose()
    rear.dispose()
    preview.dispose()
  }
  const tap = (ray: T.Raycaster) => {
    if (!isInterior.value || !ray.intersectObject(screen, false).length) return false
    const first = ray.intersectObject(car).find(hit => hit.object.visible && hit.object instanceof T.Mesh)
    if (first?.object !== screen) return false
    isMap.value = !isMap.value
    return true
  }
  return { refresh, tap, dispose }
}
