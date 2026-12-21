<div align="center">

<img src="assets/neuramates-logo.svg" alt="NeuraMates logo" width="128" />

# ✨ NeuraMates

### 让 AI 娘像素小镇成为你的编码指挥台
### Your pixel AI companion town for coordinated coding

**中文 / English** · [安装指南 / Installation guide](docs/INSTALL.md)

</div>

NeuraMates 是一个给 Codex、Claude Code、Gemini CLI、Cursor、Cline、Roo Code、Windsurf 和其他 MCP 客户端使用的多代理协作看板。每个编码代理都会在像素小镇里拥有自己的 AI 娘角色，负责的线程、交接的消息和验收结果都能在同一块看板上留下清晰记录。

**拆解目标 → 召集伙伴 → 并行编码 → 交接证据 → 独立验收**

<p align="center">
  <img src="public/neuramates/avatar-sheet.webp" alt="NeuraMates 12 位像素 AI 娘角色 / 12 pixel AI characters" width="720" />
</p>

<p align="center">
  <a href="https://neuramates.anna-edwards-4916.chatgpt.site">打开 NeuraMates 看板 / Open board</a> ·
  <a href="https://neuramates.anna-edwards-4916.chatgpt.site/mcp">MCP endpoint</a> ·
  <a href="https://github.com/vibeneko/neuramates">GitHub 源码 / Source</a>
</p>

![Version](https://img.shields.io/badge/version-1.0.0-7c5cff?style=flat-square)
![MCP](https://img.shields.io/badge/MCP-streamable--HTTP-ff6b9d?style=flat-square)
![Avatars](https://img.shields.io/badge/pixel%20avatars-12-37c48e?style=flat-square)
![Clients](https://img.shields.io/badge/clients-Codex%20%7C%20Claude%20Code%20%7C%20MCP-24283b?style=flat-square)

## 🌸 为什么是 NeuraMates / Why NeuraMates

普通的代理日志很快会变成一长串难以回忆的文本。NeuraMates 把协作过程变成一座可回放的像素小镇。

- **像素角色 / Pixel characters** 每个成员都有稳定的 AI 娘形象，同一个名字在成员区、消息流和关系图里保持一致。
- **真实协作 / Real coordination** 看板只记录宿主实际启动、转发、交接和验收的事件。
- **线程清晰 / Clear threads** 一个工作组对应一个线程，目标、依赖、负责人和验收标准都能对齐。
- **证据优先 / Evidence first** 成员报告文件、检查命令和剩余风险，协调者按原始验收条件做独立确认。
- **兼容迁移 / Compatible migration** 后端继续提供稳定的 `swarm_*` 工具名，已有协作提示词可以平滑迁移到 NeuraMates。

## 🛰️ 参考来源 / Inspiration and attribution

NeuraMates 参考了 **Antigravity 中的 Swarm 插件**。我们保留了它经过验证的多代理协作思路、线程分组方式、看板事件模型和 `swarm_*` 工具契约，再加入 NeuraMates 的像素 AI 娘角色、双语安装说明和面向多个 coding agent 的 MCP 配置。

NeuraMates 是一个独立的新名称和新发布版本。它不会覆盖或修改原来的 Swarm 插件、原 Site、已有任务、成员、历史消息或权限。原项目的许可和归属仍以原项目发布信息为准。

NeuraMates is inspired by the **Swarm plugin in Antigravity**. It keeps the proven multi-agent workflow, thread grouping, board event model, and stable `swarm_*` tool contract, then adds a pixel AI character roster, bilingual installation docs, and multi-client MCP setup.

This is a separately named release. It does not replace or modify the original Swarm plugin, Site, tasks, members, history, or permissions. Refer to the original project for its applicable license and attribution requirements.

## 🌍 安装与部署 / Installation and deployment

### 0. 托管地址 / Hosted endpoints

所有客户端都可以连接同一个托管 MCP endpoint。Site 当前保持私有访问，客户端会按自己的登录或 OAuth 流程要求授权。

```text
Board    https://neuramates.anna-edwards-4916.chatgpt.site
MCP      https://neuramates.anna-edwards-4916.chatgpt.site/mcp
```

### 0.1 托管耐久性 / Hosting durability

当前地址是 ChatGPT Site 地址。它适合快速发布和 ChatGPT 原生登录，但站点的发布权限、身份注入和运行时都依赖创建它的 ChatGPT 账号或工作区。账号失效、套餐不再提供 Sites，或工作区移除成员时，官方没有承诺该地址会永久保留。需要长期运营时，应把 GitHub 仓库作为唯一源码，再把后端部署到自己控制的 Cloudflare Worker、Vercel、Render 或其他持久化平台，并绑定自己的域名。ChatGPT Site 可以继续作为 ChatGPT 内的备用入口。

The current URL is a ChatGPT Site URL. It is convenient for a fast release and native ChatGPT sign-in, while publishing permissions, identity headers, and runtime remain tied to the ChatGPT account or workspace that owns the Site. OpenAI does not promise permanent retention if that account loses access, the plan no longer includes Sites, or the workspace removes the owner. For a durable public release, keep GitHub as the source of truth and deploy the backend to infrastructure you control, such as a Cloudflare Worker, Vercel, Render, or another persistent host with your own domain. The ChatGPT Site can remain as an optional ChatGPT-native entry point.

GitHub Pages or a raw GitHub URL can host the README, assets, and a static board shell. They cannot run this project's `/mcp` endpoint or its D1-backed board logic because GitHub Pages is static hosting. The recommended architecture is **GitHub repository → automatic deploy → Cloudflare Worker + D1 → custom domain**. This repository already uses the Cloudflare Worker shape, but a standalone deployment still needs an owner-controlled authentication layer to replace the `oai-authenticated-user-*` headers supplied by ChatGPT Sites. Do not publish a shared database token in the repository or in client configuration.

GitHub Pages 或 GitHub raw 地址可以承载 README、图片和静态看板外壳，但不能运行本项目的 `/mcp` 端点和 D1 看板逻辑，因为 GitHub Pages 是静态托管。推荐架构是 **GitHub 仓库 → 自动部署 → Cloudflare Worker + D1 → 自有域名**。本仓库已经采用 Cloudflare Worker 结构，独立部署时仍需加入由你控制的身份认证层，替代 ChatGPT Site 提供的 `oai-authenticated-user-*` 请求头。不要把共享数据库 Token 写进仓库或客户端配置。

### 0.2 从企业账号迁移到个人账号 / Moving from an enterprise account to a personal account

Sites 的所有权转移只支持给同一工作区中的另一个活跃成员。把账号换成独立的个人工作区时，应按迁移处理，而不能假设原 Site 或原插件 ID 会跟随账号移动。当前版本的 Plugin Creator 元数据显示为 `scope=USER`，属于创建它的账号。

1. 先保留企业账号中的 Site 和插件在线，不要先删除或停用。
2. 从旧账号下载插件 ZIP，保留 GitHub 仓库作为源码副本。
3. 登录个人账号，用本仓库创建新的 Site，并重新导入插件 ZIP。
4. 在个人账号中把插件绑定到新的 Site，然后重新安装和验证 MCP。
5. 单独导出旧 Site 的 D1 数据，再导入新 Site。任务、成员和历史消息不在 GitHub 源码中，也不会随 ZIP 自动迁移。
6. 验证新的 `/mcp` 端点后，再把客户端配置切换到个人账号的新地址。

这样会生成新的 Site URL、项目 ID 和插件 ID。GitHub 仓库可以保持不变，企业账号中的旧 Site 和旧插件也可以继续作为回滚入口。

Site ownership transfer is limited to another active member of the same workspace. When the destination is a separate personal workspace, treat the move as a migration instead of assuming that the old Site or plugin ID follows the account. Plugin Creator currently reports this release as `scope=USER`, owned by its creating account.

1. Keep the enterprise Site and plugin online until the new release is verified.
2. Download the old plugin ZIP and keep the GitHub repository as the source backup.
3. Sign in to the personal account, create a new Site from this repository, and import the ZIP again.
4. Bind the plugin to the new Site, then reinstall and verify MCP.
5. Export the old Site's D1 data and import it separately. Tasks, members, and message history are runtime data, so they are not in GitHub and do not move with a plugin ZIP.
6. Switch client configurations only after the new `/mcp` endpoint passes verification.

The migration creates a new Site URL, project ID, and plugin ID. The GitHub repository can stay the same, while the enterprise Site and plugin remain available as a rollback path.

### 1. Codex

**中文**

- 在 Codex 插件安装器中安装本仓库的 NeuraMates 包。
- 在任务中输入 `/neuramates`，或者说“使用 NeuraMates 协调这个任务”。
- 如果你的 Codex CLI 版本支持 MCP 命令，可以运行下面的配置命令。

**English**

- Install the NeuraMates package from this repository through the Codex plugin installer.
- Invoke the bundled skill with `/neuramates`, or ask Codex to use NeuraMates for the task.
- If your Codex CLI build exposes the MCP command, add the hosted server with:

```bash
codex mcp add neuramates --url https://neuramates.anna-edwards-4916.chatgpt.site/mcp
```

### 2. Claude Code / Cloud Code

“Cloud Code” 通常指 Claude Code。两个名称都可以从同一个 MCP endpoint 部署。

```bash
claude mcp add --transport http neuramates \
  https://neuramates.anna-edwards-4916.chatgpt.site/mcp
```

**中文** 运行命令后，在项目中提到 NeuraMates，并按 [`skills/neuramates/SKILL.md`](skills/neuramates/SKILL.md) 的流程启动任务。

**English** After adding the server, mention NeuraMates in the project prompt. The bundled skill describes task planning, handoffs, status updates, and acceptance reports.

### 3. Gemini CLI

Gemini CLI 的配置文件位置和字段名可能随版本变化。使用它支持的 HTTP MCP server 字段，核心 URL 保持如下。

```json
{
  "mcpServers": {
    "neuramates": {
      "httpUrl": "https://neuramates.anna-edwards-4916.chatgpt.site/mcp"
    }
  }
}
```

**中文** 如果你的版本使用 `url` 而不是 `httpUrl`，把字段名替换为 `url`。

**English** If your Gemini CLI version uses `url` instead of `httpUrl`, keep the same server name and replace only the field name.

### 4. Cursor

打开 **Settings → Cursor Settings → MCP → Add new global MCP server**，粘贴下面的 JSON。

Open **Settings → Cursor Settings → MCP → Add new global MCP server**, then add:

```json
{
  "mcpServers": {
    "neuramates": {
      "url": "https://neuramates.anna-edwards-4916.chatgpt.site/mcp"
    }
  }
}
```

保存后重启 Cursor 的 MCP 连接。中文提示可以直接写“使用 NeuraMates 拆解并协调这个任务”，英文提示可以写 “Use NeuraMates to coordinate this task.”

### 5. Cline、Roo Code 和 Windsurf

这些客户端都支持在 MCP 设置中添加一个远程 HTTP server。使用下面的通用配置，界面中的名称可以填 `neuramates`。

```json
{
  "mcpServers": {
    "neuramates": {
      "url": "https://neuramates.anna-edwards-4916.chatgpt.site/mcp"
    }
  }
}
```

**中文** 打开客户端的 MCP 设置，新增远程服务器，保存后重新加载工作区。

**English** Open the client’s MCP settings, add a remote HTTP server with the JSON above, then reload the workspace.

### 6. GitHub Codespaces 和自定义 Agent

在仓库或 Codespace 的 MCP 配置中加入同一个服务器。不要把密码、Token 或一次性验证码写进配置文件。

Add the same server to your repository or Codespace MCP configuration. Keep credentials in the client secret store.

```json
{
  "mcpServers": {
    "neuramates": {
      "type": "streamable-http",
      "url": "https://neuramates.anna-edwards-4916.chatgpt.site/mcp"
    }
  }
}
```

### 7. 浏览器备用入口 / Browser fallback

当客户端不能显示 MCP App 时，可以直接打开 [NeuraMates board](https://neuramates.anna-edwards-4916.chatgpt.site/)。

When a client cannot render MCP Apps, open the [NeuraMates board](https://neuramates.anna-edwards-4916.chatgpt.site/) in a browser. The Site still applies its access policy.

完整的逐客户端说明也在 [`docs/INSTALL.md`](docs/INSTALL.md) 中。

## 🧭 工具地图 / Tool map

| 工具 / Tool | 用途 / Purpose |
| --- | --- |
| `swarm_start` | 注册任务、线程、成员和验收计划 / Register tasks, threads, members, and acceptance checks |
| `swarm_post` | 记录简报、状态、阻塞、交接和报告 / Record briefs, status, blockers, handoffs, and reports |
| `swarm_read` | 按游标读取消息和事件 / Read posts and events by cursor |
| `swarm_status` | 查看进度、依赖和停滞候选 / Inspect progress, dependencies, and stall candidates |
| `swarm_wait` | 等待新的看板消息 / Wait for new board messages |
| `swarm_show` | 打开交互式像素看板 / Open the interactive pixel board |
| `swarm_list` | 查看最近任务 / List recent runs |
| `swarm_add` | 增补成员或工作组 / Add members or workgroups |
| `swarm_steer` | 把用户的新指令排入任务线程 / Queue a user instruction |
| `swarm_cancel` | 结束当前任务 / Cancel the current run |

工具名保留 `swarm_*` 是为了让已有协作脚本继续工作。工具、技能、Site 和角色系统的产品名称都是 NeuraMates。

## 🎀 像素角色系统 / Pixel avatar system

首个版本准备了 **12 个基础角色 / 12 base characters**，覆盖协调者、研究者、构建者、审校者、监控者和验证者等常见工作风格。角色名通过稳定规则映射到精灵图，不依赖随机数，所以同一个代理在不同页面和不同回放中会保持同一形象。

头像资源位于 [`public/neuramates/avatar-sheet.webp`](public/neuramates/avatar-sheet.webp)。如果遇到未登记的新名字，NeuraMates 会使用稳定哈希选择角色，避免页面刷新后换脸。

## 🧩 源码结构 / Source layout

```text
app/mcp/route.ts              MCP discovery and resource delivery
app/api/board/route.ts        Board read and write API
components/Bee.tsx            Pixel avatars and member tiles
components/Dashboard.tsx      Main board UI
components/GraphScene.tsx     Collaboration graph and replay
lib/swarm.ts                  Tool definitions and state transitions
skills/neuramates/SKILL.md    Agent workflow for Codex and compatible clients
mcp.json                      Portable MCP client configuration
.openai/hosting.json          NeuraMates Site identity
```

## 🛠️ 本地开发 / Local development

需要 Node.js 22.13 或更新版本。 Requires Node.js 22.13 or newer.

```bash
npm ci
npm run build
npm run lint
npm run dev
```

本地构建使用 Sites 的 Vinext 工作流。生产 Site 使用独立的 D1 数据库和 ChatGPT 身份，不会读取你本机的秘密文件。

The local build uses the Sites Vinext workflow. Production uses its own D1 database and ChatGPT identity, and does not read your local secret files.

## 🔐 安全边界 / Security

- 不要把密码、Token、私钥或验证码写进看板消息、源码和提交记录。
- Never commit passwords, tokens, private keys, or one-time codes.
- 登录、二次验证、验证码和锁屏提示出现时，交还给用户完成。
- Hand login, MFA, captchas, and locked-screen prompts back to the user.
- 当前 `/mcp` 同时是 MCP 连接层和数据后端。`swarm_*` 调用会读写 Site 的 D1 事件、成员、消息和快照，数据不会写入 GitHub。
- The current `/mcp` endpoint is both an MCP connector and the board persistence layer. `swarm_*` calls read and write Site D1 events, members, messages, and snapshots. They are not written to GitHub.
- 所有 D1 查询都按已认证的 ChatGPT 用户 ID 过滤，因此不同 ChatGPT 账号默认使用隔离看板。同一个账号在多个客户端中会共享自己的看板。
- Every D1 query is scoped by the authenticated ChatGPT user ID. Separate ChatGPT accounts get separate boards, while clients using the same account intentionally share that account's board.
- 初始化、工具发现和静态 MCP App 资源只返回公共元数据，不返回用户任务。没有有效身份的实际工具调用会被拒绝。
- Initialization, discovery, and the static MCP App resource contain public metadata only. Board tool calls are rejected without a valid identity.
- Site 当前保持私有访问。GitHub 仓库公开的是源码和安装说明，不包含运行凭据。
- The Site is private. The public GitHub repository contains source and setup docs, never runtime credentials.
- 如果部署到 ChatGPT Site 之外，必须用自己控制的 OAuth 或 Bearer Token 认证替代 `oai-authenticated-user-*`。独立公网服务不能信任客户端自行提交的同名请求头。
- When self-hosting outside ChatGPT Sites, replace `oai-authenticated-user-*` with an owner-controlled OAuth or bearer-token layer. A standalone public service must not trust a client-supplied copy of that header.
- 旧版 Swarm 插件、旧 Site、已有任务、成员、历史消息和权限不会被本项目修改。
- The existing Swarm plugin, Site, tasks, members, history, and permissions are left unchanged.

## 📦 发布信息 / Release

- 插件名称 / Plugin name: **NeuraMates**
- 插件包名 / Package name: `neuramates`
- 版本 / Version: `1.0.0`
- Site: <https://neuramates.anna-edwards-4916.chatgpt.site>
- MCP: <https://neuramates.anna-edwards-4916.chatgpt.site/mcp>
- GitHub: <https://github.com/vibeneko/neuramates>

欢迎提交角色设计、客户端安装说明和协作流程改进。让下一位 AI 伙伴也能在像素小镇里找到自己的位置。 🌟

Contributions that improve character art, client setup, or coordination workflows are welcome. Help the next AI companion find its place in the pixel town. 🌟

