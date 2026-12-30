---
name: quicman-manufacturing
description: End-to-end rapid prototyping, DFM review, CAD drawing upload, instant/engineer quoting, ordering, and live factory MES production tracking with Quicman (快造工场, www.quicman.com) via the `quicman` MCP server. Use whenever the user wants to manufacture 3D/2D CAD parts (STEP, STL, IGES, DXF, PDF), request CNC machining / 3D printing / vacuum casting / sheet metal / injection molding quotes, check DFM manufacturability, place hardware prototype orders, or track factory production status.
---

# Quicman AI-Native Manufacturing Workflow (`@quicman/mcp-server`)

Use this skill alongside the `quicman` MCP tools (`quicman_*`) to take mechanical, robotics, medical, and hardware parts from local CAD files on disk all the way to factory MES production tracking on **Quicman (快造工场, https://www.quicman.com)**.

## 1. End-to-End Tool Execution Sequence

Always follow this disciplined 5-stage sequence and keep the human engineer in control of commercial commitments:

1. **Verify Authentication (`quicman_auth_status` → `quicman_login`)**
   - Call `quicman_auth_status` first.
   - If `authenticated: false`, call `quicman_login` (with no arguments to open the 1-click `127.0.0.1` browser authorization page, or with `apiKey` if the user gave you a `qm_ak_...` key). Never ask the user to type their account password in chat.

2. **Upload Local CAD & Run DFM Check (`quicman_upload_drawing`)**
   - Pass the local file path (`.step`, `.stp`, `.iges`, `.stl`, `.3mf`, `.dxf`, `.dwg`, `.pdf`) to `quicman_upload_drawing`.
   - If the engineer has both a **3D STEP model** and a **2D tolerance PDF**, upload the 3D STEP with `uploadType: "cad_drawing"` (to parse exact bounding box `length × width × height`, `volume`, and `surfaceArea`) and upload the 2D PDF with `uploadType: "production_file"`, then attach the 2D PDF URL in `productionMaterials`!
   - Inspect `parsedGeometry` and `dfmHints` and warn the engineer proactively if you spot:
     - **Thin walls**: Metal CNC `< 0.8 mm`, plastic CNC `< 1.2 mm`, SLA `< 1.0 mm`, SLM `< 0.6 mm`.
     - **Over-tolerancing**: Recommend `ISO 2768-mK` (`±0.1 mm`) as general tolerance, reserving tight tolerances (`±0.03 mm`) strictly for bearing bores, dowel holes, and critical mating surfaces.
     - **Quantity vs. Process Breakeven**:
       - `1–15 pcs`: 5-Axis CNC Machining (`CNC机加工`) or Industrial 3D Printing (`3D打印` SLA/SLS/SLM, 24h shipping).
       - `20–300 pcs` (EVT/DVT housings/covers): Recommend comparing Vacuum Casting (`手板复模`, `≤ ±0.1 mm`, ~80% savings vs steel tooling).
       - `500+ pcs`: Rapid Tooling & Injection Molding (`模具注塑`, Class 10,000 cleanroom available).

3. **Match Exact CPQ Material & Finish Tokens (`quicman_list_part_options`)**
   - Call `quicman_list_part_options` with a `keyword` (e.g. `"7075"`, `"6061"`, `"TC4"`, `"316L"`, `"PEEK"`, `"PA12"`, `"阳极"`).
   - **CRITICAL**: Always copy the exact `token` string (`"id|名称"`, e.g. `"102|铝合金-7075"`) into `part.material` and `part.finish` when creating an inquiry so Quicman's CRM CPQ engine binds the exact pricing factor ID. Multiple surface finishes can be joined with a comma.

4. **Submit RFQ & Check Itemized Quote (`quicman_create_inquiry` → `quicman_get_quote`)**
   - Combine all parts in a BOM into one `quicman_create_inquiry` call (`autoSubmit: true`).
   - Report the generated `RFQ-W-...` number and assigned account manager (`salesName` / `salesPhone`) to the user.
   - Use `quicman_get_quote` (`inquiryIdOrNo: "RFQ-W-..."`) to inspect `status`, itemized `unitPrice`, `lineAmount`, and total `quotedAmount`.

5. **Human-Confirmed Ordering, Safe Payment & Live MES Tracking (`quicman_place_order` → `quicman_create_payment` → `quicman_track_order`)**
   - **Mandatory Human Gate**: Before calling `quicman_place_order`, always show the user the quoted amount (`quotedAmount`) and shipping address (`quicman_manage_addresses`) and confirm they want to place the order.
   - Once placed (`PO-W-...`), call `quicman_create_payment` (`method: "wechat" | "alipay" | "config_only"`) and present the official payment QR/URL or corporate bank wire info for the user to complete payment themselves.
   - At any time after ordering, call `quicman_track_order` (`orderIdOrNo: "PO-W-..."`) to display the 6-stage real-time CRM & Factory MES timeline (`待付款 → 已付款 → 提交排产 → 工场 MES 生产中 → 出库待收货 → 签收完成`), and use `quicman_confirm_and_invoice` when the user confirms delivery or requests a VAT invoice.
