// Small backend that serves the invitation AND emails the RSVP answers (same setup as the Alaa & Abdullah site).
// Run with:  npm run server   (reads .env.local)
// Needs in .env.local: SMTP_USER, SMTP_PASS (Gmail App Password), CONTACT_EMAIL
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  transporter,
  SMTP_USER,
  CONTACT_EMAIL,
  NEXT_PUBLIC_SITE_URL,
  missingEnv,
  explainMailError,
} from "./mailer.mjs";
import { buildRsvpEmail } from "./email-template.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const port = Number(process.env.PORT || 3001);

const clean = (value, max) => String(value ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, max);

// Very small in-memory rate limit: 5 requests per IP per 10 minutes.
// Behind nginx the real visitor IP arrives in X-Forwarded-For.
const hits = new Map();
const tooMany = (ip) => {
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter((t) => now - t < 10 * 60 * 1000);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > 5;
};

const sendJson = (res, status, body) => {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
};

const readBody = (req) =>
  new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 100_000) {
        reject(new Error("Body too large"));
        req.destroy();
      }
    });
    req.on("end", () => resolve(raw));
    req.on("error", reject);
  });

const handleRsvp = async (req, res) => {
  const ip = String(req.headers["x-forwarded-for"] || req.socket.remoteAddress || "unknown").split(",")[0].trim();
  if (tooMany(ip)) return sendJson(res, 429, { error: "Too many requests" });

  let data;
  try {
    data = JSON.parse(await readBody(req));
  } catch {
    return sendJson(res, 400, { error: "Invalid request" });
  }

  const name = clean(data.name, 100);
  const attending = data.attending === "No" || data.attending === "no" ? "No" : "Yes";
  const guests = attending === "Yes" ? Math.min(Math.max(parseInt(data.guests, 10) || 1, 1), 10) : 0;
  const side = ["Bride", "Groom", "Both"].includes(data.side) ? data.side : "";
  const guestNames = clean(data.guestNames, 300);
  const dietary = clean(data.dietary, 200);
  const phone = clean(data.phone, 40);
  const email = clean(data.email, 120);
  const message = clean(data.message, 1000);

  if (!name) return sendJson(res, 400, { error: "Name is required" });
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return sendJson(res, 400, { error: "Invalid email" });

  const { subject, text, html } = buildRsvpEmail({
    name, attending, guests, side, guestNames, dietary, phone, email, message, siteUrl: NEXT_PUBLIC_SITE_URL,
  });

  try {
    await transporter.sendMail({
      from: `"Wedding RSVP" <${SMTP_USER}>`,
      to: CONTACT_EMAIL,
      ...(email ? { replyTo: email } : {}),
      subject,
      text,
      html,
    });
    sendJson(res, 200, { ok: true });
  } catch (error) {
    console.error("Email failed:", error.message);
    sendJson(res, 500, { error: "Could not send email" });
  }
};

const mime = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".m4a": "audio/mp4",
  ".mp3": "audio/mpeg",
  ".mp4": "video/mp4",
};

// Only the website itself is public: index.html and the img / media / vendor folders.
// The server code, .env.local and everything else stay private.
const PUBLIC_DIRS = ["img", "media", "vendor"];

// Serves the site with:
// - correct Content-Type for every file type (link-preview crawlers check it)
// - Range requests: iPhone Safari refuses to play audio/video unless the server
//   can send it in pieces (HTTP 206)
const serveStatic = (req, res) => {
  let urlPath;
  try {
    urlPath = decodeURIComponent(new URL(req.url, "http://x").pathname);
  } catch {
    return sendJson(res, 400, { error: "Bad request" });
  }
  if (urlPath.includes("\0")) return sendJson(res, 400, { error: "Bad request" });
  if (urlPath === "/") urlPath = "/index.html";

  const file = path.join(root, urlPath);
  const rel = path.relative(root, file).split(path.sep);
  const allowed = rel.length === 1 ? rel[0] === "index.html" : PUBLIC_DIRS.includes(rel[0]) && !rel.some((p) => p.startsWith("."));
  if (!file.startsWith(root + path.sep) || !allowed) return sendJson(res, 404, { error: "Not found" });
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) return sendJson(res, 404, { error: "Not found" });

  const { size } = fs.statSync(file);
  const headers = {
    "Content-Type": mime[path.extname(file).toLowerCase()] || "application/octet-stream",
    "Accept-Ranges": "bytes",
    "Cache-Control": rel[0] === "index.html" ? "no-cache" : "public, max-age=3600",
  };

  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || "");
  if (range) {
    let start = range[1] === "" ? size - Number(range[2]) : Number(range[1]);
    let end = range[1] === "" || range[2] === "" ? size - 1 : Math.min(Number(range[2]), size - 1);
    start = Math.max(start, 0);
    if (start > end || start >= size) {
      res.writeHead(416, { "Content-Range": `bytes */${size}` });
      return res.end();
    }
    res.writeHead(206, { ...headers, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": end - start + 1 });
    if (req.method === "HEAD") return res.end();
    return fs.createReadStream(file, { start, end }).pipe(res);
  }

  res.writeHead(200, { ...headers, "Content-Length": size });
  if (req.method === "HEAD") return res.end();
  fs.createReadStream(file).pipe(res);
};

http
  .createServer((req, res) => {
    if (req.method === "POST" && req.url === "/api/rsvp") return handleRsvp(req, res);
    if (req.method === "GET" || req.method === "HEAD") return serveStatic(req, res);
    sendJson(res, 405, { error: "Method not allowed" });
  })
  .listen(port, () => {
    console.log(`Invitation + RSVP server on http://localhost:${port}`);
    if (missingEnv.length) {
      console.error(`EMAIL NOT CONFIGURED - missing in .env.local: ${missingEnv.join(", ")}`);
      return;
    }
    // Check the Gmail login right away so a broken setup shows up now,
    // not when the first guest submits.
    transporter
      .verify()
      .then(() => console.log(`Email OK - RSVPs will be sent from ${SMTP_USER} to ${CONTACT_EMAIL}`))
      .catch((error) => {
        console.error(`EMAIL NOT WORKING: ${error.message}`);
        console.error(`=> ${explainMailError(error)}`);
      });
  });
