import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'meshoptimizer/decoder'
import { createNavigation } from './camera'
import type { Selection, View } from './configurator'
import type { FactorySpec } from './options'
import { createWheels } from './wheels'
import { welcomeLights } from './exterior'
import { cabinViews } from './cabin-views'
import { prepareCar } from './finishes'
import { loadCourtyard, prepareStudio } from './studio'

function releaseCar(car: T.Group) {
  const materials = new Set<T.Material>()
  car.traverse((node) => {
    if (!(node instanceof T.Mesh || node instanceof T.Points)) return
    node.geometry.dispose()
    for (const material of Array.isArray(node.material) ? node.material : [node.material])
      materials.add(material)
  })
  for (const material of materials) material.dispose()
}

// AI modified: isolate GPU resources in a lazy module with one lifetime per mounted car.
export async function createViewer(
  canvas: HTMLCanvasElement,
  bytes: ArrayBuffer,
  signal: AbortSignal,
  onSpin: (playing: boolean) => void
) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const [{ scene: car, scenes }, courtyard] = await Promise.all([loader.parseAsync(bytes, ''), loadCourtyard()])
  // AI modified: unpack alternate parts once, leaving the stock model usable in standalone glTF viewers.
  const equipment = scenes.find(scene => scene.name === 'Equipment')
  if (equipment) car.add(...equipment.children)
  if (signal.aborted) {
    releaseCar(car)
    return
  }

  const camera = new T.PerspectiveCamera(26, 1, 0.05, 60)
  let renderer: T.WebGLRenderer | undefined
  let studio: ReturnType<typeof prepareStudio> | undefined
  let navigation: ReturnType<typeof createNavigation> | undefined
  let cabin: ReturnType<typeof cabinViews> | undefined
  let isInside = false
  let isDarkEnv = false
  let lastFinish: { colors: Selection; lights: boolean; shot: View; spec: FactorySpec } | undefined
  let observer: ResizeObserver | undefined
  const wheels = createWheels()
  function dispose() {
    observer?.disconnect()
    navigation?.dispose()
    wheels.group.removeFromParent()
    wheels.dispose()
    cabin?.dispose()
    releaseCar(car)
    studio?.dispose()
    renderer?.dispose()
  }
  function draw() {
    if (studio && renderer) renderer.render(studio.scene, camera)
  }
  function fit() {
    if (!renderer) return
    const { clientWidth: w, clientHeight: h } = canvas
    if (!w || !h) return
    // AI modified: keep the same integer viewport when switching back from the shadow map.
    const scale = Math.min(Math.max(1.45, devicePixelRatio), 2, Math.sqrt(3200000 / (w * h)))
    renderer.setSize(Math.floor(w * scale), Math.floor(h * scale), false)
    navigation?.resize()
  }
  try {
    const apply = prepareCar(car)
    const welcome = welcomeLights()
    car.add(wheels.group, welcome)
    renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
    renderer.toneMapping = T.NeutralToneMapping
    studio = prepareStudio(renderer, courtyard)
    studio.scene.add(car)
    cabin = cabinViews(car, studio, renderer)
    navigation = createNavigation(canvas, camera, car, draw, onSpin)
    // AI modified: a short tap on the central display switches between the parked car and navigation.
    let touch: PointerEvent | undefined
    canvas.addEventListener('pointerdown', event => {
      touch = event.isPrimary && event.button === 0 ? event : undefined
    }, { signal })
    canvas.addEventListener('pointercancel', () => { touch = undefined }, { signal })
    canvas.addEventListener('pointerup', event => {
      const start = touch
      touch = undefined
      if (!isInside || !start || event.pointerId !== start.pointerId || Math.hypot(event.clientX - start.clientX, event.clientY - start.clientY) > 4) return
      const rect = canvas.getBoundingClientRect()
      const ray = new T.Raycaster()
      ray.setFromCamera(new T.Vector2(
        2 * (event.clientX - rect.left) / rect.width - 1, 1 - 2 * (event.clientY - rect.top) / rect.height
      ), camera)
      if (cabin?.tap(ray)) navigation?.invalidate()
    }, { signal })
    observer = new ResizeObserver(fit)
    observer.observe(canvas)
    fit()
    return {
      dispose,
      toggleSpin: () => navigation?.toggleSpin(),
      // AI modified: changing the lighting must preserve a close inspection view.
      setDark(isDark: boolean) {
        isDarkEnv = isDark
        studio?.setDark(isDark)
        if (lastFinish) {
          apply(lastFinish.colors, lastFinish.lights, lastFinish.shot.mask, lastFinish.spec, !!lastFinish.shot.eye, isDarkEnv)
        }
        cabin?.refresh(isInside, lastFinish?.spec.theme)
        navigation?.invalidate()
      },
      show(shot: View) {
        if (!renderer || !studio) return
        renderer.toneMappingExposure = shot.eye ? 0.92 : 1.03
        studio.ground.visible = shot.mask === 8 || (shot.mask === 1 && !shot.eye)
        navigation?.show(shot)
      },
      setFinish(colors: Selection, lights: boolean, shot: View, spec: FactorySpec) {
        lastFinish = { colors, lights, shot, spec }
        // AI modified: keep wheel contact fixed while the suspension lowers the sprung body.
        welcome.visible = lights && spec.puddle && shot.mask === 1 && !shot.eye
        wheels.group.visible = !!(shot.mask & wheels.group.userData.sceneMask)
        wheels.update({
          trim: spec.trim,
          codes: spec.wheelCodes,
          paint: spec.customPaint ? colors.paint.color : spec.paint,
          alloy: spec.customWheels ? colors.wheels.color : null,
          caliper: spec.caliper
        })
        studio?.updateContacts(wheels.group)
        apply(colors, lights, shot.mask, spec, !!shot.eye, isDarkEnv)
        if (renderer) renderer.shadowMap.needsUpdate = true
        isInside = !!shot.eye && shot.mask !== 4
        studio?.setInterior(isInside, shot.mask === 2 || shot.mask === 4)
        cabin?.refresh(isInside, spec.theme)
        navigation?.invalidate()
      },
      save(filename: string) {
        draw()
        const link = document.createElement('a')
        link.download = filename
        link.href = canvas.toDataURL('image/png')
        link.click()
      }
    }
  } catch (error) {
    dispose()
    throw error
  }
}
