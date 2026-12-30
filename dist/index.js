#!/usr/bin/env node
import process from "node:process";
import { TOOLS, executeTool } from "./tools.js";
const SERVER_NAME = "@quicman/mcp-server";
const SERVER_VERSION = "1.0.1";
const SUPPORTED_PROTOCOLS = ["2025-06-18", "2025-03-26", "2024-11-05"];
const RESOURCES = [
    {
        uri: "quicman://guides/dfm-5axis-cnc-checklist",
        name: "Quicman 5-Axis CNC, 3D Printing & Vacuum Casting DFM Quick Guide",
        mimeType: "text/markdown",
        description: "Wall thickness, pocket depth-to-width ratios, tolerance cost multipliers, and EVT/DVT process selection rules for Quicman manufacturing.",
    },
    {
        uri: "quicman://guides/order-lifecycle",
        name: "Quicman RFQ-to-MES Production State Machine",
        mimeType: "text/markdown",
        description: "Reference for Quicman inquiry statuses (pending_quote -> quoting -> quoted -> ordered) and CRM/MES order stages.",
    },
];
const RESOURCE_CONTENTS = {
    "quicman://guides/dfm-5axis-cnc-checklist": `# 快造工场 (Quicman) 精密制造 DFM 黄金设计速查

1. **壁厚红线**：
   - CNC 金属件（6061 / 7075 / 304 / TC4）：推荐最小壁厚 \`≥ 0.8 mm\`；工程塑料（POM / PEEK / PC / ABS）：\`≥ 1.2 mm\`。
   - 工业 3D 打印：SLA 树脂 \`≥ 1.0 mm\`，SLS 尼龙 PA12 \`≥ 0.8 mm\`，SLM 金属打印 \`≥ 0.6 mm\`。
2. **内角圆角与深腔长径比**：
   - 立铣刀加工内垂直角必带圆角，推荐 \`R ≥ 1/3 × 腔深\`（标准非标规避清角成本）。
   - 腔深宽比 \`≤ 4:1\` 刚性最优；\`> 6:1\` 需长刃减振刀或五轴联动分面铣削。
3. **公差分级降本**：
   - 未注公差默认遵循 \`ISO 2768-mK\`（\`±0.1 mm\`）。
   - 轴承位、销孔与精密配合面局部标注 \`±0.03 mm\`（快造五轴 CNC 特定精密配合位支持 \`±0.03 mm\` + 三坐标 CMM 全检）；切勿全图无差别标注严苛公差，以免加工工时翻倍。
4. **EVT → DVT → PVT 工艺经济拐点**：
   - \`1–15 件\`：3D 打印（24h 极速验证）或五轴 CNC（高强功能件）。
   - \`20–300 件\`：手板复模 / 真空注型（尺寸误差 \`≤ ±0.1 mm\`，免开钢模，成本较传统开模直降 80%）。
   - \`500+ 件\`：快速模具注塑（含万级无尘注塑车间，适合医疗与光学零件）。
`,
    "quicman://guides/order-lifecycle": `# 快造工场 MCP 询价与 MES 排产状态机

## 一、询价单 (RFQ-W-...) 状态
- \`pending_quote\`：草稿待提交
- \`quoting\`：已推送快造 CRM，专属智造管家与 DFM 工程师核算报价中
- \`quoted\`：已出分项单价与总价（此时可调用 \`quicman_place_order\` 转正式订单）
- \`ordered\`：已转正式订单 \`PO-W-...\`
- \`cancelled\`：已作废

## 二、正式订单 (PO-W-...) 与工场 MES 状态
1. \`pending_payment\`：**待付款**（订单已创建，等待扫码支付或提交对公水单）
2. \`paid\`：**已付款**（资金确认，自动触发 CRM 赢单并进入排产队列）
3. \`pending_production\`：**提交排产**（CRM 成交合同已下发生产指令，等待工场接收）
4. \`in_production\`：**工场 MES 生产中**（快造工场 MES 已接收工单，正在上机加工与质检）
5. \`pending_receipt\`：**出库待收货**（零件通过全检打包发货）
6. \`completed\`：**已完成**（客户签收完成，支持一键开具增值税专票/普票）
`,
};
const PROMPTS = [
    {
        name: "quote-local-cad",
        description: "Upload a local CAD file, run DFM checks, match CPQ material/finish tokens, and submit a Quicman RFQ.",
        arguments: [
            { name: "filePath", description: "Local path to STEP/STL/IGES/DXF CAD drawing", required: true },
            { name: "materialKeyword", description: "Target material (e.g. 7075, 6061, TC4, PEEK, PA12)", required: false },
            { name: "quantity", description: "Target quantity", required: false },
        ],
    },
    {
        name: "track-production",
        description: "Check active Quicman RFQ quotes and live factory MES production orders.",
        arguments: [
            { name: "orderOrRfqNo", description: "Optional PO-W-... or RFQ-W-... number", required: false },
        ],
    },
];
let framingMode = "newline";
function sendJsonRpc(payload) {
    const json = JSON.stringify(payload);
    if (framingMode === "content-length") {
        const byteLen = Buffer.byteLength(json, "utf8");
        process.stdout.write(`Content-Length: ${byteLen}\r\n\r\n${json}`);
    }
    else {
        process.stdout.write(`${json}\n`);
    }
}
function sendResult(id, result) {
    sendJsonRpc({ jsonrpc: "2.0", id, result });
}
function sendError(id, code, message) {
    sendJsonRpc({ jsonrpc: "2.0", id, error: { code, message } });
}
async function handleRequest(msg) {
    const { id, method, params } = msg;
    const isNotification = id === undefined;
    try {
        switch (method) {
            case "initialize": {
                const requested = typeof params?.protocolVersion === "string" ? params.protocolVersion : "";
                const negotiated = SUPPORTED_PROTOCOLS.includes(requested)
                    ? requested
                    : "2024-11-05";
                if (!isNotification) {
                    sendResult(id ?? null, {
                        protocolVersion: negotiated,
                        capabilities: {
                            tools: { listChanged: false },
                            resources: { subscribe: false, listChanged: false },
                            prompts: { listChanged: false },
                        },
                        serverInfo: {
                            name: SERVER_NAME,
                            version: SERVER_VERSION,
                        },
                        instructions: "Quicman (快造工场, www.quicman.com) official manufacturing MCP server. Use `quicman_auth_status` / `quicman_login` to connect, `quicman_upload_drawing` to upload local STEP/STL/DXF/PDF CAD drawings, `quicman_list_part_options` to look up exact CPQ material/finish tokens (`id|name`), `quicman_create_inquiry` & `quicman_get_quote` for quoting, `quicman_place_order` & `quicman_create_payment` after human price confirmation, and `quicman_track_order` for live factory MES production tracking.",
                    });
                }
                return;
            }
            case "notifications/initialized":
            case "notifications/cancelled":
                return;
            case "ping": {
                if (!isNotification)
                    sendResult(id ?? null, {});
                return;
            }
            case "tools/list": {
                if (!isNotification) {
                    sendResult(id ?? null, { tools: TOOLS });
                }
                return;
            }
            case "tools/call": {
                const toolName = String(params?.name || "");
                const toolArgs = params?.arguments ?? {};
                try {
                    const output = await executeTool(toolName, toolArgs);
                    if (!isNotification) {
                        sendResult(id ?? null, {
                            content: [
                                {
                                    type: "text",
                                    text: JSON.stringify(output, null, 2),
                                },
                            ],
                            structuredContent: output,
                            isError: false,
                        });
                    }
                }
                catch (toolErr) {
                    const errText = toolErr instanceof Error ? toolErr.message : String(toolErr);
                    if (!isNotification) {
                        sendResult(id ?? null, {
                            content: [
                                {
                                    type: "text",
                                    text: JSON.stringify({ error: errText }, null, 2),
                                },
                            ],
                            isError: true,
                        });
                    }
                }
                return;
            }
            case "resources/list": {
                if (!isNotification) {
                    sendResult(id ?? null, { resources: RESOURCES });
                }
                return;
            }
            case "resources/templates/list": {
                if (!isNotification) {
                    sendResult(id ?? null, { resourceTemplates: [] });
                }
                return;
            }
            case "resources/read": {
                const uri = String(params?.uri || "");
                const text = RESOURCE_CONTENTS[uri];
                if (!text) {
                    if (!isNotification)
                        sendError(id ?? null, -32602, `Resource not found: ${uri}`);
                    return;
                }
                if (!isNotification) {
                    sendResult(id ?? null, {
                        contents: [
                            {
                                uri,
                                mimeType: "text/markdown",
                                text,
                            },
                        ],
                    });
                }
                return;
            }
            case "prompts/list": {
                if (!isNotification) {
                    sendResult(id ?? null, { prompts: PROMPTS });
                }
                return;
            }
            case "prompts/get": {
                const name = String(params?.name || "");
                const pArgs = params?.arguments ?? {};
                if (name === "quote-local-cad") {
                    const fp = pArgs.filePath || "<path-to-cad-file>";
                    const mat = pArgs.materialKeyword || "6061";
                    const qty = pArgs.quantity || "5";
                    sendResult(id ?? null, {
                        description: "Quicman CAD-to-RFQ workflow",
                        messages: [
                            {
                                role: "user",
                                content: {
                                    type: "text",
                                    text: `请检查我的快造工场登录状态（未登录则调用 quicman_login），然后上传本地图纸 ${fp}，检索匹配“${mat}”的材料与常用表面处理编码，给出简要 DFM 评估后，按数量 ${qty} 件创建并提交快造工场询价单。`,
                                },
                            },
                        ],
                    });
                    return;
                }
                if (name === "track-production") {
                    const target = pArgs.orderOrRfqNo
                        ? `单号 ${pArgs.orderOrRfqNo}`
                        : "我最近的询价单与生产订单";
                    sendResult(id ?? null, {
                        description: "Quicman quote & live MES production status check",
                        messages: [
                            {
                                role: "user",
                                content: {
                                    type: "text",
                                    text: `请帮我查询快造工场 ${target} 的最新报价结果与工场 MES 生产排产时间线。`,
                                },
                            },
                        ],
                    });
                    return;
                }
                if (!isNotification)
                    sendError(id ?? null, -32602, `Unknown prompt: ${name}`);
                return;
            }
            default: {
                if (!isNotification) {
                    sendError(id ?? null, -32601, `Method not found: ${method}`);
                }
            }
        }
    }
    catch (err) {
        if (!isNotification) {
            sendError(id ?? null, -32603, err instanceof Error ? err.message : "Internal server error");
        }
    }
}
function runCliArgsCheck() {
    const argv = process.argv.slice(2);
    if (argv.includes("--version") || argv.includes("-v")) {
        process.stdout.write(`${SERVER_NAME} v${SERVER_VERSION}\n`);
        return true;
    }
    if (argv.includes("--help") || argv.includes("-h")) {
        process.stdout.write(`${SERVER_NAME} v${SERVER_VERSION}\n` +
            `Official Quicman (快造工场) Model Context Protocol Server (stdio)\n\n` +
            `Environment Variables:\n` +
            `  QUICMAN_API_KEY    Optional qm_ak_... key (or authenticate interactively via quicman_login tool)\n` +
            `  QUICMAN_BASE_URL   API gateway URL (default: https://www.quicman.com)\n\n` +
            `Docs: https://www.quicman.com/en/mcp | https://www.quicman.com/zh/mcp\n`);
        return true;
    }
    return false;
}
function startStdioServer() {
    let buffer = Buffer.alloc(0);
    const drainBuffer = () => {
        while (buffer.length > 0) {
            // Support LSP-style Content-Length header framing if client sends it
            const preview = buffer.subarray(0, Math.min(buffer.length, 32)).toString("utf8");
            if (preview.startsWith("Content-Length:")) {
                framingMode = "content-length";
                const headerEnd = buffer.indexOf("\r\n\r\n");
                if (headerEnd === -1)
                    return;
                const headerText = buffer.subarray(0, headerEnd).toString("utf8");
                const match = /Content-Length:\s*(\d+)/i.exec(headerText);
                if (!match) {
                    buffer = buffer.subarray(headerEnd + 4);
                    continue;
                }
                const contentLen = Number(match[1]);
                const bodyStart = headerEnd + 4;
                if (buffer.length < bodyStart + contentLen)
                    return;
                const jsonStr = buffer.subarray(bodyStart, bodyStart + contentLen).toString("utf8");
                buffer = buffer.subarray(bodyStart + contentLen);
                dispatchRawJson(jsonStr);
                continue;
            }
            // Standard MCP SDK newline-delimited JSON-RPC framing
            const nlIdx = buffer.indexOf(0x0a);
            if (nlIdx === -1)
                return;
            const line = buffer.subarray(0, nlIdx).toString("utf8").replace(/\r$/, "").trim();
            buffer = buffer.subarray(nlIdx + 1);
            if (!line)
                continue;
            framingMode = "newline";
            dispatchRawJson(line);
        }
    };
    const dispatchRawJson = (raw) => {
        try {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) {
                for (const item of parsed) {
                    if (item && typeof item === "object") {
                        void handleRequest(item);
                    }
                }
            }
            else if (parsed && typeof parsed === "object") {
                void handleRequest(parsed);
            }
        }
        catch (err) {
            sendError(null, -32700, `Parse error: ${err instanceof Error ? err.message : "Invalid JSON"}`);
        }
    };
    process.stdin.on("data", (chunk) => {
        buffer = buffer.length === 0 ? chunk : Buffer.concat([buffer, chunk]);
        drainBuffer();
    });
    process.stdin.on("end", () => {
        process.exit(0);
    });
}
if (!runCliArgsCheck()) {
    startStdioServer();
}
