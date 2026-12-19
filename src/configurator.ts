// AI modified: the Vue controls can read poses and colours before the 3D renderer loads.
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
    { title: '前侧', mask: 1, yaw: -0.795, pitch: 0.103, span: 6.27, height: 2.42, center: [-0.31, 0.784, 0] },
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
    // AI modified: a lower, more level eye line keeps the visors and mirror above the instrument strip.
    {
      title: '驾驶台', mask: 1, yaw: Math.PI / 2, pitch: .065, span: 2.48, height: 1.54,
      center: [0, 0, 0], eye: [.425, 1.155, 0]
    },
    {
      title: '后排', mask: 16, yaw: -Math.PI / 2, pitch: .241, span: 1.87, height: 1.21,
      center: [0, 0, 0], eye: [.084, 1.138, 0]
    },
    {
      title: '座椅侧视', mask: 2, yaw: -.35, pitch: .21, span: 2.88, height: 1.55,
      center: [.419, .816, 0]
    },
    // AI modified: include the opposite door and seat backs from inside the closed body.
    {
      title: '副驾', mask: 1, yaw: -2.062, pitch: .147, span: 2.24, height: 1.26,
      center: [0, 0, 0], eye: [-.427, 1.172, -.501]
    },
    {
      title: '后排向前', mask: 1, yaw: Math.PI / 2, pitch: .277, span: 2.83, height: 1.65,
      center: [0, 0, 0], eye: [1.075, 1.136, 0]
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

export const palettes = {
  paint: {
    title: '车漆',
    colors: {
      宝石绿: '#078f67',
      海湾蓝: '#43b0df',
      熔岩红: '#bb192b',
      霞光紫: '#b6a5c8',
      珍珠白: '#f6f5f1',
      钛金灰: '#8d8984',
      深海蓝: '#223e65',
      曜石黑: '#171b22'
    }
  },
  wheels: {
    title: '轮毂',
    colors: { 切削银: '#e1e5e9', 钨钢灰: '#656a71', 香槟金: '#c5a477', 黑铬: '#292b30' }
  },
  leather: {
    title: '内饰',
    colors: { 象牙白: '#ddceb8', 马鞍棕: '#aa6441', 酒红: '#802e36', 雾蓝: '#879cb1', 炭黑: '#34383b' }
  }
}
export type Part = keyof typeof palettes
export type Selection = Record<Part, { name: string; color: string }>

// AI modified: each mounted viewer gets its own colour state.
export function initialColors(initial: URLSearchParams) {
  const choices: Selection = {
    paint: { name: '宝石绿', color: palettes.paint.colors.宝石绿 },
    wheels: { name: '切削银', color: palettes.wheels.colors.切削银 },
    leather: { name: '象牙白', color: palettes.leather.colors.象牙白 }
  }
  for (const key of Object.keys(choices) as Part[]) {
    const hex = initial.get(key)
    if (!hex || !/^[0-9a-f]{6}$/i.test(hex)) continue
    const color = '#' + hex.toLowerCase()
    const name = Object.entries(palettes[key].colors).find(([, code]) => code === color)?.[0] ?? '自定义'
    choices[key] = { name, color }
  }
  return choices
}
