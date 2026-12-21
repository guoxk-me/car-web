import * as T from 'three'
import type { Selection } from './configurator'

import { hasEquipment, prepareExterior, lampBloom } from './exterior'
import { prepareCabin } from './cabin'
import type { FactorySpec } from './options'

// AI modified: the panoramic roof and privacy glass should obscure the seats more than the windscreen.
// The dashboard's exterior camera uses the same tint and face selection as the full-size car.
export const windowTints = new Map([
  ['05a', { exterior: .813, interior: .075 }],
  ['05b', { exterior: .89, interior: .155 }],
  ['05c', { exterior: .963, interior: .32 }]
])

export function setWindowView(glass: T.MeshStandardMaterial, opacity: number, side: T.Side) {
  glass.opacity = opacity
  if (glass.side !== side) {
    glass.side = side
    glass.needsUpdate = true
  }
}

export function prepareCar(car: T.Group) {
  const meshes: T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>[] = []
  const finishes = new Set<T.MeshStandardMaterial>()
  const decal = { value: new T.Color(0) }
  const decalActive = { value: 0 }
  const matteCoat = { value: 0 }
  const bodyDrop = { value: 0 }
  const halo = new Set<T.MeshStandardMaterial>()
  const sideMirrors = new Set<T.MeshStandardMaterial>()
  const blooms: T.Points[] = []
  const paints = new Map<T.Material, T.MeshPhysicalMaterial>()
  // AI modified: preserve glass, screen graphics and trim when replacing the body's clear coat.
  car.traverse((node) => {
    if (!(node instanceof T.Mesh)) return
    if (!(node.material instanceof T.MeshStandardMaterial) || !Number.isInteger(node.userData.sceneMask))
      throw new Error('Unexpected vehicle node ' + node.name)
    node.castShadow = node.receiveShadow = !node.material.transparent
    meshes.push(node as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>)
    let material: T.MeshStandardMaterial = node.material
    // AI modified: keep the package's auxiliary guide independent of the shared red strip.
    if (node.userData.part === 'halo' && material.name.startsWith('12 ')) {
      material = node.material = material.clone()
      halo.add(material)
    }
    if (node.userData.part === 'intake' && material.name.startsWith('01 ')) {
      material = node.material = material.clone()
    }
    const code = material.name.split(' ')[0]
    if (code === '01') {
      let finish = paints.get(material)
      if (!finish) {
        finish = new T.MeshPhysicalMaterial({
          name: material.name,
          side: T.DoubleSide,
          vertexColors: material.vertexColors,
          metalness: 0.42,
          roughness: 0.22,
          clearcoat: 1.0,
          clearcoatRoughness: 0.038,
          specularIntensity: 0.85
        })
        finish.customProgramCacheKey = () => 'yu7-body-paint'
        // AI modified: the metallic base darkens toward a grazing angle, underneath the uncoloured clearcoat.
        finish.onBeforeCompile = (shader) => {
          shader.uniforms.decal = decal
          shader.uniforms.decalActive = decalActive
          shader.uniforms.matteCoat = matteCoat
          shader.uniforms.bodyDrop = bodyDrop
          // Dequantize meshopt vertices via modelMatrix, then undo suspension drop so grain & livery stay locked to body.
          const varying = 'varying vec3 panelPosition;\n'
          shader.vertexShader = 'uniform float bodyDrop;\n' + varying + shader.vertexShader.replace(
            '#include <morphtarget_vertex>',
            `#include <morphtarget_vertex>
             panelPosition = (modelMatrix * vec4(transformed, 1.0)).xyz + vec3(0.0, bodyDrop, 0.0);`
          )
          shader.fragmentShader = 'uniform vec3 decal; uniform float decalActive; uniform float matteCoat;\n' + varying + shader.fragmentShader.replace(
            '#include <lights_physical_fragment>',
            `float facing = abs(dot(normal, normalize(vViewPosition)));
             // Bolt coordinates use metres on the bonnet and doors, locked to vehicle space across trims.
             vec3 p = panelPosition;
             bool nose = p.x < -.87 && p.y > .78 && abs(p.z) < .38;
             bool flank = abs(p.z) > .842 && p.x > -.05 && p.x < 1.285;
             if (decalActive > .5 && (nose || flank)) {
               vec2 uv = nose ? vec2(p.z, (p.x + 2.18) / 1.24) : vec2(p.x - .46, (p.y - .344) / .80);
               float w = nose ? .42 : .54;
               float u = uv.x / w - (nose ? .36 : .46) * uv.y;
               float a = max(max(-uv.y, uv.y - .56), max(-.075 - u, u - .48 * uv.y));
               float b = max(max(.44 - uv.y, uv.y - 1.), max(-.26 - u, u - .075));
               float dist = min(a, b);
               float aa = max(.0002, fwidth(dist));
               float mask = 1. - smoothstep(-aa, aa, dist);
               diffuseColor.rgb = mix(diffuseColor.rgb, decal, mask);
               roughnessFactor = mix(roughnessFactor, .26, mask);
             }
             // Realistic metallic flop: base coat darkens gently toward grazing angles without clipping or chrome look.
             diffuseColor.rgb *= mix(.56, 1.15, smoothstep(.10, .82, facing));
             float grain = (1.0 - matteCoat) * (1.0 - smoothstep(0.0005, 0.0014, max3(fwidth(panelPosition))));
             if (grain > 0.0) {
               vec3 seed = fract(floor(panelPosition / 0.0009) * vec3(0.1031, 0.1030, 0.0973));
               seed += dot(seed, seed.yzx + 33.33);
               float flake = fract((seed.x + seed.y) * seed.z);
               diffuseColor.rgb *= 1.0 + (flake - 0.5) * grain * 0.13;
               roughnessFactor += (flake - 0.5) * grain * 0.04;
             }
             #include <lights_physical_fragment>
             // Keep clearcoat as the single crisp grazing reflection layer.
             material.specularF90 = 0.42;`
          ).replace(
            '#include <aomap_fragment>',
            `#include <aomap_fragment>
             vec3 pigment = diffuseColor.rgb / max(0.09, max3(diffuseColor.rgb));
             reflectedLight.indirectSpecular *= mix(vec3(1.0), pigment, 0.28 * (1.0 - facing));`
          )
        }
        paints.set(material, finish)
        material.dispose()
      }
      node.material = material = finish
    } else if (material.transparent) {
      const isWindow = windowTints.has(code)
      // Disable depthWrite on exterior glazing so overlapping windows never draw-order-cull each other.
      material.depthWrite = !isWindow
      material.forceSinglePass = true
      material.metalness = isWindow ? 0.04 : 0.08
      material.roughness = isWindow ? 0.032 : 0.068
      if (isWindow) {
        material.color.set(code === '05a' ? '#132328' : '#0b151b')
        material.customProgramCacheKey = () => 'yu7-window-glass'
        // Energy-conserving grazing Fresnel reflection outside; clean clear view from inside the cabin.
        material.onBeforeCompile = (shader) => {
          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <opaque_fragment>',
            `float grazing = 1.0 - abs(dot(normal, normalize(vViewPosition)));
             float fresnel = pow(grazing, 2.8);
             float extMask = smoothstep(.2, .65, opacity);
             // AI modified: roll off sky highlights while preserving the grazing reflection.
             outgoingLight *= mix(1., .58 + .42 * fresnel, extMask);
             diffuseColor.a = mix(opacity, .99, fresnel * extMask);
             #include <opaque_fragment>`
          )
        }
      } else {
        material.opacity = code === '05e' ? 0.085 : 0.14
        material.color.set('#17212d')
      }
    }
    if (material.name === 'Mirror | driver' || material.name === 'Mirror | passenger') {
      material.color.set('#7a868f')
      material.metalness = .92
      material.roughness = .045
      material.envMapIntensity = .72
      sideMirrors.add(material)
    }
    // AI modified: the felt return sees the wheel well, away from the exposed glossy arch trim.
    if (material.name === 'Arch | acoustic liner') material.envMapIntensity = .14
    if (code === '11' || (code === '12' && node.userData.sceneMask === 25))
      blooms.push(lampBloom(node, code === '11'))
    finishes.add(material)
  })
  if (!paints.size) throw new Error('Missing exterior paint')
  const exterior = prepareExterior(meshes, bodyDrop)
  const cabin = prepareCabin(meshes, bodyDrop)
  const heights = meshes.map(mesh => mesh.position.y)
  const probeColor = new T.Color()
  function update(colors: Selection, lightsOn: boolean, mask: number, spec: FactorySpec, inside: boolean, isDark = false) {
    for (const bloom of blooms) bloom.visible = lightsOn && !inside
    const paint = spec.customPaint ? colors.paint.color : spec.paint
    const matte = !spec.customPaint && spec.matte
    matteCoat.value = matte ? 1 : 0
    const gt = spec.trim.startsWith('gt')
    const drop = gt ? .011 : ['pro', 'max'].includes(spec.trim) ? .008 : 0
    bodyDrop.value = drop
    exterior(spec)
    decalActive.value = spec.film ? 1 : 0
    if (spec.film) decal.value.set(spec.film)
    cabin({ ...spec, custom: spec.customLeather ? colors.leather.color : null })
    // AI modified: never let a view change reveal the original wheels or an unequipped option.
    for (const [i, mesh] of meshes.entries()) {
      const part = mesh.userData.part
      mesh.position.y = heights[i] - drop
      if (mesh.morphTargetInfluences) mesh.morphTargetInfluences[0] = gt ? 1 : 0
      const mounted = mesh.userData.equipped !== false && hasEquipment(part, spec, gt)
      mesh.userData.mounted = mounted
      mesh.visible = !!(mesh.userData.sceneMask & mask) && mounted
    }
    probeColor.set(paint)
    const luma = 0.2126 * probeColor.r + 0.7152 * probeColor.g + 0.0722 * probeColor.b
    const isSilver = !spec.customPaint && (spec.paintCode === '12' || spec.paintCode === '35')
    const isPearlLight = (!spec.customPaint && ['01', '08', '20', '26'].includes(spec.paintCode)) || (spec.customPaint && luma > 0.42)
    // Realistic basecoat metalness under full clearcoat: prevents Pearl White & Pink from turning into mirror foil.
    const glossMetal = isSilver ? .56 : isPearlLight ? (luma > 0.72 ? .14 : .24) : .44
    const glossRough = isPearlLight ? .25 : .215
    for (const coat of paints.values()) {
      coat.color.set(paint)
      coat.roughness = matte ? .42 : glossRough
      coat.clearcoatRoughness = matte ? .36 : .036
      coat.clearcoat = matte ? .24 : 1.0
      coat.metalness = matte ? .28 : glossMetal
    }
    for (const sm of sideMirrors) {
      sm.envMapIntensity = isDark ? .34 : .72
    }
    if (gt) {
      for (const mesh of meshes) {
        if (mesh.userData.part === 'intake' && mesh.material.name.startsWith('01 ')) {
          mesh.material.color.set('#15171a')
          mesh.material.metalness = .32
          mesh.material.roughness = .17
        }
      }
    }
    for (const m of finishes) {
      const key = m.name.split(' ')[0]
      const tint = windowTints.get(key)
      if (tint) setWindowView(m, inside ? tint.interior : tint.exterior, inside ? T.DoubleSide : T.FrontSide)
      if (key === '13') {
        m.emissiveIntensity = 0
        m.color.set('#711217')
      }
      if (key === 'Reflective') {
        m.emissiveIntensity = 0
        m.color.set('#811820')
      }
      if (key === '11' || key === '11b' || key === '12') {
        const intensity = key === '11b' ? 2.1 : key === '12' ? 1.35 : 4.6
        m.emissiveIntensity = lightsOn ? intensity : 0
        if (key === '12') {
          const amber = halo.has(m)
          m.emissive.set(amber ? '#fe900c' : '#fe1605')
          m.envMapIntensity = lightsOn ? .09 : .68
          m.color.set(lightsOn ? amber ? '#743218' : '#75100c' : spec.comfort || gt ? '#6b2226' : '#7f8286')
        } else {
          m.emissive.set('#dfeeff')
          m.color.set(lightsOn ? '#d4eaff' : '#4d5359')
        }
      }
    }
  }
  return update
}
