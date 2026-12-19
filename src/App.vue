<script setup lang="ts">
import { computed, onBeforeUnmount, shallowRef, useTemplateRef } from 'vue'
import ShowroomHeader from './components/ShowroomHeader.vue'
import ViewControls from './components/ViewControls.vue'
import FinishPicker from './components/FinishPicker.vue'
import FactoryPicker from './components/FactoryPicker.vue'
import ExtraOptions from './components/ExtraOptions.vue'
import {
  chooseEdition, chooseOption, coreSlots, defaultConfiguration, factorySpec, preset, upholstery,
  type Configuration, type CoreSlot
} from './options'
import { initialColors, views, type Mode, type Part, type Selection } from './configurator'
import { useViewer } from './use-viewer'

// AI modified: Vue owns one configuration for all cameras, including URL presets.
const params = new URLSearchParams(location.search)
const entry = params.get('mode')
const mode = shallowRef<Mode>(entry === 'cabin' || entry === 'space' ? entry : 'exterior')
const part = shallowRef<Part>(mode.value === 'exterior' ? 'paint' : 'leather')
const configuration = shallowRef(defaultConfiguration)
const extrasOpen = shallowRef(false)
const edition = computed(() => configuration.value.edition)
const fitted = computed(() => configuration.value.fitted)
const parts = { '1_WG': 'paint', '1_LG': 'wheels', '1_NSYS': 'leather' } satisfies Record<CoreSlot, Part>

// AI modified: preserve legacy colour links as explicit overrides without changing the underlying hardware.
const linked = initialColors(params)
const overrides = shallowRef<Partial<Selection>>({})
for (const key of Object.values(parts)) {
  if (/^[0-9a-f]{6}$/i.test(params.get(key) ?? '')) overrides.value[key] = linked[key]
}
const spec = computed(() => ({
  ...factorySpec(configuration.value),
  customPaint: !!overrides.value.paint,
  customWheels: !!overrides.value.wheels,
  customLeather: !!overrides.value.leather
}))
const choices = computed<Selection>(() => ({
  paint: { name: fitted.value['1_WG'].name, color: spec.value.paint },
  wheels: { name: fitted.value['1_LG'].name, color: '#d4d7da' },
  leather: { name: fitted.value['1_NSYS'].name, color: upholstery[spec.value.theme][0] },
  ...overrides.value
}))
const angle = shallowRef(0)
const lights = shallowRef(true)
// AI modified: the inspection lighting is independent of the vehicle's lights and equipment.
const isDark = shallowRef(false)
const view = computed(() => views[mode.value][angle.value])
const canvas = useTemplateRef<HTMLCanvasElement>('car')
const { isReady, loadError, spinning, retry, reset, toggleSpin, save } = useViewer({
  canvas, view, choices, lights, isDark, spec
})
const message = shallowRef('')
let timer: number | undefined
function notify(text: string) {
  message.value = text
  window.clearTimeout(timer)
  timer = window.setTimeout(() => {
    message.value = ''
  }, 2200)
}
onBeforeUnmount(() => window.clearTimeout(timer))
function changeMode(next: Mode) {
  extrasOpen.value = false
  if (next === mode.value && angle.value === 0) reset()
  mode.value = next
  part.value = next === 'exterior' ? 'paint' : 'leather'
  angle.value = 0
}
function step(offset: number) {
  const total = views[mode.value].length
  angle.value = (angle.value + offset + total) % total
}
function select(choice: Selection[Part]) {
  overrides.value = { ...overrides.value, [part.value]: choice }
}

function install(next: Configuration, pickedId?: string) {
  const adjusted: string[] = []
  const installed = factorySpec(next)
  message.value = ''
  const custom = { ...overrides.value }
  for (const slot of coreSlots) {
    const option = next.fitted[slot]
    const changed = option.key !== fitted.value[slot].key
    if (changed || option.id === pickedId) delete custom[parts[slot]]
    if (changed && option.id !== pickedId) adjusted.push(option.name.replace('英寸', '″').replace('轮毂', '').replace(/（.+）/, ''))
  }
  if (spec.value.wood && !installed.wood && installed.theme !== '18') {
    if (!pickedId || pickedId !== next.fitted.IPTrim?.id) adjusted.push(next.fitted.IPTrim?.name ?? '取消白蜡木')
  }
  if (installed.theme === '18' && spec.value.theme !== '18') {
    adjusted.push('运动座椅及碳纤维饰板，取消双零重力')
  }
  if (spec.value.badge !== installed.badge && next.edition.trim === 'gt' && fitted.value.carLogo) {
    adjusted.push(next.fitted.carLogo.name)
  }
  // AI modified: a carried option can become fixed equipment in another trim, e.g. the speaker grilles.
  for (const slot of configuration.value.overrides) {
    if (next.overrides.includes(slot) || slot === 'IPTrim' || slot === 'carLogo') continue
    const previous = fitted.value[slot]
    if (slot === 'autoFilm' && !spec.value.film) continue
    if (previous.codes.length && previous.codes.every(code => installed.features.includes(code))) continue
    if (previous.main) adjusted.push('取消' + previous.name)
    else if (slot === '2_YX' && installed.features.includes('Speaker-02')) adjusted.push('25 扬声器')
    else if (next.fitted[slot]?.visible) adjusted.push(next.fitted[slot].name)
  }
  configuration.value = next
  overrides.value = custom
  if (adjusted.length) notify('已同步调整 · ' + adjusted.join('、'))
}
function choose(id: string) {
  install(chooseOption(configuration.value, id), id)
}
function restorePreset() {
  configuration.value = preset(edition.value)
  overrides.value = {}
  extrasOpen.value = false
  notify('已恢复' + edition.value.title + '预选配置')
}
function toggleLights() {
  lights.value = !lights.value
  notify(lights.value ? '车灯已开启' : '车灯已关闭')
}
</script>

<template>
  <main
    aria-label="汽车 3D 配置器"
    :aria-busy="!isReady"
    :class="{ night: isDark, inside: !!view.eye, configuring: extrasOpen }"
    :data-trim="edition.trim"
    :data-paint="fitted['1_WG'].id"
    :data-wheel="fitted['1_LG'].id"
    :data-interior="fitted['1_NSYS'].id"
    @keydown.esc="extrasOpen = false"
    :data-view="view.title"
  >
    <div id="studio" @pointerdown="extrasOpen = false">
      <canvas
        ref="car"
        id="car"
        tabindex="0"
        role="img"
        aria-label="小米 YU7 三维模型，拖动旋转，滚轮或双指缩放，也可使用方向键和加减键"
      />
    </div>
    <ShowroomHeader
      :edition="edition"
      :is-dark="isDark"
      @environment="isDark = !isDark"
      @trim="install(chooseEdition(configuration, $event))"
      :mode="mode"
      :inert="!isReady"
      @mode="changeMode"
      @save="save(choices[part].color)"
      @notice="notify"
    />
    <div v-if="loadError" id="loading" role="alert">
      <span>{{ loadError }}</span>
      <button type="button" @click="retry">重新加载</button>
    </div>
    <div v-else-if="!isReady" id="loading" role="status"><i aria-hidden="true" />正在加载车型</div>
    <ViewControls
      :inert="!isReady"
      :mode="mode"
      :view="view"
      :lights="lights"
      :spinning="spinning"
      @step="step"
      @lights="toggleLights"
      @spin="toggleSpin"
      @reset="reset"
    >
      <div id="choices">
        <FactoryPicker
          :configuration="configuration" :spec="spec" :overrides="overrides" :part="part"
          :open="extrasOpen" @pick="choose" @extras="extrasOpen = !extrasOpen"
        />
        <FinishPicker
          :part="part" :choices="choices" :active="!!overrides[part]"
          @part="part = $event" @select="select"
        />
      </div>
    </ViewControls>
    <ExtraOptions
      v-if="extrasOpen" :configuration="configuration" :spec="spec"
      @pick="choose" @close="extrasOpen = false" @restore="restorePreset"
    />
    <span id="message" role="status">{{ message }}</span>
  </main>
</template>
