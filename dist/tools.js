import path from "node:path";
import { clearStoredCredentials, getCredentialsPath, performBrowserCallbackLogin, resolveActiveApiKey, saveStoredCredentials, } from "./auth.js";
import { QuicmanClient } from "./client.js";
export const TOOLS = [
    {
        name: "quicman_auth_status",
        description: "Check Quicman (快造工场) authentication status, current member profile, assigned DFM account team (salesperson & engineering assistant), and summary counts of inquiries, orders, and unread factory notifications.",
        annotations: {
            title: "Check Quicman Auth & Account Status",
            readOnlyHint: true,
            openWorldHint: true,
        },
        inputSchema: {
            type: "object",
            properties: {},
            additionalProperties: false,
        },
    },
    {
        name: "quicman_login",
        description: "Authenticate with Quicman (快造工场). Either launches a secure 127.0.0.1 local browser authorization flow (user logs in via WeChat QR / SMS / password on www.quicman.com without exposing credentials to the AI) OR saves a provided `qm_ak_...` API key directly to `~/.quicman/credentials.json`.",
        annotations: {
            title: "Login / Authorize Quicman Account",
            readOnlyHint: false,
            destructiveHint: false,
            openWorldHint: true,
        },
        inputSchema: {
            type: "object",
            properties: {
                apiKey: {
                    type: "string",
                    description: "Optional `qm_ak_...` API key generated from Quicman Dashboard (Account Security). Omit to launch 1-click browser authorization.",
                },
                locale: {
                    type: "string",
                    enum: ["zh", "en", "ja", "ko"],
                    description: "Language for the browser authorization page (defaults to zh).",
                },
                clientName: {
                    type: "string",
                    description: "Display label for the issued key in Quicman Dashboard (e.g. 'Cursor Mac' or 'Claude Code').",
                },
            },
            additionalProperties: false,
        },
    },
    {
        name: "quicman_logout",
        description: "Remove locally cached Quicman MCP credentials from `~/.quicman/credentials.json`.",
        annotations: {
            title: "Clear Local Quicman Credentials",
            readOnlyHint: false,
            destructiveHint: false,
        },
        inputSchema: {
            type: "object",
            properties: {},
            additionalProperties: false,
        },
    },
    {
        name: "quicman_upload_drawing",
        description: "Upload a local 3D/2D CAD drawing or production file from disk directly to Quicman (STEP, STP, IGES, IGS, STL, 3MF, OBJ, DXF, DWG, PDF, PNG, JPG, ZIP up to 50MB). Automatically runs CFS 3D geometry parsing to extract bounding-box dimensions (length × width × height in mm), volume, surface area, 3D preview URL, and preliminary DFM hints.",
        annotations: {
            title: "Upload CAD Drawing & Parse 3D Geometry",
            readOnlyHint: false,
            destructiveHint: false,
            openWorldHint: true,
        },
        inputSchema: {
            type: "object",
            required: ["filePath"],
            properties: {
                filePath: {
                    type: "string",
                    description: "Absolute or relative local disk path to the CAD file (e.g. './cad/joint_arm.step').",
                },
                uploadType: {
                    type: "string",
                    enum: ["cad_drawing", "production_file"],
                    description: "'cad_drawing' (default) uploads to /drawing/upload with 3D geometry parsing; 'production_file' uploads auxiliary 2D tolerance PDFs, BOM spreadsheets, or bank wire receipts to /api/cms/production-file/upload.",
                },
                waitThumbnail: {
                    type: "boolean",
                    description: "If true (default), briefly polls for the rendered 3D thumbnail URL when CFS finishes parsing.",
                },
            },
            additionalProperties: false,
        },
    },
    {
        name: "quicman_generate_cad",
        description: "Generate a 3D CAD model from natural language or reference image via Quicman AI CAD Studio (/cms/member/cad/jobs), or check generation job status and download URLs.",
        annotations: {
            title: "AI Text/Image to 3D CAD Studio",
            readOnlyHint: false,
            openWorldHint: true,
        },
        inputSchema: {
            type: "object",
            properties: {
                action: {
                    type: "string",
                    enum: ["submit", "status", "list"],
                    description: "'submit' starts a new CAD generation job; 'status' checks jobId; 'list' returns recent 20 jobs.",
                },
                prompt: {
                    type: "string",
                    description: "Natural language mechanical/appearance description when action='submit'.",
                },
                jobId: {
                    type: "number",
                    description: "CAD job ID when action='status'.",
                },
                mode: {
                    type: "string",
                    enum: ["cad", "appearance"],
                    description: "'cad' (default, parametric STEP/STL) or 'appearance' (3D mesh from prompt/image).",
                },
                imageUrl: {
                    type: "string",
                    description: "Optional reference image URL when mode='appearance'.",
                },
                tier: {
                    type: "string",
                    enum: ["fast", "pro"],
                    description: "Quality tier when mode='appearance'.",
                },
            },
            additionalProperties: false,
        },
    },
    {
        name: "quicman_list_part_options",
        description: "Search Quicman's live CPQ manufacturing catalog: 5 core processes (CNC机加工, 3D打印, 精密钣金, 手板复模, 模具注塑), 500+ engineering materials (e.g. 7075, 6061, TC4, 316L, PEEK, PA12), and surface finishes (e.g. 阳极氧化, 喷砂, 钝化, 电镀). Always pass the returned `token` ('id|name') into `quicman_create_inquiry`.",
        annotations: {
            title: "Search CPQ Processes, Materials & Surface Finishes",
            readOnlyHint: true,
            openWorldHint: true,
        },
        inputSchema: {
            type: "object",
            properties: {
                keyword: {
                    type: "string",
                    description: "Filter keyword (e.g. '7075', '6061', '钛', 'PEEK', '阳极', '喷砂', 'PA12').",
                },
                category: {
                    type: "string",
                    description: "Optional material category filter (e.g. '铝合金', '不锈钢', '塑料', '钛合金').",
                },
                limit: {
                    type: "number",
                    description: "Max items to return per list (default 40, max 200).",
                },
            },
            additionalProperties: false,
        },
    },
    {
        name: "quicman_create_inquiry",
        description: "Create a manufacturing RFQ inquiry (`RFQ-W-...`) with one or multiple uploaded CAD parts and automatically submit it to Quicman's CRM & DFM engineering quote center.",
        annotations: {
            title: "Create & Submit Manufacturing RFQ Inquiry",
            readOnlyHint: false,
            destructiveHint: false,
            openWorldHint: true,
        },
        inputSchema: {
            type: "object",
            required: ["parts"],
            properties: {
                projectName: {
                    type: "string",
                    description: "Project or BOM name (e.g. '人形机器人肩部关节 EVT 打样').",
                },
                expectedDate: {
                    type: "string",
                    description: "Optional target delivery date in YYYY-MM-DD format.",
                },
                remark: {
                    type: "string",
                    description: "Overall RFQ engineering notes (NDA, general tolerance ISO 2768-mK, inspection report, packaging).",
                },
                addressId: {
                    type: "number",
                    description: "Optional shipping address ID from `quicman_manage_addresses`.",
                },
                autoSubmit: {
                    type: "boolean",
                    description: "If true (default), immediately submits the inquiry to Quicman CRM for quoting.",
                },
                parts: {
                    type: "array",
                    description: "List of parts to quote (1 or more).",
                    items: {
                        type: "object",
                        properties: {
                            partName: { type: "string", description: "Part name (e.g. '肩关节轴承座')." },
                            partCode: { type: "string", description: "Optional part number (e.g. 'JNT-01')." },
                            fileName: { type: "string", description: "Original CAD filename." },
                            downloadAddress: {
                                type: "string",
                                description: "Uploaded CAD URL (`drawingAddress` returned by `quicman_upload_drawing`).",
                            },
                            drawingAddress: {
                                type: "string",
                                description: "Alias of `downloadAddress` from `quicman_upload_drawing`.",
                            },
                            previewAddress: { type: "string", description: "3D preview address from `quicman_upload_drawing`." },
                            previewImage: { type: "string", description: "Thumbnail image URL from `quicman_upload_drawing`." },
                            taskId: { type: "string", description: "CFS parse taskId from `quicman_upload_drawing`." },
                            process: {
                                type: "string",
                                description: "Manufacturing process: 'CNC机加工' | '3D打印' | '精密钣金' | '手板复模' | '模具注塑'.",
                            },
                            material: {
                                type: "string",
                                description: "CPQ material token (`id|name`) from `quicman_list_part_options`, e.g. '102|铝合金-7075'.",
                            },
                            finish: {
                                type: "string",
                                description: "CPQ finish token(s) (`id|name`, comma-separated for multiple finishes) or '无', from `quicman_list_part_options`.",
                            },
                            quantity: { type: "number", description: "Order quantity (default 1)." },
                            unit: { type: "string", description: "Unit (default '件')." },
                            lengthVal: { type: "string", description: "Parsed X length in mm." },
                            widthVal: { type: "string", description: "Parsed Y width in mm." },
                            heightVal: { type: "string", description: "Parsed Z height in mm." },
                            volume: { type: "string", description: "Parsed 3D volume in mm³." },
                            surfaceArea: { type: "string", description: "Parsed 3D surface area in mm²." },
                            productionMaterials: {
                                type: "string",
                                description: "Optional JSON array or URL of 2D engineering tolerance PDFs uploaded via uploadType='production_file'.",
                            },
                            materialNote: { type: "string", description: "Material grade/heat-treatment remarks." },
                            accessory: { type: "string", description: "'无' (default) or '有' (thread inserts, helicoils, dowel pins)." },
                            accessoryNote: { type: "string", description: "Accessory specification (e.g. 'M4×1.5D 钢丝螺套 4处')." },
                            note: { type: "string", description: "Part-specific tolerance, thread, roughness (Ra 0.8/1.6), or fit notes." },
                        },
                    },
                },
            },
            additionalProperties: false,
        },
    },
    {
        name: "quicman_list_inquiries",
        description: "List the member's manufacturing RFQ inquiries with status, quoted totals, and pagination.",
        annotations: {
            title: "List My RFQ Inquiries",
            readOnlyHint: true,
            openWorldHint: true,
        },
        inputSchema: {
            type: "object",
            properties: {
                status: {
                    type: "string",
                    enum: ["pending_quote", "quoting", "quoted", "ordered", "cancelled"],
                    description: "Optional inquiry status filter.",
                },
                keyword: { type: "string", description: "Optional search keyword (RFQ number or project name)." },
                pageNum: { type: "number", description: "Page number (default 1)." },
                pageSize: { type: "number", description: "Page size (default 10)." },
            },
            additionalProperties: false,
        },
    },
    {
        name: "quicman_get_quote",
        description: "Get full quote details for an inquiry by RFQ number (e.g. 'RFQ-W-20261228-335') or numeric ID, including per-part unit prices, line totals, overall quoted amount, assigned DFM account team, and whether it is ready to place an order.",
        annotations: {
            title: "Get RFQ Quote & Itemized Pricing",
            readOnlyHint: true,
            openWorldHint: true,
        },
        inputSchema: {
            type: "object",
            required: ["inquiryIdOrNo"],
            properties: {
                inquiryIdOrNo: {
                    type: "string",
                    description: "RFQ number (e.g. 'RFQ-W-20261228-335') or numeric inquiry ID.",
                },
            },
            additionalProperties: false,
        },
    },
    {
        name: "quicman_manage_addresses",
        description: "List, add, or set default shipping addresses for manufacturing orders.",
        annotations: {
            title: "Manage Shipping Addresses",
            readOnlyHint: false,
            openWorldHint: true,
        },
        inputSchema: {
            type: "object",
            properties: {
                action: {
                    type: "string",
                    enum: ["list", "create", "set_default"],
                    description: "Action to perform (defaults to 'list').",
                },
                addressId: { type: "number", description: "Address ID (for 'set_default' or updating existing address)." },
                contactName: { type: "string", description: "Recipient name (required for 'create')." },
                phone: { type: "string", description: "Recipient phone number (required for 'create')." },
                province: { type: "string", description: "Province / State." },
                city: { type: "string", description: "City." },
                district: { type: "string", description: "District / County." },
                detail: { type: "string", description: "Street address detail (required for 'create')." },
                isDefault: { type: "boolean", description: "Set as default shipping address." },
            },
            additionalProperties: false,
        },
    },
    {
        name: "quicman_place_order",
        description: "Convert a quoted inquiry (`status = 'quoted'`) into an official production order (`PO-W-...`). Always confirm the quoted amount and shipping address with the human user before calling this tool.",
        annotations: {
            title: "Place Official Manufacturing Order",
            readOnlyHint: false,
            destructiveHint: false,
            openWorldHint: true,
        },
        inputSchema: {
            type: "object",
            required: ["inquiryIdOrNo"],
            properties: {
                inquiryIdOrNo: {
                    type: "string",
                    description: "Quoted RFQ number (e.g. 'RFQ-W-...') or numeric inquiry ID.",
                },
                addressId: {
                    type: "number",
                    description: "Optional shipping address ID (uses default address if omitted).",
                },
                generateContract: {
                    type: "boolean",
                    description: "If true, also generates a formal electronic manufacturing contract draft for this inquiry.",
                },
            },
            additionalProperties: false,
        },
    },
    {
        name: "quicman_create_payment",
        description: "Generate an official WeChat Pay or Alipay payment QR/URL for a pending order (`PO-W-...`), retrieve corporate bank wire account details, or submit an uploaded bank wire transfer receipt (`proofFile`). Never charges automatically — returns payment link/QR for human confirmation.",
        annotations: {
            title: "Prepare Order Payment Link / Bank Wire",
            readOnlyHint: false,
            destructiveHint: false,
            openWorldHint: true,
        },
        inputSchema: {
            type: "object",
            properties: {
                orderIdOrNo: {
                    type: "string",
                    description: "Order number (e.g. 'PO-W-...') or numeric order ID. Omit when method='config_only'.",
                },
                method: {
                    type: "string",
                    enum: ["wechat", "alipay", "bank_transfer", "config_only"],
                    description: "'wechat' (WeChat Native QR), 'alipay' (Alipay QR/link), 'bank_transfer' (submit wire receipt), or 'config_only' (view bank account & available channels).",
                },
                proofFile: {
                    type: "string",
                    description: "Uploaded receipt URL (from `quicman_upload_drawing` with uploadType='production_file') when method='bank_transfer'.",
                },
            },
            additionalProperties: false,
        },
    },
    {
        name: "quicman_track_order",
        description: "Monitor real-time manufacturing & factory MES production status. Pass `orderIdOrNo` (e.g. 'PO-W-...') to inspect the 6-stage CRM/MES production timeline (`待付款 → 已付款 → 提交排产 → 工场MES生产中 → 出库待收货 → 签收完成`), part details, service team, payment status, and recent factory notifications; or omit `orderIdOrNo` to list all orders.",
        annotations: {
            title: "Track Live Order & Factory MES Production",
            readOnlyHint: true,
            openWorldHint: true,
        },
        inputSchema: {
            type: "object",
            properties: {
                orderIdOrNo: {
                    type: "string",
                    description: "Optional order number (e.g. 'PO-W-...') or numeric order ID for full MES timeline tracking.",
                },
                status: {
                    type: "string",
                    enum: [
                        "pending_payment",
                        "paid",
                        "pending_production",
                        "in_production",
                        "pending_receipt",
                        "completed",
                    ],
                    description: "Optional status filter when listing multiple orders.",
                },
                pageNum: { type: "number", description: "Page number when listing orders (default 1)." },
                pageSize: { type: "number", description: "Page size when listing orders (default 10)." },
            },
            additionalProperties: false,
        },
    },
    {
        name: "quicman_confirm_and_invoice",
        description: "Confirm delivery receipt for a shipped order, manage VAT invoice profiles, or submit a VAT Special / General invoice application for completed/paid orders.",
        annotations: {
            title: "Confirm Receipt & Apply VAT Invoice",
            readOnlyHint: false,
            openWorldHint: true,
        },
        inputSchema: {
            type: "object",
            required: ["action"],
            properties: {
                action: {
                    type: "string",
                    enum: ["confirm_receipt", "list_invoice_profiles", "apply_invoice", "list_invoices"],
                    description: "Post-production action to execute.",
                },
                orderIdOrNo: {
                    type: "string",
                    description: "Order number or ID when action='confirm_receipt'.",
                },
                orderIds: {
                    type: "array",
                    items: { type: "number" },
                    description: "Numeric order IDs to include when action='apply_invoice'.",
                },
                invoiceType: {
                    type: "string",
                    enum: ["special", "general"],
                    description: "'special' (增值税专用发票) or 'general' (增值税普通发票).",
                },
                title: { type: "string", description: "Company or invoice title." },
                taxId: { type: "string", description: "Taxpayer Identification Number (纳税人识别号)." },
                email: { type: "string", description: "Recipient email for electronic invoice." },
                address: { type: "string", description: "Registered company address." },
                phone: { type: "string", description: "Registered company phone." },
                bankName: { type: "string", description: "Company bank name." },
                bankAccount: { type: "string", description: "Company bank account number." },
            },
            additionalProperties: false,
        },
    },
];
function computeDfmHints(item, ext) {
    const hints = [];
    const l = Number(item.length ?? 0);
    const w = Number(item.width ?? 0);
    const h = Number(item.height ?? 0);
    const vol = Number(item.volume ?? 0);
    if (l > 0 && w > 0 && h > 0) {
        const dims = [l, w, h].sort((a, b) => a - b);
        const minDim = dims[0];
        const maxDim = dims[2];
        if (minDim < 1.0) {
            hints.push(`最小外廓厚度仅 ${minDim.toFixed(2)} mm（<1.0 mm）：若为薄壁件，CNC 机加工建议金属壁厚 ≥0.8 mm、工程塑料 ≥1.2 mm，必要时备注防变形装夹要求。`);
        }
        if (maxDim / Math.max(minDim, 0.01) > 25) {
            hints.push(`长厚比达 ${(maxDim / Math.max(minDim, 0.01)).toFixed(1)}:1，属于细长/薄板结构，建议在询价备注中明确平面度公差要求。`);
        }
        if (maxDim > 800) {
            hints.push(`最大尺寸 ${maxDim.toFixed(1)} mm 属于大型结构件：快造工场支持龙门 CNC、大幅面 SLA 拼接与钣金折弯，请在备注说明是否允许拆件或整料加工。`);
        }
        if (vol > 0) {
            const bboxVol = l * w * h;
            const fillRatio = vol / bboxVol;
            if (fillRatio < 0.12) {
                hints.push(`实体体积占包围盒比例仅 ${(fillRatio * 100).toFixed(1)}%（高去除率腔体/镂空结构）：若为单件手板可对比 SLS/SLM 3D 打印与五轴 CNC 成本。`);
            }
        }
    }
    else if ([".pdf", ".dxf", ".dwg"].includes(ext)) {
        hints.push("当前上传为 2D 工程图纸：建议搭配 3D STEP 模型一同提交（可将 2D PDF 作为零件生产资料补充公差与螺纹要求）。");
    }
    return hints;
}
export async function executeTool(name, rawArgs) {
    const args = rawArgs || {};
    const client = new QuicmanClient();
    switch (name) {
        case "quicman_auth_status": {
            const { apiKey, source } = resolveActiveApiKey();
            if (!apiKey) {
                return {
                    authenticated: false,
                    credentialSource: "none",
                    baseUrl: client.getBaseUrl(),
                    credentialsFile: getCredentialsPath(),
                    nextStep: "尚未登录。请调用 `quicman_login` 拉起本地浏览器一键授权，或在官网个人中心（账号安全）生成 `qm_ak_...` 密钥。",
                };
            }
            const userRes = await client.requestJson("/cms/auth/userInfo");
            let overview = null;
            try {
                const ovRes = await client.requestJson("/cms/member/overview");
                overview = ovRes.data ?? null;
            }
            catch {
                // non-fatal
            }
            return {
                authenticated: true,
                credentialSource: source,
                baseUrl: client.getBaseUrl(),
                keyPreview: `${apiKey.slice(0, 12)}...${apiKey.slice(-4)}`,
                user: userRes.user ?? userRes.data ?? null,
                overview,
            };
        }
        case "quicman_login": {
            const directKey = typeof args.apiKey === "string" ? args.apiKey.trim() : "";
            if (directKey) {
                if (!directKey.startsWith("qm_ak_")) {
                    throw new Error("无效的密钥格式：快造工场 MCP 访问密钥应以 `qm_ak_` 开头。");
                }
                const savedTo = saveStoredCredentials({
                    apiKey: directKey,
                    baseUrl: client.getBaseUrl(),
                    savedAt: new Date().toISOString(),
                });
                const verifyClient = new QuicmanClient();
                const userRes = await verifyClient.requestJson("/cms/auth/userInfo");
                return {
                    authenticated: true,
                    mode: "direct_api_key",
                    savedTo,
                    user: userRes.user ?? null,
                    message: "快造工场 MCP 访问密钥验证通过并已保存至本地。",
                };
            }
            const locale = args.locale === "en" || args.locale === "ja" || args.locale === "ko" ? args.locale : "zh";
            const clientName = typeof args.clientName === "string" ? args.clientName : undefined;
            const loginRes = await performBrowserCallbackLogin({
                baseUrl: client.getBaseUrl(),
                locale,
                clientName,
            });
            const userRes = await client.requestJson("/cms/auth/userInfo");
            return {
                authenticated: true,
                mode: "browser_loopback_oauth",
                savedTo: loginRes.savedTo,
                user: userRes.user ?? null,
                message: "浏览器一键授权完成，已成功连接快造工场账号。",
            };
        }
        case "quicman_logout": {
            const removed = clearStoredCredentials();
            return {
                removed,
                credentialsFile: getCredentialsPath(),
                note: process.env.QUICMAN_API_KEY
                    ? "本地凭证文件已清理，但当前环境变量 QUICMAN_API_KEY 仍已设置。"
                    : "已清除本机保存的快造工场 MCP 登录凭证。",
            };
        }
        case "quicman_upload_drawing": {
            const filePath = String(args.filePath || "").trim();
            if (!filePath) {
                throw new Error("filePath 不能为空");
            }
            const uploadType = args.uploadType === "production_file" ? "production_file" : "cad_drawing";
            const ext = path.extname(filePath).toLowerCase();
            if (uploadType === "production_file") {
                const res = await client.uploadLocalFile(filePath, "/api/cms/production-file/upload");
                return {
                    uploadType: "production_file",
                    fileName: res.originalFilename || path.basename(filePath),
                    url: res.url,
                    serverPath: res.fileName,
                    sizeBytes: res.size,
                    usageHint: "可将此 url 填入 `quicman_create_inquiry` 的零件 `productionMaterials` 字段（2D 公差工程图/BOM），或填入 `quicman_create_payment` 的 `proofFile` 字段（对公打款水单）。",
                };
            }
            const res = await client.uploadLocalFile(filePath, "/drawing/upload");
            const rawData = Array.isArray(res.data) ? res.data[0] : res.data;
            const item = (rawData && typeof rawData === "object" ? rawData : {});
            const waitThumbnail = args.waitThumbnail !== false;
            const taskId = typeof item.taskId === "string" ? item.taskId : "";
            if (waitThumbnail && taskId && !item.previewImage && /^\d+$/.test(taskId)) {
                for (let i = 0; i < 4; i++) {
                    await new Promise((r) => setTimeout(r, 2000));
                    try {
                        const thumbRes = await client.requestJson(`/drawing/thumbnail/${taskId}`, { requireAuth: false });
                        if (thumbRes.data?.ready && thumbRes.data?.previewImage) {
                            item.previewImage = thumbRes.data.previewImage;
                            break;
                        }
                    }
                    catch {
                        break;
                    }
                }
            }
            const dfmHints = computeDfmHints(item, ext);
            return {
                uploadType: "cad_drawing",
                localFile: path.resolve(filePath),
                fileName: path.basename(filePath),
                parsedGeometry: {
                    taskId: item.taskId,
                    readStatus: item.readStatus,
                    lengthMm: item.length != null ? String(item.length) : "0",
                    widthMm: item.width != null ? String(item.width) : "0",
                    heightMm: item.height != null ? String(item.height) : "0",
                    volumeMm3: item.volume != null ? String(item.volume) : "0",
                    surfaceAreaMm2: item.area != null ? String(item.area) : "0",
                    drawingAddress: item.drawingAddress,
                    previewAddress: item.previewAddress,
                    previewImage: item.previewImage ?? null,
                },
                dfmHints,
                inquiryPartTemplate: {
                    fileName: path.basename(filePath),
                    partName: String(item.productName || path.basename(filePath, ext)),
                    downloadAddress: item.drawingAddress,
                    previewAddress: item.previewAddress,
                    previewImage: item.previewImage ?? undefined,
                    taskId: item.taskId,
                    lengthVal: item.length != null ? String(item.length) : undefined,
                    widthVal: item.width != null ? String(item.width) : undefined,
                    heightVal: item.height != null ? String(item.height) : undefined,
                    volume: item.volume != null ? String(item.volume) : undefined,
                    surfaceArea: item.area != null ? String(item.area) : undefined,
                },
            };
        }
        case "quicman_generate_cad": {
            const action = typeof args.action === "string" ? args.action : "submit";
            if (action === "list") {
                const res = await client.requestJson("/cms/member/cad/jobs");
                return { jobs: res.data };
            }
            if (action === "status") {
                if (!args.jobId)
                    throw new Error("action='status' 时必须提供 jobId");
                const res = await client.requestJson(`/cms/member/cad/jobs/${Number(args.jobId)}`);
                return { job: res.data };
            }
            const prompt = String(args.prompt || "").trim();
            if (!prompt)
                throw new Error("action='submit' 时 prompt 不能为空");
            const res = await client.requestJson("/cms/member/cad/jobs", {
                method: "POST",
                body: {
                    prompt,
                    mode: args.mode === "appearance" ? "appearance" : "cad",
                    imageUrl: typeof args.imageUrl === "string" ? args.imageUrl : undefined,
                    tier: typeof args.tier === "string" ? args.tier : undefined,
                },
            });
            return {
                submittedJob: res.data,
                nextStep: "可稍后调用 `quicman_generate_cad` (action='status', jobId=...) 轮询生成的 STEP/STL 模型下载地址。",
            };
        }
        case "quicman_list_part_options": {
            const res = await client.requestJson("/cms/member/mcp/part-options", {
                query: {
                    keyword: typeof args.keyword === "string" ? args.keyword : undefined,
                    category: typeof args.category === "string" ? args.category : undefined,
                    limit: typeof args.limit === "number" ? args.limit : 40,
                },
            });
            return res.data || {};
        }
        case "quicman_create_inquiry": {
            const rawParts = Array.isArray(args.parts) ? args.parts : [];
            if (rawParts.length === 0) {
                throw new Error("parts 不能为空，请先调用 `quicman_upload_drawing` 上传图纸或传入零件明细。");
            }
            const normalizedParts = rawParts.map((raw, i) => {
                const p = (raw && typeof raw === "object" ? raw : {});
                return {
                    partName: p.partName || p.fileName || `零件${i + 1}`,
                    partCode: p.partCode || `P${String(i + 1).padStart(2, "0")}`,
                    fileName: p.fileName,
                    downloadAddress: p.downloadAddress || p.drawingAddress,
                    previewAddress: p.previewAddress,
                    previewImage: p.previewImage,
                    taskId: p.taskId,
                    process: p.process || "CNC机加工",
                    material: p.material,
                    finish: p.finish || "无",
                    quantity: typeof p.quantity === "number" ? p.quantity : Number(p.quantity || 1),
                    unit: p.unit || "件",
                    lengthVal: p.lengthVal ?? (p.length != null ? String(p.length) : undefined),
                    widthVal: p.widthVal ?? (p.width != null ? String(p.width) : undefined),
                    heightVal: p.heightVal ?? (p.height != null ? String(p.height) : undefined),
                    volume: p.volume != null ? String(p.volume) : undefined,
                    surfaceArea: p.surfaceArea ?? (p.area != null ? String(p.area) : undefined),
                    productionMaterials: p.productionMaterials,
                    materialNote: p.materialNote,
                    accessory: p.accessory || "无",
                    accessoryNote: p.accessoryNote,
                    note: p.note,
                };
            });
            const res = await client.requestJson("/cms/member/mcp/inquiries/create", {
                method: "POST",
                body: {
                    projectName: args.projectName,
                    expectedDate: args.expectedDate,
                    remark: args.remark,
                    addressId: args.addressId,
                    autoSubmit: args.autoSubmit !== false,
                    parts: normalizedParts,
                },
            });
            return res.data || {};
        }
        case "quicman_list_inquiries": {
            const res = await client.requestJson("/cms/member/inquiries", {
                query: {
                    status: typeof args.status === "string" ? args.status : undefined,
                    keyword: typeof args.keyword === "string" ? args.keyword : undefined,
                    pageNum: typeof args.pageNum === "number" ? args.pageNum : 1,
                    pageSize: typeof args.pageSize === "number" ? args.pageSize : 10,
                },
            });
            return {
                total: res.total ?? 0,
                inquiries: res.rows ?? [],
            };
        }
        case "quicman_get_quote": {
            const idOrNo = String(args.inquiryIdOrNo || "").trim();
            if (!idOrNo)
                throw new Error("inquiryIdOrNo 不能为空");
            const res = await client.requestJson(`/cms/member/mcp/inquiries/${encodeURIComponent(idOrNo)}`);
            return res.data || {};
        }
        case "quicman_manage_addresses": {
            const action = typeof args.action === "string" ? args.action : "list";
            if (action === "list") {
                const res = await client.requestJson("/cms/member/addresses");
                return { addresses: res.data ?? [] };
            }
            if (action === "set_default") {
                if (!args.addressId)
                    throw new Error("action='set_default' 时必须提供 addressId");
                await client.requestJson(`/cms/member/addresses/${Number(args.addressId)}/default`, {
                    method: "PUT",
                });
                const listRes = await client.requestJson("/cms/member/addresses");
                return { updated: true, addresses: listRes.data ?? [] };
            }
            if (!args.contactName || !args.phone || !args.detail) {
                throw new Error("新增收货地址时 contactName、phone、detail 为必填项");
            }
            await client.requestJson("/cms/member/addresses", {
                method: "POST",
                body: {
                    id: args.addressId,
                    contactName: args.contactName,
                    phone: args.phone,
                    province: args.province,
                    city: args.city,
                    district: args.district,
                    detail: args.detail,
                    isDefault: args.isDefault ? "1" : "0",
                },
            });
            const listRes = await client.requestJson("/cms/member/addresses");
            return { saved: true, addresses: listRes.data ?? [] };
        }
        case "quicman_place_order": {
            const idOrNo = String(args.inquiryIdOrNo || "").trim();
            if (!idOrNo)
                throw new Error("inquiryIdOrNo 不能为空");
            let contractInfo = null;
            if (args.generateContract === true) {
                try {
                    const quoteRes = await client.requestJson(`/cms/member/mcp/inquiries/${encodeURIComponent(idOrNo)}`);
                    const inq = quoteRes.data?.inquiry;
                    if (inq?.id) {
                        const cRes = await client.requestJson("/cms/member/contract/create", {
                            method: "POST",
                            body: { inquiryId: inq.id },
                        });
                        contractInfo = cRes.data ?? null;
                    }
                }
                catch (e) {
                    contractInfo = { note: e instanceof Error ? e.message : "合同草稿生成跳过" };
                }
            }
            const res = await client.requestJson(`/cms/member/mcp/inquiries/${encodeURIComponent(idOrNo)}/place-order`, {
                method: "POST",
                body: args.addressId != null ? { addressId: Number(args.addressId) } : {},
            });
            return {
                ...(res.data || {}),
                ...(contractInfo ? { contract: contractInfo } : {}),
                nextStep: "订单已生成！请调用 `quicman_create_payment` 获取官方微信/支付宝付款链接或对公汇款账户，由用户本人确认完成支付。",
            };
        }
        case "quicman_create_payment": {
            const method = typeof args.method === "string" ? args.method : "wechat";
            if (method === "config_only") {
                const cfg = await client.requestJson("/cms/member/payment-config");
                return { paymentConfig: cfg.data ?? {} };
            }
            const orderIdOrNo = String(args.orderIdOrNo || "").trim();
            if (!orderIdOrNo) {
                throw new Error("发起订单支付时 orderIdOrNo 不能为空（若仅查询收款配置请传 method='config_only'）");
            }
            const res = await client.requestJson(`/cms/member/mcp/orders/${encodeURIComponent(orderIdOrNo)}/pay`, {
                method: "POST",
                body: {
                    method,
                    proofFile: typeof args.proofFile === "string" ? args.proofFile : undefined,
                },
            });
            return {
                payment: res.data ?? {},
                humanConfirmationRequired: true,
                dashboardUrl: `${client.getBaseUrl()}/zh/dashboard?section=orders`,
                safetyNotice: "出于资金安全保护，AI 不会自动扣款。请将上方支付二维码链接/对公收款信息或官网订单中心链接展示给用户，由用户本人扫码确认付款。",
            };
        }
        case "quicman_track_order": {
            const orderIdOrNo = typeof args.orderIdOrNo === "string" ? args.orderIdOrNo.trim() : "";
            if (!orderIdOrNo) {
                const listRes = await client.requestJson("/cms/member/orders", {
                    query: {
                        status: typeof args.status === "string" ? args.status : undefined,
                        pageNum: typeof args.pageNum === "number" ? args.pageNum : 1,
                        pageSize: typeof args.pageSize === "number" ? args.pageSize : 10,
                    },
                });
                return {
                    total: listRes.total ?? 0,
                    orders: listRes.rows ?? [],
                };
            }
            const res = await client.requestJson(`/cms/member/mcp/orders/${encodeURIComponent(orderIdOrNo)}/tracking`);
            return res.data || {};
        }
        case "quicman_confirm_and_invoice": {
            const action = String(args.action || "");
            if (action === "confirm_receipt") {
                const orderIdOrNo = String(args.orderIdOrNo || "").trim();
                if (!orderIdOrNo)
                    throw new Error("confirm_receipt 需要提供 orderIdOrNo");
                const res = await client.requestJson(`/cms/member/mcp/orders/${encodeURIComponent(orderIdOrNo)}/confirm-receipt`, { method: "POST" });
                return { confirmedOrder: res.data };
            }
            if (action === "list_invoice_profiles") {
                const res = await client.requestJson("/cms/member/invoice-profiles", {
                    query: {
                        invoiceType: typeof args.invoiceType === "string" ? args.invoiceType : undefined,
                    },
                });
                return { invoiceProfiles: res.data ?? [] };
            }
            if (action === "list_invoices") {
                const res = await client.requestJson("/cms/member/invoices");
                return { total: res.total ?? 0, invoices: res.rows ?? [] };
            }
            if (action === "apply_invoice") {
                if (!args.title || !args.taxId) {
                    throw new Error("申请开票时 title（发票抬头）和 taxId（纳税人识别号）不能为空");
                }
                const res = await client.requestJson("/cms/member/invoices", {
                    method: "POST",
                    body: {
                        invoiceType: args.invoiceType === "special" ? "special" : "general",
                        title: args.title,
                        taxId: args.taxId,
                        email: args.email,
                        address: args.address,
                        phone: args.phone,
                        bankName: args.bankName,
                        bankAccount: args.bankAccount,
                        orderIds: Array.isArray(args.orderIds) ? args.orderIds : undefined,
                    },
                });
                return { invoiceApplication: res.data };
            }
            throw new Error(`不支持的 action: ${action}`);
        }
        default:
            throw new Error(`Unknown tool: ${name}`);
    }
}
