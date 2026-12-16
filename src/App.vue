<script setup lang="ts">
import { computed, onBeforeUnmount, shallowRef, useTemplateRef } from 'vue'
import ShowroomHeader from './components/ShowroomHeader.vue'
import ViewControls from './components/ViewControls.vue'
import FinishPicker from './components/FinishPicker.vue'
import { views, type Mode } from './camera'
import { initialColors, type Part, type Selection } from './finishes'
import { useViewer } from './use-viewer'

// AI modified: Vue owns one configuration for all cameras, including URL presets.
const params = new URLSearchParams(location.search)
const entry = params.get('mode')
const mode = shallowRef<Mode>(entry === 'cabin' || entry === 'space' ? entry : 'exterior')
const part = shallowRef<Part>(mode.value === 'exterior' ? 'paint' : 'leather')
const choices = shallowRef(initialColors(params))
const angle = shallowRef(0)
const lights = shallowRef(true)
const view = computed(() => views[mode.value][angle.value])
const canvas = useTemplateRef<HTMLCanvasElement>('car')
const { isReady, status, spinning, reset, toggleSpin, save } = useViewer({ canvas, view, choices, lights })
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
  choices.value = { ...choices.value, [part.value]: choice }
}
function toggleLights() {
  lights.value = !lights.value
  notify(lights.value ? '车灯已开启' : '车灯已关闭')
}
</script>

<template>
  <main
    aria-label="小米 YU7 配色体验"
    :aria-busy="!isReady"
    :class="{ inside: !!view.eye }"
    :data-view="view.title"
  >
    <div id="studio">
      <canvas
        ref="car"
        id="car"
        tabindex="0"
        role="img"
        aria-label="小米 YU7 三维模型，拖动旋转，滚轮或双指缩放，也可使用方向键和加减键"
      />
    </div>
    <ShowroomHeader
      :mode="mode"
      :inert="!isReady"
      @mode="changeMode"
      @save="save(choices[part].color)"
      @notice="notify"
    />
    <div v-if="!isReady" id="loading" role="status"><i v-if="!status" />{{ status || '正在加载 YU7' }}</div>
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
      <FinishPicker :part="part" :choices="choices" @part="part = $event" @select="select" />
    </ViewControls>
    <span id="message" role="status">{{ message }}</span>
  </main>
</template>
