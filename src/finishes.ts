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
    node.castShadow = node.receiveShadow = !node.material.transparent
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
          metalness: 0.71,
          roughness: 0.255,
          clearcoat: 0.61,
          clearcoatRoughness: 0.075,
          specularIntensity: 0.75
        })
        // AI modified: the metallic base darkens toward a grazing angle, underneath the uncoloured clearcoat.
        finish.onBeforeCompile = (shader) => {
          // Attach the fine metallic grain to the car. Suppress it once a pixel covers more than a flake.
          const varying = 'varying vec3 panelPosition;\n'
          shader.vertexShader = varying + shader.vertexShader.replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
             panelPosition = (modelMatrix * vec4(position, 1.0)).xyz;`
          )
          shader.fragmentShader = varying + shader.fragmentShader.replace(
            '#include <lights_physical_fragment>',
            `float facing = abs(dot(normal, normalize(vViewPosition)));
             diffuseColor.rgb *= mix(0.51, 1.19, smoothstep(0.10, 0.94, facing));
             float grain = 1.0 - smoothstep(0.00055, 0.00155, max3(fwidth(panelPosition)));
             if (grain > 0.0) {
               vec3 seed = fract(floor(panelPosition / 0.0011) * vec3(0.1031, 0.1030, 0.0973));
               seed += dot(seed, seed.yzx + 33.33);
               float flake = fract((seed.x + seed.y) * seed.z);
               diffuseColor.rgb *= 1.0 + (flake - 0.5) * grain * 0.17;
               roughnessFactor += (flake - 0.5) * grain * 0.055;
             }
             #include <lights_physical_fragment>
             // The base layer sits under a separate clearcoat. Avoid duplicating its white grazing reflection.
             material.specularF90 = 0.27;
             material.specularColorBlended *= 1.10;`
          ).replace(
            '#include <aomap_fragment>',
            `#include <aomap_fragment>
             vec3 pigment = diffuseColor.rgb / max(0.09, max3(diffuseColor.rgb));
             reflectedLight.indirectSpecular *= mix(vec3(1.0), pigment, 0.58 * (1.0 - facing));`
          )
        }
        paints.set(material, finish)
        material.dispose()
      }
      node.material = material = finish
    } else if (material.name.startsWith('Seats | Perforated')) {
      // AI modified: recover the Blender leather pattern in metres, fading it before the holes alias.
      const axes = material.name.endsWith('X') ? 'xz' : 'yz'
      material.customProgramCacheKey = () => 'seat-' + axes
      material.onBeforeCompile = (shader) => {
        const varying = 'varying vec2 seatGrid;\n'
        shader.vertexShader = varying + shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           seatGrid = (modelMatrix * vec4(position, 1.0)).${axes} / 0.0046;`
        )
        shader.fragmentShader = varying + shader.fragmentShader.replace(
          '#include <color_fragment>',
          `#include <color_fragment>
           vec2 texel = fwidth(seatGrid);
           float coverage = 1.0 - smoothstep(0.11, 0.41, max(texel.x, texel.y));
           vec2 punch = sin(6.2831853 * seatGrid);
           diffuseColor.rgb *= 1.0 - 0.68 * coverage * smoothstep(0.65, 0.96, punch.x * punch.y);`
        )
      }
    } else if (material.transparent) {
      material.depthWrite = false
      material.forceSinglePass = true
      const isWindow = ['05a', '05b', '05c'].includes(code)
      material.metalness = isWindow ? 0.26 : 0.08
      material.roughness = isWindow ? 0.092 : 0.14
      if (isWindow) {
        material.color.set(code === '05a' ? '#213339' : '#162329')
        // AI modified: near grazing angles the glazing reflects the studio and hides the far-side upholstery.
        material.onBeforeCompile = (shader) => {
          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <opaque_fragment>',
            `outgoingLight -= reflectedLight.directSpecular;
             float grazing = 1.0 - abs(dot(normal, normalize(vViewPosition)));
             diffuseColor.a = mix(opacity, 1.0, grazing * grazing);
             #include <opaque_fragment>`
          )
        }
      } else {
        material.opacity = code === '05e' ? 0.16 : 0.12
      }
    }
    finishes.add(material)
  })
  if (!paints.size) throw new Error('Missing exterior paint')
  function update(colors: Selection, lightsOn: boolean, mask: number) {
    for (const mesh of meshes) mesh.visible = Boolean(mesh.userData.sceneMask & mask)
    for (const m of finishes) {
      const key = m.name.split(' ')[0]
      if (key === '05a') m.opacity = mask === 16 ? 0.16 : 0.79
      if (key === '05b') m.opacity = mask === 16 ? 0.33 : 0.86
      if (key === '05c') m.opacity = mask === 16 ? 0.52 : 0.93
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
        const intensity = key === '11b' ? 1.3 : key === '12' ? 1.2 : 3.8
        m.emissiveIntensity = lightsOn ? intensity : 0
        if (key === '12') m.color.set(lightsOn ? '#e70a12' : '#80878b')
        else m.color.set(lightsOn ? '#d4eaff' : '#4d5359')
      }
    }
  }
  return update
}
