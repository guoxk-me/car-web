import { onBeforeUnmount, onMounted, shallowRef, watch, type Ref } from 'vue'
import carUrl from '../model/assets/yu7.glb?url'
import type { Selection, View } from './configurator'
import type { createViewer } from './viewer'

import type { FactorySpec } from './options'

type ViewerOptions = {
  canvas: Readonly<Ref<HTMLCanvasElement | null>>
  view: Readonly<Ref<View>>
  choices: Readonly<Ref<Selection>>
  spec: Readonly<Ref<FactorySpec>>
  isDark: Readonly<Ref<boolean>>
  lights: Readonly<Ref<boolean>>
}

async function downloadCar(signal: AbortSignal) {
  const response = await fetch(carUrl, { signal })
  if (!response.ok) throw new Error('Model HTTP ' + response.status)
  return response.arrayBuffer()
}

export function useViewer({ canvas, view, choices, lights, isDark, spec }: ViewerOptions) {
  const spinning = shallowRef(false)
  const isReady = shallowRef(false)
  const loadError = shallowRef('')
  const controller = new AbortController()
  const { signal } = controller
  let viewer: Awaited<ReturnType<typeof createViewer>>

  function refreshFinish() {
    viewer?.setFinish(choices.value, lights.value, view.value, spec.value)
  }
  function reset() {
    viewer?.show(view.value)
    refreshFinish()
  }
  watch(view, reset, { flush: 'post' })
  // AI modified: equipment changes update the parked car without resetting the orbit or zoom.
  watch([choices, lights, spec], refreshFinish)
  // AI modified: avoid a material rebuild and orbit reset when toggling the environment.
  watch(isDark, dark => viewer?.setDark(dark))

  // AI modified: fetch the pinned GLB alongside Three.js after Vue has mounted the controls.
  async function load() {
    const surface = canvas.value
    if (!surface || signal.aborted) return
    loadError.value = ''
    try {
      const [engine, bytes] = await Promise.all([import('./viewer'), downloadCar(signal)])
      if (signal.aborted) return
      viewer = await engine.createViewer(surface, bytes, signal, (playing) => {
        spinning.value = playing
      })
      if (!viewer || signal.aborted) return
      if (isDark.value) viewer.setDark(true)
      reset()
      requestAnimationFrame(() => {
        if (!signal.aborted && !loadError.value) isReady.value = true
      })
    } catch (error) {
      if (signal.aborted) return
      viewer?.dispose()
      viewer = undefined
      console.error(error)
      loadError.value = '车型加载失败，请检查网络和浏览器的 WebGL 2 支持。'
    }
  }
  function retry() {
    if (!loadError.value) return
    if (viewer) location.reload()
    else void load()
  }
  function save(color: string) {
    if (isReady.value) viewer?.save('YU7-' + view.value.title + '-' + color.slice(1) + '.png')
  }
  onMounted(() => {
    const surface = canvas.value
    if (!surface) return
    surface.addEventListener(
      'webglcontextlost',
      (event) => {
        event.preventDefault()
        isReady.value = false
        loadError.value = '3D 画面已中断，正在尝试恢复。'
      },
      { signal }
    )
    surface.addEventListener('webglcontextrestored', () => location.reload(), { signal })
    void load()
  })
  onBeforeUnmount(() => {
    controller.abort()
    viewer?.dispose()
  })
  return { isReady, loadError, spinning, reset, retry, save, toggleSpin: () => viewer?.toggleSpin() }
}
