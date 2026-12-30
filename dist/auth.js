import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
export function getDefaultBaseUrl() {
    return (process.env.QUICMAN_BASE_URL || "https://www.quicman.com").replace(/\/$/, "");
}
export function getCredentialsPath() {
    if (process.env.QUICMAN_CREDENTIALS_PATH) {
        return process.env.QUICMAN_CREDENTIALS_PATH;
    }
    return path.join(os.homedir(), ".quicman", "credentials.json");
}
export function readStoredCredentials() {
    const filePath = getCredentialsPath();
    try {
        if (!fs.existsSync(filePath))
            return null;
        const raw = fs.readFileSync(filePath, "utf8");
        const parsed = JSON.parse(raw);
        if (typeof parsed.apiKey === "string" && parsed.apiKey.trim()) {
            return {
                apiKey: parsed.apiKey.trim(),
                baseUrl: parsed.baseUrl,
                account: parsed.account,
                savedAt: parsed.savedAt || new Date().toISOString(),
            };
        }
        return null;
    }
    catch {
        return null;
    }
}
export function saveStoredCredentials(creds) {
    const filePath = getCredentialsPath();
    const dir = path.dirname(filePath);
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    fs.writeFileSync(filePath, JSON.stringify(creds, null, 2) + "\n", {
        encoding: "utf8",
        mode: 0o600,
    });
    try {
        fs.chmodSync(filePath, 0o600);
    }
    catch {
        // Windows chmod no-op
    }
    return filePath;
}
export function clearStoredCredentials() {
    const filePath = getCredentialsPath();
    try {
        if (fs.existsSync(filePath)) {
            fs.unlinkSync(filePath);
            return true;
        }
        return false;
    }
    catch {
        return false;
    }
}
export function resolveActiveApiKey() {
    const envKey = process.env.QUICMAN_API_KEY?.trim();
    if (envKey) {
        return { apiKey: envKey, source: "env" };
    }
    const stored = readStoredCredentials();
    if (stored?.apiKey) {
        return { apiKey: stored.apiKey, source: "credentials_file" };
    }
    return { apiKey: null, source: "none" };
}
export function openSystemBrowser(url) {
    try {
        const platform = process.platform;
        if (platform === "darwin") {
            const child = spawn("open", [url], { detached: true, stdio: "ignore" });
            child.unref();
            return true;
        }
        if (platform === "win32") {
            const child = spawn("cmd", ["/c", "start", "", url.replace(/&/g, "^&")], {
                detached: true,
                stdio: "ignore",
            });
            child.unref();
            return true;
        }
        const child = spawn("xdg-open", [url], { detached: true, stdio: "ignore" });
        child.unref();
        return true;
    }
    catch {
        return false;
    }
}
/**
 * Starts a temporary 127.0.0.1 callback server and opens Quicman's web authorization page.
 */
export async function performBrowserCallbackLogin(options) {
    const baseUrl = (options?.baseUrl || getDefaultBaseUrl()).replace(/\/$/, "");
    const locale = options?.locale || "zh";
    const clientName = options?.clientName || `Quicman MCP (${os.hostname()})`;
    const timeoutMs = Math.max(15_000, Math.min(options?.timeoutMs ?? 180_000, 300_000));
    const state = crypto.randomBytes(16).toString("hex");
    return new Promise((resolve, reject) => {
        let settled = false;
        let timer = null;
        const server = http.createServer((req, res) => {
            try {
                const reqUrl = new URL(req.url || "/", "http://127.0.0.1");
                if (reqUrl.pathname !== "/callback") {
                    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
                    res.end("Not Found");
                    return;
                }
                const returnedState = reqUrl.searchParams.get("state") || "";
                const apiKey = (reqUrl.searchParams.get("api_key") || "").trim();
                const account = (reqUrl.searchParams.get("account") || "").trim() || undefined;
                if (returnedState !== state || !apiKey.startsWith("qm_ak_")) {
                    res.writeHead(400, { "Content-Type": "text/html; charset=utf-8" });
                    res.end("<!doctype html><html><body style='font-family:sans-serif;padding:40px;background:#0a0a0a;color:#fff'><h2>授权校验未通过 / Authorization Invalid</h2><p>请返回 AI 工具重新发起 quicman_login。</p></body></html>");
                    return;
                }
                const savedTo = saveStoredCredentials({
                    apiKey,
                    baseUrl,
                    account,
                    savedAt: new Date().toISOString(),
                });
                res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
                res.end(`<!doctype html>
<html lang="zh-CN">
<head><meta charset="utf-8"><title>Quicman MCP Connected</title></head>
<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0a0a0a;color:#fff;font-family:-apple-system,BlinkMacSystemFont,sans-serif">
  <div style="max-width:460px;padding:36px;border-radius:20px;background:#141414;border:1px solid rgba(255,255,255,0.12);text-align:center">
    <div style="display:inline-block;padding:6px 14px;border-radius:999px;background:rgba(16,185,129,0.15);color:#6ee7b7;font-size:13px;font-weight:600">Quicman MCP Connected</div>
    <h2 style="margin:18px 0 8px;font-size:22px">快造工场 AI 工具授权成功</h2>
    <p style="margin:0;color:#a3a3a3;font-size:14px;line-height:1.6">访问密钥已安全加密保存至本机。您现在可以关闭此页面，返回 Cursor / Claude / Antigravity 继续上传图纸与询价下单。</p>
  </div>
</body>
</html>`);
                if (!settled) {
                    settled = true;
                    if (timer)
                        clearTimeout(timer);
                    setTimeout(() => server.close(), 300);
                    resolve({
                        apiKey,
                        account,
                        authorizeUrl,
                        savedTo,
                    });
                }
            }
            catch (err) {
                res.writeHead(500);
                res.end("Internal Error");
                if (!settled) {
                    settled = true;
                    if (timer)
                        clearTimeout(timer);
                    server.close();
                    reject(err);
                }
            }
        });
        let authorizeUrl = "";
        server.on("error", (err) => {
            if (!settled) {
                settled = true;
                if (timer)
                    clearTimeout(timer);
                reject(err);
            }
        });
        server.listen(0, "127.0.0.1", () => {
            const addr = server.address();
            if (!addr || typeof addr === "string") {
                settled = true;
                server.close();
                reject(new Error("Failed to bind local callback port on 127.0.0.1"));
                return;
            }
            const u = new URL(`${baseUrl}/${locale}/mcp/authorize`);
            u.searchParams.set("port", String(addr.port));
            u.searchParams.set("state", state);
            u.searchParams.set("client", clientName);
            authorizeUrl = u.toString();
            if (options?.openBrowser !== false) {
                openSystemBrowser(authorizeUrl);
            }
            timer = setTimeout(() => {
                if (!settled) {
                    settled = true;
                    server.close();
                    reject(new Error(`等待浏览器授权超时（${Math.round(timeoutMs / 1000)}s）。请在浏览器打开以下链接完成授权，或在个人中心生成密钥后传入 apiKey 参数：\n${authorizeUrl}`));
                }
            }, timeoutMs);
        });
    });
}
