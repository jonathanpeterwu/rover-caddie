"use strict";

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const PORT = Number(process.env.PORT || 10000);
const DATA_FILE = process.env.LEADS_FILE || path.join("/tmp", "rover_v1_leads.jsonl");
const ADMIN_TOKEN = String(process.env.ADMIN_TOKEN || "").trim();
const FORWARD_WEBHOOK_URL = String(process.env.FORWARD_WEBHOOK_URL || "").trim();
const MAX_BODY_BYTES = 16 * 1024;
const FOUNDER_PRICE_STANDARD_USD = 1499;
const EXTRA_BATTERY_PRICE_USD = 199;

function loadExistingLeads() {
  try {
    if (!fs.existsSync(DATA_FILE)) return [];
    const lines = fs.readFileSync(DATA_FILE, "utf8").split("\n").filter(Boolean);
    const out = [];
    for (const line of lines) {
      try {
        out.push(JSON.parse(line));
      } catch (_) {}
    }
    return out;
  } catch (_) {
    return [];
  }
}

const leads = loadExistingLeads();

function setCorsHeaders(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Accept, Authorization");
  res.setHeader("Access-Control-Max-Age", "86400");
}

function sendJson(res, status, obj) {
  setCorsHeaders(res);
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(obj));
}

function sanitizeCsvCell(val) {
  let s = String(val == null ? "" : val).trim();
  if (/^[=+\-@\t\r]/.test(s)) {
    s = "'" + s;
  }
  if (/[",\n\r]/.test(s)) {
    s = '"' + s.replace(/"/g, '""') + '"';
  }
  return s;
}

function isAuthorized(req, urlObj) {
  if (!ADMIN_TOKEN) return false;
  const auth = String(req.headers.authorization || "");
  let candidate = "";
  if (auth.startsWith("Bearer ")) {
    candidate = auth.slice(7).trim();
  } else {
    candidate = String(urlObj.searchParams.get("token") || "").trim();
  }
  if (!candidate || candidate.length !== ADMIN_TOKEN.length) return false;
  return crypto.timingSafeEqual(Buffer.from(candidate), Buffer.from(ADMIN_TOKEN));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error("payload_too_large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function forwardLeadAsync(record) {
  if (!FORWARD_WEBHOOK_URL || typeof fetch !== "function") return;
  fetch(FORWARD_WEBHOOK_URL, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(record)
  }).catch((err) => {
    console.error("[ROVER_LEAD_FORWARD_ERR]", String(err));
  });
}

function createServer() {
  return http.createServer(async (req, res) => {
    const urlObj = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    const pathname = urlObj.pathname;

    if (req.method === "OPTIONS") {
      setCorsHeaders(res);
      res.writeHead(204);
      res.end();
      return;
    }

    if (req.method === "GET" && (pathname === "/" || pathname === "/health")) {
      return sendJson(res, 200, {
        ok: true,
        service: "rover-caddie-leads",
        leads_in_memory: leads.length,
        forward_configured: Boolean(FORWARD_WEBHOOK_URL)
      });
    }

    if (req.method === "POST" && (pathname === "/lead" || pathname === "/")) {
      let raw;
      try {
        raw = await readBody(req);
      } catch (err) {
        return sendJson(res, 413, { ok: false, error: err.message });
      }

      let data;
      try {
        data = JSON.parse(raw || "{}");
      } catch (_) {
        return sendJson(res, 400, { ok: false, error: "invalid_json" });
      }

      const email = String(data.email || "").trim();
      if (!email || !email.includes("@")) {
        return sendJson(res, 400, { ok: false, error: "valid_email_required" });
      }

      const extraBattery = Boolean(data.extra_battery);
      const estPrice = FOUNDER_PRICE_STANDARD_USD + (extraBattery ? EXTRA_BATTERY_PRICE_USD : 0);
      const record = {
        received_at: new Date().toISOString(),
        ts: String(data.ts || new Date().toISOString()).slice(0, 64),
        res_id: String(data.res_id || "").trim().slice(0, 64),
        name: String(data.name || "").trim().slice(0, 120),
        email: email.slice(0, 180),
        phone: String(data.phone || "").trim().slice(0, 48),
        bag: String(data.bag || "manual_push").trim().slice(0, 64),
        extra_battery: extraBattery,
        est_price_usd: estPrice,
        utm_campaign: String(data.utm_campaign || "direct").trim().slice(0, 120),
        status: "New"
      };

      leads.push(record);
      try {
        fs.appendFileSync(DATA_FILE, JSON.stringify(record) + "\n", "utf8");
      } catch (err) {
        console.error("[ROVER_LEAD_DISK_ERR]", String(err));
      }

      // Structured log line persists in Render logs even across free-tier restarts
      console.log("[ROVER_LEAD] " + JSON.stringify(record));
      forwardLeadAsync(record);

      return sendJson(res, 201, {
        ok: true,
        res_id: record.res_id,
        est_price_usd: record.est_price_usd
      });
    }

    if (req.method === "GET" && (pathname === "/leads" || pathname === "/leads.csv")) {
      if (!isAuthorized(req, urlObj)) {
        return sendJson(res, 401, { ok: false, error: "unauthorized" });
      }
      if (pathname === "/leads") {
        return sendJson(res, 200, { ok: true, count: leads.length, leads });
      }
      const header = [
        "Timestamp (UTC)",
        "Reservation ID",
        "Full Name",
        "Email",
        "Phone",
        "Current Setup",
        "Extra Battery (+$199)",
        "Est. Founder Price",
        "UTM Campaign",
        "Status"
      ].join(",");
      const rows = leads.map((l) =>
        [
          l.ts,
          l.res_id,
          l.name,
          l.email,
          l.phone,
          l.bag,
          l.extra_battery ? "Yes" : "No",
          l.est_price_usd,
          l.utm_campaign,
          l.status
        ]
          .map(sanitizeCsvCell)
          .join(",")
      );
      setCorsHeaders(res);
      res.writeHead(200, {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="rover_v1_leads.csv"'
      });
      res.end([header, ...rows].join("\n") + "\n");
      return;
    }

    return sendJson(res, 404, { ok: false, error: "not_found" });
  });
}

if (require.main === module) {
  const server = createServer();
  server.listen(PORT, "0.0.0.0", () => {
    console.log(`[rover-caddie-leads] listening on :${PORT} (${leads.length} cached leads)`);
  });
}

module.exports = { createServer };
