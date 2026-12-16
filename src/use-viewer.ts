import { onBeforeUnmount, onMounted, shallowRef, watch, type Ref } from 'vue'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'meshoptimizer/decoder'
import carUrl from '../model/assets/yu7.glb?url'
import { prepareStudio } from './studio'
import { prepareCar, type Selection } from './finishes'
import { createNavigation, type View } from './camera'

type ViewerOptions = {
  canvas: Readonly<Ref<HTMLCanvasElement | null>>
  view: Readonly<Ref<View>>
  choices: Readonly<Ref<Selection>>
  lights: Readonly<Ref<boolean>>
}

// AI modified: use the pinned model in development and production, with the same bytes in the offline build.
async function loadCar(signal: AbortSignal) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const embedded = document.getElementById('model')
  if (embedded) {
    const binary = atob(embedded.textContent ?? '')
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < bytes.length; i++) bytes[i] = binary.charCodeAt(i)
    return (await loader.parseAsync(bytes.buffer, '')).scene
  }
  const response = await fetch(carUrl, { signal })
  if (!response.ok) throw new Error('Model HTTP ' + response.status)
  return (await loader.parseAsync(await response.arrayBuffer(), '')).scene
}

function releaseCar(car: T.Group) {
  const materials = new Set<T.Material>()
  car.traverse((node) => {
    if (!(node instanceof T.Mesh)) return
    node.geometry.dispose()
    for (const material of Array.isArray(node.material) ? node.material : [node.material])
      materials.add(material)
  })
  for (const material of materials) material.dispose()
}

// Keep WebGL objects outside Vue proxies. Only the small configuration and status are reactive.
export function useViewer({ canvas, view, choices, lights }: ViewerOptions) {
  const spinning = shallowRef(false)
  const isReady = shallowRef(false)
  const status = shallowRef('')
  const controller = new AbortController()
  const { signal } = controller
  let navigation: ReturnType<typeof createNavigation> | undefined
  let apply: ReturnType<typeof prepareCar> | undefined
  let car: T.Group | undefined
  let renderer: T.WebGLRenderer | undefined
  let studio: ReturnType<typeof prepareStudio> | undefined
  let observer: ResizeObserver | undefined
  let shadowMask = 0
  const camera = new T.PerspectiveCamera(26, 1, 0.05, 60)
  function draw() {
    if (studio && renderer) renderer.render(studio.scene, camera)
  }
  function fit() {
    if (!canvas.value || !renderer) return
    const { clientWidth: w, clientHeight: h } = canvas.value
    if (!w || !h) return
    // AI modified: keep the same integer viewport when switching back from the shadow map.
    const scale = Math.min(Math.max(1.45, devicePixelRatio), 2, Math.sqrt(3200000 / (w * h)))
    renderer.setSize(Math.floor(w * scale), Math.floor(h * scale), false)
    navigation?.resize()
  }
  function refreshFinish() {
    apply?.(choices.value, lights.value, view.value.mask)
    navigation?.invalidate()
  }
  function reset() {
    if (!renderer || !studio) return
    const shot = view.value
    if (shadowMask !== shot.mask) {
      renderer.shadowMap.needsUpdate = true
      shadowMask = shot.mask
    }
    renderer.toneMappingExposure = shot.eye ? 0.92 : 1.03
    studio.ground.visible = shot.mask === 8 || (shot.mask === 1 && !shot.eye)
    refreshFinish()
    navigation?.show(shot)
  }
  watch(view, reset, { flush: 'post' })
  watch([choices, lights], refreshFinish)
  function save(color: string) {
    if (!canvas.value || !isReady.value) return
    draw()
    const link = document.createElement('a')
    link.download = 'YU7-' + view.value.title + '-' + color.slice(1) + '.png'
    link.href = canvas.value.toDataURL('image/png')
    link.click()
  }
  function dispose() {
    observer?.disconnect()
    navigation?.dispose()
    if (car) releaseCar(car)
    studio?.dispose()
    renderer?.dispose()
    navigation = undefined
    car = undefined
    studio = undefined
    renderer = undefined
    apply = undefined
  }
  onBeforeUnmount(() => {
    controller.abort()
    dispose()
  })
  onMounted(async () => {
    const surface = canvas.value!
    try {
      renderer = new T.WebGLRenderer({
        canvas: surface,
        antialias: true,
        powerPreference: 'high-performance'
      })
      renderer.toneMapping = T.NeutralToneMapping
      studio = prepareStudio(renderer)
      const vehicle = await loadCar(signal)
      if (signal.aborted) return releaseCar(vehicle)
      car = vehicle
      apply = prepareCar(car)
      studio.scene.add(car)
      navigation = createNavigation(surface, camera, vehicle, draw, (playing) => {
        spinning.value = playing
      })
      surface.addEventListener(
        'webglcontextlost',
        (event) => {
          event.preventDefault()
          isReady.value = false
          status.value = '正在恢复 3D 画面…'
        },
        { signal }
      )
      surface.addEventListener('webglcontextrestored', () => location.reload(), { signal })
      observer = new ResizeObserver(fit)
      observer.observe(surface)
      fit()
      reset()
      requestAnimationFrame(() => {
        if (!signal.aborted && !status.value) isReady.value = true
      })
    } catch (error) {
      if (signal.aborted) return
      dispose()
      console.error(error)
      status.value =
        location.protocol === 'file:' && !document.getElementById('model')
          ? '请打开项目中的 car.html 离线版，或在网站中部署 dist 文件夹。'
          : '无法显示 3D 模型。请检查模型文件及浏览器 WebGL 2 支持。'
    }
  })
  return { isReady, status, spinning, reset, save, toggleSpin: () => navigation?.toggleSpin() }
}
