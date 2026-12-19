<script setup lang="ts">
import { computed } from 'vue'
import { palettes, type Part, type Selection } from '../configurator'

const props = defineProps<{ part: Part; choices: Selection; active: boolean }>()
const emit = defineEmits<{ part: [part: Part]; select: [choice: Selection[Part]] }>()
const parts = computed<Part[]>(() => (props.part === 'leather' ? ['leather'] : ['paint', 'wheels']))
const current = computed(() => props.choices[props.part])
const isCustom = computed(() => current.value.name === '自定义')

function pickCustom(event: Event) {
  const input = event.currentTarget
  if (input instanceof HTMLInputElement) emit('select', { name: '自定义', color: input.value })
}
</script>

<template>
  <!-- AI modified: legacy colour swatches only override the selected material. -->
  <div id="finish">
    <div id="parts" role="group" aria-label="自由配色">
      <span>自选色</span>
      <button
        v-for="key in parts"
        :key="key"
        :data-part="key"
        :aria-pressed="key === part"
        :disabled="parts.length === 1"
        @click="emit('part', key)"
      >
        {{ palettes[key].title }}
      </button>
    </div>
    <div id="swatches" role="group" aria-label="自定义配色">
      <button
        v-for="(color, name) in palettes[part].colors"
        :key="name"
        :title="name"
        :aria-label="name"
        :style="{ '--finish': color }"
        :aria-pressed="active && current.name === name"
        @click="emit('select', { name, color })"
      />
      <label id="custom" title="自定义颜色" :class="{ selected: isCustom }">
        <svg viewBox="0 0 20 20"><path d="M10 3v14M3 10h14" /></svg>
        <input type="color" aria-label="自定义颜色" :value="current.color" @input="pickCustom" />
      </label>
    </div>
  </div>
</template>
