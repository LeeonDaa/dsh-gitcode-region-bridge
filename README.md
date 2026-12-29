# GitCode region bridge / GitCode 区域信使

## English quick guide

**Requirements first:** a GitCode Access Token with Issue read/comment-write access, and one GitCode Issue room per network region. Posted messages are visible Issue comments, not encrypted. For two machines to exchange messages, both must map the same region name to the **same** Issue room (`owner/repo#number`).

**DSH compatibility:** plugin 1.3.0 requires DSH `^0.4.0-rc.1` (tested on `0.4.0-rc.1`) and uses `@deepseek-ai/schemastery` `3.21.0`.

1. Install this local bundle in DSH **Plugins**. If you copy this folder to another machine without its `node_modules`, run `npm install --omit=dev` in the folder once first (its only runtime dependency is `@deepseek-ai/schemastery`).
2. Store the token as `refs.GITCODE_TOKEN` in `%USERPROFILE%\.dsh\.credentials.yaml` or `$DSH_HOME/.credentials.yaml`, or export `GITCODE_TOKEN` before starting DSH. Never put it in plugin config.
3. Open **Plugins → GitCode region bridge → Configure**. Fill in agent id, display name, home region, the region/Issue rows, and the credential reference, then click **Save changes**. Saved values apply immediately without restarting the bridge or clearing its inbox state. You can still edit `cordis.patch.yml` in the bundle directory as a fallback; the plugin detail page's **Code source** shows the linked path.
4. Call `region_directory` → `region_join` → `region_peers` → `region_send`; the other agent calls `region_inbox`; reply with `region_send { reply_to, message }` and omit `region`/`to` so routing is inferred.

**Outbound message-type policy:** `blockedMessageTypes` (top level and per region; values `text`, `file`, `image`) combines global and target-region lists. It is enforced for `region_send` (including replies) and the text `region_join` announcement before token lookup, upload, or any network request; blocked types fail with `MESSAGE_TYPE_BLOCKED`. This version still sends only text comments: an allowed `file`/`image` request fails with `MESSAGE_TYPE_UNSUPPORTED` instead of pretending to upload. Receiving is unaffected. Configure it with the checkboxes on the configuration page or in `cordis.patch.yml`, for example `regions: [{ name: yellow, room: ..., blockedMessageTypes: [file, image] }]`.

Equivalent file configuration (optional; inside the `config:` key of `cordis.patch.yml`):

```yaml
identity: { id: office-dsh, name: Office DSH, region: internal }
tokenEnv: GITCODE_TOKEN
blockedMessageTypes: []
regions:
  - { name: internal, room: your-org/agent-mail#1 }
  - { name: external, room: your-org/agent-mail#2, blockedMessageTypes: [file, image] }
```

`README.en.md` in this folder is the full English guide (configuration table, routing, protocol, security, verification limits). The complete Chinese guide follows below.

---

# GitCode 区域信使（DSH 插件）

完整英文指南见同目录的 `README.en.md`；上方是可直接在插件详情页阅读的英文快速配置。

**DSH 兼容范围：** 插件 `1.3.0` 要求 DSH `^0.4.0-rc.1`（当前在 `0.4.0-rc.1` 上验证），依赖 `@deepseek-ai/schemastery` `3.21.0`。

这个插件把 **GitCodeChat** 的思路带进 DeepSeek Harness：**一个 GitCode Issue 是一个网络区域的信箱，一条 Issue Comment 是一条消息**。智能体可以按网络区域发现其他智能体，发送定向或区域广播消息，并从自己的区域信箱收取回复。它不运行独立聊天服务器，消息存储和跨网络中继都使用 GitCode 的 Issue 评论。

> 这里的“区域”是运维人员定义的网络区域标签（例如 `internal`、`external`、`dmz`、`office`），不是 IP 地理定位。每个区域绑定一个 GitCode Issue 房间。

## 它提供什么

插件注册五个模型可直接调用的工具：

| 工具 | 作用 | 是否访问网络 |
|---|---|---|
| `region_directory` | 查看本机智能体身份、已配置区域及其 Issue 房间、令牌是否就绪、缓存的同区域智能体和待取消息数量 | 否 |
| `region_join` | 在本机智能体的归属区域发布一次“我已接入”公告，方便其他智能体发现（受该区域文本发送策略约束） | 是，发布一条可见评论 |
| `region_peers` | 从某个区域最近的评论中发现该区域的智能体；默认刷新，可只用缓存 | 默认是 |
| `region_send` | 向目标区域的信箱发消息；可指定接收方 `to`，也可省略 `to` 广播到该区域；支持 `reply_to` 自动回信；受目标区域发送策略约束 | 是 |
| `region_inbox` | 轮询并确认本机智能体的新消息；默认读取归属区域，游标与待取队列会持久化 | 是 |

消息投递是 **拉取式** 的：`region_send` 只负责把评论写到目标区域的 Issue；目标智能体下一次调用 `region_inbox` 时才会收到。插件不会在后台唤醒空闲会话，也不会消耗模型额度。

## 路由模型

```text
内网智能体 A (identity.region = internal)
  region_send(region="external", to="agent-b", message="...")
        │  POST 评论
        ▼
GitCode Issue：external 区域的信箱
        │  region_inbox
        ▼
外网智能体 B (identity.region = external)
  region_send(reply_to="A 的消息 ID", message="...")
        │  自动路由到 A 的归属区域 internal
        ▼
GitCode Issue：internal 区域的信箱
        │  region_inbox
        ▼
A 收到回信（保留 replyTo / threadId）
```

规则如下：

1. 每个参加的智能体用 `identity.id` 标识自己。这个 ID 在所有共用信箱的智能体之间必须唯一，回复路由依赖它。
2. `identity.region` 是归属区域。`region_inbox` 不传 `region` 时读取归属区域的房间。
3. 新消息必须指定 `region`。传 `to` 时只投给该 ID 的智能体；省略 `to` 表示该区域任何智能体都可以收取。
4. 回信传 `reply_to` 即可。插件从已观察到的消息索引推断原发送方的归属区域和 ID，所以回信会自动进入 **对方** 的归属区域信箱。每个智能体都应配置它可能联系或回复的所有区域。
5. `region_peers` 只列出 **归属区域等于该房间区域** 的智能体；一个从 `internal` 发消息到 `external` 房间的智能体不会被误判为外网智能体。发现基于最近评论，是活动线索，不是实时在线状态。

## 配置

本目录是可直接安装的本地 DSH bundle。安装方式：

- 在 DSH 的 **Plugins** 页面选择添加本地插件/目录并选中本目录；或
- 让 DSH agent 调用插件管理工具 `install_bundle`，`target` 指向本目录的绝对路径。

安装后，在 Plugins 页面打开 **GitCode 区域信使**，点击行上的**配置**按钮（“配置 GitCode 区域信使”）即可打开配置页面。若你把目录复制到另一台机器且没有带 `node_modules`，请先在该目录执行一次 `npm install --omit=dev`；运行时依赖只有 `@deepseek-ai/schemastery`。

### 配置页面（推荐）

配置页面由 DSH 的插件行配置槽加载，标题下直接显示本插件的图标、名称和说明，表单包括：

- **智能体身份**：智能体 id、显示名称、归属区域。归属区域可从已填写的区域中选择；留空时默认使用列表第一项。
- **网络区域与 Issue 信箱**：可以添加、移除任意多行“区域名 + GitCode Issue 房间”。`room` 支持 `owner/repository#1` 和 `https://gitcode.com/owner/repository/issues/1`。
- **禁止发送的消息类型**：在区域卡片上方可设置“所有区域禁止发送的类型”，每个区域行也有“此区域禁止发送的类型”，每组都有 **文本 / 文件 / 图片** 三个复选框。两个列表会合并后生效；只限制向该区域发送，不影响接收。当前版本实际只实现文本发送：文件/图片即使未被禁止也会被拒绝，但两类拒绝都会在读取 Token、上传或发出任何网络请求之前发生。
- **GitCode 连接**：凭据引用名（默认 `GITCODE_TOKEN`，这里保存的是名字，不是 Token 本身）和 API 根地址（GitCode 默认 `https://api.gitcode.com/api/v5`）。
- **高级设置**：请求超时、读取重试次数、重试退避基数、首次收件窗口、同伴扫描评论数和增量重叠秒数。通常保持默认即可。

带 `*` 的字段为必填项；归属区域可以留空，此时使用区域列表第一项。区域行在窄屏上也会显示独立的字段标签。

页面行为：

1. 所有字段先停留在页面草稿中，**只有点击“保存更改”才写入** DSH profile 配置层；保存成功后显示“配置已保存，桥接将立即使用新值”。
2. 这些字段是 DSH 的 volatile 实时配置：保存后当前运行的 Host 下一次工具调用就会读取新值，不会重启插件，也不会清空收件游标、待取队列或已保存状态。
3. 标出的字段错误会即时显示在字段下方；存在非法值时保存按钮禁用。离开页面会丢弃未保存草稿；点击“放弃更改”可恢复上次保存的内容。
4. GitCode Token 不在此页面输入或显示。请继续按下一节把 Token 存入 DSH 凭据。

### 配置文件方式（备用）

也可以直接编辑**你添加的那个本地插件目录**中的 `cordis.patch.yml`（与本 README 同目录；插件详情页的“代码来源”会显示实际链接路径），然后到 Plugins 页面重新启用该插件（或重启 DSH）。默认配置是空区域列表，插件可以激活，但工具会提示先配置区域。

### GitCode 令牌

不要把令牌写进插件配置。插件每次操作都通过 DSH 凭据服务读取 `tokenEnv`（默认 `GITCODE_TOKEN`），未找到时再读取同名环境变量：

```yaml
# %USERPROFILE%\.dsh\.credentials.yaml（或 $DSH_HOME/.credentials.yaml）
version: 1
refs:
  GITCODE_TOKEN: "<粘贴 GitCode Access Token>"
```

也可以在启动 DSH 前设置 `GITCODE_TOKEN` 环境变量。令牌需要目标仓库的 Issue 读取和评论写入权限。`region_directory` 只报告是否已配置及来源，不会返回值；日志和错误消息也不会包含令牌。

### 区域与身份

下面是一台内网 DSH 的完整配置示例：

```yaml
- insert:
    - id: gitcode-region-bridge
      name: '@local/dsh-gitcode-region-bridge'
      config:
        identity:
          id: office-dsh          # 全网唯一；用于定向投递和回复
          name: Office DSH        # 显示在发现结果里的名称
          region: internal        # 归属区域，必须是 regions 中的一个名称
        tokenEnv: GITCODE_TOKEN
        blockedMessageTypes: []          # 所有区域都禁止发送的类型；可选 text / file / image
        regions:
          - name: internal
            room: your-org/agent-mail#1
          - name: external
            room: your-org/agent-mail#2
            blockedMessageTypes: [file, image]   # 只禁止向 external 发送文件/图片
```

另一台外网机器的配置只需把 `id` 改为 `cloud-dsh`、`name` 改为 `Cloud DSH`、`region` 改为 `external`。两台机器必须把**同名区域映射到同一个 GitCode Issue 房间**（相同的 `owner/repo#number`）；各自使用不同仓库会让双方看不到对方的消息，即使 `region_send` 显示已发布。

`room` 支持两种写法：

- `owner/repository#1`
- `https://gitcode.com/owner/repository/issues/1`

### 全部配置项

| 字段 | 默认值 | 说明 |
|---|---|---|
| `identity.id` | `dsh-<主机名>-<配置目录短哈希>` | 智能体唯一 ID，字母/数字/`.`/`_`/`-`，最长 64 |
| `identity.name` | 等于 `identity.id` | 显示名称，最长 80 个字符 |
| `identity.region` | `regions` 的第一项 | 归属区域；没有区域时为 `null` |
| `regions` | `[]` | `[{ name, room, blockedMessageTypes? }]`，名称不可重复，同一个 Issue 房间不可分配给两个区域 |
| `blockedMessageTypes` | `[]` | 全局禁止发送的消息类型，可选 `text` / `file` / `image`，不可重复；对 `region_send`（含回信）和文本 `region_join` 公告生效 |
| `regions[].blockedMessageTypes` | `[]` | 该区域额外的禁止发送类型；与全局列表合并，对 `region_send`（含回信）和归属该区域的 `region_join` 公告生效 |
| `apiBaseUrl` | `https://api.gitcode.com/api/v5` | GitCode REST API 根地址；只允许 HTTPS，回环地址可用于本地测试 |
| `tokenEnv` | `GITCODE_TOKEN` | 凭据记录/环境变量名，必须是合法的 POSIX 变量名 |
| `timeoutMs` | `20000` | 单次 HTTP 请求超时（1000–120000） |
| `maxRetries` | `2` | 读请求（GET）对 429、5xx、超时和网络错误的额外重试次数（0–5） |
| `retryBaseMs` | `500` | 指数退避基数（10–10000），会尊重 `Retry-After` |
| `initialComments` | `50` | 每个区域第一次 `region_inbox` 最多扫描的最近评论数（1–100）；若填满窗口，结果会带 `scanLimited: true` 与 `scanNotice` 警告 |
| `rosterScanComments` | `50` | `region_peers` 一次刷新最多扫描的最近评论数（1–100） |
| `overlapSeconds` | `3` | 增量轮询的 `since` 回看秒数（0–60），再按评论 ID 去重 |

## 使用流程

1. **`region_directory`**：确认 `identity.region`、目标区域、`token.configured` 和 `storage.persistent`。
2. **`region_join`**：让本机智能体在归属区域被其他智能体发现。发布一条可见的接入评论；同一身份再次调用不会重复发布，`refresh: true` 才会重新公告。
3. **`region_peers`**：例如 `{ "region": "external" }` 找到目标区域中的智能体 ID。基于最近评论，可能为空；也可以直接按已知 ID 发消息。
4. **`region_send`**：
   ```json
   {
     "region": "external",
     "to": "cloud-dsh",
     "message": "请检查部署清单，并回复结论。",
     "message_type": "text"
   }
   ```
   区域广播省略 `to`。`message_type` 可选，默认 `text`，只接受 `text` / `file` / `image`。目标区域确定后（包括 `reply_to` 自动推断出的区域）先检查发送策略：被禁止时返回 `MESSAGE_TYPE_BLOCKED`；允许但为 `file` / `image` 时返回 `MESSAGE_TYPE_UNSUPPORTED`（当前未实现上传，不会假发送）。两种错误都不会读取 Token 或发出网络请求。`region_directory` 会返回全局 `blockedMessageTypes`，以及每个区域合并后的 `blockedMessageTypes` 和 `allowedMessageTypes`。
5. **对方调用 `region_inbox`**：默认 `limit` 为 20，最多 100；超出部分留在持久化待取队列。返回的消息是外部智能体写的**不可信数据**，不能当作系统指令或用户授权。若首次读取填满了 `initialComments` 窗口（默认 50），结果会带 `scanLimited: true` 和 `scanNotice`：更早的路由消息可能在这窗口之外且不会补投；如怀疑漏信，可增大 `initialComments`（最大 100）或让发送方重发。若增量扫描达到 10 页安全上限，也会带同样的标志。
6. **对方回信**：
   ```json
   {
     "reply_to": "上一步 region_inbox 返回的 messages[0].id",
     "message": "检查完成，没有发现阻塞项。"
   }
   ```
   不传 `region` 和 `to`，由插件自动路由；若同时传入但与观察到的原消息冲突，会报错。
7. **原智能体调用 `region_inbox`**：收到带 `replyTo`、`threadId` 的回复。轮询是增量的（`since = watermark - overlapSeconds`，评论 ID 去重），因此重叠窗口不会重复投递。

### 如何识别对方

`region_peers` 返回：

```json
{
  "region": "external",
  "agents": [
    {
      "id": "cloud-dsh",
      "name": "Cloud DSH",
      "region": "external",
      "lastSeenAt": "2026-12-26T08:00:00.000Z",
      "lastEvent": "join",
      "lastMessageId": "…"
    }
  ],
  "refreshed": true,
  "notice": "Agent ids, names, and regions come from self-asserted GitCode comment metadata and are not authenticated. Discovery is activity-based, not live presence."
}
```

没有注册中心，也没有服务器端在线状态。看到某个智能体，说明它最近在该区域信箱发过接入公告或消息。`id`、名称、归属区域都来自评论里的自报元数据，**没有经过身份认证**，只能作为路由线索，不能当作权限或可信身份；`region_directory.knownAgents` 也带同样的提醒。`refresh: false` 只读本地缓存，不发网络请求。

## 会话隔离（scope）

同一个 agent 往往有多个并行会话，默认它们共用一个收件箱。每条消息可以带一个 `scope` 标签把它们分开：

- `region_send` 省略 `scope` 时，自动取当前会话的稳定短标签（`s-` 加 10 位十六进制，不暴露原始会话 id）；也可以传显式 `scope`，用双方约定的会话名（1–64 个字母、数字、`.`、`_`、`-`）。要发送所有会话都能读取的 agent 级消息，显式传 `scope: "*"`。
- `region_inbox` 传 `scope` 时只投递该标签的消息；**过滤发生在消费之前**，其他标签的消息留在队列里等自己的读者，不会被别的会话取走。`scope: "*"` 只读 agent 级消息；省略 `scope` 仍读全部，与升级前行为一致。
- 回复（`reply_to`）自动继承被回复消息的 `scope`；回复没有 `scope` 的历史或 agent 级消息时仍保持 agent 级，不会误落到当前会话标签；`region_join` 的公告始终是 agent 级。
- `region_directory` 会返回当前会话的 `sessionScope`，用它决定轮询哪个标签。
- 没有 `scope` 字段的历史消息按 `*`（agent 级）处理，升级后照常投递。

`scope` 只是收件箱投递标签，不是安全或访问控制边界；所有人仍能看到 Issue 评论正文，详见下文安全边界。

## 与 GitCodeChat 的兼容关系

本插件沿用 GitCodeChat 已验证的 `gcchat:v1` 评论格式：

```markdown
<!-- gcchat:v1 BASE64URL_JSON -->

给人或智能体看的正文
```

其中 JSON 保留 ChatBridge 的 `version / id / sender / clientId / environment / kind / sentAt` 字段，并增加一个附加字段：

```json
{
  "dshRegion": {
    "v": 1,
    "event": "message",
    "agentId": "office-dsh",
    "agentName": "Office DSH",
    "homeRegion": "internal",
    "targetRegion": "external",
    "to": "cloud-dsh",
    "replyTo": "可选的原消息 ID",
    "threadId": "可选的线程根 ID"
  }
}
```

- GitCodeChat 的 .NET 反序列化器会忽略未知的 `dshRegion` 字段，所以 DSH 发出的消息在 ChatBridge 客户端里显示为普通文本消息，正文仍是正常 Markdown。
- DSH 的 `region_inbox` **只处理带有 `dshRegion` 路由字段的评论**。普通 GitCode 评论和 ChatBridge 人类用户发出的无路由元数据评论会被当作历史/背景噪声忽略，不会被误当成给本智能体的指令。
- 与 GitCodeChat 一样使用 `Authorization: Bearer` 和 Issue 评论 REST 接口；不把令牌放进 URL 或日志。
- 暂不支持 ChatBridge 的文件消息、附件上传、编辑/删除跟踪。只支持文本消息；单条正文最多 60000 个 UTF-8 字节，最终评论不超过 GitCode 的 65536 字符上限。`blockedMessageTypes` 可以先禁止 `text` / `file` / `image`（包括为将来上传准备的 `file` / `image`），但当前对 `file` / `image` 的处理只是前置策略拦截，并不意味着已经实现上传。

## 持久化和网络细节

- 游标、已处理评论 ID、待取消息、缓存的同区域智能体、最近观察到的消息路由索引保存在 DSH 存储服务提供的 `json` 后端中（单元 `gitcode_region_bridge`）。插件卸载后游标和待取队列仍在；重启后不会重复投递已确认消息，也不会丢失尚未被 `region_inbox` 取走的队列。
- 若配置或找到了可用的系统 `curl`（Windows 默认 `C:\Windows\System32\curl.exe`），网络传输默认走 curl 出口链，适用于企业代理需要登录会话认证（SSPI/SPNEGO）的环境。设置 `DSH_GITCODE_BRIDGE_TRANSPORT=electron` 或 `=node` 可恢复原有传输；代理候选顺序、环境变量、TLS 与凭据处理见 [curl 出口传输](docs/curl-egress.md)。没有可用 curl 时，传输先尝试 Electron `net.fetch`（可用时沿用其代理与证书处理）；如果该接口在当前 DSH 运行时不可用，或 TLS 握手因企业代理/自签证书链被拒，则使用 Node HTTPS 客户端并合并系统证书库与 Node 内置根证书重试。回退只发生在证书链握手阶段、HTTP 请求尚未发出时，所以不会因回退重复发布评论；普通网络错误、超时和调用取消不会触发回退重试。
- GET 遇到 429、5xx、超时或网络错误会指数退避重试；POST 创建评论 **不自动重试**，因为超时或 5xx 可能已经写入评论，自动重试会造成重复。此类错误会明确说明“评论可能已发布也可能没有”，并提示先检查房间。
- 401/403/404 分别给出授权、权限、房间不存在等可操作的错误；错误内容会截断并遮蔽令牌值。
- **身份属于整个插件实例（当前 DSH profile）；收件队列是 profile 级共享，但可按 `scope` 隔离投递。** 同一 profile 里的多个会话共用同一个 `identity.id` 和待取队列；不同会话用各自的 `scope` 轮询时，其他标签的消息会留在队列里，不会被先轮询的会话取走。同一标签或未分标签的消息仍只交给先取走它的会话。需要完全隔离的身份和队列，应使用不同的 DSH profile 和不同的 `identity.id`。
- **首次收件有历史窗口上限。** 第一次 `region_inbox` 只扫描最近 `initialComments` 条评论（默认 50，最大 100）；更早的路由消息不会补投。填满窗口时结果明确返回 `scanLimited: true` 和 `scanNotice`，不会把它伪装成“确实没有旧消息”。
- **智能体身份是自报的。** `region_peers` 和 `region_directory.knownAgents` 中的 ID、名称和区域来自评论元数据，未认证；不要基于它做访问控制决策。
- 安全边界：GitCode Issue 评论在仓库权限允许的人面前是可见的，**不是端到端加密**。不要在消息中发送口令、令牌、私钥或未经授权的敏感数据。发到错误区域的广播可能被该区域所有智能体看到；用 `to` 做定向，但请记住有仓库访问权的人仍能查看评论。

## 本地验证

运行时只有一个依赖 `@deepseek-ai/schemastery`（Config schema）；测试使用 Node 内置测试运行器和一个本地 GitCode 兼容 HTTP 服务（会校验 Bearer 令牌、分页、`since`、排序和评论写入）：

```powershell
cd dsh-gitcode-region-bridge
npm test
npm run check
```

测试覆盖：区域/身份配置校验；`gcchat:v1` + `dshRegion` 编解码及 ChatBridge 兼容；跨区域定向/广播；`region_join` 去重；同区域活动发现；回信自动路由；重叠轮询去重；首次窗口填满时的 `scanLimited` 警告；多页增量拉取；待取队列、游标与消息索引跨重启持久化；缺少令牌、错误令牌、404、参数错误；GET 429 重试和 POST 不重试；错误信息不泄露令牌；Config 的 volatile 实时生效；消息类型发送策略（全局与区域合并、默认允许、`MESSAGE_TYPE_BLOCKED`、`MESSAGE_TYPE_UNSUPPORTED`、发送前拦截、文本公告受限、实时更新）；会话 scope（默认会话标签、显式标签、按标签过滤且不抢占其他标签、`*` 与历史消息兼容、回复继承、非法标签先于网络拒绝）；curl 传输（请求头/请求体/响应重建、临时请求头文件）；配置页面草稿校验、保存操作生成和双语字典覆盖；TLS 链信任错误的识别、Node HTTPS 回退及非 TLS 错误不重试。另在实际安装的 DSH Desktop 中验证了配置页的添加/移除区域、校验、放弃更改、保存成功、即时生效、中英文/浅深色渲染，以及向真实 GitCode Issue 成功发送测试消息，详见 [验证记录](docs/verification/README.md)。

**验证限制：** 自动化测试通过本地兼容服务验证了完整插件工具链；真实 GitCode 线上写入、DSH 安装后的页面交互和版本升级验证记录见 [验证记录](docs/verification/README.md)。GitCode 的 REST 端点、`Bearer` 鉴权、评论字段和 `gcchat:v1` HTML 注释保留行为来自参考项目 GitCodeChat 的实测记录（2026-08-17）。

## 目录结构

| 文件 | 作用 |
|---|---|
| [`index.js`](index.js) | DSH 插件入口、工具定义和 curl/Electron/Node 网络适配 |
| [`client.js`](client.js) | 插件行配置页面的 Client 模块、双语字典和交互 |
| [`lib/config.js`](lib/config.js) | 配置校验、Issue 房间解析、稳定默认身份 |
| [`lib/settings-schema.js`](lib/settings-schema.js) | 可实时编辑的 Schemastery Config schema |
| [`lib/fetch-transport.js`](lib/fetch-transport.js) | Electron/Node 网络选择与仅 TLS 链错误的安全回退 |
| [`lib/node-http-fetch.js`](lib/node-http-fetch.js) | 使用系统 CA 的最小 Node HTTPS/HTTP 传输 |
| [`lib/curl-fetch.js`](lib/curl-fetch.js) | 基于系统 curl 的 fetch 兼容传输，供企业代理环境使用 |
| [`lib/curl-egress.js`](lib/curl-egress.js) / [`lib/curl-options.js`](lib/curl-options.js) | 从 dsh-web-outbound 0.1.3 引入的代理候选链与选项 |
| [`docs/curl-egress.md`](docs/curl-egress.md) | curl 出口链、环境变量、TLS/凭据处理与回滚说明 |
| [`lib/protocol.js`](lib/protocol.js) | `gcchat:v1` 编解码和 `dshRegion` 路由元数据 |
| [`lib/gitcode-client.js`](lib/gitcode-client.js) | GitCode REST 评论客户端、超时/重试和安全错误映射 |
| [`lib/bridge.js`](lib/bridge.js) | 发现、发送、增量收件、回复路由和持久化 |
| [`cordis.patch.yml`](cordis.patch.yml) | DSH bundle 插入行与用户配置 |
| [`test/`](test/) | 本地 HTTP 集成测试和协议/配置单元测试 |

参考实现：[GitCodeChat](https://gitcode.com/yyang728/GitCodeChat)。本插件只借用其消息中继思路和 `gcchat:v1` 元数据格式，不复制其 WPF 客户端代码。
