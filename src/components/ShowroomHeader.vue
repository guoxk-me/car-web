<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, shallowRef } from 'vue'
import type { Mode } from '../configurator'
import { editions, type Edition } from '../options'

defineProps<{ mode: Mode; edition: Edition; isDark: boolean }>()
const emit = defineEmits<{ mode: [mode: Mode]; trim: [trim: string]; environment: []; save: []; notice: [message: string] }>()
const modes = { exterior: '外观', cabin: '内饰', space: '空间' } satisfies Record<Mode, string>
const canFullscreen = document.fullscreenEnabled
const isFullscreen = shallowRef(Boolean(document.fullscreenElement))
const fullscreenTitle = computed(() => (isFullscreen.value ? '退出全屏' : '全屏'))

// AI modified: Escape can also end fullscreen outside Vue's button handler.
function syncFullscreen() {
  isFullscreen.value = Boolean(document.fullscreenElement)
}
onMounted(() => document.addEventListener('fullscreenchange', syncFullscreen))
onBeforeUnmount(() => document.removeEventListener('fullscreenchange', syncFullscreen))
async function toggleFullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  } catch {
    emit('notice', '当前窗口不支持全屏')
  }
}
</script>

<template>
  <header>
    <div class="brand">
      <svg aria-label="小米 YU7" viewBox="0 0 145 34" role="img">
        <path fill="#ff6700" d="M17 0C3 0 0 3 0 17s3 17 17 17 17-3 17-17S31 0 17 0" />
        <path
          fill="white"
          d="M6.6 10h9.1c3.85 0 5.7 1.81 5.7 5.71V24h-3.1v-7.94c0-2.19-.85-3.04-3.1-3.04H9.7V24H6.6zm5.87 5.73h3V24h-3zM24.2 10h3.15v14H24.2z"
        />
        <g fill="currentColor" transform="translate(45,6) skewX(-15)">
          <path d="M4 0h8.2l6.1 8.2L27.6 0h9.6L21.6 13.54V22H14v-8.26z" />
          <path d="M39 0h7.6v13.5q0 2.8 3 2.8H61q3 0 3-2.8V0h7.6v14q0 8-8.5 8H47.5Q39 22 39 14Z" />
          <path d="M75.6 0H102v5l-15.7 17h-9.1L92.4 5.7H75.6Z" />
        </g>
      </svg>
      <!-- AI modified: the displayed edition is the active trim, independent of the camera. -->
      <label class="selector trim">
        {{ edition.title }}
        <select id="trim" :value="edition.trim" aria-label="车型版本" @change="emit('trim', ($event.target as HTMLSelectElement).value)">
          <option v-for="entry in editions" :key="entry.trim" :value="entry.trim">
            {{ entry.year }} · {{ entry.title }}
          </option>
        </select>
      </label>
    </div>
    <nav aria-label="选择展示空间">
      <button
        v-for="(label, key) in modes"
        :key="key"
        :data-mode="key"
        :aria-pressed="mode === key"
        @click="emit('mode', key)"
      >
        {{ label }}
      </button>
    </nav>
    <div class="actions">
      <!-- AI modified: retain the same camera for a direct daylight and studio comparison. -->
      <button
        id="environment" :aria-pressed="isDark" aria-label="暗棚模式"
        :title="isDark ? '切换至户外日光' : '切换至暗棚'" @click="emit('environment')"
      >
        <svg v-if="isDark" viewBox="0 0 24 24"><path d="M20.6 14A9 9 0 0 1 10 3.4 9 9 0 1 0 20.6 14Z" /></svg>
        <svg v-else viewBox="0 0 24 24">
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.5 1.5m11.2 11.2 1.5 1.5M4.9 19.1l1.5-1.5M17.6 6.4l1.5-1.5" />
        </svg>
        <span>{{ isDark ? '暗棚' : '日光' }}</span>
      </button>
      <button id="save" @click="emit('save')" aria-label="保存图片" title="保存图片">
        <svg viewBox="0 0 24 24">
          <path
            d="M4 6.7h3l1.6-2.5h6.8L17 6.7h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2Z"
          />
          <circle cx="12" cy="13" r="4" />
        </svg>
        <span>保存图片</span>
      </button>
      <button
        id="fullscreen"
        v-if="canFullscreen"
        :aria-label="fullscreenTitle"
        :title="fullscreenTitle"
        :aria-pressed="isFullscreen"
        @click="toggleFullscreen"
      >
        <svg viewBox="0 0 24 24"><path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5" /></svg>
      </button>
    </div>
  </header>
</template>
