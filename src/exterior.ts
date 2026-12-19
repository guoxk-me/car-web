import * as T from 'three'
import type { FactorySpec } from './options'

// AI modified: project the radial welcome pattern onto the floor, independent of ride height.
export function welcomeLights() {
  const sheet = document.createElement('canvas')
  sheet.width = sheet.height = 512
  const ctx = sheet.getContext('2d')!
  ctx.translate(256, 256)
  ctx.fillStyle = '#ffffff'
  ctx.shadowColor = '#d7e5ff'
  ctx.shadowBlur = 12
  for (let ring = 0; ring < 8; ring++) {
    const count = 16 + 2 * ring
    for (let j = 0; j < count; j++) {
      ctx.save()
      ctx.rotate((j / count) * Math.PI * 2 + ring * .096)
      ctx.translate(78 + ring * 22, 0)
      ctx.rotate(Math.PI / 4)
      const radius = 3 + ring * .72
      ctx.fillRect(-radius, -radius, 2 * radius, 2 * radius)
      ctx.restore()
    }
  }
  ctx.beginPath()
  ctx.roundRect(-38, -38, 76, 76, 20)
  ctx.fill()
  ctx.globalCompositeOperation = 'destination-out'
  ctx.font = 'bold 42px sans-serif'
  ctx.fillText('mi', -27, 14)
  const texture = new T.CanvasTexture(sheet)
  const material = new T.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, toneMapped: false })
  material.addEventListener('dispose', () => texture.dispose())
  const disc = new T.PlaneGeometry(.6, .6)
  const lamps = new T.Group()
  lamps.name = 'YU7/Welcome'
  for (const side of [-1, 1]) {
    const lamp = new T.Mesh(disc, material)
    lamp.rotation.set(-Math.PI / 2, 0, side * Math.PI / 2)
    lamp.position.set(-.22, .001, side * 1.398)
    lamps.add(lamp)
  }
  return lamps
}

type Panel = T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>

// AI modified: each switchable batch owns its material. Reusing a global black finish would also recolour the grille.
export function prepareExterior(meshes: Panel[], bodyDrop = { value: 0 }) {
  for (const mesh of meshes) {
    if (mesh.userData.part === 'gt-mark') {
      const enamel = mesh.material = mesh.material.clone()
      enamel.color.set('#ff3e18')
      enamel.roughness = .24
      enamel.metalness = .42
    }
    // Keep Arch | acoustic liner dead-matte felt; only style exterior piano-black arches/skirts & GT splitters.
    if (mesh.userData.part === 'lower-trim' && mesh.material.name.startsWith('03 ')) {
      const coat = mesh.material = mesh.material.clone()
      coat.roughness = .092
      coat.color.set('#0e1116')
      coat.metalness = .24
    } else if (mesh.userData.part === 'gt' && mesh.material.name.startsWith('04 ')) {
      const coat = mesh.material = mesh.material.clone()
      coat.roughness = .28
      coat.color.set('#16191e')
      coat.metalness = .26
    }
  }
  const badges = new Set(['badge', 'inlay', 'lettering', 'pro-mark', 'max-mark'])
  const carbon = new Set(['sport', 'carbon-kit', 'mirror-cap'])
  const panels = meshes.filter(mesh => badges.has(mesh.userData.part) || carbon.has(mesh.userData.part))
  const weave = { value: 0 }
  const mirror = { value: 0 }
  const emblem = { value: 0 }
  for (const panel of panels) {
    const part = panel.userData.part
    const finish = panel.material = panel.material.clone()
    if (!carbon.has(part) && part !== 'badge') continue
    const coat = part === 'mirror-cap' ? mirror : part === 'badge' ? emblem : weave
    finish.onBeforeCompile = shader => {
      shader.uniforms.weave = coat
      shader.uniforms.bodyDrop = bodyDrop
      shader.vertexShader = 'uniform float bodyDrop; varying vec3 surface;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nsurface = (modelMatrix * vec4(position, 1.)).xyz + vec3(0., bodyDrop, 0.);'
      )
      shader.fragmentShader = 'uniform float weave; varying vec3 surface;\n' + shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         vec2 fiber = vec2(surface.x + surface.z + surface.y, surface.z - surface.x + .42 * surface.y) / .0037;
         float visibility = weave * (1. - smoothstep(.2, .91, max(fwidth(fiber.x), fwidth(fiber.y))));
         float strand = mod(floor(fiber.x) + floor(fiber.y * .5), 2.);
         float shine = sin(6.283185 * mix(fiber.x, fiber.y, strand));
         diffuseColor.rgb *= 1. + visibility * (strand * .83 - .32 + .22 * shine);`
      )
    }
    finish.customProgramCacheKey = () => 'twill-' + part
  }
  return (spec: FactorySpec) => {
    weave.value = +spec.sport
    mirror.value = +spec.carbonMirror
    emblem.value = Number(spec.badge === 'gold')
    for (const mesh of panels) {
      const part = mesh.userData.part
      const m = mesh.material
      if (carbon.has(part)) {
        const on = part === 'mirror-cap' ? spec.carbonMirror : spec.sport
        m.color.set(on ? '#303338' : part === 'carbon-kit' ? '#15181b' : '#131619')
        m.metalness = on ? .41 : .24
        m.roughness = on ? .24 : .16
      } else {
        const dark = spec.badge !== 'silver' || spec.sport
        const ceramic = spec.badge.endsWith('Ceramic')
        const bright = ceramic || spec.badge === 'gold'
        if (part === 'badge')
          m.color.set(spec.badge === 'whiteCeramic' ? '#eeeae4' : dark ? '#14151a' : '#c9ccd0')
        else if (part === 'inlay') m.color.set(bright ? '#eab966' : '#1d2025')
        else m.color.set(dark ? '#1b1c1f' : '#d5d7da')
        m.metalness = ceramic && part === 'badge' ? .08 : .77
        m.roughness = .225
      }
    }
  }
}

export function hasEquipment(part: string, spec: FactorySpec, gt: boolean) {
  switch (part) {
    case 'base-wheel': return false
    case 'gt':
    case 'gt-mark': return gt
    case 'pro-mark': return spec.trim === 'pro'
    case 'max-mark': return spec.trim === 'max'
    case 'road': return !gt
    case 'sport': return spec.sport
    case 'standard-wing': return !spec.sport
    case 'halo': return gt || spec.comfort
    default: return true
  }
}

// AI modified: scatter a little light along the actual decoded LED guides, respecting the
// lens depth, equipment visibility and ride height without brightening unrelated white panels.
export function lampBloom(guide: Panel, isHeadlight: boolean) {
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', guide.geometry.getAttribute('position'))
  geometry.setAttribute('normal', guide.geometry.getAttribute('normal'))
  const material = new T.ShaderMaterial({
    uniforms: {
      tint: { value: isHeadlight ? new T.Vector3(.84, .95, 1) : new T.Vector3(.44, .009, .003) },
      lensHeight: { value: 0 }
    },
    vertexShader: `
      uniform float lensHeight;
      varying float brightness;
      void main() {
        vec4 eye = modelViewMatrix * vec4(position, 1.);
        // End-on views pack many samples into the same pixel. Attenuate at glancing angles.
        float cosine = abs(dot(normalize(normalMatrix * normal), normalize(eye.xyz)));
        brightness = mix(.055, 1., smoothstep(.1, .73, cosine));
        eye.z += .009;
        gl_Position = projectionMatrix * eye;
        gl_PointSize = clamp(.049 * lensHeight * projectionMatrix[1][1] / -eye.z, 1., 192.);
      }`,
    fragmentShader: `
      uniform vec3 tint;
      varying float brightness;
      void main() {
        vec2 p = gl_PointCoord - .5;
        float r2 = dot(p,p);
        gl_FragColor = vec4(tint, .015 * brightness * exp(-24. * r2));
      }`,
    transparent: true, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false
  })
  const light = new T.Points(geometry, material)
  light.renderOrder = 2
  light.raycast = () => {}
  const viewport = new T.Vector2()
  light.onBeforeRender = renderer => {
    material.uniforms.lensHeight.value = renderer.getDrawingBufferSize(viewport).y
  }
  guide.add(light)
  return light
}
