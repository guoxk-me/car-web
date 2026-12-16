import { existsSync } from 'node:fs'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// AI modified: detect an uninitialized submodule before the browser requests the vehicle.
if (!existsSync('model/assets/yu7.glb')) {
  throw new Error('缺少 YU7 模型。请按 README 的本地或远程方式初始化 model 子模块。')
}

export default defineConfig({
  plugins: [vue()],
  base: './',
  build: {
    license: { fileName: 'licenses.md' }
  }
})
