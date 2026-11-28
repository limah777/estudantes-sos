// Fotos dos relatos: no Supabase Storage (bucket privado "fotos") ou na pasta data/uploads.
const fs = require("fs");
const path = require("path");
const { USA_SUPABASE, SUPA_URL, cabecalhos, UPLOADS_DIR } = require("./db");
const BUCKET = "fotos";

const TIPOS = { ".jpg": "image/jpeg", ".png": "image/png", ".webp": "image/webp" };
const tipoDe = nome => TIPOS[path.extname(nome)] || "application/octet-stream";

async function guardar(nome, buf) {
  if (USA_SUPABASE) {
    const h = cabecalhos({ "Content-Type": tipoDe(nome), "x-upsert": "true" });
    const res = await fetch(`${SUPA_URL}/storage/v1/object/${BUCKET}/${nome}`, { method: "POST", headers: h, body: buf });
    if (!res.ok) {
      const t = await res.text();
      throw Object.assign(new Error(/bucket not found/i.test(t) ? "O bucket “fotos” não existe no Supabase. Rode o arquivo supabase.sql no SQL Editor." : "Não foi possível salvar a foto. Tente de novo."), { status: 500 });
    }
    return;
  }
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  fs.writeFileSync(path.join(UPLOADS_DIR, nome), buf);
}

async function ler(nome) {
  if (USA_SUPABASE) {
    const res = await fetch(`${SUPA_URL}/storage/v1/object/${BUCKET}/${encodeURIComponent(nome)}`, { headers: cabecalhos() });
    if (!res.ok) return null;
    return Buffer.from(await res.arrayBuffer());
  }
  const f = path.join(UPLOADS_DIR, path.basename(nome));
  return fs.existsSync(f) ? fs.readFileSync(f) : null;
}

async function apagar(lista) {
  if (!lista || !lista.length) return;
  if (USA_SUPABASE) {
    try { await fetch(`${SUPA_URL}/storage/v1/object/${BUCKET}`, { method: "DELETE", headers: cabecalhos(), body: JSON.stringify({ prefixes: lista }) }); } catch { }
    return;
  }
  lista.forEach(f => { try { fs.unlinkSync(path.join(UPLOADS_DIR, path.basename(f))); } catch { } });
}

module.exports = { guardar, ler, apagar, tipoDe };
