import fs from "node:fs";
import path from "node:path";
import { getDefaultBaseUrl, resolveActiveApiKey } from "./auth.js";
const MIME_BY_EXT = {
    ".step": "application/step",
    ".stp": "application/step",
    ".iges": "model/iges",
    ".igs": "model/iges",
    ".stl": "model/stl",
    ".3mf": "model/3mf",
    ".obj": "model/obj",
    ".glb": "model/gltf-binary",
    ".dxf": "image/vnd.dxf",
    ".dwg": "image/vnd.dwg",
    ".dng": "application/octet-stream",
    ".pdf": "application/pdf",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".zip": "application/zip",
    ".rar": "application/vnd.rar",
    ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ".xls": "application/vnd.ms-excel",
    ".csv": "text/csv",
};
export class QuicmanClient {
    baseUrl;
    constructor(baseUrl) {
        this.baseUrl = (baseUrl || getDefaultBaseUrl()).replace(/\/$/, "");
    }
    getBaseUrl() {
        return this.baseUrl;
    }
    requireApiKey() {
        const { apiKey } = resolveActiveApiKey();
        if (!apiKey) {
            throw new Error("当前尚未登录快造工场账号。请先调用 `quicman_login` 工具完成浏览器一键授权（或在环境变量中设置 QUICMAN_API_KEY=qm_ak_...，或前往 https://www.quicman.com/zh/dashboard?section=security 生成密钥）。");
        }
        return apiKey;
    }
    async requestJson(apiPath, options) {
        const requireAuth = options?.requireAuth !== false;
        const apiKey = requireAuth ? this.requireApiKey() : resolveActiveApiKey().apiKey;
        const url = new URL(`${this.baseUrl}${apiPath.startsWith("/") ? "" : "/"}${apiPath}`);
        if (options?.query) {
            for (const [k, v] of Object.entries(options.query)) {
                if (v !== undefined && v !== null && v !== "") {
                    url.searchParams.set(k, String(v));
                }
            }
        }
        const headers = {
            Accept: "application/json",
            "User-Agent": "@quicman/mcp-server/1.0.1",
        };
        if (apiKey) {
            headers.Authorization = `Bearer ${apiKey}`;
            headers["X-Quicman-Key"] = apiKey;
        }
        if (options?.body !== undefined) {
            headers["Content-Type"] = "application/json";
        }
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), options?.timeoutMs ?? 60_000);
        try {
            const res = await fetch(url, {
                method: options?.method || "GET",
                headers,
                body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
                signal: controller.signal,
            });
            const text = await res.text();
            let parsed;
            try {
                parsed = text ? JSON.parse(text) : {};
            }
            catch {
                throw new Error(`快造工场接口返回非 JSON 响应 (HTTP ${res.status}): ${text.slice(0, 240)}`);
            }
            if (res.status === 401 || parsed.code === 401) {
                throw new Error(`快造工场鉴权失败或密钥已失效 (${parsed.msg || "401 Unauthorized"})。请调用 quicman_login 重新授权或更新 QUICMAN_API_KEY。`);
            }
            if (!res.ok || (parsed.code !== undefined && parsed.code !== 200)) {
                throw new Error(parsed.msg || `快造工场接口请求失败 (HTTP ${res.status}, code=${parsed.code ?? "N/A"})`);
            }
            return parsed;
        }
        finally {
            clearTimeout(timer);
        }
    }
    async uploadLocalFile(localFilePath, endpoint, timeoutMs = 180_000) {
        const apiKey = this.requireApiKey();
        const resolvedPath = path.resolve(localFilePath);
        if (!fs.existsSync(resolvedPath)) {
            throw new Error(`本地文件不存在: ${resolvedPath}`);
        }
        const stat = fs.statSync(resolvedPath);
        if (!stat.isFile()) {
            throw new Error(`路径不是有效文件: ${resolvedPath}`);
        }
        const maxBytes = 50 * 1024 * 1024;
        if (stat.size > maxBytes) {
            throw new Error(`文件大小 (${(stat.size / 1024 / 1024).toFixed(2)} MB) 超过单文件 50MB 限制`);
        }
        const fileName = path.basename(resolvedPath);
        const ext = path.extname(fileName).toLowerCase();
        const mimeType = MIME_BY_EXT[ext] || "application/octet-stream";
        const buffer = fs.readFileSync(resolvedPath);
        const blob = new Blob([buffer], { type: mimeType });
        const formData = new FormData();
        formData.append("file", blob, fileName);
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        try {
            const res = await fetch(`${this.baseUrl}${endpoint}`, {
                method: "POST",
                headers: {
                    Authorization: `Bearer ${apiKey}`,
                    "X-Quicman-Key": apiKey,
                    Origin: this.baseUrl,
                    Referer: `${this.baseUrl}/zh/upload`,
                    "User-Agent": "@quicman/mcp-server/1.0.1",
                },
                body: formData,
                signal: controller.signal,
            });
            const text = await res.text();
            let parsed;
            try {
                parsed = text ? JSON.parse(text) : {};
            }
            catch {
                throw new Error(`图纸上传服务响应异常 (HTTP ${res.status}): ${text.slice(0, 240)}`);
            }
            if (res.status === 401 || parsed.code === 401) {
                throw new Error("图纸上传鉴权失败，请调用 quicman_login 重新授权。");
            }
            if (!res.ok || (parsed.code !== undefined && parsed.code !== 200)) {
                throw new Error(parsed.msg || `文件上传失败 (HTTP ${res.status})`);
            }
            return parsed;
        }
        finally {
            clearTimeout(timer);
        }
    }
}
