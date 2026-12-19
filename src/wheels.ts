import * as T from 'three'

export type WheelSettings = {
  trim: string
  codes: string[]
  paint: string
  alloy: string | null
  caliper: string | null
}

type Point = [number, number]
type Finish = T.MeshStandardMaterial
type RimFinishes = Record<'graphite' | 'cut' | 'metal' | 'tint' | 'enamel' | 'barrel' | 'ink', Finish>
type BrakeFinishes = Record<'metal' | 'rotor' | 'caliper' | 'stamp' | 'graphite', Finish>
const tau = Math.PI * 2
const wheelScenes = 1 | 8 | 16 // Match the GLB's exterior, roof-off and cockpit wheel visibility.
const finish = (name: string, color: string, metalness: number, roughness: number) =>
  new T.MeshStandardMaterial({ name, color, metalness, roughness, side: T.DoubleSide })

// AI modified: project the actual spoke outlines onto the brakes. The same aperture
// serves both axles, with progressively softer penumbrae deeper inside the barrel.
function wheelAperture() {
  if (typeof document === 'undefined') return
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const ctx = canvas.getContext('2d')!
  ctx.setTransform(.25, 0, 0, -.25, 64, 64)
  const texture = new T.CanvasTexture(canvas)
  return { ctx, texture }
}

function shadeCasting(material: Finish, aperture: T.CanvasTexture) {
  material.customProgramCacheKey = () => 'yu7-wheel-aperture'
  material.onBeforeCompile = shader => {
    shader.uniforms.aperture = { value: aperture }
    const varying = 'varying vec3 wheelPoint;\n'
    shader.vertexShader = varying + 'attribute float inset;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       // The right caliper rotates half a turn relative to its rim.
       wheelPoint = vec3(position.xy * sign(modelMatrix[1].y), inset);`
    )
    shader.fragmentShader = varying + 'uniform sampler2D aperture;\n' + shader.fragmentShader.replace(
      '#include <aomap_fragment>',
      `#include <aomap_fragment>
       float depthInRim = max(0., wheelPoint.z);
       float sky = 1. - .56 * smoothstep(.246, .385, wheelPoint.y);
       sky *= 1. - .63 * smoothstep(.315, .38, -wheelPoint.y);
       float recess = smoothstep(.009, .049, depthInRim);
       if (recess > 0.) {
         float shade = textureLod(aperture, .5 + wheelPoint.xy / .512, 1.7 + 14. * depthInRim).a;
         sky *= 1. - recess * (.24 + .69 * shade);
         sky *= 1. - .86 * smoothstep(.076, .192, depthInRim);
       }
       reflectedLight.indirectDiffuse *= sky;
       reflectedLight.indirectSpecular *= sky;
       reflectedLight.directSpecular *= mix(1., sky, .48);
       reflectedLight.directDiffuse *= mix(1., sky, .48);`
    )
  }
}

// AI modified: work in the wheel's axial section (radius, outward offset), in mm.
// Sharing one indexed stream per finish avoids a draw per bolt or tread block.
class WheelCasting {
  private batches = new Map<Finish, { positions: number[]; indices: number[]; uvs: number[]; polished: number[] }>()

  private surface(material: Finish) {
    let batch = this.batches.get(material)
    if (!batch) {
      batch = { positions: [], indices: [], uvs: [], polished: [] }
      this.batches.set(material, batch)
    }
    return batch
  }

  spin(
    material: Finish,
    profile: Point[],
    steps = 112,
    { x = 0, y = 0, start = 0, arc = tau, tire = false, slots = false, brushed = false, treadWidth = 0 } = {}
  ) {
    const { positions, indices, uvs } = this.surface(material)
    const base = positions.length / 3
    const stride = steps + 1
    const bead = profile[0][0]
    const wallHeight = profile[profile.length - 1][0] - bead
    for (let j = 0; j < profile.length; j++) {
      const [radius, depth] = profile[j]
      for (let i = 0; i <= steps; i++) {
        const phase = i / steps
        const notch = slots && (i % 6 === 0 || i % 6 === 1)
        const a = start + arc * phase + (slots ? depth * 0.00074 : 0)
        const r = notch && j > 0 && j < profile.length - 1 ? radius - 3.5 : radius
        const px = x + r * Math.cos(a), py = y + r * Math.sin(a)
        positions.push(px, py, depth)
        if (brushed) uvs.push(.5 + px / 440, .5 + py / 440)
        else uvs.push(1 - phase, tire ? (radius - bead) / wallHeight : treadWidth ? .5 + depth / treadWidth : 0)
        if (!i || !j) continue
        const k = base + j * stride + i
        indices.push(k - stride - 1, k - 1, k, k - stride - 1, k, k - stride)
      }
    }
  }

  // The Max and GT have a perforated braking surface. Cut its holes before triangulation
  // so that the lips and walls remain visible when looking through the spokes from the side.
  drilledFace(rotor: Finish, recess: Finish, disc: number, z: number, stations: number) {
    const ring = (r: number, segments: number, x = 0, y = 0) =>
      Array.from({ length: segments }, (_, i) =>
        new T.Vector2(x + r * Math.cos(tau * i / segments), y + r * Math.sin(tau * i / segments)))
    const outer = ring(disc - 3, 112)
    const openings = [ring(102, 112)]
    for (let j = 0; j < stations; j++) {
      for (let k = 0; k < 4; k++) {
        const r = 118 + k * (disc - 132) / 3
        const a = j * tau / stations + k * .055
        const x = Math.cos(a) * r, y = Math.sin(a) * r
        openings.push(ring(2.85, 12, x, y))
        this.spin(recess, [[2.85,z],[2.3,z-.65],[2.3,z-10]], 12, {x,y})
      }
    }
    const { positions, indices, uvs } = this.surface(rotor)
    const base = positions.length / 3
    const faces = T.ShapeUtils.triangulateShape(outer, openings)
    for (const point of outer.concat(...openings)) {
      positions.push(point.x, point.y, z)
      uvs.push(.5 + point.x / 440, .5 + point.y / 440)
    }
    for (const [a,b,c] of faces) indices.push(base + a, base + b, base + c)
    this.spin(recess, [[102,z-11],[disc-9,z-11]])
  }

  // Extrude the load-bearing web and the turned face independently.
  plate(material: Finish, outline: Point[], angle: number, face: number, depth: number, bevel = 1, dish = 0) {
    const shape = new T.Shape()
    const corners2d = outline.map(([x, y]) => new T.Vector2(x, y))
    const round = depth >= 8 ? 10 : bevel * 3.2
    for (let i = 0; i < corners2d.length; i++) {
      const p = corners2d[i], next = corners2d[(i + 1) % corners2d.length]
      const prev = corners2d[(i + corners2d.length - 1) % corners2d.length]
      const a = p.clone().lerp(prev, Math.min(.3, round / p.distanceTo(prev)))
      const b = p.clone().lerp(next, Math.min(.3, round / p.distanceTo(next)))
      if (i) shape.lineTo(a.x, a.y)
      else shape.moveTo(a.x, a.y)
      shape.quadraticCurveTo(p.x, p.y, b.x, b.y)
    }
    shape.closePath()
    const plate = new T.ExtrudeGeometry(shape, {
      depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: dish ? 2 : 1, curveSegments: 2
    })
    const { positions, indices, uvs, polished } = this.surface(material)
    const vertices = plate.getAttribute('position')
    const c = Math.cos(angle), s = Math.sin(angle)
    const corners = new Map<string, number>()
    for (let i = 0; i < vertices.count; i++) {
      const x = vertices.getX(i), y = vertices.getY(i)
      const z = vertices.getZ(i) + face - depth - bevel - dish * Math.max(0, 1 - Math.hypot(x, y) / 255) ** 2
      const key = x + '/' + y + '/' + z
      let index = corners.get(key)
      if (index === undefined) {
        index = positions.length / 3
        positions.push(c * x - s * y, s * x + c * y, z)
        uvs.push(0, 0)
        // The turned face follows the dish. Long triangles must not average
        // their normals with the narrow bevels or leave diagonal reflections.
        if (dish && vertices.getZ(i) > depth + bevel - .001) polished.push(index)
        corners.set(key, index)
      }
      indices.push(index)
    }
    plate.dispose()
  }

  mount(group: T.Group, face: number, aperture?: T.CanvasTexture) {
    for (const [material, { positions, indices, uvs, polished }] of this.batches) {
      const geometry = new T.BufferGeometry()
      geometry.setIndex(indices)
      geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
      geometry.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2))
      if (aperture) {
        const inset = new Float32Array(positions.length / 3)
        for (let i = 0; i < inset.length; i++) inset[i] = (face - positions[i * 3 + 2]) / 1000
        geometry.setAttribute('inset', new T.BufferAttribute(inset, 1))
        shadeCasting(material, aperture)
      }
      geometry.scale(.001, .001, .001)
      geometry.computeVertexNormals()
      for (const index of polished) {
        const x = positions[3 * index], y = positions[3 * index + 1]
        const radius = Math.max(.001, Math.hypot(x, y))
        const slope = (radius - 180) / 565
        const length = Math.hypot(slope, 1)
        geometry.attributes.normal.setXYZ(index, x * slope / radius / length, y * slope / radius / length, 1 / length)
      }
      const mesh = new T.Mesh(geometry, material)
      mesh.name = material.name
      mesh.userData.sceneMask = wheelScenes
      mesh.castShadow = mesh.receiveShadow = true
      group.add(mesh)
    }
  }
}

function sidewall(size: string, make: string, model: string) {
  const rubber = finish('Tyre | Sidewall ' + size, '#3e403f', 0, .65)
  if (typeof document === 'undefined') return rubber
  // Cylindrical UVs keep each marking on the moulded shoulder, including at grazing angles.
  const canvas = document.createElement('canvas')
  canvas.width = 4096
  canvas.height = 192
  const ctx = canvas.getContext('2d')!
  const shoulder = ctx.createLinearGradient(0, 0, 0, canvas.height)
  for (const [stop, shade] of [[0,85],[.12,131],[.45,97],[.67,83],[.78,122],[.88,80],[1,28]]) {
    shoulder.addColorStop(stop, `rgb(${shade},${shade},${shade})`)
  }
  ctx.fillStyle = shoulder
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  // Fine radial ribs and mould lines break the smooth, uniform shoulder reflection.
  ctx.fillStyle = '#393939'
  ctx.fillRect(0, 21, canvas.width, 57)
  for (let x = 0; x < canvas.width; x += 4) {
    ctx.fillStyle = '#505050'
    ctx.fillRect(x, 22, 1, 55)
    ctx.fillStyle = '#727272'
    ctx.fillRect(x, 80, 1, 37)
  }
  for (const y of [12, 16, 80, 84, 116, 121, 145, 148, 169]) {
    ctx.fillStyle = '#9b9b9b'
    ctx.fillRect(0, y, canvas.width, 1)
    ctx.fillStyle = '#414141'
    ctx.fillRect(0, y + 1, canvas.width, 1)
  }
  for (let j = 0; j < 2; j++) {
    ctx.save()
    ctx.translate(j * 2048, 0)
    if (make === 'HANKOOK') {
      ctx.fillStyle = '#777'
      ctx.fillRect(678, 21, 351, 57)
    }
    ctx.fillStyle = make === 'HANKOOK' ? '#282828' : '#fafafa'
    ctx.font = 'italic 900 48px Arial, sans-serif'
    ctx.fillText(make, 742, 67)
    ctx.fillStyle = '#d8d8d8'
    ctx.font = 'italic bold 34px Arial, sans-serif'
    ctx.fillText(j ? model : size, 1070, 61)
    ctx.font = 'bold 14px Arial, sans-serif'
    ctx.fillStyle = '#a2a2a2'
    ctx.fillText(size + '   XL   •   EXTRA LOAD   •   OUTSIDE    /    RADIAL TUBELESS', 788, 109)
    ctx.fillText(model.toUpperCase(), 350, 59)
    if (model.includes('SPORT')) {
      for (let k = 0; k < 11; k++)
        for (let row = 0; row < 4; row++) {
          ctx.fillStyle = (k + row) % 2 ? '#323232' : '#8e8e8e'
          ctx.fillRect(1570 + k * 18 - row * 6, 20 + row * 14, 18, 14)
        }
    } else for (let k = 0; k < 26; k++) {
      ctx.fillStyle = k % 2 ? '#484848' : '#797979'
      ctx.fillRect(1540 + k * 12, 23, 7, 51)
    }
    for (let k = 0; k < 75; k++) {
      ctx.fillStyle = '#888'
      ctx.fillRect(k * 28, 126, 2, 10)
    }
    ctx.restore()
  }
  const texture = new T.CanvasTexture(canvas)
  texture.anisotropy = 4
  texture.wrapS = T.RepeatWrapping
  rubber.map = rubber.bumpMap = texture
  rubber.bumpScale = .63
  return rubber
}

// A short repeat covers four pitch lengths. The grooves and shoulder blocks still have real depth.
function treadFinish() {
  const rubber = finish('Tyre | Tread', '#1e1f1e', 0, .71)
  if (typeof document === 'undefined') return rubber
  const canvas = document.createElement('canvas')
  canvas.width = 384
  canvas.height = 512
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#dedede'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.lineCap = 'round'
  for (const x of [-80, 14, 106, 211, 304, 398]) {
    for (const side of [-1, 1]) {
      ctx.save()
      ctx.translate(x + (side > 0 ? 41 : 0), 256)
      ctx.scale(side, side)
      ctx.strokeStyle = '#464646'
      ctx.lineWidth = 7
      ctx.beginPath()
      ctx.moveTo(0, 243)
      ctx.quadraticCurveTo(26, 198, 47, 137)
      ctx.stroke()
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.moveTo(48, 145)
      ctx.lineTo(63, 131)
      ctx.lineTo(67, 101)
      ctx.lineTo(83, 76)
      ctx.moveTo(33, 77)
      ctx.lineTo(38, 56)
      ctx.lineTo(61, 12)
      ctx.stroke()
      ctx.restore()
    }
  }
  const texture = new T.CanvasTexture(canvas)
  texture.wrapS = T.RepeatWrapping
  texture.anisotropy = 4
  rubber.map = rubber.bumpMap = texture
  rubber.bumpScale = .68
  return rubber
}

function tire(casting: WheelCasting, radius: number, half: number, rim: number, mark: Finish, rubber: Finish, sport: boolean) {
  const shoulder = radius - 20
  casting.spin(mark, [
    [rim + 3, half - 14], [rim + 10, half - 5], [rim + 17, half - 3],
    [rim + 24, half - 4], [radius - 60, half], [radius - 50, half],
    [shoulder - 8, half - 2], [shoulder, half - 5]
  ], 144, { tire: true })
  for (const [r, z] of [[rim + 18, half - 3], [radius - 55, half - .75], [radius - 23, half - 3.8]]) {
    casting.spin(rubber, [[r - .9, z - .8], [r, z + .7], [r + .9, z - .8]])
  }
  const edge = half - 38
  for (const side of [-1, 1]) {
    const blocks: Point[] = [
      [shoulder, half - 5], [radius - 14, half - 8], [radius - 6, half - 14],
      [radius - 2, half - 23], [radius - .6, half - 34], [radius - .5, edge]
    ]
    casting.spin(rubber, blocks.map(([r, z]) => [r, z * side]), sport ? 408 : 432, { slots: true })
  }
  const tread: Point[] = [[radius - .5, edge]]
  for (const offset of sport ? [.65, .18, -.28, -.73] : [.76, .25, -.25, -.76]) {
    const z = edge * offset
    tread.push([radius, z + 6], [radius - .4, z + 4.8], [radius - 7, z + 3],
      [radius - 7, z - 3], [radius - .4, z - 4.8], [radius, z - 6])
  }
  tread.push([radius - .5, -edge])
  casting.spin(rubber, tread, 144, { treadWidth: edge * 2 })
  casting.spin(rubber, [[shoulder, -half + 5], [radius - 43, -half], [rim + 14, -half + 3], [rim, -half + 14]])
}

// Profiles are traced in front elevation. The local Y axis runs from the hub to the bead.
function spokes(casting: WheelCasting, style: string, rim: number, face: number, surfaces: RimFinishes, mask?: CanvasRenderingContext2D) {
  const { graphite, cut, metal, tint, barrel } = surfaces
  if (mask) {
    mask.clearRect(-256, -256, 512, 512)
    mask.beginPath()
    mask.arc(0, 0, 77, 0, tau)
    mask.fill()
  }
  function strip(angle: number, mat: Finish, profile: Point[], offset = 0, depth = 4, radius = 1.2) {
    casting.plate(mat, profile, angle, face - offset, depth, radius, 15)
    if (mask) {
      mask.save()
      mask.rotate(angle)
      mask.beginPath()
      for (const [x, y] of profile) mask.lineTo(x, y)
      mask.fill()
      mask.restore()
    }
  }
  function ring(mat: Finish, r: number, width: number, offset = 0) {
    casting.spin(mat, [[r - width, face - offset - 8], [r - width, face - offset - 1],
      [r - width + 2, face - offset], [r - 1, face - offset], [r, face - offset - 3]], 144)
  }
  if (style === '10') {
    // Rice design: four wide and four narrow blades cut through a body-colour aero ring.
    ring(cut, rim + 6, 7)
    ring(tint, rim - 2, 64, 5)
    ring(graphite, rim - 20, 4, 4)
    ring(tint, rim - 24, 36, 2)
    ring(metal, rim - 61, 6, 4)
    for (let j = 0; j < 8; ++j) {
      const a = j * tau / 8, w = j % 2 ? 9 : 21
      casting.spin(tint, [[207,face-4],[215,face-.7],[229,face-.7],[231,face-4]], 15,
        { start: a + .12, arc: .545 })
      strip(a, graphite, [[-w,27],[-w,249],[w,249],[w,27]], 2, 25, 2)
      strip(a, cut, [[3-w,55],[4-w,247],[w-4,247],[w-3,55]], 0, 3, .7)
      strip(a, metal, [[6-w,98],[6-w,238],[w-6,238],[w-6,98]], -.5, 1.5, .45)
      strip(a, metal, [[-w,69],[-w,75],[w,75],[w,69]], -.75, 3, .5)
    }
    ring(metal, 53, 22, 6)
    ring(cut, 45, 10, 5)
    return
  }
  if (style === '37' || style === '28') {
    const dual = style === '37'
    ring(cut, rim + 6, dual ? 8 : 7)
    ring(dual ? barrel : metal, rim - 14, 9, 25)
    for (let j = 0; j < 5; j++) {
      const a = j * tau / 5 + (dual ? 0 : Math.PI)
      for (const side of [-1, 1]) {
        const blade = (mat: Finish, p: Point[], offset: number, depth: number, bevel: number) =>
          strip(a, mat, p.map(([x,y]) => [x * side, y]), offset, depth, bevel)
        if (dual) {
          blade(cut, [[8,34],[19,48],[22,69],[26,98],[37,265],[43,265],[38,97],[45,74],[31,35]], 1, 19, 2)
          blade(barrel, [[30,61],[42,102],[53,246],[62,246],[53,114],[59,91],[66,80],[47,61]], 21, 11, 1.65)
          blade(graphite, [[35,82],[43,93],[54,245],[43,245]], 24, 6, .85)
        } else {
          // AI modified: the forged petal flares around the lug, with a narrower
          // machined border and a recessed black web between the two shoulders.
          blade(graphite, [[2,46],[27,45],[40,82],[50,137],[55,205],[56,261],[33,264],[35,195],[30,140],[20,100],[0,82]], 2, 26, 2.3)
          blade(cut, [[9,42],[30,42],[41,80],[49,136],[54,204],[55,261],[48,262],[47,203],[42,150],[34,109],[17,83]], 0, 5, 1)
          blade(cut, [[0,78],[14,84],[26,109],[33,145],[36,205],[35,262],[31,262],[31,196],[26,145],[15,106],[9,101],[0,99]], 1, 4, .8)
        }
      }
      const y = a + tau / 10
      if (!dual) {
        strip(y, cut, [[-22,26],[-27,83],[-36,127],[-13,122],[13,122],[36,127],[27,83],[22,26]], 2, 18, 1.8)
        strip(y, graphite, [[-4,60],[-17,101],[-13,109],[0,112],[13,109],[17,101],[4,60]], 1, 6, 1.5)
        continue
      }
      strip(y, cut, [[-19,27],[-34,82],[-22,94],[0,72],[22,94],[34,82],[19,27]], 3, 18, 1.8)
      strip(y, cut, [[-33,82],[-21,90],[0,102],[21,90],[33,82],[24,58],[0,41],[-24,58]], 4, 13)
      strip(y, graphite, [[-14,74],[-8,91],[0,96],[8,91],[14,74],[10,69],[-10,69]], 2, 5, 1)
      strip(y, barrel, [[-10,73],[-6,88],[6,88],[10,73]], 1.2, 2, .7)
    }
    return
  }
  if (style === '38' || style === '02' || style === '29' || style === '42') {
    const diamond = style === '38', forged = style === '29', dual = style === '42'
    ring(dual ? metal : graphite, rim + 6, 16, 5)
    for (let j = 0; j < 5; j++) {
      const a = j * tau / 5, stem = a + tau / 10
      const r = rim + 5
      if (diamond) {
        // The cover spans most of each facet but leaves a tapered cooling slot.
        strip(a, graphite, [[-23,79],[-105,151],[-79,220],[-14,235],[79,220],[80,180],[23,79]], 6, 18, 2)
        strip(a, metal, [[14,79],[75,197],[80,169],[28,85]], 4)
        strip(a, graphite, [[-18,78],[-95,151],[-73,187],[57,119],[24,79]], 2, 6)
        strip(stem, graphite, [[-18,40],[-24,160],[-73,227],[71,227],[23,160],[18,40]], 3, 18)
        strip(stem, cut, [[-3,46],[-4,187],[-66,231],[-59,237],[0,198],[59,237],[66,231],[4,187],[3,46]], 0, 5, 1)
      } else {
        strip(stem, graphite, [[-20,32],[-21,145],[-54,239],[54,239],[21,145],[20,32]], 5, 18, 3)
        strip(stem, metal, [[-9,87],[-16,188],[0,212],[16,188],[9,87]], 3, 6)
      }
      if (dual) {
        strip(a, graphite, [[-15,75],[-92,157],[-76,226],[-41,254],[41,254],[76,226],[92,157],[15,75],[12,95],[70,163],[54,222],[37,235],[-37,235],[-54,222],[-70,163],[-12,95]], 22, 12)
        strip(stem, graphite, [[-51,194],[-30,245],[30,245],[51,194],[40,186],[21,222],[-21,222],[-40,186]], 24, 10)
        strip(stem, cut, [[-20,32],[-26,65],[-20,107],[-8,126],[8,126],[20,107],[26,65],[20,32]], 1, 6)
      } else {
        strip(stem, cut, [[-13,r-6],[0,r-16],[13,r-6],[13,r-1],[-13,r-1]], 1, 5)
      }
      if (diamond) {
        casting.spin(cut, [[r-6,face-4],[r-4,face-.6],[r,face-.6],[r+1,face-4]], 28,
          { start: a + Math.PI / 2 - .38, arc: .76 })
        continue
      }
      for (const side of [-1, 1]) {
        const blade = (mat: Finish, p: Point[], offset: number, depth: number, bevel: number) =>
          strip(a, mat, p.map(([x,y]) => [x * side, y]), offset, depth, bevel)
        if (dual) {
          blade(graphite, [[6,45],[51,124],[75,165],[56,249],[70,253],[97,165],[41,85],[31,40]], 5, 23, 2)
          blade(cut, [[19,47],[23,74],[66,133],[85,164],[66,246],[58,260],[73,260],[99,163],[86,141],[36,76],[30,51]], 0, 6, 1.8)
        } else if (forged) {
          blade(graphite, [[5,64],[73,164],[77,237],[106,244],[117,172],[103,145],[32,45]], 4, 20, 3)
          blade(metal, [[0,70],[22,76],[78,163],[78,239],[106,247],[111,167],[31,60]], 2, 9, 2)
          blade(cut, [[8,74],[101,172],[102,249],[111,245],[113,175],[101,154],[16,68]], 0, 6, 1.3)
        } else {
          blade(graphite, [[4,74],[85,173],[63,232],[94,239],[123,171],[29,45]], 4, 21, 2.5)
          blade(cut, [[13,76],[97,178],[72,243],[83,244],[111,177],[24,73],[20,57]], 0, 6, 1.3)
          blade(cut, [[13,68],[29,72],[28,52],[38,27],[33,21],[18,37],[16,50]], 1, 5, 1)
        }
      }
      const arc = Math.asin((dual ? 65 : forged ? 108 : 83) / r)
      casting.spin(cut, [[r - (forged ? 40 : 10),face - (forged ? 18 : 4)],[r-8,face-.8],[r,face-.8],[r+1,face-4]], 28,
        { start: a + Math.PI / 2 - arc, arc: arc * 2 })
    }
    return
  }
  const gt = style === '19'
  if (gt) casting.spin(cut, [[rim-18,face-4],[rim-15,face+.25],[rim+3,face+.25],[rim+7,face-4]], 144)
  for (let j = 0; j < 5; j++) {
    const a = j * tau / 5 + .453
    strip(a, graphite, [[-77,260],[-76,48],[-68,24],[-35,25],[1,79],[6,243],[15,256],[-28,268]], 3, 24, 3)
    strip(a, cut, [[-72,gt ? 250 : 264],[-70,34],[-66,29],[-60,31],[-39,55],[-35,62],[gt ? -25 : -30,gt ? 258 : 269],[-51,gt ? 254 : 266]], 0, 4, 1.4)
    strip(a, metal, [[-28,80],[-25,263],[1,248],[-5,215],[-9,95]], 1.5, 5, 1)
    if (gt) {
      // The GT vane bridges the entire outer gap between consecutive blades.
      strip(a, graphite, [[-29,259],[-5,152],[16,147],[78,149],[136,136],[202,106],[221,128],[189,166],[139,218],[70,247]], 5, 15, 2)
      strip(a, metal, [[-11,217],[1,162],[53,167],[117,156],[187,124],[151,173],[88,212],[31,237]], 3, 5, 1)
      casting.spin(graphite, [[252,face-.5],[253,face+.8],[258,face+.8],[259,face-.5]], 32,
        { start: a + Math.PI / 2 + .298, arc: .996 })
    } else casting.spin(cut, [[rim-5,face-5],[rim-3,face-1],[rim+3,face-1],[rim+6,face-4]], 32,
      { start: a + Math.PI / 2 + .304, arc: tau / 5 - .215 })
  }
}

function wheelFace(casting: WheelCasting, rim: number, half: number, face: number, style: string, surfaces: RimFinishes, mask?: CanvasRenderingContext2D) {
  const { graphite, cut, metal, enamel, barrel, ink } = surfaces
  const dual = style === '37'
  // The available 8J / 9.5J and 8.5J references measure between bead seats, excluding the flanges.
  const bead = style === '09' ? (half < 130 ? 8 : 9.5) * 12.7 : style === '38' ? 8.5 * 12.7 : half - 16
  casting.spin(barrel, [
    [rim - 19, -bead - 10], [rim - 19, face - 56], [rim - 13, face - 19],
    [rim - 6, face - 5], [rim, face - 2], [rim + 7, face - 2], [rim + 12, face - 8],
    [rim + 12, bead], [rim, bead], [rim, -bead], [rim + 12, -bead],
    [rim + 12, -bead - 9], [rim - 19, -bead - 10]
  ], 144)
  casting.spin(graphite, [[.1, face - 11], [36, face - 11], [69, face - 15], [79, face - 25], [70, face - 81]], 80)
  spokes(casting, style, rim, face, surfaces, mask)
  const covered = style === '10' || style === '38'
  if (['28','37','42'].includes(style)) {
    casting.spin(cut, [[29,face-11],[35,face-10],[43,face-12],[56,face-12],[70,face-13],[77,face-17],[78,face-31]],80)
  }
  const offset = style === '09' || style === '19' ? .642 : style === '28' ? Math.PI : 0
  for (let j = 0; !covered && j < 5; j++) {
    const lug = j * tau / 5 + Math.PI / 2 + offset
    const center = { x: Math.cos(lug) * 57.15, y: Math.sin(lug) * 57.15 }
    casting.spin(graphite, [[.1, face - 9], [12, face - 9], [15, face - 5], [17, face - 6], [20, face - 17]], 24, center)
    casting.spin(metal, [[.1, face - 7], [8, face - 7], [10, face - 9], [10, face - 12]], 6, center)
  }
  casting.spin(metal, [[.1, face - 9], [29, face - 9], [33, face - 11], [33, face - 17]], 64)
  casting.spin(dual ? cut : graphite, [[.1, face - 7], [27, face - 7], [30, face - 10]], 64)
  if (style === '28' || style === '29') {
    // The floating emblem has a separate raised carrier and a narrow circular bearing reveal.
    casting.spin(enamel, [[25,face-7],[26,face-5.5],[28,face-5.5],[29,face-8]], 64)
    casting.spin(graphite, [[29,face-8],[30,face-8],[32,face-7],[34,face-9]], 64)
  }
  const badge: Point[] = []
  for (let k = 0; k < 28; k++) {
    const x = Math.cos(tau * k / 28), y = Math.sin(tau * k / 28)
    badge.push([17 * Math.sign(x) * Math.sqrt(Math.abs(x)), 17 * Math.sign(y) * Math.sqrt(Math.abs(y))])
  }
  casting.plate(enamel, badge, 0, face - 5.5, 2, .4)
  casting.plate(ink, [[-10,-6],[-10,6],[2,6],[5,4],[5,-6],[2,-6],[2,2],[1,3],[-7,3],[-7,-6]], 0, face - 5, .5, .08)
  for (const x of [-4, 7])
    casting.plate(ink, [[x,-6],[x,x === 7 ? 6 : 1],[x+3,x === 7 ? 6 : 1],[x+3,-6]], 0, face - 5, .5, .08)

  const valveAngle = style === '09' || style === '19' ? -2.35 : style === '10' ? -Math.PI / 2 : style === '28' ? Math.PI / 2 : style === '37' ? 2.29 : 1.89
  const valve = { x: (rim - 17) * Math.cos(valveAngle), y: (rim - 17) * Math.sin(valveAngle) }
  casting.spin(metal, [[.1, face - 9], [6, face - 9], [6, face - 22], [11, face - 25], [12, face - 47]], 20, valve)
  casting.spin(graphite, [[.1, face - 5], [4, face - 5], [5, face - 7], [5, face - 15]], 16, valve)
}

function brakeFinish(ceramic = false) {
  const rotor = finish('Brake | Ventilated rotor', '#b3b4b7', .81, .33)
  if (ceramic) {
    rotor.color.set('#a9a9aa')
    rotor.roughness = .57
    rotor.metalness = .46
  }
  // Planar UVs keep the machining lines concentric across the long triangles between holes.
  const size = 768
  const samples = new Uint8Array(size * size * 4)
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const x = i - size / 2, y = j - size / 2, r = Math.sqrt(x * x + y * y)
      const a = Math.atan2(y, x)
      const brushing = 1 + .08 * Math.sin(r * 1.713) + .055 * Math.cos(r * 2.27)
      const radial = .58 + .21 * Math.cos(a * 2 - .8) - .16 * Math.sin(a * 4)
      const grain = ((Math.imul(i + 13, 524287) ^ Math.imul(j, 4093)) * 1597334677 >>> 14) & 255
      const level = ceramic ? 80 + .26 * grain + radial * 50 : Math.min(255, Math.round(248 * radial * brushing + .045 * grain))
      const start = (j * size + i) * 4
      samples[start] = samples[start + 1] = samples[start + 2] = level
      samples[start + 3] = 255
    }
  }
  const texture = new T.DataTexture(samples, size, size)
  texture.magFilter = T.LinearFilter
  texture.minFilter = T.LinearMipmapLinearFilter
  texture.generateMipmaps = texture.needsUpdate = true
  rotor.map = texture
  return rotor
}

function caliperLettering(caption: string) {
  const ink = finish('Brake | Inscription', '#191a1d', 0, .53)
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas')
    canvas.width = 256
    canvas.height = 64
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#fff'
    const brembo = caption === 'brembo'
    ctx.font = 'bold 57px Arial, sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText(caption, brembo ? 155 : 128, 50, brembo ? 193 : 247)
    if (brembo) {
      ctx.strokeStyle = '#fff'
      ctx.lineWidth = 5
      ctx.beginPath()
      ctx.arc(27, 33, 22, -.55, 4.61)
      ctx.moveTo(38, 33)
      ctx.arc(27, 33, 11, 0, tau)
      ctx.moveTo(20, 25)
      ctx.lineTo(36, 10)
      ctx.stroke()
    }
    ink.map = new T.CanvasTexture(canvas)
    ink.alphaTest = .38
  }
  return ink
}

// The upright sits behind the tyre. Only the top of the wishbone is seen over its crown.
function suspension(casting: WheelCasting, radius: number, half: number, metal: Finish, front: boolean) {
  const z = -half - 8
  casting.plate(metal, [[-94,-126],[-126,-48],[-110,164],[-59,357],[5,382],[67,339],[103,94],[108,-41],[53,-141]], 0, z, 34, 6)
  casting.spin(metal, [[.1,18],[12,19],[18,15],[18,z-6]], 24)
  if (!front) {
    casting.plate(metal, [[-132,168],[-35,281],[110,289],[140,243],[34,238],[-115,150]], 0, z - 6, 46, 4)
    return
  }
  casting.plate(metal, [[-64,-97],[-52,52],[-38,285],[-30,391],[26,395],[44,325],[53,29],[56,-118]], 0, z + 2, 29, 4)
  const pin = { x: 0, y: radius + 22 }
  casting.plate(metal, [[-110,368],[-99,385],[-56,401],[34,402],[87,390],[106,372],[80,376],[45,389],[-54,389]], 0, z + 7, 41, 4)
  casting.spin(metal, [[.1,z+68],[12,z+68],[16,z+60],[16,z]], 24, pin)
  casting.spin(metal, [[.1,z+70],[9,z+70],[11,z+68],[11,z+66]], 6, pin)
}

function brakes(group: T.Group, casting: WheelCasting, front: boolean, face: number, trim: string, surfaces: BrakeFinishes, aperture?: T.CanvasTexture) {
  const { metal, rotor, caliper, stamp, graphite } = surfaces
  const gt = trim.startsWith('gt')
  const disc = gt ? (front ? 215 : 205) : front ? 183 : 173
  const thickness = gt ? (front ? 40 : 32) : 34
  const z = face - 79
  const drilled = gt || trim === 'max'
  const faceProfile: Point[] = [[68, z - 4], [98, z - 4], [102, z]]
  if (drilled) {
    casting.drilledFace(rotor, graphite, disc, z, gt ? 12 : 16)
    casting.spin(rotor, faceProfile, 112, { brushed: true })
  }
  casting.spin(rotor, [...(drilled ? [] : faceProfile), [disc - 3, z], [disc, z - 2],
    [disc, z - 11], [disc - 8, z - 12], [disc - 8, z - 20], [disc, z - 21],
    [disc, z - thickness + 2], [disc - 4, z - thickness], [74, z - thickness]], 112, { brushed: true })
  casting.spin(metal, [[.1, z + 17], [85, z + 17], [98, z + 4], [105, z + .8]])
  for (const r of [108, 111, disc - 7, disc - 4]) casting.spin(metal, [[r, z + .3], [r + .65, z + .3]])
  for (let j = 0; j < 48; j++) {
    const a = j * tau / 48
    casting.spin(metal, [[disc-8,z-20],[disc-2,z-20],[disc-2,z-12],[disc-8,z-12]], 1,
      { start: a, arc: .025 })
    if (gt && j % 4 === 0) {
      const pos = { x: Math.cos(a) * 103, y: Math.sin(a) * 103 }
      casting.spin(metal, [[.1,z+4],[8,z+5],[11,z+2],[12,z-.8]], 16, pos)
      casting.spin(metal, [[.1,z+6],[4.5,z+6],[6,z+4]], 6, pos)
    }
  }
  const bridge = new WheelCasting()
  const height = gt ? (front ? 178 : 136) : front ? 152 : 80
  const angle = front ? 0 : gt ? Math.PI : Math.PI - .13
  const castingEdge: Point[] = []
  for (let i = -12; i <= 12; i++) {
    const t = i / 12
    const taper = gt ? 15 : 19 - 6 * t ** 4
    castingEdge.push([Math.sqrt((disc + taper) ** 2 - (t * height) ** 2), t * height])
  }
  for (let i = 12; i >= -12; i--) {
    const t = i / 12
    castingEdge.push([disc - (gt ? 75 : 52) - 33 * t * t, t * height])
  }
  // A C-section casting straddles the rotor with a running clearance to both pads.
  bridge.plate(caliper, castingEdge, angle, z + 26, 15, 4)
  bridge.plate(caliper, castingEdge, angle, z - thickness - 4, 13, 3)
  for (const sign of [-1, 1]) {
    const sweep = front ? .61 : .41
    bridge.spin(caliper, [[disc + 5, z + 16], [disc + 18, z + 16], [disc + 18, z - thickness - 10],
      [disc + 5, z - thickness - 10], [disc + 5, z + 16]], 12, { start: angle + sign * sweep - .142, arc: .284 })
    const anchor = { x: (disc + 5) * Math.cos(angle + sign * .29), y: (disc + 5) * Math.sin(angle + sign * .29) }
    bridge.spin(metal, [[.1, z + 30], [4.5, z + 30], [6, z + 28], [6, z + 21]], 8, anchor)
  }
  for (const sign of [-1, 1]) {
    const pivot = angle + sign * (front || gt ? .46 : .31)
    bridge.plate(caliper, [[disc-50,-30],[disc+5,-39],[disc+16,-19],[disc+14,24],[disc-42,27]], pivot, z + 32, 11, 4)
    bridge.plate(metal, [[disc+10,-14],[disc+18,-14],[disc+18,12],[disc+10,12]], pivot, z + 33, 10, .9)
    if (front || gt) {
      // Raised cross ribs sit on the two outer shoulders and the central bridge.
      for (const sweep of [.11, .39, .62, .74]) {
        bridge.plate(caliper, [[disc-38,-4],[disc+10,-8],[disc+16,-5],[disc+15,4],[disc-30,6]],
          angle + sweep * sign * (front ? 1 : .8), z + 33, 16, 1.8)
      }
      bridge.spin(metal, [[.1,z+35],[4,z+35],[7,z+33],[8,z+24]], 12,
        { x: (front ? 1 : -1) * (disc + 3), y: sign * 44 })
    }
  }
  for (const sign of [-1, 1]) {
    const lug = angle + sign * (front || gt ? .53 : .34)
    const pos = { x: (disc - 15) * Math.cos(lug), y: (disc - 15) * Math.sin(lug) }
    bridge.spin(metal, [[.1,z+36],[4,z+36],[6,z+35],[7,z+29]], 12, pos)
  }
  const inscription = gt ? disc - 54 : disc - 39
  const panel: Point[] = gt
    ? [[disc-101,-124],[disc-56,-122],[disc-31,-76],[disc-29,63],[disc-54,119],[disc-99,121],[disc-79,54],[disc-79,-52]]
    : front
      ? [[96,-155],[108,-151],[119,-111],[160,-69],[165,-43],[165,43],[160,69],[119,111],[108,151],[96,155],[113,69],[119,26],[119,-26],[113,-69]]
      : [[122,-61],[152,-63],[162,-47],[162,47],[152,63],[122,61]]
  bridge.plate(caliper, panel, angle, z + 36, 12, 3)
  const calipers = new T.Group()
  calipers.name = 'Caliper'
  if (gt && !front) {
    bridge.plate(metal, [[157,-34],[210,-39],[223,-22],[223,27],[200,38],[154,32]], -.27, z + 19, 10, 3)
    bridge.plate(graphite, [[175,-25],[205,-28],[212,21],[179,29]], -.27, z + 26, 8, 1.5)
    bridge.plate(metal, [[210,-21],[218,-20],[218,19],[210,22]], -.27, z + 11, thickness + 23, 2)
    bridge.plate(metal, [[158,-27],[216,-27],[216,28],[157,23]], -.27, z - thickness - 3, 14, 3)
  }
  if (front || gt) {
    const print = new T.Mesh(new T.PlaneGeometry(.108, .025), stamp)
    print.position.set((front ? 1 : -1) * inscription / 1000, front ? .005 : -.005, (z + 36.5) / 1000)
    print.rotation.z = angle - Math.PI / 2
    print.name = stamp.name
    print.userData.sceneMask = wheelScenes
    calipers.add(print)
  }
  bridge.mount(calipers, face, aperture)
  group.add(calipers)
}

export function createWheels() {
  const group = new T.Group()
  group.name = 'YU7/Wheels'
  group.userData.sceneMask = wheelScenes
  let key = ''
  const badge = finish('Hub | Enamel', '#e1e4e9', .52, .32)
  const monogram = finish('Hub | Monogram', '#18191a', .5, .28)
  const graphite = finish('Rim | Gloss black', '#25272a', .5, .19)
  const barrel = finish('Rim | Barrel', '#242628', .64, .41)
  barrel.envMapIntensity = .48
  const cut = finish('Rim | Diamond cut', '#eceff4', .76, .245)
  const metal = finish('Metal | Graphite', '#43454b', .73, .29)
  const rotor = brakeFinish()
  let carbonCeramic: Finish | undefined
  const xiaomi = caliperLettering('xiaomi')
  const brembo = caliperLettering('brembo')
  const tint = finish('Rim | Body paint', '#aaaaaa', .43, .23)
  const caliper = finish('Brake | Caliper', '#efab18', .24, .26)
  const rubber = treadFinish()
  const aperture = wheelAperture()
  const sidewalls: Finish[] = []

  function clear() {
    // The right wheel is an instance, so release each axle's geometry only once.
    for (const root of group.children) if (root.name.endsWith('Left'))
      root.traverse(mesh => { if (mesh instanceof T.Mesh) mesh.geometry.dispose() })
    group.clear()
    for (const wall of sidewalls) {
      wall.map?.dispose()
      wall.dispose()
    }
    sidewalls.length = 0
  }

  function update(settings: WheelSettings) {
    const { trim, codes } = settings
    const style = codes.find(c => c.startsWith('WheelRimStyle-'))?.split('-')[1] ?? '09'
    const sport = codes.includes('FrontTireSpec-08') || codes.includes('FrontTireSpec-30')
    const gt = trim.startsWith('gt')
    const max = trim === 'max'
    const diameter = style === '38' ? 19 : style === '10' || style === '02' ? 20 : 21
    const finishCode = codes.find(c => c.startsWith('WheelRimColor-'))?.split('-')[1]
    // AI modified: calibrate Amber Gold to deep satin metallic bronze and share geometry across compatible trims.
    const forgedColor = finishCode === '12' ? '#96744c' : finishCode === '11' ? '#46494f' : finishCode === '02' ? '#919396' : '#c6ccd5'
    const family = gt ? 'gt' : max ? 'max' : 'std'
    const id = family + style + sport
    group.userData = { sceneMask: wheelScenes, trim, style, sport, finishCode }
    const silver = !max && codes.includes('WheelCliperColor-00')
    caliper.color.set(settings.caliper ?? (gt ? '#c31821' : silver ? '#a9abb2' : '#edba16'))
    cut.color.set(settings.alloy ?? (style === '37' ? forgedColor : style === '28' ? '#bfc4cb' : '#dce1e5'))
    const gold = style === '37' && finishCode === '12'
    cut.metalness = gold ? .81 : .83
    cut.roughness = gold ? .235 : .205
    // Mirror silver is a machined upper blade over a dark gloss forged layer.
    const darkLayer = style === '37' && finishCode === '13' && !settings.alloy
    if (style === '37' && !darkLayer) barrel.color.copy(cut.color).multiplyScalar(gold ? .58 : .62)
    else barrel.color.set('#202226')
    cut.envMapIntensity = gold ? .88 : 1
    tint.color.set(settings.paint)
    monogram.color.set(gold ? '#b59062' : '#18191a')
    badge.color.set(gold ? '#16181a' : '#e1e4e9')
    if (id === key) return
    clear()
    key = id
    if (rubber.map) rubber.map.repeat.x = sport ? 17 : 18
    graphite.color.set(style === '38' ? '#37393b' : '#25272a')
    metal.color.set(style === '10' ? '#9a9ca1' : style === '09' || style === '19' ? '#28292c' : '#545558')
    const disc = gt ? (carbonCeramic ??= brakeFinish(true)) : rotor
    xiaomi.color.set(gt ? '#ececf2' : '#191a1d')
    const rimFinishes = { graphite, cut, metal, tint, enamel: badge, barrel, ink: style === '37' ? monogram : graphite }
    const brakeFinishes = { metal, rotor: disc, caliper, stamp: max ? brembo : xiaomi, graphite }
    for (const front of [true, false]) {
      const width = gt ? front ? 265 : 295 : !front && diameter === 21 ? 275 : 245
      const aspect = diameter === 19 ? 55 : diameter === 20 ? 50 : gt ? front ? 40 : 35 : front ? 45 : 40
      const track = gt ? (front ? 1.715 : 1.721) : (front ? 1.694 : 1.7)
      const rim = diameter * 12.7
      const radius = rim + width * aspect / 100
      const face = width / 2 - 4
      const size = width + '/' + aspect + ' R' + diameter
      const model = diameter !== 21 ? 'iON evo SUV' : sport ? (gt ? 'PILOT SPORT 5' : 'PILOT SPORT EV') : 'PRIMACY 5 ENERGY'
      const mark = sidewall(size, diameter === 21 ? 'MICHELIN' : 'HANKOOK', model)
      sidewalls.push(mark)
      const casting = new WheelCasting()
      const wheel = new T.Group()
      wheel.name = (front ? 'Front' : 'Rear') + 'Left'
      wheel.userData = { radius: radius / 1000, width: width / 1000, track, rim: rim / 500 }
      wheel.position.set(front ? -1.5 : 1.5, radius / 1000, track / 2)
      tire(casting, radius, width / 2, rim, mark, rubber, sport)
      wheelFace(casting, rim, width / 2, face, style, rimFinishes, front ? aperture?.ctx : undefined)
      suspension(casting, radius, width / 2, metal, front)
      brakes(wheel, casting, front, face, trim, brakeFinishes, aperture?.texture)
      casting.mount(wheel, face, aperture?.texture)
      const right = wheel.clone()
      right.name = (front ? 'Front' : 'Rear') + 'Right'
      right.position.z = -track / 2
      right.rotation.y = Math.PI
      right.getObjectByName('Caliper')!.rotation.z = Math.PI
      group.add(wheel, right)
    }
    if (aperture) aperture.texture.needsUpdate = true
  }
  function dispose() {
    clear()
    key = ''
    aperture?.texture.dispose()
    carbonCeramic?.map?.dispose()
    carbonCeramic?.dispose()
    for (const surface of [graphite, barrel, cut, metal, rotor, caliper, rubber, xiaomi, brembo, tint, badge, monogram]) {
      surface.map?.dispose()
      surface.dispose()
    }
  }
  return { group, update, dispose }
}
