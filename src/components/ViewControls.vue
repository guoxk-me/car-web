<script setup lang="ts">
import type { Mode, View } from '../configurator'

defineProps<{ mode: Mode; view: View; lights: boolean; spinning: boolean }>()
const emit = defineEmits<{ step: [offset: number]; spin: []; lights: []; reset: [] }>()
</script>

<template>
  <footer>
    <div id="angles" role="group" aria-label="切换视角">
      <button id="previous" @click="emit('step', -1)" aria-label="上一视角" title="上一视角">
        <svg viewBox="0 0 24 24"><path d="m14 6-6 6 6 6" /></svg>
      </button>
      <span id="angle" aria-live="polite">{{ view.title }}</span>
      <button id="next" @click="emit('step', 1)" aria-label="下一视角" title="下一视角">
        <svg viewBox="0 0 24 24"><path d="m10 6 6 6-6 6" /></svg>
      </button>
    </div>
    <slot />
    <div class="tools">
      <button
        id="lights"
        v-if="mode === 'exterior'"
        :aria-pressed="lights"
        @click="emit('lights')"
        aria-label="车灯"
        title="车灯"
      >
        <svg viewBox="0 0 24 24">
          <path
            d="M19 5.1C15 5 9 7.2 9 12s6 7 10 6.9c2.7 0 2.7-13.8 0-13.8ZM1.8 8l4-1.3m-4 6 4-1.3m-4 6 4-1.3"
          />
        </svg>
      </button>
      <button
        id="spin"
        v-if="!view.eye"
        @click="emit('spin')"
        aria-label="自动环绕"
        title="自动环绕"
        :aria-pressed="spinning"
      >
        <svg viewBox="0 0 24 24">
          <path
            d="M15.5 5.4C20 6.1 23 8.1 23 10.8c0 3.6-4.7 6.3-11 6.3s-11-2.7-11-6.3c0-2.7 3.4-4.8 7.8-5.5M9 1.9 12.5 5 9 8.6"
          />
          <path d="M9 13.5 12.5 17 9 20.5" />
        </svg>
      </button>
      <button id="reset" @click="emit('reset')" aria-label="重置视角" title="重置视角">
        <svg viewBox="0 0 24 24"><path d="M3.7 10a8.45 8.45 0 1 1 1.2 7M3.7 4v6h6" /></svg>
      </button>
    </div>
  </footer>
</template>
