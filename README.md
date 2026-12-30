# `@quicman/mcp-server` — Quicman AI-Native Manufacturing MCP Server

[![Glama MCP Server](https://glama.ai/mcp/servers/@anyoa/quicman-mcp-server/badge)](https://glama.ai/mcp/servers/@anyoa/quicman-mcp-server)
[![License: MIT](https://img.shields.io/badge/License-MIT-emerald.svg)](./LICENSE)
[![MCP Protocol](https://img.shields.io/badge/MCP-2025--06--18%20%7C%202024--11--05-blue)](https://www.quicman.com/en/mcp)
[![Node](https://img.shields.io/badge/Node.js-%3E%3D18.18-brightgreen)](./package.json)

Official **Model Context Protocol (MCP)** server and companion DFM skill for **[Quicman (快造工场)](https://www.quicman.com)** — enabling hardware, robotics, embodied AI, and mechanical engineers to **upload local 3D/2D CAD drawings (`STEP` / `STL` / `IGES` / `DXF` / `PDF`), extract 3D bounding-box geometry, request 5-axis CNC & 3D printing quotes across 500+ certified materials, place orders, and monitor live factory MES production** directly inside **Cursor, Claude Desktop, Claude Code, Antigravity, Windsurf, and Cline**.

- **Zero runtime npm dependencies** — pure Node.js 18+ standard library (`<50ms` cold start, zero supply-chain bloat).
- **Direct local CAD streaming** — multi-megabyte `.step` / `.stl` binaries stream straight from disk over HTTPS to Quicman's NDA-protected gateway without entering LLM token windows.
- **Dual authentication** — supports both revocable `QUICMAN_API_KEY` (`qm_ak_...`) and zero-config 1-click browser authorization (`quicman_login` via `127.0.0.1` loopback).

---

## Quick Start (30 Seconds)

### Option A: Cursor / Antigravity / Windsurf / Claude Desktop (`mcp.json`)

```json
{
  "mcpServers": {
    "quicman": {
      "command": "npx",
      "args": ["-y", "@quicman/mcp-server"],
      "env": {
        "QUICMAN_API_KEY": "qm_ak_your_api_key_here"
      }
    }
  }
}
```

> **Zero-Env Mode**: You can omit `env.QUICMAN_API_KEY` completely and simply ask your AI assistant *"Login to Quicman"* — `quicman_login` will open your browser for 1-click authorization and save a revocable key to `~/.quicman/credentials.json` (`0600`).

### Option B: Claude Code CLI

```bash
claude mcp add quicman -e QUICMAN_API_KEY=qm_ak_your_api_key_here -- npx -y @quicman/mcp-server
```

### Option C: 国内主流 AI 软件接入（豆包 / WorkBuddy / 腾讯元宝 / Tokeny / Trae / Cherry Studio / Dify）

快造工场同时提供 **本地 `stdio`（国内 npmmirror 镜像加速）**、**云端免安装 `Streamable HTTP` 网关** 与 **OpenAPI 3.0 插件规范** 三种通道：

1. **腾讯 WorkBuddy / CodeBuddy (`~/.workbuddy/mcp.json`) & 字节 Trae / 通义灵码 / 文心快码**：
   ```json
   {
     "mcpServers": {
       "quicman": {
         "command": "npx",
         "args": ["-y", "--registry=https://registry.npmmirror.com", "@quicman/mcp-server"],
         "env": {
           "QUICMAN_API_KEY": "qm_ak_your_api_key_here"
         }
       }
     }
   }
   ```
   *注：在 WorkBuddy 保存后请前往「设置 → 连接器」点击 **信任** 并启用 `quicman`。*

2. **Tokeny 桌面端 (`type: "http"` 免装 Node.js 直连) & Cherry Studio (`streamableHttp`)**：
   ```json
   {
     "mcpServers": {
       "quicman": {
         "type": "http",
         "url": "https://www.quicman.com/api/cms/mcp",
         "headers": {
           "Authorization": "Bearer qm_ak_your_api_key_here"
         }
       }
     }
   }
   ```

3. **腾讯元宝（腾讯元器 `yuanqi.tencent.com`）**：
   - 进入「连接器与工具 → 新建自定义连接器（MCP）」，协议选择 **`streamableHttp`**：
   - 服务 URL：`https://www.quicman.com/api/cms/mcp`（或免 Header 直连：`https://www.quicman.com/api/cms/mcp?token=qm_ak_your_api_key_here`）
   - 请求头：`Authorization: Bearer qm_ak_your_api_key_here`
   - 验证保存并绑定智能体后，可一键发布至 **腾讯元宝 App / 网页版 / 微信**。

4. **豆包 / 扣子（Coze `coze.cn`） & Dify / FastGPT / 阿里云百炼**：
   - **MCP 接入**：在扣子空间 / 百炼 / Dify 选择 `Streamable HTTP`，填入 `https://www.quicman.com/api/cms/mcp` + Header `Authorization: Bearer qm_ak_...`，发布勾选「豆包」即可在豆包 App 查价下单盯产。
   - **OpenAPI 3.0 插件导入**：在扣子「资源库 → 插件 → 基于 OpenAPI 导入」或 Dify「自定义工具」直接填入 `https://www.quicman.com/api/cms/mcp/openapi.json`（Bearer Token 鉴权）。

Generate or revoke your API keys anytime at:
- **中文站**: https://www.quicman.com/zh/dashboard?section=security
- **Global**: https://www.quicman.com/en/dashboard?section=security
- **Interactive Docs**: https://www.quicman.com/zh/mcp | https://www.quicman.com/en/mcp

---

## Full-Lifecycle Manufacturing Tools (13 Tools)

| Stage | MCP Tool | Description |
| :--- | :--- | :--- |
| **1. Auth** | `quicman_auth_status` | Verify session, member profile, assigned DFM account team & active RFQ/order counts |
| **1. Auth** | `quicman_login` | 1-click `127.0.0.1` browser authorization or direct `qm_ak_...` key setup |
| **1. Auth** | `quicman_logout` | Remove cached credentials from `~/.quicman/credentials.json` |
| **2. CAD & AI** | `quicman_upload_drawing` | Stream local `STEP`/`STP`/`IGES`/`STL`/`3MF`/`DXF`/`DWG`/`PDF` up to 50MB; returns 3D bounding box (`L×W×H`), volume, surface area, 3D preview & DFM hints |
| **2. CAD & AI** | `quicman_generate_cad` | Generate 3D CAD models from text prompts or reference images via Quicman AI CAD Studio |
| **3. Quoting** | `quicman_list_part_options` | Search 5 manufacturing processes, 500+ engineering materials & surface finish CPQ tokens (`id|name`) |
| **3. Quoting** | `quicman_create_inquiry` | Create single-part or multi-part BOM inquiries (`RFQ-W-...`) synced to Quicman CRM |
| **3. Quoting** | `quicman_list_inquiries` | Filter and list RFQ inquiries by status or keyword |
| **3. Quoting** | `quicman_get_quote` | Retrieve itemized unit prices, total quote amount & DFM status by `RFQ-W-...` number |
| **4. Ordering** | `quicman_manage_addresses` | List, add, or set default shipping addresses |
| **4. Ordering** | `quicman_place_order` | Convert a `quoted` inquiry into an official purchase order (`PO-W-...`) |
| **4. Payment** | `quicman_create_payment` | Generate official WeChat Pay / Alipay QR links or submit corporate bank wire proof (human-verified payment) |
| **5. MES & Post-Order** | `quicman_track_order` | Query the live 6-stage CRM & Factory MES timeline (`Pending Payment → Paid → Production Submitted → MES In-Production → Shipped → Completed`) |
| **5. MES & Post-Order** | `quicman_confirm_and_invoice` | Confirm delivery receipt and apply for VAT Special / General invoices |

---

## Companion Agent Skill

This repository also bundles [`skills/quicman-manufacturing/SKILL.md`](./skills/quicman-manufacturing/SKILL.md), giving AI coding/CAD agents built-in DFM guardrails (minimum wall thickness by material, pocket depth-to-width limits, ISO 2768-mK tolerance cost rules, and CNC vs. 3D Printing vs. Vacuum Casting breakeven thresholds).

## Development & Testing

```bash
npm run build
npm test
```

## Contact & Engineering Support

- **Website**: https://www.quicman.com
- **China Domestic Engineering**: `quicman@redsun-rp.com` | `+86 13867890481`
- **Global RFQ & Engineering Desk**: `kelly@redsun-rp.com` | WhatsApp `+86 158 6752 4242`


## Glama MCP Directory & Inspector

Browse tool schemas, security scores, and inspect `@quicman/mcp-server` online on Glama:
- https://glama.ai/mcp/servers/@anyoa/quicman-mcp-server
