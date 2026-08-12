# 会话 Mock API 与模拟数据设计

## 目标

在后端接口尚未完成时，为后续的“会话列表”和“会话查询”页面提供可调用的本地接口与覆盖主要服务链路的稳定模拟数据。页面只能依赖正式接口路径和请求模块；后端可用后不修改页面组件即可切换至真实服务。

## 范围

- 提供 `GET /api/v1/conversations`，支持 `start`、`size`、可选 `callid`。
- 提供 `GET /api/v1/conversations/:callid`。
- 提供 26 条会话，支持每页 10 条时的三页分页。
- 为每条会话提供符合《初版接口文档》的详情，并覆盖未转人工、等待放弃、未接通、接通、多坐席、多次转人工、转接和咨询场景。
- 提供浏览器请求模块和自动化契约测试。

本次不实现“会话列表”或“会话查询”的页面 UI，不改变已有“数据血缘”页。

## 方案选择

### 方案 A：在页面组件中直接导入 JSON

实现最少，但页面会依赖本地数据结构；接真实接口时需要改写页面的数据来源、异常处理和请求状态。不采用。

### 方案 B：通过 Vite 开发服务器中间件模拟正式接口（采用）

Vite 仅在开发期拦截正式的 `/api/v1/conversations` 路径。页面通过 `fetch` 调用请求模块，既不知道也不导入模拟数据。将 `VITE_USE_MOCK_API` 设为 `false` 后，Mock 中间件停止拦截；同源部署时该路径应由后端或反向代理处理，若后端跨域部署，则通过 `VITE_API_BASE_URL` 配置服务根地址。需要注意，在没有配置后端代理的纯 Vite 开发服务器中，普通 `curl` 请求可能被 SPA history fallback 处理为 `200 text/html` 的 `index.html`，而不是 `404`；使用 `Accept: application/json` 可验证该 API 路径未被 Mock 处理，此时未配置真实服务则返回 `404`。

### 方案 C：引入 MSW 等第三方 Mock 框架

浏览器拦截能力强，但当前项目没有测试/Mock 依赖，引入一套新框架对两个 GET 接口没有必要。不采用。

## 模块边界

| 文件 | 职责 |
| --- | --- |
| `src/mocks/conversationFixtures.js` | 生成固定的 26 条详情数据和场景说明；不含 HTTP 或 Vue 代码。 |
| `src/mocks/conversationMockService.js` | 以 fixtures 为输入，实现分页、部分匹配查询和详情定位；抛出可序列化的业务错误。 |
| `src/mocks/viteConversationMockPlugin.js` | 将服务函数映射为两个 HTTP 路由，输出 JSON、400 和 404 响应。 |
| `src/api/conversations.js` | 为未来页面导出 `getConversations`、`getConversationDetail` 和统一的 `ApiRequestError`；只使用 HTTP。 |
| `vite.config.js` | 读取 `VITE_USE_MOCK_API`，开发环境启用/禁用 Vite Mock 中间件。 |
| `.env.example` | 记录 Mock 与真实接口切换变量。 |
| `test/conversationMockService.test.js` | 验证分页、查询、无结果、详情关联及关键链路边界。 |

## 接口与数据行为

### 列表

`GET /api/v1/conversations?start=0&size=10&callid=...` 返回接口文档定义的 `{ total, start, size, items }`。Mock 暂时按 `callid` 的不区分大小写部分匹配筛选；这只用于本地开发，页面不应向用户承诺具体匹配规则。`start` 必须是非负整数，`size` 必须是正整数，否则返回 400。

### 详情

`GET /api/v1/conversations/:callid` 返回单个完整会话。不存在的 `callid` 返回 404。所有返回详情的 `session.callid` 与路径值一致。

### 场景矩阵

模拟数据重复使用六类稳定场景，均保留不同的 `callid`、客户、时间和关联编号：

1. 未转人工：`transfer_datetime` 为空且 `human_transfers` 为空。
2. 排队放弃：`abandon_flag: true`，坐席数组必为空，并含释放原因。
3. 未放弃但未接通：排队保留，坐席数组为空。
4. 正常接通：一条坐席服务；部分记录含咨询事件。
5. 多坐席服务：同一转人工下按通话开始时间排序的多条坐席记录，包含指向通话编号的转接。
6. 多次转人工：按转人工时间排序，首条坐席服务通过转接关联下一条 `transfer_id`。

字段文档尚未明确来源的 `transfer_id`、`call_id`、`ring_duration`、`interaction_type`、`related_target_type` 以及咨询时间，均使用接口初版中的建议字段名与明确模拟值，便于联调时只在适配层替换。

## 切换真实接口

本地默认 `VITE_USE_MOCK_API=true`。后端就绪后设置：

```dotenv
VITE_USE_MOCK_API=false
# 同源部署时留空；跨域时设为例如 https://api.example.com
VITE_API_BASE_URL=
```

页面始终调用 `getConversations({ start, size, callid })` 和 `getConversationDetail(callid)`。如果真实响应存在字段差异，仅调整 `src/api/conversations.js` 中的适配逻辑；组件、路由、分页和搜索交互不应改动。

## 错误处理

请求模块在非 2xx 响应和无效 JSON 时抛出 `ApiRequestError`，保留 HTTP 状态和后端消息。未来页面据此展示加载、错误与空结果状态；空结果仍是成功响应 `{ total: 0, items: [] }`，不视为错误。

## 验证

使用 Node 内置测试运行器，不新增依赖。测试覆盖：第一页固定 10 条、最后一页 6 条、部分匹配、无结果、未知详情 404，以及场景矩阵中的链路约束。最后执行 `npm test` 和 `npm run build`。
