<script setup lang="ts">
import { computed } from 'vue'
import { compatible, type Configuration, type FactorySpec } from '../options'

const props = defineProps<{ configuration: Configuration; spec: FactorySpec }>()
const emit = defineEmits<{ pick: [id: string]; close: []; restore: [] }>()
const edition = computed(() => props.configuration.edition)
const fitted = computed(() => props.configuration.fitted)
const kit = computed(() => edition.value.options.find(o => o.visible && ['techComfortPackage', 'outerKit'].includes(o.slot)))
const uncertainties = computed(() => [...new Set(edition.value.options.filter(o => o.unresolved.length).map(o => o.name))])
const customization = [
  { slot: 'caliperColor', id: 'caliper', label: '卡钳' },
  { slot: 'carLogo', id: 'badge', label: '车标' },
  { slot: 'autoFilm', id: 'film', label: '拉花' }
]
const switches = [
  ['techComfortPackage', 'comfort', '科技舒享套装'],
  ['outerKit', 'sport', 'GT 运动套装'],
  ['steerWheelMaterial', 'steering', '碳纤维运动方向盘'],
  ['2_BX', 'fridge', '车载冰箱'],
  ['2_YX', 'audio', '25 扬声器网罩'],
  ['2_HSJ', 'carbonMirror', '碳纤维后视镜'],
  ['scuffPlate', 'scuff', '碳纤维迎宾踏板'],
  ['puddleLight', 'puddle', '星璇迎宾灯']
]
// AI modified: show only equipment with a known on/off pair. Seat and badge dependencies stay linked.
const toggles = computed(() => switches.flatMap(([slot, id, label]) => {
  const on = edition.value.options.find(o => o.visible && o.slot === slot && o.instead)
  if (!on?.instead) return []
  const checked = fitted.value[slot].id === on.id
  return [{ id, label, checked, next: checked ? on.instead : on.id, previewOnly: on.previewOnly }]
}))
const wood = computed(() => edition.value.options.find(o => o.codes.includes('IPboard-02')))
const canUseWood = computed(() => wood.value && compatible(wood.value, fitted.value['1_NSYS']))
function changeTrim() {
  const board = props.spec.wood ? edition.value.initial.IPTrim : wood.value?.id
  if (board) emit('pick', board)
}
</script>

<template>
  <section id="equipment" aria-label="车型选装">
    <div class="equipment-title">
      <strong>{{ edition.title }} · 选装</strong>
      <button id="preset" @click="emit('restore')">恢复预选</button>
      <button id="close-extras" aria-label="收起选装" @click="emit('close')">
        <svg viewBox="0 0 24 24"><path d="m6 6 12 12m0-12L6 18"/></svg>
      </button>
    </div>
    <div class="equipment-body">
      <div class="switches">
        <label v-for="toggle in toggles" :key="toggle.id">
          <input type="checkbox" :id="toggle.id" :checked="toggle.checked" @change="emit('pick', toggle.next)" />
          {{ toggle.label }}<small v-if="toggle.previewOnly">预览</small>
        </label>
        <label v-if="wood" :class="{ unavailable: !canUseWood }">
          <input id="wood" type="checkbox" :checked="spec.wood" :disabled="!canUseWood" @change="changeTrim" />
          白蜡木饰板
        </label>
      </div>
      <div v-if="edition.trim === 'gt-custom'" class="custom-parts">
        <label v-for="entry in customization" :key="entry.slot">
          {{ entry.label }}
          <select
            :id="entry.id" :value="fitted[entry.slot].id"
            @change="emit('pick', ($event.target as HTMLSelectElement).value)"
          >
            <option
              v-for="part in edition.options.filter(o => o.slot === entry.slot && compatible(o, fitted.outerKit))"
              :key="part.id" :value="part.id"
            >{{ part.name.replace('Akebono®六活塞固定卡钳 ', '').replace('经典闪电拉花 ', '') }}</option>
          </select>
        </label>
      </div>
      <p v-if="wood && !canUseWood">白蜡木需搭配龙胆蓝或极夜黑／荧光黄。</p>
      <p v-if="edition.trim.startsWith('gt')">
        {{ spec.theme === '18' ? '赛道红联动运动座椅、碳纤维饰板，前排不配零重力。' : '已装配前排双零重力座椅。' }}
      </p>
      <p v-else-if="kit">{{ kit.name }}含{{ kit.features?.join('、') }}。</p>
      <details>
        <summary>{{ fitted['1_LG'].tires }} · 配置详情</summary>
        <p>{{ fitted['1_LG'].name }}，{{ fitted['1_NSYS'].name }}。</p>
        <p v-if="kit && edition.trim.startsWith('gt')">{{ kit.name }}含{{ kit.features?.join('、') }}。</p>
        <p v-if="toggles.some(toggle => toggle.previewOnly)">标有“预览”的选装已预选，快照列有替代件，未开放取消。</p>
        <p>预选来自选配页快照。车色、材质和装配位置按图估算。只预览可见差异，未模拟功能，不能据此确认订单。</p>
        <p>{{ edition.screenOptional ? '后排屏为选装，快照预选，未列取消项。' : '后排屏为标配。' }}
          <template v-if="edition.trim === 'standard'">中央储物盒固定，无冰箱。</template>
          <template v-else-if="edition.trim === 'long-range' || edition.trim === 'pro'">碳纤维镜盖仅装备表列出，未开放选择。</template>
          <template v-else-if="edition.trim === 'max'">副驾零重力、Nappa 绗缝座椅按快照预选固定。</template>
          <template v-else-if="edition.trim.startsWith('gt')">碳纤维镜盖和迎宾踏板已预选，未列取消项。</template>
        </p>
        <p v-if="spec.theme === '30'">龙胆蓝 Nappa 缺少专属座椅近照，分缝和皮纹为估算。</p>
        <p v-if="edition.trim.startsWith('gt')">赛道专业套装仅作研究。定制贴花、迎宾光型和车标工艺为示意。</p>
        <p v-if="uncertainties.length">部分互斥目标未列明，涉及{{ uncertainties.join('、') }}。</p>
      </details>
    </div>
  </section>
</template>
