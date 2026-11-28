// Estudantes S.O.S. — servidor para rodar no computador ou numa VPS (npm start).
// Na Vercel quem responde é api/index.js; este arquivo não é usado lá.
const http = require("http");
const fs = require("fs");
const path = require("path");
const { tratar } = require("./lib/app");
const { USA_SUPABASE } = require("./lib/db");

const PORT = +process.env.PORT || 3000;
const PUBLIC = path.join(__dirname, "public");
const TIPOS = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".webp": "image/webp", ".png": "image/png", ".svg": "image/svg+xml", ".ico": "image/x-icon", ".json": "application/json" };

function estatico(req, res) {
  let rel = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
  if (rel === "/" || !path.extname(rel)) rel = "/index.html";
  const f = path.normalize(path.join(PUBLIC, rel));
  if (!f.startsWith(PUBLIC) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end("Não encontrado"); }
  res.writeHead(200, { "Content-Type": TIPOS[path.extname(f)] || "application/octet-stream", "Cache-Control": rel === "/index.html" ? "no-cache" : "public, max-age=3600" });
  fs.createReadStream(f).pipe(res);
}

http.createServer(async (req, res) => {
  if (await tratar(req, res)) return;
  if (req.method !== "GET") { res.writeHead(405); return res.end(); }
  estatico(req, res);
}).listen(PORT, () => console.log(`Estudantes S.O.S. rodando em http://localhost:${PORT} (banco: ${USA_SUPABASE ? "Supabase" : "data/db.json"})`));
