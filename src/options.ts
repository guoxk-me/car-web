import catalog from './yu7-options.json' with { type: 'json' }

export type FactoryOption = {
  id: string
  name: string
  slot: string
  main: boolean
  visible: boolean
  codes: string[]
  key?: number
  tires?: string
  previewOnly?: boolean
  instead?: string
  excludes: string[]
  unresolved: string[]
  features?: string[]
}
export type Edition = {
  trim: string
  title: string
  year: string
  versionId: string
  screenOptional: boolean
  initial: Partial<Record<string, string>>
  matches: number[]
  options: FactoryOption[]
}
export const editions: Edition[] = catalog.editions
export const coreSlots = ['1_WG', '1_LG', '1_NSYS'] as const
export type CoreSlot = typeof coreSlots[number]
export type Configuration = {
  edition: Edition
  fitted: Record<string, FactoryOption>
  overrides: string[]
  preferredKey?: number
}
export type FactorySpec = {
  trim: string
  paint: string
  paintCode: string
  wheelCodes: string[]
  theme: string
  features: string[]
  matte: boolean
  comfort: boolean
  sport: boolean
  steering: boolean
  wood: boolean
  fridge: boolean
  rearScreen: boolean
  driverZero: boolean
  passengerZero: boolean
  quilt: boolean
  caliper: string | null
  badge: 'silver' | 'black' | 'gold' | 'whiteCeramic' | 'blackCeramic'
  film: string | null
  puddle: boolean
  carbonMirror: boolean
  scuff: boolean
  customPaint: boolean
  customWheels: boolean
  customLeather: boolean
}

// AI modified: use the shared visual codes, since the same colour name may mean a different material on GT.
// These are sRGB approximations for the studio, not measured reflectance values.
const finishes: Record<string, string> = {
  '01': '#f3f3ee', '08': '#b79abb', '12': '#9d9fa2', '14': '#191c21',
  '20': '#e2e588', '23': '#1b1f24', '25': '#078f67', '26': '#c6a7aa',
  '29': '#104343', '30': '#d8b2ae', '32': '#603768', '35': '#90999f',
  '37': '#981024', '44': '#494e56'
}
export const upholstery: Record<string, [string, string]> = {
  '09': ['#545971', '#242734'], '10': ['#e5ddd1', '#223837'],
  // AI modified: match both iris swatches to the seat and instrument pad under daylight.
  '11': ['#d3c5b9', '#674955'], '12': ['#d57538', '#202127'],
  '18': ['#ad232c', '#222328'], '19': ['#273969', '#272832'],
  '20': ['#272932', '#d7e734'], '26': ['#282932', '#11131b'],
  '27': ['#d3c5b9', '#674955'], '30': ['#30437a', '#161722']
}
const calipers: Record<string, string> = {
  '01': '#edba16', '02': '#6cd337', '03': '#c31821', '04': '#1686df'
}
const badges: Record<string, FactorySpec['badge']> = {
  '02': 'black', '03': 'blackCeramic', '05': 'gold', '06': 'whiteCeramic'
}
const films: Record<string, string> = { '16': '#11141b', '17': '#1430bc', '18': '#f0b817' }

function code(option: FactoryOption | undefined, prefix: string) {
  return option?.codes.find(key => key.startsWith(prefix + '-'))?.slice(prefix.length + 1) ?? ''
}

export function compatible(a: FactoryOption, b: FactoryOption) {
  return !a.excludes.includes(b.id) && !b.excludes.includes(a.id)
}

const extraSlots = [
  'techComfortPackage', 'outerKit', '2_BX', '2_HSJ', 'scuffPlate', '4_seatScreens', '2_YX', '4_YX',
  'caliperColor', 'autoFilm', 'puddleLight', 'carLogo', 'steerWheelMaterial', 'IPTrim',
  '1_NSCZ', 'driverSeat', 'passengerSeat'
] as const

// AI modified: lock the user's latest choice and retain the most compatible options before using defaults.
function assemble(
  edition: Edition,
  requested: FactoryOption[],
  overrides: string[],
  preferredKey?: number,
  prioritySlot?: string
) {
  const fitted: Record<string, FactoryOption> = {}
  const wanted = new Map(requested.map(part => [part.slot, part]))
  const defaults = coreSlots.map(slot => edition.options.find(o => o.id === edition.initial[slot])!.key)
  const previous = coreSlots.map(slot => wanted.get(slot)?.key)
  // AI modified: keep the latest available choice across trims, even if the other two now conflict.
  const priority = edition.options.find(o => o.key === preferredKey)?.key
  let bestScore = -1
  let selected: number[] | undefined
  for (const row of edition.matches) {
    const keys = catalog.keys[row]
    if (priority !== undefined && !keys.includes(priority)) continue
    let score = 0
    for (let n = 0; n < 3; n++) {
      if (keys[n] === previous[n]) score += 4
      if (keys[n] === defaults[n]) score++
    }
    if (score > bestScore) {
      selected = keys
      bestScore = score
    }
  }
  if (!selected) throw new Error('没有可用的车型组合')
  for (const key of selected) {
    const option = edition.options.find(part => part.key === key)!
    fitted[option.slot] = option
  }

  // AI modified: resolve the user's most recently clicked extra slot first so later slots can override earlier conflicts.
  const order = prioritySlot && (extraSlots as readonly string[]).includes(prioritySlot)
    ? [prioritySlot, ...extraSlots.filter(s => s !== prioritySlot)]
    : extraSlots
  for (const slot of order) {
    const options = edition.options.filter(o => o.slot === slot)
    if (!options.length) continue
    const available = options.filter(o => Object.values(fitted).every(other => compatible(o, other)))
    const choice = wanted.get(slot)
    const part = available.find(o => o.id === choice?.id)
      ?? available.find(o => choice?.codes.length && o.codes.join() === choice.codes.join())
      ?? available.find(o => o.id === edition.initial[slot])
      ?? available.find(o => !o.main)
      ?? available[0]
    if (!part) throw new Error('无法匹配部件 ' + slot)
    fitted[slot] = part
  }
  return { edition, fitted, overrides, preferredKey: priority }
}

export function preset(edition: Edition): Configuration {
  return assemble(edition, [], [])
}

export function chooseEdition(current: Configuration, trim: string) {
  const edition = editions.find(entry => entry.trim === trim)
  if (!edition) throw new Error('未知车型')
  if (edition === current.edition) return current
  const requested = coreSlots.map(slot => current.fitted[slot])
  const overrides: string[] = []
  // AI modified: carry both binary toggles and multi-choice options (e.g., carLogo, caliperColor) to equivalent slots.
  for (const slot of current.overrides) {
    const installed = current.fitted[slot]
    if (!installed) continue
    const slotOptions = edition.options.filter(o => o.slot === slot)
    if (!slotOptions.length) continue
    const toggle = slotOptions.find(o => o.visible && o.instead)
    const part = toggle
      ? (installed.main ? toggle : slotOptions.find(o => o.id === toggle.instead))
      : (slotOptions.find(o => o.id === installed.id)
        ?? slotOptions.find(o => installed.codes.length > 0 && o.codes.join() === installed.codes.join()))
    if (!part) continue
    requested.push(part)
    overrides.push(slot)
  }
  return assemble(edition, requested, overrides, current.preferredKey)
}

export function chooseOption(current: Configuration, id: string) {
  const { edition, fitted, overrides } = current
  const picked = edition.options.find(part => part.id === id)
  if (!picked) throw new Error('选项不属于当前车型')
  const extra = picked.key === undefined && !overrides.includes(picked.slot)
  return assemble(
    edition,
    [...Object.values(fitted), picked],
    extra ? [...overrides, picked.slot] : overrides,
    picked.key ?? current.preferredKey,
    picked.key === undefined ? picked.slot : undefined
  )
}

export function factorySpec({ edition, fitted }: Configuration): FactorySpec {
  const trim = edition.trim
  const paintCode = code(fitted['1_WG'], 'BodyPaintColor')
  const theme = code(fitted['1_NSYS'], 'InteriorThemeColor')
  // Dedicated choices (Max passenger seat and custom GT calipers) supersede package defaults in canonical slot order.
  const byPart = new Map<string, string>()
  for (const slot of [...coreSlots, ...extraSlots]) {
    const option = fitted[slot]
    if (!option) continue
    for (const id of option.codes) if (id) byPart.set(id.split('-')[0], id)
  }
  if (theme === '18') byPart.set('IPboard', 'IPboard-04')
  const features = Array.from(byPart.values())
  const comfort = fitted.techComfortPackage?.main ?? false
  const gt = trim === 'gt' || trim === 'gt-custom'
  return {
    trim, paint: finishes[paintCode], paintCode, theme, features,
    wheelCodes: fitted['1_LG'].codes,
    matte: paintCode === '23' || paintCode === '30',
    comfort,
    sport: features.includes('HeadLampPanel-02'),
    steering: features.includes('SteeringWheelMaterial-03'),
    wood: features.includes('IPboard-02'),
    fridge: !!fitted['2_BX']?.visible,
    // AI modified: even the standard entry has no documented alternative to its preselected display.
    rearScreen: !!fitted['4_seatScreens'],
    driverZero: features.includes('DriverZeroGravitySeat-05'),
    passengerZero: features.includes('CopilotZeroGravitySeat-02'),
    quilt: gt
      ? ['26', '27', '30'].includes(theme)
      : features.includes('SeatMaterial-02') || (fitted['1_NSCZ']?.name.includes('Nappa') ?? false) || comfort || trim === 'max',
    caliper: calipers[code(fitted.caliperColor, 'WheelCliperColor')] ?? null,
    badge: badges[code(fitted.carLogo, 'BodyLogoColor')] ?? 'silver',
    film: films[code(fitted.autoFilm, 'CarDecal')] ?? null,
    puddle: features.includes('FloorLamp-02'),
    carbonMirror: features.includes('BodyMirrorMaterial-03'),
    scuff: features.includes('scuffPlate-02'),
    customPaint: false, customWheels: false, customLeather: false
  }
}

// The comparison car is a separate starting point. Every entry retains its archived preselection.
const range = editions.find(edition => edition.trim === 'long-range')!
export const defaultConfiguration = ['600019706', '600019703', '600019734'].reduce(chooseOption, preset(range))
export const defaultSpec = factorySpec(defaultConfiguration)
