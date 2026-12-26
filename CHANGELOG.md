## NEXT_VERSION

### 新增

- 新增「下播时自动停车」功能（默认关闭）[(#70)](https://github.com/ADJazzzz/BLSPAM/issues/70)

### 调整

- 抽离共享直播状态查询模块，解除「保持独轮车开关状态」与「下播时自动停车」之间的横向依赖
- 抽离房间号归一化与弹幕 WebSocket 协议解析纯工具模块，解除适配层对状态层的反向依赖
- 为「下播时自动停车」补充页面可见性判定注入接缝（`isPageVisible`），便于隔离测试可见性切换逻辑
- 移除 `loader.ts` 对 `autoStopOnOffline.checkRoomLiveStatus` 的冗余透传，由「保持独轮车开关状态」直接调用默认直播状态查询以修正日志归属
- 抽离下播自动停车纯状态机模块（`autoStopStateMachine.ts`），便于无宿主依赖独立单测

### 修复

- 修复「下播时自动停车」在下播二次确认期间收到 WebSocket 开播信号仍可能误停，以及等待开播期间请求失败后未及时重试校验的问题
- 修复恢复状态查询到开播但因内容为空等原因未实际启动独轮车时，随后 10 秒内手动发车会复用过期开播缓存而跳过首次校验的问题
- 修复弹幕 WebSocket 监听控制器销毁时未解绑已挂载连接监听器、可能导致状态复苏与引用残留的问题
- 修复「下播时自动停车」在等待二次确认或等待开播定时器期间收到 WebSocket 开播信号时，因未标记复检状态而提前误停或错过 300ms 快速复检的问题
- 修复弹幕 WebSocket 监听控制器在链式包装场景下销毁后，旧代理仍可能挂接新建连接导致状态复苏与监听滞留的问题

## [2.0.1](https://github.com/ADJazzzz/BLSPAM/compare/2.0.0...2.0.1) 2026-12-26

### 新增

- 弹幕+1「菜单模式」新增大表情弹幕支持（啥时候B站在表情弹幕加菜单了🤔）

## [2.0.0](https://github.com/ADJazzzz/BLSPAM/compare/1.9.0...2.0.0) 2026-12-24

### 新增

- **独立「快捷发送」功能与聊天栏快捷条**：新增「快捷发送」页面，可按直播间单独保存并调整顺序，把常用收藏夹文案和有权限的大表情加到快捷栏中；配置后会在聊天输入框正上方显示可收起的一键发送栏，按钮过多时支持左右箭头点击和鼠标滚轮横向滑动
- **「活跃直播间」管理面板**：实时展示所有已打开直播间标签页的独轮车运行状态，支持远程停止单个直播间或一键停止全部直播间的独轮车（开启状态保持时会自动同步清理）
- **全局最小发送间隔协调**：默认开启（最小间隔 2 秒，可在全局设置中开关与调整），多辆独轮车同时运行或多开直播间标签页时自动排队错峰发送，减少触发 B 站账号级发言冷却
- **文字独轮车按房间独立保存内容**：每个直播间单独保存自己的发送文案，多房间挂车或自动恢复状态时不再互相串词
- **收藏夹独轮车支持「时间限制」**：可设定运行倒计时，到点后自动停止发送
- **大表情弹幕 +1**：在弹幕+1 的「直接渲染模式」下，对当前账号有权限发送的大表情弹幕也会自动在右侧显示 +1 按钮

### 调整

- **优化弹幕自动断句**：自动切分长弹幕时不再把 `[...]` 文本表情从中间截断，并尽量优先在标点符号或空格处自然换行分段
- **收藏夹独轮车启动即发**：开启后立刻发出第一条弹幕，不再先等待一轮发送间隔
- **重构表情独轮车页面**：已选表情改为可调整循环发送顺序的圆角标签栏，表情包和大表情改为紧凑网格点击勾选，与快捷发送页统一使用体验
- **统一界面风格与新版适配**：弹幕+1 和复制的菜单模式适配 B 站新版直播间深浅主题悬停样式；收藏夹页面的按钮与删除确认弹窗统一为 B 站主题配色
- **优化多标签协作与流畅度**：多开同一或不同直播间标签页时，状态按标签页独立统计、配置支持跨标签自动合并同步而不互相覆盖（老版本升级时自动平滑迁移数据）；控制栏入口按钮改为独立挂载，减少状态刷新时的界面卡顿

### 修复

- 修复设置页开关或切换弹幕+1 和复制的「菜单 / 直接渲染」模式后无法立即生效、旧按钮未清理的问题，现在无需刷新页面即可切换并同步已有弹幕
- 修复粉丝牌或大航海过期、表情下架后，表情独轮车仍持续发送并报错的问题，启动与展示前会自动过滤当前不可用的表情
- 修复从高字数上限直播间切到低字数上限直播间时，先前保存的「数量间隔」超出当前房间上限导致发送失败的问题，现会给出提醒并自动按当前房间上限切分
- 修复独轮车到点自动停车、关闭状态保持或内容无效未成功启动时，开关保持列表未正确同步清理或误留记录的问题
- 修复更新检测在 GitHub 接口限流或失败时无提示、以及安装包链接按顺序匹配可能出错的问题，主接口不可用时自动切换备用页面获取最新版本，并优先匹配 `.min.user.js` 文件
- 修复首次获取直播间信息失败并重试成功后，房间号仍停留在 0 导致无法识别房间与悬浮提示空白的问题
- 修复删除收藏夹标签页时，在标签编号不连续的情况下可能误跳到空白标签页的问题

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
