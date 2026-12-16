# Car Web · 汽车 3D 配置器

当前展示车型为小米 YU7。前端采用 Vue 3、TypeScript、Vite 和 Three.js。[car-model](https://github.com/guoxk-me/car-model) 单独维护 Blender 工程、导出工具和成品 GLB。这里通过 `model` 子模块锁定建模仓库的一次提交，日常前端开发不需要 Blender。

## 本地启动

首次克隆时一并拉取模型子模块。项目在 Node.js 26 和 npm 11 下验证。

```sh
git clone --recurse-submodules https://github.com/guoxk-me/car-web.git
cd car-web
npm ci
npm run dev
```

- `npm run typecheck` 对 TypeScript 和 Vue 模板执行严格检查。
- `npm run build` 生成网站目录 `dist/` 和可双击打开的 `car.html`。网站资源采用相对路径，可放入子目录。
- `npm test` 在构建完成后使用本机 Chrome 验证离线版及网站版，包括 12 个视角、换色、车灯、图片导出、触控及 GLB 与子模块的一致性。
- `npm run preview` 在本地查看生产构建。

## 模型子模块

`.gitmodules` 中的 `../car-model` 相对于前端仓库的来源地址解析。递归克隆后，`car-web/model/` 已包含建模仓库的工作副本。仅在需要单独维护模型时，才需另外克隆同级目录 `car-model/`。

```text
car-model/            Blender 工程、导出和压缩脚本
car-web/              Vue 配置器
  model/              Git 子模块，指向 car-model 的特定提交
    assets/yu7.glb    网页使用的模型
```

若从可信的本地目录复制项目，在两个仓库的上级目录执行以下命令。文件协议仅对本条命令启用。

```sh
git -c protocol.file.allow=always clone --recurse-submodules ./car-web ./car-web-copy
```

已有检出如缺少模型，请在 `car-web` 目录执行 `git submodule update --init --recursive`。本地仓库来源为文件路径时，在可信目录中使用 `git -c protocol.file.allow=always submodule update --init --recursive`。

## 更新模型版本

1. 在独立的 `car-model` 中编辑并保存 `xiaomi-yu7.blend`，按 [建模说明](https://github.com/guoxk-me/car-model#修改小米-yu7-模型) 导出模型并提交。更新前端前，先确保该提交已推送到建模仓库。
2. 回到 `car-web`，确认 `git -C model status --short` 为空，再选定要引用的提交。以下示例使用建模仓库的 main 分支。

```sh
git -C model fetch origin main
git -C model switch --detach FETCH_HEAD
git diff --submodule=log
npm run build
npm test
git add model
git commit -m "更新车型模型版本"
```

前端 Git 历史只记录子模块提交号。切换前端版本后，执行 `git submodule update --init --recursive` 同步对应的模型。如果移动了本地仓库位置，可用 `git submodule sync --recursive` 更新本机的子模块来源。

## 源码位置

- `src/App.vue` 组合配置器，管理当前模式、视角和配色。
- `src/components/` 下的 ShowroomHeader、FinishPicker 和 ViewControls 负责导航、配色和视角控制。
- `src/use-viewer.ts` 加载 `model/assets/yu7.glb` 并管理 WebGL 生命周期。
- `src/finishes.ts` 定义配色及材质匹配，`src/camera.ts` 管理镜头，`src/studio.ts` 管理灯光和阴影。

## 操作

- 选「外观」，分别更换车漆和轮毂。彩色加号会打开系统取色器。
- 选「内饰」或「空间」，调整座椅和门板配色。用左下角箭头切换驾驶台、后排、去顶整车、前后备厢等视角。
- 拖动画面旋转，滚轮或双指缩放。外观全景下，把鼠标或双指中心放在车灯、轮毂等部位再放大，可围绕该部位查看细节，最高放大到 5.2 倍。双击画面或点复位按钮恢复全景，配色保持不变。
- 画面获得键盘焦点后，方向键调整角度，加减键缩放，Home 复位。
- 右上角相机按钮导出当前画面的 PNG，不含操作界面。环绕和车灯按钮仅在适用视角显示。

## 嵌入网站

把 `dist/` 下的文件放在网站同一静态目录，例如 `/car/`。在现有网页或 Vue 模板中加入以下内容。

```html
<iframe
  title="汽车 3D 配置器"
  src="/car/index.html?paint=04794c&amp;wheels=e1e5e9&amp;leather=ddceb8&amp;mode=exterior"
  style="display:block;width:100%;height:85dvh;min-height:520px;border:0"
  allowfullscreen
></iframe>
```

参数都可省略。初始颜色用六位十六进制，省略井号。

| 参数 | 作用 | 示例 |
| --- | --- | --- |
| paint | 车身漆面 | bb192b |
| wheels | 轮毂切削面与衬色 | c5a477 |
| leather | 座椅、方向盘和门板等包覆件 | aa6441 |
| mode | 首屏 | exterior、cabin 或 space |

也可以用 `/car/index.html?mode=cabin&leather=802e36` 直接进入酒红色座舱。切换视角不会清空选择，重新载入时按链接恢复初始设置。本示例没有账户、订单或服务端存储。网站版要经 HTTP 或 HTTPS 访问，离线使用请打开根目录下的 `car.html`。

本项目基于现有 YU7 展示模型制作。漆面、玻璃和座舱细节为视觉近似，配色仅供演示。网站构建只发布网页需要的资源，Blender 工程与建模脚本留在子模块内。
