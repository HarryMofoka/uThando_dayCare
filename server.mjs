/**
 * Zero-dependency Node.js HTTP server for Thandanani Day Care (uThando_dayCare).
 *
 * Provides:
 *  - Static hosting for index.html, register.html, admin.html, styles, scripts, and images
 *  - Persistent JSON storage (`data/enrollments.json`) for child registrations
 *  - Token-authenticated staff admin API (`POST /api/auth/login`, `GET/PATCH/DELETE /api/enrollments`)
 *  - Strict HTTP security headers on every response
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const domain = require("./fees.js");

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.join(__dirname, "data");
const DATA_FILE = path.join(DATA_DIR, "enrollments.json");
const ADMIN_USERNAME = process.env.ADMIN_USERNAME || "admin";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "thandanani2026";

const sessions = new Map();

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Content-Security-Policy":
    "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'",
};

function ensureDataStore(filePath = DATA_FILE) {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  if (!fs.existsSync(filePath)) {
    fs.writeFileSync(filePath, "[]", "utf8");
  }
}

function readRecords(filePath = DATA_FILE) {
  ensureDataStore(filePath);
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeRecords(records, filePath = DATA_FILE) {
  ensureDataStore(filePath);
  fs.writeFileSync(filePath, JSON.stringify(records, null, 2), "utf8");
}

function sendJson(res, statusCode, data) {
  res.writeHead(statusCode, {
    ...SECURITY_HEADERS,
    "Content-Type": "application/json; charset=utf-8",
  });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 100_000) {
        reject(new Error("Payload too large"));
      }
    });
    req.on("end", () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error("Invalid JSON body"));
      }
    });
    req.on("error", reject);
  });
}

function isAuthenticated(req) {
  const auth = req.headers.authorization || "";
  if (!auth.startsWith("Bearer ")) return false;
  const token = auth.slice(7).trim();
  return sessions.has(token);
}

export function createDayCareServer({ dataFile = DATA_FILE } = {}) {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    const pathname = decodeURIComponent(url.pathname);

    // Health endpoint
    if (pathname === "/api/health" && req.method === "GET") {
      return sendJson(res, 200, { status: "ok", service: "thandanani-daycare" });
    }

    // Staff authentication
    if (pathname === "/api/auth/login" && req.method === "POST") {
      try {
        const body = await readBody(req);
        if (body.username === ADMIN_USERNAME && body.password === ADMIN_PASSWORD) {
          const token = crypto.randomBytes(24).toString("hex");
          sessions.set(token, { username: body.username, createdAt: Date.now() });
          return sendJson(res, 200, { token, username: body.username });
        }
        return sendJson(res, 401, { error: "Invalid staff credentials." });
      } catch (err) {
        return sendJson(res, 400, { error: err.message });
      }
    }

    if (pathname === "/api/auth/logout" && req.method === "POST") {
      const auth = req.headers.authorization || "";
      if (auth.startsWith("Bearer ")) {
        sessions.delete(auth.slice(7).trim());
      }
      return sendJson(res, 200, { ok: true });
    }

    // Public registration submission
    if (pathname === "/api/enrollments" && req.method === "POST") {
      try {
        const body = await readBody(req);
        const validation = domain.validateEnrollment(body);
        if (!validation.valid) {
          return sendJson(res, 400, { errors: validation.errors });
        }
        const records = readRecords(dataFile);
        records.unshift(validation.record);
        writeRecords(records, dataFile);
        return sendJson(res, 201, { record: validation.record });
      } catch (err) {
        return sendJson(res, 400, { error: err.message });
      }
    }

    // Protected staff endpoints
    if (pathname === "/api/enrollments" && req.method === "GET") {
      if (!isAuthenticated(req)) {
        return sendJson(res, 401, { error: "Staff authentication required." });
      }
      return sendJson(res, 200, { records: readRecords(dataFile) });
    }

    const matchById = pathname.match(/^\/api\/enrollments\/([^/]+)$/);
    if (matchById) {
      if (!isAuthenticated(req)) {
        return sendJson(res, 401, { error: "Staff authentication required." });
      }
      const id = matchById[1];
      const records = readRecords(dataFile);
      const index = records.findIndex((r) => r.id === id);
      if (index === -1) {
        return sendJson(res, 404, { error: "Enrollment record not found." });
      }

      if (req.method === "PATCH") {
        try {
          const body = await readBody(req);
          const current = records[index];
          const updated = {
            ...current,
            status: domain.VALID_STATUSES.includes(body.status) ? body.status : current.status,
            allergies:
              typeof body.allergies === "string" ? body.allergies.trim() : current.allergies,
          };
          records[index] = updated;
          writeRecords(records, dataFile);
          return sendJson(res, 200, { record: updated });
        } catch (err) {
          return sendJson(res, 400, { error: err.message });
        }
      }

      if (req.method === "DELETE") {
        records.splice(index, 1);
        writeRecords(records, dataFile);
        return sendJson(res, 200, { deleted: id });
      }
    }

    // Static file serving from repo root (prevent path traversal)
    const relativePath = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
    const resolved = path.resolve(__dirname, relativePath);
    if (!resolved.startsWith(__dirname) || relativePath.startsWith("data")) {
      res.writeHead(403, SECURITY_HEADERS);
      return res.end("Forbidden");
    }

    if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
      const ext = path.extname(resolved).toLowerCase();
      res.writeHead(200, {
        ...SECURITY_HEADERS,
        "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
      });
      return fs.createReadStream(resolved).pipe(res);
    }

    res.writeHead(404, SECURITY_HEADERS);
    res.end("Not Found");
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const port = Number(process.env.PORT) || 3000;
  const server = createDayCareServer();
  server.listen(port, () => {
    console.log(`Thandanani Day Care running at http://localhost:${port}`);
  });
}
