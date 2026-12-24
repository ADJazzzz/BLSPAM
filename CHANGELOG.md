## NEXT_VERSION

### 新增

- 收藏夹独轮车新增「时间限制」设置，到点自动停止
- 文字独轮车改为按房间独立保存发送内容预设（`msgByRoom`），避免多房间挂车或自动恢复状态时互相串词
- 新增「活跃直播间」面板，实时列出所有活跃标签页的直播间及运行模式，支持跨标签远程停止单个直播间或一键停止全部独轮车（开启开关保持时同步清理）
- 新增「全局最小发送间隔协调」功能（默认开启，最小间隔 2 秒，可在全局设置中开关与调整），文字、表情、收藏夹独轮车及多标签页发送弹幕时自动排队错峰，避免触发 B 站账号级发弹幕 CD
- 弹幕+1「直接渲染模式」新增大表情弹幕支持，自动按当前账号权限过滤并仅对有权限发送的大表情在右侧直接渲染 +1 按钮（仅支持直接渲染模式）
- 新增独立「快捷发送」管理页面，按房间独立保存并支持自由排序，可统一添加收藏夹文案与有权限的大表情，在聊天输入框正上方显示可折叠的一键单次发送快捷条（自动接入全局发送协调器错峰）

### 调整

- 弹幕+1和弹幕复制的菜单模式适配B站新版直播间样式（支持浅色与深色三态悬停效果）
- 优化弹幕自动分割逻辑：将 `[...]` 文本表情作为不可分割单元避免卡边界截断，并优先在标点或空格处断句
- 将控制栏入口按钮抽离为独立组件并通过 Teleport 挂载，消除房间状态心跳每 5 秒全量重渲染入口按钮与弹窗的问题
- 收藏夹独轮车启动后立即发送首条弹幕，不再等待首轮发送间隔
- 优化多标签房间在线态同步：按标签页粒度上报并按房间聚合，避免同一直播间多开标签互相覆盖运行状态或关闭单标签时误删在线记录
- 重构表情独轮车页面布局并与快捷发送页复用统一表情选择器：已选表情改为支持调整循环发送顺序的圆角标签栏，表情包与大表情改为紧凑网格卡片点击勾选，并优化顶部房间状态汇总与底部参数操作栏对齐
- 统一收藏夹页面操作按钮与删除确认弹窗配色为 B 站主题色系：「发送到文字独轮车」「清除序列」改为柔和次级按钮（无序列项时禁用清除），删除确认弹窗改为珊瑚红警示配色并统一圆角按钮样式
- 快捷发送栏内容横向溢出时显示左右滚动按钮与边缘渐变提示，支持鼠标点击平滑滚动及优化滚轮横向滚动
- 拆分单体 `modules` 持久化存储并统一收口跨标签 GM 存储通道至 `src/utils/storage/`（将按房预设、快捷发送条目、全局发送协调器配置与开关保持列表分键存储，支持旧版配置懒迁移）
- 收口 `saveSpamerStatusList` 生命周期同步权至 `SaveSpamerStatus` 与 `useModuleStore`（统一监听实际 `runningState` 启停转换与保持开关切换，移除各视图、Spamer 定时回调及 `RoomPresence` 中分散的手动维护调用）
- 拆分快捷发送状态与发送锁至独立 `useQuickSendStore`（解耦 `useModuleStore` 对 `utils/ui/quickSend` 及 `utils/emotion` 的传递依赖），收敛收藏夹面板增删与跨功能级联清理至 `useModuleStore` action，并将 `getRoomTextMsg` / `setRoomTextMsg` 从 `utils/danmaku` 迁回 `useModuleStore`
- 移除导入期 `globalSendCoordinator` 单例，改为在 `loader.ts` 组合根创建并注入给各发送模块；将 `discreteApi` 主题源改为启动期注册并提供重置卸载接口（消除 `utils/ui → stores` 逆向依赖），同时为 `Storage` 增加可注入适配器接口以支持隔离测试
- 抽离共享跨标签原语模块 `src/utils/storage/crossTab.ts`（`createTabId`、`subscribeRemoteGmKey`、`addPageLifecycleListener`），由 `RoomPresence` 与 `SendCoordinator` 复用并支持 bfcache `pageshow` 恢复监听
- 分离 `loader.ts` 中的 `RunnableModule` 生命周期模块与按需服务（`QuickSender` 改为对象组合并移除空 `run()`），并删除未使用的 `updateRoomInfoItem` 导出
- 将 `moduleSync.ts` 改为由单一声明式 `SPLIT_DOMAIN_SPECS` 派生核心配置结构、监听与原地同步（消除 6 处手工字段枚举，新增核心字段仅需更新 `MonkeyStorage.d.ts` 与 `defaultValues.ts` 即可自动持久化与跨标签同步）
- 调整 `createCrossTabChannel` 为每次调用时动态解析默认存储适配器，统一由 `SendCoordinator` 与 `RoomPresence` 复用 `channel.subscribeRemote` 并移除多余的 `subscribeRemoteGmKey` 包装
- 将 `createModuleConfigSync` 改为遍历 `SPLIT_DOMAIN_SPECS` 自动生成全部子键绑定，消除第二份手工分键清单（新增分键领域仅需更新 `STORAGE_KEYS` 与 `SPLIT_DOMAIN_SPECS`）

### 修复

- 修复设置页开关或切换弹幕+1和弹幕复制「菜单/直接渲染」模式后无法即时生效及未清理已挂载节点与监听的问题（现支持免刷新切换并同步已有弹幕）
- 修复表情独轮车未校验当前可用表情权限与下架状态，导致粉丝牌/大航海过期或表情下架后仍持续发送报错的问题
- 修复文字、表情及收藏夹独轮车触发「时间限制」自动停车后未同步清理保持状态列表的问题
- 修复更新检测依赖 Release 附件顺序且未判空的问题，改为按文件名匹配 `.min.user.js` 并以 Release 页面地址兜底
- 修复从高字数上限房间切换到低字数上限房间时，历史保存的数量间隔超出当前房间弹幕上限导致发送失败的问题（现会在界面提示并在发送时自动按当前房间上限切分）
- 修复更新检测请求 GitHub API 触发 403 限流及手动检测失败无提示的问题，主源不可用时自动切换至 GitHub Release 页面备用源实时获取最新版本
- 修复首次获取直播间信息失败后重试成功时，房间号仍停留在 0 导致无法识别房间、悬浮气泡空白及功能异常的问题
- 修复多标签页并发编辑不同房间配置或开关保持状态时因全量覆盖 `modules` 导致数据静默丢失，以及修改全局最小发送间隔协调设置后其他标签页未即时生效或被回滚覆盖的问题（现支持字段级/按房三向合并与防回环跨标签同步）
- 修复关闭「保持独轮车开关状态」期间启动并经活跃直播间面板停止后，再开启保持开关会导致已停房间复活，以及输入纯换行等被模块拒绝启动的内容仍误写入幽灵保持记录的问题
- 修复收藏夹标签页编号不连续时删除当前激活标签页会错误跳转至不存在的 `name - 1` 标签页的问题（现按剩余面板位置回退至有效标签页）
- 修复 `QuickSender` 直接读取 `sendCoordinator.enable` 导致注入协调器接缝在全局开关关闭时失效，以及分段快捷发送中途关闭协调器后跳过回退延时产生 0ms 连发的问题
- 修复 `SendCoordinator` 未复用 `normalizeMinSendIntervalSec` 导致非法或过小 `minInterval`（如 `0.1`）绕过 `0.5s` 下限保护的问题，并移除 `sendCoordinator.ts` 中无消费者的重复常量与函数转导出
- 修复快捷发送栏收起后清空再重新添加快捷项时，重挂载展开态与聊天区底部留白状态失步导致遮挡弹幕的问题（折叠态改为由 `App.vue` 通过 `v-model:collapsed` 单一受控）
- 修复 `mountQuickSendBarSlot` 在 `.chat-history-panel` 被替换后未断开旧宿主监听并重绑新宿主观察目标，导致后续子节点被移除时快捷发送栏无法自动恢复挂载的问题
- 修复快捷发送页仅存失效/无权限条目时「清空本房」按钮被误禁用且缺少提示的问题，并统一移除按钮错误色为 `BILI_PALETTE.error` 及补齐 `:focus-visible` 焦点样式
- 修复从旧版单体 `modules` 升级时未先将 5 个拆分领域数据落盘迁移，导致首次修改任意核心配置后覆盖擦除全部旧版按房预设、快捷发送、协调间隔与开关保持列表的问题（现于加载与核心键写入前按缺失子键幂等迁移，绝不覆写并发新值）
- 修复 `addPageLifecycleListener` 注册 `unload` 破坏 bfcache 且在 `beforeunload` 误销毁跨标签模块的问题（现仅监听 `pagehide` 与 `pageshow`）
- 修复 `moduleConfigSync` 未接入 `pagehide` 同步落盘及 `useModuleStore` / `useQuickSendStore` 未在作用域销毁时退订清理的问题，避免 350ms 内快速刷新丢写与重复创建 Pinia 实例时的监听器/定时器泄漏

## [1.9.0](https://github.com/ADJazzzz/BLSPAM/compare/1.8.2...1.9.0) 2026-12-21

### 调整

- 独轮车面板采用B站直播间配色方案（适配浅色与深色主题）
- 重构核心模块架构：抽离模块加载器、公共调度器与B站 DOM 适配层，消除模块循环依赖，采用三阶段非阻塞加载并移除 `mitt` 依赖
- 分离单标签页运行状态与跨标签持久化配置，将收藏夹独轮车拆分为独立调度模块，并独立存储多房间在线状态

### 修复

- 修复停止/重启独轮车时定时器未清理导致的重复并发发送与定时限制误停问题
- 修复同时运行文字独轮车与收藏夹独轮车时定时器互相覆盖的问题
- 修复独轮车每次发送弹幕或表情时重复创建反馈组件（`n-config-provider`）的问题
- 修复 GitHub 更新接口超时或失败时阻塞独轮车状态自动恢复的问题
- 修复初始化重试重复创建房间状态心跳/监听器，以及弹幕+1/复制功能的菜单观察者复用与节点卸载清理问题
- 修复文字/表情独轮车在内容为空时仍可被自动恢复启动的问题

## [1.8.2](https://github.com/ADJazzzz/BLSPAM/compare/1.8.1...1.8.2) 2026-12-20

- 本次更新没有实质性更新，只更新了相关依赖项及开源许可，下次更新独轮车页面将使用B站新版直播间配色

## [1.8.1](https://github.com/ADJazzzz/BLSPAM/compare/1.8.0...1.8.1) 2026-11-19

### 调整

- 适配B站直播间新版控制栏布局 [(#64)](https://github.com/ADJazzzz/BLSPAM/pull/64)

### 更新

- 主要依赖项

## [1.8.0](https://github.com/ADJazzzz/BLSPAM/compare/1.7.3...1.8.0) 2026-07-12

### 新增

- 收藏夹功能添加发送序列[(#61)](https://github.com/ADJazzzz/BLSPAM/issues/61)

### 调整

- 收藏夹取消全局时间调整，改为每个组独立时间设置
- 启用Corepack管理

### 修复

- 修复由于反馈组件导致无限生成n-config-provider的问题[(#62)](https://github.com/ADJazzzz/BLSPAM/issues/62)

### 更新

- 主要依赖项

## [1.7.3](https://github.com/ADJazzzz/BLSPAM/compare/1.7.2...1.7.3) 2026-06-13

### 调整

- 支持换行分隔弹幕[(#57)](https://github.com/ADJazzzz/BLSPAM/pull/57)

## [1.7.2](https://github.com/ADJazzzz/BLSPAM/compare/1.7.1...1.7.2) 2026-05-31

### 修复

- 修复弹幕字数统计未按B站规则计算emoji问题[(#55)](https://github.com/ADJazzzz/BLSPAM/pull/55)

## [1.7.1](https://github.com/ADJazzzz/BLSPAM/compare/1.7.0...1.7.1) 2026-05-09

### 修复

- 在新UI下，弹幕+1和复制功能的菜单模式入口问题

### 更新

- 主要依赖项（`VITE`->`8.x`）

## [1.7.0](https://github.com/ADJazzzz/BLSPAM/compare/1.6.1...1.7.0) 2026-05-05

### 新增

- 弹幕发送时间间隔随机[(#48)](https://github.com/ADJazzzz/BLSPAM/issues/48)

### 调整

- 取消独轮车状态保持的全局应用，调整为独立房间设置[(#47)](https://github.com/ADJazzzz/BLSPAM/issues/47)
- 主题检测逻辑

### 更新

- 主要依赖项

## [1.6.1](https://github.com/ADJazzzz/BLSPAM/compare/1.6.0...1.6.1) 2026-03-22

### 修复

- 当直接关闭浏览器时，不清理关闭时残留信息[(#45)](https://github.com/ADJazzzz/BLSPAM/issues/45)

## [1.6.0](https://github.com/ADJazzzz/BLSPAM/compare/1.5.0...1.6.0) 2026-03-19

### 新增

- 多房间运行提示[(#42)](https://github.com/ADJazzzz/BLSPAM/issues/42)
- 独立显示房间表情[(#43)](https://github.com/ADJazzzz/BLSPAM/issues/43)
- 独立显示所选表情[(#43)](https://github.com/ADJazzzz/BLSPAM/issues/43)

### 修复

- 在回复弹幕中+1和复制没有带上@他人[(#40)](https://github.com/ADJazzzz/BLSPAM/issues/40)
- 在直接渲染模式中复制失焦
- 在活动直播间中无法获取正确主题
- 表情独轮车页面在最后表情选择页为房间表情时，在其他直播间打开后表情选择页为空

### 调整

- 加一和复制按钮样式
- 文本输入框默认行数现在默认为`5`
- 各直播间表情独立储存
- 更新自动构建版本

### 更新

- 主要依赖项
- README文档

## [1.5.0](https://github.com/ADJazzzz/BLSPAM/compare/1.4.3...1.5.0) 2026-01-27

### 新增

- 更直接的+1和弹幕复制[(#37)](https://github.com/ADJazzzz/BLSPAM/issues/37)
- 为文字独轮车添加文本表情功能

### 调整

- 文字池独轮车现改为收藏夹，功能不变
- 独轮车的默认时间间隔改为5秒
- 整理了以前混乱的类型声明
- 解决了一些已知问题

### 更新

- 更新主要依赖项

## [1.4.3](https://github.com/ADJazzzz/BLSPAM/compare/1.4.2...1.4.3) 2025-09-03

### 新增

- 显示弹幕详情

### 调整

- 调整配置合并逻辑
- 完善更新功能

### 更新

- 更新主要依赖项

## [1.4.2](https://github.com/ADJazzzz/BLSPAM/compare/1.4.1...1.4.2) 2025-08-12

### 调整

- 现在文字独轮车最大字数限制从API获取[(#34)](https://github.com/ADJazzzz/BLSPAM/issues/34)

### 更新

- 更新主要依赖项

## [1.4.1](https://github.com/ADJazzzz/BLSPAM/compare/1.4.0...1.4.1) 2025-05-18

### 修复

- 修复非大航海弹幕但有聊天气泡框的弹幕无法+1和复制

### 更新

- 更新主要依赖项

## [1.4.0](https://github.com/ADJazzzz/BLSPAM/compare/1.3.12...1.4.0) 2025-04-28

### 新增

- 文字池内容可发送到文字独轮车[(#30)](https://github.com/ADJazzzz/BLSPAM/issues/30)

### 修复

- 修复因B站修改cookie值导致无法发出弹幕[(#31)](https://github.com/ADJazzzz/BLSPAM/issues/31)

### 更新

- 更新主要依赖项

## [1.3.12](https://github.com/ADJazzzz/BLSPAM/compare/1.3.11...1.3.12) 2025-03-01

### 调整

- 添加说明
- 现在在启动独轮车时，立即发送一次消息[(#28)](https://github.com/ADJazzzz/BLSPAM/pull/28)
- 优化发送逻辑

### 更新

- 更新主要依赖项

## [1.3.11](https://github.com/ADJazzzz/BLSPAM/compare/1.3.10...1.3.11) 2025-02-12

### 修复

- 修复版本号对比问题

## [1.3.10](https://github.com/ADJazzzz/BLSPAM/compare/1.3.9...1.3.10) 2025-02-12

### 更新

- 更新主要依赖项

### 调整

- 添加默认模块加载重试机制

## [1.3.9](https://github.com/ADJazzzz/BLSPAM/compare/1.3.8...1.3.9) 2024-09-05

### 修复

- 修复因注入过早导致控制面板错位

## [1.3.8](https://github.com/ADJazzzz/BLSPAM/compare/1.3.7...1.3.8) 2024-09-02

### 调整

- 适配B站直播新旧两种UI布局

## [1.3.7](https://github.com/ADJazzzz/BLSPAM/compare/1.3.6...1.3.7) 2024-08-22

### 调整

- 适配B站直播新UI ~~（还在旧版UI的同学请勿更新）~~

## [1.3.6](https://github.com/ADJazzzz/BLSPAM/compare/1.3.5...1.3.6) 2024-08-17

### 调整

- 调整弹幕+1和复制模块
- 增加保持独轮车功能开启的相关提醒[(#20)](https://github.com/ADJazzzz/BLSPAM/issues/20)

## [1.3.5](https://github.com/ADJazzzz/BLSPAM/compare/1.3.4...1.3.5) 2024-08-10

### 新增

- 适配深色模式（自动跟随B站官方实验室中的深色模式）

### 修复

- 修复通用表情显示问题
- 过滤无效表情

### 调整

- B站相关API调整
- 更改CDN [unpkg => jsdelivr](https://www.jsdelivr.com)

## [1.3.4](https://github.com/ADJazzzz/BLSPAM/compare/1.3.3...1.3.4) 2024-08-01

### 修复

- 修复网页字体大小被naive-ui全局样式放大[(#16)](https://github.com/ADJazzzz/BLSPAM/issues/16)

## [1.3.3](https://github.com/ADJazzzz/BLSPAM/compare/1.3.2...1.3.3) 2024-07-21

### 修复

- 修复短弹幕无法停止的问题

## [1.3.2](https://github.com/ADJazzzz/BLSPAM/compare/1.3.1...1.3.2) 2024-07-21

### 调整

- 回退更新提示

## [1.3.1](https://github.com/ADJazzzz/BLSPAM/compare/1.3.0...1.3.1) 2024-07-21

### 调整

- 调整更新提示

## [1.3.0](https://github.com/ADJazzzz/BLSPAM/compare/1.2.0...1.3.0) 2024-07-21

### 新增

- 弹幕+1[(#10)](https://github.com/ADJazzzz/BLSPAM/issues/10)
- 弹幕复制[(#11)](https://github.com/ADJazzzz/BLSPAM/issues/11)

### 调整

- 调整自动检测更新
- 相关细节调整

## [1.2.0](https://github.com/ADJazzzz/BLSPAM/compare/1.1.2...1.2.0) 2024-03-23

### 新增

- 自动检测更新

### 调整

- 调整表情大小

## [1.1.2](https://github.com/ADJazzzz/BLSPAM/compare/1.1.1...1.1.2) 2024-01-25

### 调整

- 调整入口样式

## [1.1.1](https://github.com/ADJazzzz/BLSPAM/compare/1.1.0...1.1.1) 2024-01-16

### 新增

- 保持独轮车开关状态

## [1.1.0](https://github.com/ADJazzzz/BLSPAM/compare/1.0.4...1.1.0) 2024-01-10

### 新增

- 时间限制功能[(#4)](https://github.com/ADJazzzz/BLSPAM/issues/4)
- 文字弹幕池功能[(#5)](https://github.com/ADJazzzz/BLSPAM/issues/5)

### 调整

- 输入时间调整为秒
- UI调整

## [1.0.4](https://github.com/ADJazzzz/BLSPAM/compare/1.0.3...1.0.4) 2023-12-24

### 修复

- 修复表情全选功能会选上没解锁表情

## [1.0.3](https://github.com/ADJazzzz/BLSPAM/compare/1.0.2...1.0.3) 2023-12-16

### 调整

- 修复侧边栏边框位置错误
- 添加分割线分离表情与设置

## [1.0.2](https://github.com/ADJazzzz/BLSPAM/compare/1.0.1...1.0.2) 2023-12-09

### 调整

- 持久化边栏折叠状态
- 调整Popover位置和大小

## 1.0.1 2023-12-06

### 新增

- 添加对没解锁表情的禁用判断

### 修复

- 修复短号直播间无法获取表情包
- 修复部分表情包不显示名称

## 1.0.0 2023-12-06

- 完成基础功能
