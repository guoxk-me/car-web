import * as T from 'three'

export type CabinSettings = {
  trim: string
  theme: string
  custom: string | null
  features: string[]
  wood: boolean
  fridge: boolean
  rearScreen: boolean
  sport: boolean
  steering: boolean
  scuff: boolean
  driverZero: boolean
  passengerZero: boolean
  quilt: boolean
}

type InteriorMesh = T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>

// AI modified: the bolsters, instrument pad, upper trim and belt are separate hides in the reference interiors.
// Seat shoulder, instrument pad, carpet, centre insert, webbing.
type Palette = [string, string, string, string, string]
// 0 plain, 1 quilted, 2 track, 3–4 stitched Alcantara, 5 stitched Nappa.
const insertStyles: Record<string, number> = { '18': 2, '19': 3, '20': 4, '30': 5 }
const iris: Palette = ['#d3c5b9', '#674955', '#43333b', '#d3c5b9', '#563744']
const themes: Record<string, Palette> = {
  '09': ['#545971', '#353747', '#242734', '#5c6179', '#252735'],
  '10': ['#e5ddd1', '#223837', '#172627', '#e5ddd1', '#23433d'],
  '11': iris,
  '12': ['#d57538', '#26262d', '#202127', '#d57538', '#262731'],
  '18': ['#9e2931', '#23242b', '#17181e', '#46464a', '#a32732'],
  '19': ['#303f64', '#1e2849', '#19203a', '#424244', '#2a3969'],
  '20': ['#434347', '#292a2f', '#17181c', '#404044', '#c5d33d'],
  '26': ['#292a33', '#24252d', '#12131a', '#292a33', '#1b1d23'],
  '27': iris,
  '30': ['#2f3d66', '#1d2748', '#161d38', '#353538', '#243564']
}

// Draw original vector graphics on the LCD faces only; neither screen depends on an image file or URL.
function screenGraphics(rear: boolean) {
  const canvas = document.createElement('canvas')
  canvas.width = rear ? 770 : 1372
  canvas.height = rear ? 355 : 892
  const ctx = canvas.getContext('2d')!
  const panel = (x: number, y: number, w: number, h: number, radius: number, fill: string) => {
    ctx.fillStyle = fill
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, radius)
    ctx.fill()
  }
  const label = (text: string, x: number, y: number, size: number, color = '#e2e7f0') => {
    ctx.fillStyle = color
    ctx.font = '500 ' + size + 'px system-ui, sans-serif'
    ctx.fillText(text, x, y)
  }
  panel(0, 0, canvas.width, canvas.height, 0, '#0d131c')
  if (rear) {
    // AI modified: the rear control panel has four shortcuts and twin vertical sliders.
    // AI modified: both panels and the modeled instrument strip show one demonstration time.
    label('08:16     06月27日   周五', 49, 43, 19)
    label('100%  ▰', 652, 43, 17)
    const shortcuts = ['用户反馈', '系统设置', '关于', '自动亮度']
    for (const [i, title] of shortcuts.entries()) {
      const x = 46 + (i % 2) * 244, y = 62 + Math.floor(i / 2) * 110
      panel(x, y, 232, 98, 19, '#27384d')
      label(['☏', '⚙', 'ⓘ', '☀'][i], x + 17, y + 39, 26)
      label(title, x + 17, y + 78, 20)
    }
    for (const x of [537, 635]) {
      panel(x, 62, 84, 208, 20, '#233347')
      const level = x === 537 ? 78 : 210
      panel(x, level, 84, 270 - level, 18, '#cfdbeb')
      label(x === 537 ? '☀' : '♫', x + 29, 249, 25, '#243149')
    }
    label('❄         ◩         ➤         ♪         ⚙', 174, 330, 27)
  } else {
    // The map is drawn locally. Vary block sizes and road widths to retain scale at a distance.
    const road = (points: number[][], width: number, color: string) => {
      ctx.beginPath()
      ctx.moveTo(points[0][0], points[0][1])
      for (const [x, y] of points.slice(1)) ctx.lineTo(x, y)
      ctx.lineWidth = width
      ctx.lineJoin = 'round'
      ctx.strokeStyle = color
      ctx.stroke()
    }
    panel(0, 0, canvas.width, canvas.height, 0, '#26354b')
    ctx.save()
    ctx.translate(684, 510)
    ctx.rotate(-.39)
    for (let i = -6; i <= 5; i++) {
      for (let j = -9; j <= 7; j++) {
        const x = i * 178, y = j * 106
        const park = (j * 7 + i) % 11 === 0
        const split = 84 + 42 * Math.sin(i * 23 + j * 11)
        panel(x, y, 172, 100, 6, park ? '#193c3b' : '#1c293a')
        if (park) continue
        for (let row = 0; row < 4; row++) {
          panel(x + 8, y + 8 + row * 23, split - 11, 15, 3, '#212f43')
          panel(x + split + 7, y + 8 + row * 23, 157 - split, 15, 3, '#202e42')
        }
      }
    }
    road([[-674, -987], [-519, -456], [-518, -56], [-297, 290], [-274, 780]], 47, '#194567')
    for (let i = -3; i <= 3; i++) {
      road([[-1190, i*318], [1160, i*318]], 9, '#3c5066')
      road([[i*356, -910], [i*356, 900]], 11, '#36465e')
    }
    const artery = [[-910, 336], [-496, 219], [-190, 171], [88, 36], [384, 0], [936, -162]]
    road(artery, 32, '#162332')
    road(artery, 25, '#546275')
    road(artery, 3, '#212d40')
    const route = [[-180, 640], [-180, 167], [0, 78], [0, -318], [356, -318], [356, -800]]
    road(route, 21, '#12283a')
    road(route, 13, '#43bbb2')
    road([[0, 78], [-180, 167], [-180, 640]], 10, '#5496ee')
    ctx.restore()
    for (const [i, title] of ['科技园', '体育中心', '滨河公园', '艺术中心', '图书馆', '停车场'].entries()) {
      const x = [432, 782, 276, 951, 1024, 721][i], y = [254, 282, 462, 635, 192, 706][i]
      panel(x, y - 12, 12, 12, 6, i === 2 ? '#49ac83' : '#7c9fce')
      label(title, x + 19, y, 17, '#96afc9')
    }
    panel(655, 481, 58, 58, 29, '#d3e3f8')
    panel(658, 484, 52, 52, 26, '#216ddb')
    label('▲', 670, 520, 27)
    panel(1240, 540, 92, 164, 21, '#101928de')
    label('＋', 1268, 597, 36)
    label('−', 1271, 675, 36)
    panel(0, 775, canvas.width, 117, 0, '#080c12')
    panel(27, 59, 319, 134, 22, '#0e1722ef')
    label('↱', 50, 148, 69, '#41b3ff')
    label('200 m', 125, 124, 44)
    label('出口   ·   右转', 131, 167, 22)
    panel(27, 619, 311, 120, 20, '#0d1724f2')
    label('18 min    8.7 km', 49, 677, 33)
    label('预计到达    08:34', 51, 714, 21)
    label('P     R    N    D       ▰   541 km', 29, 36, 22)
    label('◉      23°      ♫      5G       08:16', 1035, 36, 22)
    label('⌂      ◀      23.5°     ▶', 34, 852, 32)
    const icons = ['#4198f1', '#6344cb', '#139d86', '#e0544d', '#337eaa', '#874bc9']
    for (const [i, color] of icons.entries()) {
      panel(395 + i * 81, 813, 50, 50, 12, color)
      label(['◆', '♪', '◩', '◉', '▦', '⚙'][i], 405 + i * 81, 848, 27)
    }
    label('♫     Dream with You          23.5°', 917, 849, 26)
  }
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

function installScreen(mesh: InteriorMesh) {
  const { geometry, material } = mesh
  const positions = geometry.getAttribute('position')
  const uv = new T.BufferAttribute(new Float32Array(positions.count * 2), 2)
  const rear = material.name.endsWith('Rear')
  const p = new T.Vector3()
  const bounds = new T.Box3()
  mesh.updateWorldMatrix(true, false)
  for (let i = 0; i < positions.count; i++) {
    bounds.expandByPoint(p.fromBufferAttribute(positions, i).applyMatrix4(mesh.matrixWorld))
  }
  const extent = bounds.getSize(new T.Vector3())
  for (let i = 0; i < positions.count; i++) {
    p.fromBufferAttribute(positions, i).applyMatrix4(mesh.matrixWorld)
    uv.setXY(i, (bounds.max.z - p.z) / extent.z, (p.y - bounds.min.y) / extent.y)
  }
  geometry.setAttribute('uv', uv)
  const graphics = screenGraphics(rear)
  material.emissiveMap = graphics
  material.emissive.set(0xffffff)
  material.color.set('#080b12')
  material.roughness = .23
  material.envMapIntensity = .24
  material.addEventListener('dispose', () => graphics.dispose())
}

// AI modified: anchor fabric detail to actual dimensions. fwidth fades sub-pixel threads and perforations.
const quiltPattern = `
  float centreLine = cabinPoint.x < .6 ? .405 : .458 * step(.222, abs(cabinPoint.z));
  float lateral = abs(cabinPoint.z) - centreLine;
  vec2 grid = vec2(lateral, distanceAlong) / .0046;
  float pixel = max(.00001, max3(fwidth(cabinPoint)));
  float grain = 1.0 - smoothstep(.0006, .0023, pixel);
  vec2 punch = sin(6.2831853 * grid);
  float hole = grain * smoothstep(.57, .94, punch.x*punch.y);
  diffuseColor.rgb *= 1.0 - .72 * hole;
  relief -= .00015 * hole;
  if (cabinFinish > .5) {
    bool track = cabinFinish == 2.;
    float taper = smoothstep(.65,.99,distanceAlong);
    float seam = track ? (abs(lateral) - .52 * distanceAlong)/.042
                       : (abs(lateral) / .035) * (1.0 - .28*taper);
    if (!track && cabinFinish < 2.) {
      float crossSeam = abs(fract((abs(lateral) + .28 * distanceAlong) / .07 + .5)-.5);
      diffuseColor.rgb *= 1. - .22 * (1. - smoothstep(.004,.036,crossSeam)) * taper;
    }
    float width = max(fwidth(seam), .008);
    float d = abs(fract(seam + .5) - .5);
    float shade = .18 * cos(d*6.2831853);
    float welt = .43 * (1. - smoothstep(.0, .035 + width, d));
    float glint = .26 * (1. - smoothstep(.0, .038 + width, abs(d - .065)));
    float coverage = 1. - smoothstep(.13, .48, width);
    if (cabinFinish < 3.) {
      diffuseColor.rgb *= 1. + coverage * (glint - shade - welt);
      // Perturb the shading normal of the raised leather between quilt seams in eye space.
      relief += coverage * (.00076 * (1. - cos(6.2831853*d)) - .00053 * welt);
    }
    if (track) {
      float stripe = 1. - smoothstep(.011, .011 + pixel, abs(lateral));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.31,.021,.029), stripe);
    } else if (cabinFinish >= 3.) {
      float stitch = abs(fract(lateral/.003175 + .5) - .5);
      float centre = 1. - smoothstep(.0097,.0105 + pixel,abs(lateral));
      float lines = mix(.2, 1. - smoothstep(.035, .15, stitch), grain) * centre;
      float pair = 1. - smoothstep(.00025,.001+pixel,abs(abs(lateral)-.029));
      vec3 floss = cabinFinish == 4. ? vec3(.55,.66,.032) : vec3(.35,.41,.55);
      float thread = smoothstep(.08,.22,abs(fract(distanceAlong/.005) - .5));
      float stitches = (.48*lines + .19*pair) * mix(.64,thread,grain);
      relief += .00027 * stitches * grain;
      diffuseColor.rgb = mix(diffuseColor.rgb, floss, stitches);
    }
  }
`

const fasciaPattern = `
  float grainScale = max3(fwidth(cabinPoint));
  if (cabinFinish == 1.) {
    float phase = cabinPoint.z + .072*cabinPoint.y;
    float a = 3400. * phase + 2.6*sin(cabinPoint.y*27. + cabinPoint.z*24.)
            + 1.7*sin(199.*phase) + .51*sin(943.*phase);
    float ash = sin(a) + sin(a*1.77)*.48 + sin(a*.18)*.73 + sin(a*.043)*.62;
    diffuseColor.rgb *= 1. + ash * .21 * (1.-smoothstep(.0005,.0029,grainScale));
  } else if (cabinFinish == 2.) {
    vec2 twill = vec2(cabinPoint.z+cabinPoint.x, cabinPoint.y+cabinPoint.x) / .0028;
    twill = mat2(.707,-.707,.707,.707) * twill;
    float top = step(2., mod(floor(twill.y) + floor(twill.x),4.));
    float fibre = sin(fract(mix(twill.x, twill.y, top)) * 3.14159);
    float detail = 1. - smoothstep(.00055,.0025,grainScale);
    diffuseColor.rgb *= 1. + detail * (fibre * (.38 + top*.88) - .54);
    roughnessFactor -= detail * .086 * top;
  }
`

// AI modified: all leather panels share a car-space grain. Perforation wells, stitches
// and quilting add their depth before a single eye-space normal perturbation.
const hidePattern = `
  float visibleNap = 1. - smoothstep(.00038, .00145, max3(fwidth(cabinPoint)));
  float relief = 0.;
  if (visibleNap > 0.) {
    vec3 seed = fract(floor(cabinPoint/.00095) * vec3(.1031, .1030, .0973));
    seed += dot(seed, seed.yzx + 33.33);
    float nap = fract((seed.x + seed.y) * seed.z) - .5;
    vec3 hideCell = cabinPoint / .00095;
    vec3 pore = sin(6.2831853 * hideCell + sin(hideCell.yzx*3.42 + hideCell.zxy));
    float pebble = max3(abs(pore)) - .8;
    relief = visibleNap * mix(.000034,.000010,pile) * (pebble + nap*.26);
    roughnessFactor += visibleNap * (nap*.042 - .085*pebble);
    diffuseColor.rgb *= 1. + visibleNap * nap * mix(.045, .36, pile);
  }
  if (pile > .5) {
    float view = abs(dot(normal, normalize(vViewPosition)));
    // Soft changes in nap direction are still legible beyond individual fibres.
    vec3 fibres = cabinPoint * vec3(54., 81., 108.);
    float brushed = sin(fibres.x + sin(fibres.y * .55)) * cos(fibres.z + fibres.y * .86)
                  + .56 * cos(fibres.y * 3.14 + sin(fibres.z)) * sin(fibres.x * 3.7 + fibres.z);
    float textureFade = 1. - smoothstep(.0015,.007,max3(fwidth(cabinPoint)));
    diffuseColor.rgb *= 1. + textureFade * brushed * .12 + .76 * (1. - view);
    roughnessFactor += textureFade * brushed * .045;
  }
`

const hideNormal = `
  vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition);
  vec3 tu = cross(py, normal), tv = cross(normal, px);
  float area = dot(px, tu);
  vec3 slope = (dFdx(relief) * tu + dFdy(relief) * tv) * sign(area);
  normal = normalize(normal - slope / max(.000000001, abs(area)));
`

const upholsteryPattern = 'float pile = cabinFinish;\n' + hidePattern

// AI modified: the GLB bakes contact shadows within 19 cm. Estimate the wider skylight
// and glass openings in car space so changing the camera never relights the footwells.
const cabinDaylight = `
  vec3 nCar = (vec4(normal, 0.) * viewMatrix).xyz;
  vec3 reflection = (vec4(reflect(-normalize(vViewPosition),normal), 0.) * viewMatrix).xyz;
  float side = abs(cabinPoint.z);
  float height = cabinPoint.y;
  float footwell = smoothstep(.29,1.07,height);
  float front = 1. - smoothstep(.08,1.16,cabinPoint.x);
  float roof = max(0., nCar.y - .48*nCar.z*cabinPoint.z);
  float quarterGlass = smoothstep(.02,.57,cabinPoint.x) * max(nCar.x,0.);
  float glass = .43 * abs(nCar.z) + .58 * max(-nCar.x,0.) * front + .35*quarterGlass;
  float sill = smoothstep(.53,.82,side) * (1.-smoothstep(.74,1.07,height));
  float underside = 1. - .65 * max(-nCar.y,0.);
  // AI modified: allow the window-facing door insets and vertical instrument pad to receive bounced light.
  float ambient = (.17 + .65 * footwell) * (.53 + .8*roof + glass) * underside;
  ambient += .18 * front * max(nCar.x,0.) * footwell;
  ambient *= .68 + .32*front + .18*smoothstep(.81,1.29,height)*(1.-front);
  ambient *= 1. - .51 * sill;
  // Behind the seat bolsters and under the dash, the studio softboxes are hidden.
  float cowl = (1.-smoothstep(-.65,-.24,cabinPoint.x)) * (1.-smoothstep(.56,.91,height));
  ambient *= 1. - .44*cowl;
  // Seat pan and back meet near 0.60 m in both rows. Preserve the roll-off into
  // this deep crease even when the optional backrest was excluded from the AO bake.
  float backDistance = min(abs(cabinPoint.x-.105),abs(cabinPoint.x-1.107));
  float crease = 1.-smoothstep(.01,.14,length(vec2(backDistance,height-.60)));
  ambient *= 1. - .59*crease*smoothstep(.13,.21,side);
  float underDisplay = (1.-smoothstep(.13,.21,side)) * (1.-smoothstep(-.46,-.19,cabinPoint.x));
  ambient *= 1. - .39*underDisplay*(1.-smoothstep(.77,.9,height));
  float inCabin = smoothstep(-1.12,-.76,cabinPoint.x) * (1.-smoothstep(1.35,1.68,cabinPoint.x));
  ambient = mix(1., ambient, inCabin);
  float window = max(reflection.y, .91*abs(reflection.z) + .4*reflection.y);
  float shine = mix(.35,1.68,smoothstep(.42,.99,window));
  #ifdef USE_COLOR
    shine *= vColor.r;
  #endif
  // Retain a soft reflected strip on the brushed metal aperture and switch bezels.
  float satin = metalnessFactor * smoothstep(.64,1.03,height);
  shine = mix(shine,1.65,satin);
  ambient = mix(ambient,1.,satin);
  reflectedLight.indirectDiffuse *= ambient;
  reflectedLight.directDiffuse *= mix(ambient,1.,.29);
  reflectedLight.indirectSpecular *= mix(1.,shine*sqrt(ambient),inCabin);
  reflectedLight.directSpecular *= sqrt(ambient);
`

function fabricDetail(material: T.MeshStandardMaterial, pattern: string, bodyDrop: { value: number }) {
  const finish = { value: 0 }
  material.customProgramCacheKey = () => 'cabin:' + pattern
  material.onBeforeCompile = shader => {
    shader.uniforms.cabinFinish = finish
    shader.uniforms.bodyDrop = bodyDrop
    const varying = 'varying vec3 cabinPoint;\n'
    shader.vertexShader = 'uniform float bodyDrop;\n' + varying + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       cabinPoint = (modelMatrix * vec4(position, 1.)).xyz + vec3(0., bodyDrop, 0.);`
    )
    shader.fragmentShader = varying + 'uniform float cabinFinish;\n' + shader.fragmentShader.replace(
      '#include <lights_physical_fragment>',
      pattern + '\n#include <lights_physical_fragment>'
    ).replace('#include <aomap_fragment>', '#include <aomap_fragment>\n' + cabinDaylight)
  }
  return finish
}

export function prepareCabin(meshes: InteriorMesh[], bodyDrop = { value: 0 }) {
  const fabrics = new Set<T.MeshStandardMaterial>()
  const options = meshes.filter(mesh => mesh.userData.part?.startsWith('cabin-'))
  const patterns = new Map<T.MeshStandardMaterial, { value: number }>()
  for (const mesh of meshes) {
    if (mesh.material.name.startsWith('LCD |')) installScreen(mesh)
    // The GT sill emblem stays red even when the steering wheel has its standard silver marker.
    if (mesh.userData.part === 'cabin-scuff' && mesh.material.name === 'Upholstery | accent') {
      mesh.material = mesh.material.clone()
      mesh.material.name = 'Upholstery | sill lettering'
      mesh.material.color.set('#cb393e')
    }
    if (/^(15 |16 |Cabin |Cockpit |Upholstery |Seats |Floor )/.test(mesh.material.name)) fabrics.add(mesh.material)
  }
  for (const m of fabrics) {
    if (m.name.startsWith('Seats | Perforated')) {
      const along = m.name.endsWith('X') ? '-cabinPoint.x' : 'cabinPoint.y'
      const surface = 'float pile = float(cabinFinish >= 2. && cabinFinish <= 4.);\n' + hidePattern
      const insert = surface + 'float distanceAlong = ' + along + ';\n' + quiltPattern + hideNormal
      patterns.set(m, fabricDetail(m, insert, bodyDrop))
    } else if (/\| (fascia|carbon)$/.test(m.name)) {
      patterns.set(m, fabricDetail(m, fasciaPattern, bodyDrop))
    } else if (m.name.endsWith('| headrest')) {
      const vents = `
        vec2 holes = sin(cabinPoint.yz * 1520.);
        float fade = 1. - smoothstep(.00055, .002, max3(fwidth(cabinPoint)));
        float well = fade * smoothstep(.60, .96, holes.x * holes.y);
        diffuseColor.rgb *= 1. - .70 * well;
        relief -= .00015 * well;`
      patterns.set(m, fabricDetail(m, upholsteryPattern + vents + hideNormal, bodyDrop))
    } else if (/^16 |\| (shoulder|panel|wrap|rim|hub|bolster|cargo felt|deep green leather|dark padded trim|charging pad suede|graphite carpet)$/.test(m.name)) {
      patterns.set(m, fabricDetail(m, upholsteryPattern + hideNormal, bodyDrop))
    } else {
      fabricDetail(m, '', bodyDrop)
    }
  }

  return (settings: CabinSettings) => {
    const { theme, custom } = settings
    const [seat, trim, shell, insert, belt] = themes[theme] ?? iris
    const hide = custom || seat
    const track = theme === '18'
    const customQuilt = ['19', '20', '30'].includes(theme)
    const alcantara = theme === '19' || theme === '20'
    const steering = settings.sport || settings.steering
    const accents = track ? '#a8212d' : theme === '20' ? '#d7e734' : theme === '26' ? '#832832' : hide
    const dash = track ? '#282931' : hide
    for (const m of fabrics) {
      const n = m.name
      const pattern = patterns.get(m)
      if (n.startsWith('16 ')) m.color.set(dash)
      if (/shoulder|headrest/.test(n)) {
        m.color.set(hide)
        m.roughness = alcantara ? .84 : .5
      }
      // AI modified: blind-stamped lettering uses the wheel hide with a smoother, compressed surface.
      if (n.endsWith('| hub') || n.endsWith('| hub stamp')) {
        m.color.set(steering || theme === '12' ? '#2b2d35' : dash)
        if (n.endsWith('| hub stamp')) {
          m.color.multiplyScalar(.62)
          m.roughness = .36
        }
      }
      if (n.endsWith('| key legend')) m.color.set(!steering && ['10', '11', '27'].includes(theme) ? '#37313b' : '#e2e0db')
      if (n.endsWith('| embroidery')) m.color.set(theme === '20' ? '#d7e734' : '#7384a9')
      if (n.endsWith('| bolster')) {
        m.color.set(customQuilt ? custom || insert : hide)
        m.roughness = alcantara ? .81 : .54
      }
      if (n.endsWith('| panel')) {
        m.color.set(theme === '12' || track ? '#303039' : hide)
        m.roughness = theme === '12' || track || alcantara ? .81 : .54
      }
      if (n.endsWith('| rim')) m.color.set(steering ? '#25262e' : dash)
      if (n.endsWith('| wrap')) {
        m.color.set(steering ? '#27282e' : trim)
        m.roughness = steering ? .85 : .49
      }
      if (n.endsWith('| accent')) m.color.set(steering ? '#b52c34' : '#bbaea3')
      if (/dark padded trim|^15 /.test(n)) m.color.set(shell)
      if (/Satin graphite shell|deep green leather/.test(n)) m.color.set(trim)
      if (n.includes('graphite carpet')) m.color.set(theme === '11' || theme === '27' ? '#503542' : '#34363e')
      if (n.startsWith('Seats | Perforated') && pattern) {
        m.color.set(track ? insert : custom || insert).multiplyScalar(.88)
        m.roughness = track || alcantara ? .85 : .57
        pattern.value = insertStyles[theme] ?? Number(settings.quilt)
      } else if (n.endsWith('| fascia') && pattern) {
        m.color.set(track ? '#303339' : settings.wood ? '#504d4b' : '#55545a')
        m.roughness = track ? .24 : settings.wood ? .53 : .38
        m.metalness = track ? .34 : settings.wood ? .04 : .45
        pattern.value = track ? 2 : settings.wood ? 1 : 0
      } else if (n.endsWith('| carbon') && pattern) {
        pattern.value = 2
      } else if (pattern) {
        pattern.value = Number(
          /cargo felt|charging pad suede|graphite carpet/.test(n) ||
          (alcantara && !n.endsWith('| rim')) ||
          (n.endsWith('| panel') && (theme === '12' || track)) ||
          (n.endsWith('| wrap') && steering)
        )
      }
      if (/soft stitching|leather stitch|Leather piping/.test(n)) m.color.set(accents).multiplyScalar(.61)
      if (n.includes('charging pad')) {
        // AI modified: the recessed charging mat has a duller nap than the surrounding leather.
        m.color.set(dash).multiplyScalar(.66)
        m.roughness = .96
        m.metalness = 0
        m.envMapIntensity = .22
      }
      if (/Seam shadow|shaded piping/.test(n)) m.color.set(hide).multiplyScalar(.21)
      if (n.includes('Linen thread')) m.color.set(accents).lerp(new T.Color(0xffffff), customQuilt || track ? .075 : .21)
      if (n.endsWith('| belt')) m.color.set(belt)
      if (n.endsWith('| ice blue trim')) {
        m.color.set(trim)
        m.emissive.set(trim)
        m.emissiveIntensity = .35
      }
    }
    // AI modified: scene masks are applied in finishes.ts after the equipment state, including on camera changes.
    const mounted: Record<string, boolean> = {
      'rear-screen': settings.rearScreen,
      'standard-seat': !track,
      custom: customQuilt,
      'sport-seat': track,
      'driver-zero': settings.driverZero && !track,
      'passenger-zero': settings.passengerZero && !track,
      audio: settings.features.includes('Speaker-02'),
      bin: !settings.fridge,
      fridge: settings.fridge,
      steering,
      scuff: settings.scuff,
      'simple-sill': !settings.scuff
    }
    for (const mesh of options) mesh.userData.equipped = mounted[mesh.userData.part.slice(6)] === true
  }
}
