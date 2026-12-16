import * as T from 'three'

export const palettes = {
  paint: {
    title: '车漆',
    colors: {
      宝石绿: '#04794c',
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

export function prepareCar(car: T.Group) {
  const meshes: T.Mesh[] = []
  const finishes = new Set<T.MeshStandardMaterial>()
  const paints = new Map<T.Material, T.MeshPhysicalMaterial>()
  // AI modified: preserve glass, screen graphics and trim when replacing the body's clear coat.
  car.traverse((node) => {
    if (!(node instanceof T.Mesh)) return
    if (!(node.material instanceof T.MeshStandardMaterial) || !Number.isInteger(node.userData.sceneMask))
      throw new Error('Unexpected vehicle node ' + node.name)
    meshes.push(node)
    let material: T.MeshStandardMaterial = node.material
    const code = material.name.split(' ')[0]
    if (code === '01') {
      let finish = paints.get(material)
      if (!finish) {
        finish = new T.MeshPhysicalMaterial({
          name: material.name,
          side: T.DoubleSide,
          vertexColors: material.vertexColors,
          metalness: 0.66,
          roughness: 0.245,
          clearcoat: 0.83,
          clearcoatRoughness: 0.117,
          specularIntensity: 0.84
        })
        paints.set(material, finish)
        material.dispose()
      }
      node.material = material = finish
    } else if (material.transparent) {
      material.depthWrite = false
      material.forceSinglePass = true
      material.opacity = code === '05a' ? 0.53 : code === '05b' ? 0.7 : code === '05c' ? 0.86 : 0.19
      material.metalness = 0.38
      material.roughness = 0.115
    }
    finishes.add(material)
  })
  if (!paints.size) throw new Error('Missing exterior paint')
  function update(colors: Selection, lightsOn: boolean, mask: number) {
    for (const mesh of meshes) mesh.visible = Boolean(mesh.userData.sceneMask & mask)
    for (const m of finishes) {
      const key = m.name.split(' ')[0]
      // The visible inner faces of the roof rails are upholstered in the cabin views.
      if (key === '01') m.color.set(mask === 16 ? '#2d3135' : colors.paint.color)
      if (m.name === 'Wheel | Machined alloy') m.color.set(colors.wheels.color)
      if (m.name === 'Wheel | Graphite') m.color.set(colors.wheels.color).multiplyScalar(0.135)
      if (key === '16') m.color.set(colors.leather.color)
      if (m.name.startsWith('Seats | Perforated')) m.color.set(colors.leather.color).multiplyScalar(0.92)
      if (/soft stitching|leather stitch|Leather piping|charging pad/.test(m.name))
        m.color.set(colors.leather.color).multiplyScalar(0.61)
      if (/Seam shadow|shaded piping/.test(m.name)) m.color.set(colors.leather.color).multiplyScalar(0.21)
      if (m.name.includes('Linen thread')) m.color.set(colors.leather.color).lerp(new T.Color(0xffffff), 0.28)
      if (key === '11' || key === '11b' || key === '12') {
        m.emissiveIntensity = lightsOn ? (key === '11b' ? 1.3 : 3.8) : 0
        m.color.set(key === '12' ? (lightsOn ? '#e71d24' : '#570710') : lightsOn ? '#d4eaff' : '#4d5359')
      }
    }
  }
  return update
}
