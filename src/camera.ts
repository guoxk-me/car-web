import * as T from 'three'

export type Mode = 'exterior' | 'cabin' | 'space'
type Point = [number, number, number]
export type View = {
  title: string
  mask: number
  yaw: number
  pitch: number
  span: number
  height: number
  center: Point
  eye?: Point
}

// AI modified: masks reuse the five Blender scenes. The inside views rotate about the viewer's eye.
export const views: Record<Mode, View[]> = {
  exterior: [
    { title: '前侧', mask: 1, yaw: -0.88, pitch: 0.109, span: 6.27, height: 2.42, center: [-0.31, 0.784, 0] },
    {
      title: '正前',
      mask: 1,
      yaw: -Math.PI / 2,
      pitch: 0.055,
      span: 4.4,
      height: 2.25,
      center: [-0.8, 0.8, 0]
    },
    { title: '正侧', mask: 1, yaw: 0, pitch: 0.046, span: 6.64, height: 2.36, center: [0, 0.76, 0] },
    { title: '后侧', mask: 1, yaw: 0.88, pitch: 0.15, span: 6.42, height: 2.55, center: [0.29, 0.79, 0] },
    { title: '正后', mask: 1, yaw: Math.PI / 2, pitch: 0.066, span: 4.4, height: 2.25, center: [0.8, 0.8, 0] }
  ],
  cabin: [
    {
      title: '驾驶台',
      mask: 16,
      yaw: Math.PI / 2,
      pitch: 0.31,
      span: 1.82,
      height: 1.0,
      center: [0, 0, 0],
      eye: [0.666, 1.34, 0]
    },
    {
      title: '后排',
      mask: 16,
      yaw: -Math.PI / 2,
      pitch: 0.31,
      span: 1.89,
      height: 1.0,
      center: [0, 0, 0],
      eye: [0.112, 1.215, 0]
    },
    {
      title: '座椅侧视',
      mask: 2,
      yaw: -0.19,
      pitch: 0.23,
      span: 3.15,
      height: 1.84,
      center: [0.22, 0.821, 0]
    }
  ],
  space: [
    { title: '去顶整车', mask: 8, yaw: 0.31, pitch: 1.19, span: 6.35, height: 4.1, center: [0, 0.72, 0] },
    { title: '内部布局', mask: 2, yaw: 0.36, pitch: 0.56, span: 6.3, height: 3.22, center: [0, 0.7, 0] },
    {
      title: '前后备厢',
      mask: 4,
      yaw: 0,
      pitch: Math.PI / 2 - 0.001,
      span: 5.64,
      height: 2.25,
      center: [0, 0.69, 0]
    },
    {
      title: '后备厢',
      mask: 4,
      yaw: 1.48,
      pitch: 0.491,
      span: 1.29,
      height: 0.88,
      center: [0, 0, 0],
      eye: [3.72, 1.952, 0.19]
    }
  ]
}

const clamp = T.MathUtils.clamp

export function createNavigation(
  canvas: HTMLCanvasElement,
  camera: T.PerspectiveCamera,
  vehicle: T.Group,
  draw: () => void,
  onSpin: (playing: boolean) => void
) {
  let shot = views.exterior[0]
  let yaw = shot.yaw,
    pitch = shot.pitch,
    zoom = 1
  // AI modified: stop rendering and remove all listeners when Vue replaces the canvas.
  const events = new AbortController()
  let pendingFrame: number | undefined
  let spinning = false,
    previousTime = 0,
    lastTouch = 0
  let width = 1,
    height = 1,
    clearHeight = 1,
    centerY = 0
  let transition: { time: number; yaw: number; pitch: number; span: number; center: T.Vector3 } | undefined
  const center = new T.Vector3(...shot.center)
  const direction = new T.Vector3()
  const picker = new T.Raycaster()
  let detail: T.Vector3 | undefined
  const pointers = new Map<number, T.Vector2>()
  const reduceMotion = matchMedia('(prefers-reduced-motion:reduce)')

  function size() {
    const aspect = width / clearHeight
    if (shot.eye) return Math.max(shot.span, (shot.height * width) / height)
    const widthFit = shot.span * (width < 620 ? 0.82 : width < 920 ? 0.9 : 1)
    return Math.max(widthFit, shot.height * aspect)
  }
  function invalidate() {
    pendingFrame ??= requestAnimationFrame(frame)
  }
  function frame(now: number) {
    pendingFrame = undefined
    const dt = Math.min(0.06, (now - previousTime) * 0.001)
    previousTime = now
    if (spinning && !transition) yaw += dt * 0.34
    let span = size() / zoom
    center.set(...shot.center)
    // Keep the nose and tail in frame when a narrow front view turns side-on.
    if (shot.mask === 1 && !transition) {
      const across = Math.abs(Math.cos(yaw))
      span = Math.max(span, (4.32 + 1.38 * across) / zoom)
      center.x *= Math.max(0, Math.cos(yaw - shot.yaw)) ** 3
      if (detail && zoom > 1) center.lerp(detail, 1 - zoom ** -1.6)
    }
    if (transition) {
      const progress = clamp((now - transition.time) / 580, 0, 1)
      const t = 1 - progress * progress * (3 - 2 * progress)
      yaw = shot.yaw + transition.yaw * t
      pitch = shot.pitch + (transition.pitch - shot.pitch) * t
      center.lerp(transition.center, t)
      span = T.MathUtils.lerp(size(), transition.span, t)
      if (progress === 1) transition = undefined
    }
    if (spinning || transition) invalidate()
    const horizontal = Math.cos(pitch)
    direction.set(Math.sin(yaw) * horizontal, Math.sin(pitch), Math.cos(yaw) * horizontal)
    camera.near = shot.eye ? 0.022 : 0.075
    if (shot.eye) {
      camera.position.set(...shot.eye)
      camera.lookAt(center.copy(camera.position).sub(direction))
      camera.fov = T.MathUtils.radToDeg(2 * Math.atan(Math.min(1.39, (span * height) / width / 2)))
      camera.clearViewOffset()
    } else {
      camera.position.copy(center).addScaledVector(direction, 10.5)
      camera.lookAt(center)
      camera.fov = T.MathUtils.radToDeg(2 * Math.atan((span * height) / width / 21))
      camera.setViewOffset(width, height, 0, height / 2 - centerY, width, height)
    }
    camera.updateProjectionMatrix()
    draw()
  }
  function resize() {
    width = canvas.clientWidth
    height = canvas.clientHeight
    if (width < 1 || height < 1) return
    const showroom = canvas.closest('main')!
    const top = showroom.querySelector('header')!.getBoundingClientRect().bottom
    const bottom = showroom.querySelector('footer')!.getBoundingClientRect().top
    centerY = (top + bottom) * 0.5 - canvas.getBoundingClientRect().top
    clearHeight = Math.max(height * 0.4, bottom - top)
    camera.aspect = width / height
    invalidate()
  }
  function spin(play: boolean) {
    spinning = play && !shot.eye
    onSpin(spinning)
    invalidate()
  }
  function show(next: View) {
    spin(false)
    const animate = !reduceMotion.matches && !next.eye && !shot.eye && next.mask === shot.mask
    transition = animate
      ? {
          time: performance.now(),
          center: center.clone(),
          yaw: Math.atan2(Math.sin(yaw - next.yaw), Math.cos(yaw - next.yaw)),
          pitch,
          span: size() / zoom
        }
      : undefined
    shot = next
    detail = undefined
    zoom = 1
    if (!animate) {
      yaw = shot.yaw
      pitch = shot.pitch
    }
    resize()
  }
  // AI modified: pick the actual surface once per close-up so orbiting keeps that part in view.
  function zoomAt(x: number, y: number, factor: number) {
    if (shot.mask === 1 && zoom <= 1 && zoom * factor > 1) {
      const bounds = canvas.getBoundingClientRect()
      picker.setFromCamera(
        new T.Vector2((2 * (x - bounds.left)) / width - 1, 1 - (2 * (y - bounds.top)) / height),
        camera
      )
      detail = picker.intersectObject(vehicle).find((hit) => hit.object.visible)?.point
    }
    change(0, 0, factor)
  }
  function change(dx: number, dy: number, factor = 1) {
    transition = undefined
    spin(false)
    zoom = clamp(zoom * factor, shot.eye ? 0.83 : 0.56, shot.eye ? 1.92 : detail ? 5.2 : 2.65)
    if (zoom <= 1) detail = undefined
    const speed = 4.25 / Math.max(width, 520) / zoom
    if (shot.eye) {
      yaw = clamp(yaw + dx * speed * 0.64, shot.yaw - 0.64, shot.yaw + 0.64)
      pitch = clamp(pitch - dy * speed * 0.56, -0.16, 0.83)
    } else {
      yaw -= dx * speed
      pitch = clamp(pitch + dy * speed, 0.01, Math.PI / 2 - 0.001)
    }
    invalidate()
  }
  function listen<K extends keyof HTMLElementEventMap>(
    type: K,
    listener: (event: HTMLElementEventMap[K]) => void
  ) {
    canvas.addEventListener(type, listener, { signal: events.signal })
  }
  listen('wheel', (e) => {
    e.preventDefault()
    zoomAt(e.clientX, e.clientY, Math.exp(clamp(-e.deltaY * (e.deltaMode ? 0.035 : 0.00155), -0.35, 0.35)))
  })
  listen('pointerdown', (e) => {
    if (e.button !== 0) return
    canvas.setPointerCapture(e.pointerId)
    pointers.set(e.pointerId, new T.Vector2(e.clientX, e.clientY))
    spin(false)
    if (e.pointerType === 'touch') {
      if (performance.now() - lastTouch < 290 && pointers.size === 1) show(shot)
      lastTouch = pointers.size > 1 ? 0 : performance.now()
    }
  })
  listen('pointermove', (e) => {
    const last = pointers.get(e.pointerId)
    if (!last) return
    const point = new T.Vector2(e.clientX, e.clientY)
    if (pointers.size === 1) change(point.x - last.x, point.y - last.y)
    else {
      const other = [...pointers.values()].find((p) => p !== last)!
      const scale = point.distanceTo(other) / Math.max(1, last.distanceTo(other))
      zoomAt((last.x + other.x) / 2, (last.y + other.y) / 2, scale)
    }
    pointers.set(e.pointerId, point)
  })
  listen('lostpointercapture', (e) => pointers.delete(e.pointerId))
  listen('dblclick', () => show(shot))
  listen('keydown', (e) => {
    switch (e.key) {
      case 'ArrowLeft':
        change(-38, 0)
        break
      case 'ArrowRight':
        change(38, 0)
        break
      case 'ArrowDown':
        change(0, -38)
        break
      case 'ArrowUp':
        change(0, 38)
        break
      case '+':
      case '=':
        change(0, 0, 1.12)
        break
      case '-':
        change(0, 0, 1 / 1.12)
        break
      case 'Home':
        show(shot)
        break
      default:
        return
    }
    e.preventDefault()
  })
  function dispose() {
    events.abort()
    if (pendingFrame !== undefined) cancelAnimationFrame(pendingFrame)
  }
  return { resize, show, invalidate, dispose, toggleSpin: () => spin(!spinning) }
}
