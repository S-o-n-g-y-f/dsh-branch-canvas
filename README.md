# dsh-branch-canvas

把 DeepSeek Harness（DSH）的原生会话日志投影成一张可缩放的分支画板：主干横向排列，分叉向下展开；左侧任务列表点选后只看当前任务及其分支。

> 状态：早期版本。DSH 处于 developer preview，插件接口可能随版本变动。当前支持 `dsh >=0.2.0 <0.3.0`。

## 功能

- 左侧栏图标 + 整页画布：拖拽平移、滚轮缩放、适应视图
- 左侧任务列表可点选：一次只显示一个任务及其子分支，不再把所有会话堆在一张图里
- 选中任务的主干横向排列（问答卡片从左到右），分叉向下逐行展开
- 卡片放大到 300×162，正文三行截断，点击看完整正文
- 分叉连线从触发分叉的那张卡片底部向下引出；列头点击回原会话
- **从任意一句开分叉**：卡片上的 `⑂` 或详情面板按钮调用原生 `ctx.sessions.fork`，新会话自动打开，原会话不变

## 数据口径

投影直接走 `ctx.sessionQuery`，不读压缩后的 JSONL 文件。`listSessions` / `readSession` / `readTitleSnapshots` 在 JSONL 与 SQLite 两种后端下行为一致。

三条关键规则：

1. **用户原话**必须同时满足 `type === 'user/message'` 且 `data.source.kind === 'user'`。同一种事件也承载 agent 指令、运行时上下文等注入内容；把它们当追问会让一轮问答变成多张卡片。
2. **标题**来自 `readTitleSnapshots` 的 allSettled 风格数组：`status === 'fulfilled'` 时取 `entry.value.title.title`（`title` 可选），`rejected` 或缺失时回退到第一句前 44 字。`SessionHeader` 没有 title 字段。
3. **跳过** `origin === 'subagent'` 的会话，它们不是用户开的对话。

默认读最近 40 个会话、每个会话最近 240 条事件，避免大日志阻塞页面。

## 安装

把 `S-o-n-g-y-f` 换成你的 GitHub 用户名（README、`package.json`、`LICENSE` 三处）。

从 npm 安装：

```sh
dsh plugin --profile <profile> add dsh-branch-canvas
```

从 GitHub 安装：

```sh
dsh plugin --profile <profile> add github:S-o-n-g-y-f/dsh-branch-canvas
```

本地目录安装：

```sh
git clone https://github.com/S-o-n-g-y-f/dsh-branch-canvas.git
dsh plugin --profile desktop add link:<插件绝对路径>
```

`link:` 是本机已装插件采用的写法，路径用正斜杠。

桌面端必须用**随桌面端一起安装的那份 CLI**（`%LOCALAPPDATA%` 之外的安装目录里找 `resources/runtime/cli/bin/dsh.cmd`）；PATH 里 `npx` 装的 `dsh` 管理 desktop profile 会报「managed exclusively by the Electron application」。安装前**完全退出桌面端**（窗口 + 托盘进程），否则 profile 写入会被覆盖。

装完重启 DSH 桌面端，打开左侧栏的「分支画板」图标。核对两处都出现 `dsh-branch-canvas`：`~/.dsh/profiles/desktop/package.json` 的 `dependencies` 与 `dsh.profile.bundles`。

## 开发

```sh
npm test
```

测试用桩服务驱动 Host 投影，不需要安装 DSH。CI 在 Node 22 上跑同一组断言。

目录：

```
index.js              Host 半：读会话、投影、注册 fetch 路由
client.js             浏览器半：lazy-CJS factory，画布 UI
cordis.patch.yml      Bundle 插入项
test/projector.test.mjs  投影规则断言
```

浏览器半是手写的 `window.__ModuleLoader__.load({ id, factory })` 模块，只 `require('react')`，不需要打包器。所有样式由 `client.js` 运行时注入并带 `bc-` 前缀。

## 限制

- 只读投影 + 分叉：不改已有会话、不改提示词、不在画板里直接发消息。分叉后由 DSH 原生聊天界面继续对话。
- 分叉切点：用户卡片取该句 `user/message` 的 `seq`，回答卡片取该轮 `turn/end` 的 `seq`（与原生聊天 UI 一致，继承完整回答）。
- 分叉依赖 `ctx.sessions.fork`；服务不可用时按钮提示错误，不影响只读浏览。
- `api/branch-canvas/sessions` 是全局路由，不带会话过滤；多用户共用同一 host 时所有人看到同一批会话。
- 列头「打开会话」与分叉后自动打开都依赖 `uiWorkspace` 服务；该服务不可用时分叉仍会创建，只是不自动跳转。
- 会话很多时首屏投影会读全量日志（上限 40 个会话），首次打开可能慢。

## License

MIT。见 [LICENSE](LICENSE)。
