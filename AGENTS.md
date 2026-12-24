# BLSPAM Agent Guide

Bilibili-Live-Spamer (BLSPAM)：基于 Vue 3 + Pinia + Naive UI + TypeScript + Vite (`vite-plugin-monkey`) 的 B 站直播独轮车 Tampermonkey 用户脚本（匹配 `*://live.bilibili.com/*`）。

## 常用命令

包管理器锁定为 `pnpm`（Corepack）。项目当前无自动化测试，改动后至少完成类型检查与构建验证：

- `pnpm dev`：启动 Vite 开发服务器（配合 Tampermonkey 实时调试）
- `pnpm exec vue-tsc -b`：严格 TypeScript + Vue 类型检查（**`pnpm build` 不含类型检查，改动后务必手动执行**）
- `pnpm build`：构建并压缩用户脚本（输出 `dist/bilibili-live-spamer.user.js` 与 `.min.user.js`）
- `pnpm format`：按 `.prettierrc.json` 格式化 `src/`（4 空格、无分号、单引号、无尾逗号、行宽 100）

## 架构概览

- **入口与模块编排**（`src/main.ts`、`src/modules/loader.ts`）：
  - `unsafeWindow.onload` 挂载 Vue 应用至 `#BLSPAM` 并调用 `loadModules()`。
  - `loadModules()` 负责单例管理（`moduleInstances`）与分阶段启动：
    1. 注册各 Spamer 控制器与更新检测到 `useModuleStore`；在重试循环外启动 `Default_RoomPresence`（跨标签页心跳同步）。
    2. 运行 `src/modules/default`（`Default_Cookies`、`Default_UserInfo`），失败最多重试 2 次（间隔 2s）。
    3. 按 3 阶段加载功能模块：阶段 1 并行初始化 `TextSpamer` / `FavoritesSpamer` / `EmotionSpamer` / `DanmakuModules` -> 阶段 2 `SaveSpamerStatus` 恢复房间运行态 -> 阶段 3 非阻塞、错误隔离地执行 `AutoCheckUpdate`。
- **宿主适配层**（`src/adapters/biliDom.ts`）：所有 B 站直播间 DOM 选择器、弹幕节点解析、`MutationObserver` 与页面注入逻辑均收口于此。
- **状态管理**（`src/stores/`）：
  - `useBiliStore`：运行时 Cookie、登录态、表情包与主播信息；**统一通过 `currentRoomId` 读取当前房间号**。
  - `useModuleStore`：分离持久化配置 `moduleConfig`（防抖 350ms 写 `GM_setValue('modules')`）与单页运行态 `runningState`；持有 `SPAMER_MODES` 元数据与控制器注册表（消除 store 与 module 循环依赖）。
  - `useUIStore`：持久化 `uiConfig`（`GM_setValue('ui')`）、跨标签页房间状态 `roomInfo`，监听 `<html lab-style>` 同步亮暗主题。
- **业务模块**（`src/modules/`）：
  - 所有模块继承 `BaseModule`，并通过构造函数可选 `deps` 暴露依赖注入接缝。
  - `Spamer/*` 复用 `SpamScheduler`（generation 防竞态与定时器泄漏）、`textDanmakuHelper`、`sendWithFeedback`；启动前需校验 `roomid` 与发送内容非空。
  - `biliApi.ts` 绑定 `createBiliAPI` 与 `bili_jct` 读取器，保持 `src/utils/` 不逆向依赖 `stores/`。
- **视图与工具**（`src/components/`、`src/utils/`）：
  - 视图层只通过 `useModuleStore` 的 `startSpamer` / `stopSpamer` / `checkUpdate` 触发动作，不直接实例化模块。
  - 弹幕字数统计与切分统一使用 `src/utils/danmaku`（`Intl.Segmenter` 按字素切分，emoji 计 2 字符）。

## 关键约束与避坑

- **持久化字段白名单与分键机制**：`mergeConfigs()`（`src/utils/storage/moduleSync.ts`）以 `defaultValues.ts` 的键为单一来源递归过滤配置（空对象 `{}` 视为动态字典，如 `msgByRoom`）。跨标签存储统一收口于 `src/utils/storage/gmChannel.ts` 与 `crossTab.ts`，`modules` 按声明式 `SPLIT_DOMAIN_SPECS` 拆分为核心键 `modules` 及 5 个独立子键（`modules:textSpam:msgByRoom`、`modules:emotionSpam:msgByRoom`、`modules:quickSend:itemsByRoom`、`modules:setting:sendCoordinator`、`modules:setting:saveSpamerStatusList`），支持幂等旧数据迁移、三向合并、`pagehide` 落盘与 `onScopeDispose` 清理。新增或修改核心持久化字段只需同步更新 `src/types/MonkeyStorage.d.ts` 与 `src/utils/storage/defaultValues.ts` 即可自动持久化与跨标签同步；仅当新增独立分键领域时才需更新 `STORAGE_KEYS` 与 `SPLIT_DOMAIN_SPECS`。
- **Userscript 配置**：GM API 从虚拟模块 `'$'` 导入；新增外部请求域名需同步加入 `vite.config.ts` 的 `userscript.connect`；`vue`、`pinia`、`naive-ui`、`axios`、`lodash` 已在 `build.externalGlobals` 外置到 jsDelivr CDN。
- **主题与离散通知**：弹窗/通知统一使用 `useDiscreteAPI()` 单例（`src/utils/ui/discreteApi.ts`），配色复用 `BILI_PALETTE`（`src/utils/ui/theme.ts`），不要重复调用 `createDiscreteApi`。
- **宿主 DOM 与监听清理**：向 B 站动态节点挂载 Vue VNode（如 `danmakuModules.ts`）时，节点卸载须调用 `render(null, container)`；自定义 `MutationObserver` 与 `GM_addValueChangeListener` 需提供清理路径。
- **编码与 TS 规范**：路径别名 `@/*` 指向 `src/*`；SVG 组件导入使用 `?component`；启用了 `strict`、`noUnusedLocals`、`noUnusedParameters`。

## Git 协作

- 日常开发与 PR 目标分支均为 `dev`。
- 提交信息遵循 Conventional Commits（如 `feat(ui): ...`、`fix: ...`、`refactor: ...`）。
- 推送 `src/**` 变更到 `main` 会触发 `.github/workflows/build.yaml` 自动构建并按 `package.json` 的 `version` 发布 Release。
