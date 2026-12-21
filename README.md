# Car Web · 汽车 3D 配置器

这是一个由 Vue 3、TypeScript 和 Vite 构建的单页应用。Three.js 在浏览器中渲染小米 YU7，使用时需要 WebGL 2。[car-model](https://github.com/guoxk-me/car-model) 单独维护 Blender 工程、导出工具和成品 GLB。这里通过 `model` 子模块锁定建模仓库的一次提交，日常前端开发不需要 Blender。

## 本地启动

首次克隆时一并拉取模型子模块。项目在 Node.js 26 和 npm 11 下验证。

```sh
git clone --recurse-submodules https://github.com/guoxk-me/car-web.git
cd car-web
npm ci
npm run dev
```

打开终端显示的开发地址，默认是 `http://localhost:5173/`。修改 `src/` 中的 Vue 组件或样式后，Vite 会自动更新页面。Vue 挂载界面后会并行加载渲染器和模型，模型下载失败时可在页面中重试。

## 构建和部署

```sh
npm test
npm run preview
```

`npm test` 先做类型检查和生产构建，再启动临时 HTTP 服务，用本机 Chrome 在 `/car/` 路径验证 14 个视角、六组车型的车内外与选装联动、配色、车灯、图片导出、触控、模型文件一致性及下载失败后的重试。`npm run preview` 用于在本机手动检查刚生成的生产版本。

只需生成网站时执行 `npm run build`。部署流程中先拉取子模块并执行 `npm ci`，然后将 **`dist/` 里的全部文件** 发布到静态站点根目录或 `/car/` 等子目录。保留 `assets/` 目录结构，设置 `index.html` 为默认首页，确保服务器可通过 HTTP 或 HTTPS 返回 `.glb` 文件。部署后无需运行 Node.js 或 Blender。

| 命令 | 用途 |
| --- | --- |
| `npm run dev` | 启动 Vue 开发服务器 |
| `npm run typecheck` | 严格检查 TypeScript 和 Vue 模板 |
| `npm run build` | 类型检查后生成网站 `dist/` |
| `npm run build:offline` | 单独导出可双击打开的 `car.html`，保留现有 `dist/` |
| `npm run test:offline` | 导出并验证离线版，检查是否发起了外部网络请求 |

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
npm test
git add model
git commit -m "更新车型模型版本"
```

前端 Git 历史只记录子模块提交号。切换前端版本后，执行 `git submodule update --init --recursive` 同步对应的模型。如果移动了本地仓库位置，可用 `git submodule sync --recursive` 更新本机的子模块来源。

## 源码位置

- `src/App.vue` 组合配置器，管理当前模式、视角和配色。
- `src/components/` 下的 ShowroomHeader、FactoryPicker、ExtraOptions、FinishPicker 和 ViewControls 负责车型版本、原厂选配、选装面板、自选配色和视角控制。
- `src/configurator.ts` 定义视角、调色板和链接参数的初始配色。
- `src/use-viewer.ts` 负责加载和重试，将 Vue 的响应式状态同步给渲染器。
- `src/viewer.ts` 按需加载 Three.js，解码模型并管理 WebGL 资源。
- `src/finishes.ts` 匹配模型材质，`src/camera.ts` 管理镜头，`src/studio.ts` 管理灯光和阴影。
- `src/options.ts` 解析原厂预选、跨版兼容项和冲突。`src/wheels.ts` 按前后轴胎规生成轮组，`src/exterior.ts` 和 `src/cabin.ts` 分别控制外饰和座舱。

## 更新原厂配置快照

日常构建直接读取 `src/yu7-options.json`。仅在更新资料时，从同级建模仓库提取选项、跨版对应关系与胎规，再对照独立三项表核验。两条命令也可以在末尾指定其他资料目录。

```sh
node tools/compile-options.mjs ../car-model/references/yu7
node tools/check-options.mjs ../car-model/references/yu7
```

六个入口共 1,217 条车漆、轮组、内饰候选，跨版本有重叠。快照中未列出的互斥目标只作提示。选装页标注「预览」的替代件没有可取消的下单依据，赛道专业套装仅供研究。

## 操作

- 默认对照车为长续航版、宝石绿、21 英寸幻刃、鸢尾紫。左上角切换车型，原厂栏切换三项配置，点「选装」查看套装、轮胎规格及适用限制。选装面板的「恢复预选」会清除自选色并恢复当前入口的快照。
- 切换车型时保留最近选择及其他兼容项。联动调整会在画面提示。重新选择某项原厂配置可取消该项的自选色。
- 选「外观」，分别更换车漆和轮毂。彩色加号会打开系统取色器。
- 选「内饰」或「空间」，调整座椅和门板配色。用左下角箭头切换驾驶台、后排、去顶整车、前后备厢等视角。
- 拖动画面旋转，滚轮或双指缩放。外观全景下，把鼠标或双指中心放在车灯、轮毂等部位再放大，可围绕该部位查看细节，最高放大到 5.2 倍。双击画面或点复位按钮恢复全景，配色保持不变。
- 画面获得键盘焦点后，方向键调整角度，加减键缩放，Home 复位。
- 右上角的日光、暗棚按钮切换光照环境，保留当前配置和镜头。车灯单独控制。在驾驶台视角点中控屏，可在当前车辆的三维缩略图和导航示意之间切换。
- 右上角相机按钮导出当前画面的 PNG，不含操作界面。环绕和车灯按钮仅在适用视角显示。

## 通过链接指定初始配置

例如，访问 `/car/?mode=cabin&leather=802e36` 会直接进入酒红色座舱。网站部署在根目录时使用 `/?mode=cabin&leather=802e36`。

参数都可省略。初始颜色用六位十六进制，省略井号。

| 参数 | 作用 | 示例 |
| --- | --- | --- |
| paint | 车身漆面 | bb192b |
| wheels | 轮毂切削面与衬色 | c5a477 |
| leather | 座椅、方向盘和门板等包覆件 | aa6441 |
| mode | 首屏 | exterior、cabin 或 space |

切换视角不会清空选择，重新载入时按链接恢复初始设置。配置保存在当前页面内存中，未接入账户或服务端存储。

本项目基于现有 YU7 展示模型制作。漆面、玻璃和座舱细节为视觉近似，配色仅供演示。网站构建只发布网页需要的资源，Blender 工程与建模脚本留在子模块内。

## 场景与反射

日光模式使用本项目通过图像生成工具制作的空庭院全景 `src/courtyard.jpg`。天空、玻璃和车漆共用这一环境。网页构建独立发布这张图片，离线构建将它嵌入 HTML。请保持此图与车型资源一起发布。暗棚模式改用程序生成的灯箱。光照、反光和玻璃透光程度根据实拍估计。

进入座舱、换配置或切换环境时，网页会重新绘制中控缩略图、内后视镜和左右外后视镜。中控显示当前配置的完整车身，左右外后视镜共用一台依次移到两侧的相机，可看到车侧和后方环境。镜面采用固定取景，转动视角时沿用最近一次画面，不能用来判断实际驾驶视野。地图与车机界面用于展示。原始车辆参考图片均不进入构建。
