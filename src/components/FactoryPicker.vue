<script setup lang="ts">
import { computed } from 'vue'
import { upholstery, type Configuration, type FactorySpec } from '../options'
import type { Part, Selection } from '../configurator'

const props = defineProps<{
  configuration: Configuration
  spec: FactorySpec
  part: Part
  overrides: Partial<Selection>
  open: boolean
}>()
const emit = defineEmits<{ pick: [id: string]; extras: [] }>()

// AI modified: plain selects preserve native keyboard and touch behaviour for long wheel/tyre names.
const selectors = [
  { id: 'paint', part: 'paint', slot: '1_WG', label: '原厂车漆' },
  { id: 'wheel', part: 'wheels', slot: '1_LG', label: '轮毂及轮胎' },
  { id: 'interior', part: 'leather', slot: '1_NSYS', label: '内饰主题' }
] as const
const cabin = computed(() => upholstery[props.spec.theme])
const wheel = computed(() => props.configuration.fitted['1_LG'].name
  .replace('英寸', '″').replace(' 悬浮车标', '').replace(' 车漆同色轮圈', '')
  .replace('锻造轮毂', '').replace('轮毂', '').replace(' 五辐双层 ', '').replace(' 双层锻造', '双层')
  .replace(' 低风阻幻刃', 'GT 幻刃').replace(' 长续航胎', ' · 续航').replace(' 运动胎', ' · 运动'))
function name(part: Part, original: string) {
  const custom = props.overrides[part]
  if (custom) return custom.name === '自定义' ? custom.color.toUpperCase() : custom.name
  if (part === 'wheels') return wheel.value
  if (props.spec.theme === '30' && part === 'leather') return '蓝 · Nappa'
  return original.split('（')[0].replace(' 双色', '').replace('极夜黑/荧光黄', '极夜黑黄')
}
</script>

<template>
  <div class="factory" role="group" aria-label="原厂配置">
    <label
      v-for="entry in selectors"
      :key="entry.slot"
      class="selector"
      :class="{ override: !!overrides[entry.part] }"
    >
      <i v-if="entry.id === 'paint'" :style="{ background: overrides.paint?.color ?? spec.paint }" />
      <i v-if="entry.id === 'interior'" :style="{
        background: overrides.leather?.color ?? 'linear-gradient(120deg, ' + cabin[0] + ' 53%, ' + cabin[1] + ' 54%)'
      }" />
      <span v-if="entry.id === 'wheel' && overrides.wheels" class="rim">{{ wheel.split(' · ')[0] }}</span>
      <span :id="entry.part === part ? 'choice' : undefined">{{ name(entry.part, configuration.fitted[entry.slot].name) }}</span>
      <select
        :id="entry.id"
        :aria-label="entry.label"
        :value="overrides[entry.part] ? '' : configuration.fitted[entry.slot].id"
        @change="emit('pick', ($event.target as HTMLSelectElement).value)"
      >
        <option v-if="overrides[entry.part]" value="" disabled>自选色 · {{ name(entry.part, '') }}</option>
        <option
          v-for="option in configuration.edition.options.filter(o => o.slot === entry.slot && o.visible)"
          :key="option.id" :value="option.id"
        >{{ option.name }}</option>
      </select>
    </label>
    <button id="extras" aria-controls="equipment" :aria-expanded="open" @click="emit('extras')">
      <svg viewBox="0 0 24 24">
        <path d="M3 7h5m4 0h9M3 17h9m4 0h5"/><circle cx="10" cy="7" r="2.3"/><circle cx="14" cy="17" r="2.3"/>
      </svg>
      选装
    </button>
  </div>
</template>
