// Senhas com scrypt (nativo do Node) e sessão por token assinado (HMAC) em cookie httpOnly.
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { DATA_DIR, USA_SUPABASE, SUPA_KEY } = require("./db");

function segredo() {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  // Na Vercel não há disco: a chave das sessões é derivada da chave secreta do Supabase.
  if (USA_SUPABASE) return crypto.createHash("sha256").update("estudantes-sos-sessao:" + SUPA_KEY).digest("hex");
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const f = path.join(DATA_DIR, "segredo.txt");
  if (!fs.existsSync(f)) fs.writeFileSync(f, crypto.randomBytes(48).toString("hex"), { mode: 0o600 });
  return fs.readFileSync(f, "utf8").trim();
}
const SEGREDO = segredo();

function hashSenha(senha) {
  const sal = crypto.randomBytes(16).toString("hex");
  const h = crypto.scryptSync(senha, sal, 64).toString("hex");
  return `scrypt$${sal}$${h}`;
}
function conferirSenha(senha, salvo) {
  if (!salvo) return false;
  const [, sal, h] = salvo.split("$");
  const calc = crypto.scryptSync(senha, sal, 64);
  const ref = Buffer.from(h, "hex");
  return ref.length === calc.length && crypto.timingSafeEqual(ref, calc);
}

// CPF: guardamos só um hash (para impedir cadastro duplicado) e os dígitos do meio mascarados.
function hashCPF(cpf) { return crypto.createHmac("sha256", SEGREDO).update(cpf).digest("hex"); }
function mascararCPF(cpf) { return `***.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-**`; }
function cpfValido(c) {
  c = String(c || "").replace(/\D/g, "");
  if (c.length !== 11 || /^(\d)\1+$/.test(c)) return false;
  for (let t = 9; t < 11; t++) {
    let s = 0;
    for (let i = 0; i < t; i++) s += +c[i] * (t + 1 - i);
    if (((s * 10) % 11) % 10 !== +c[t]) return false;
  }
  return true;
}

const DURACAO = 1000 * 60 * 60 * 24 * 7; // 7 dias
function criarToken(usuario) {
  const corpo = Buffer.from(JSON.stringify({ id: usuario.id, v: usuario.versaoSessao || 0, exp: Date.now() + DURACAO })).toString("base64url");
  const ass = crypto.createHmac("sha256", SEGREDO).update(corpo).digest("base64url");
  return `${corpo}.${ass}`;
}
function lerToken(token) {
  if (!token || !token.includes(".")) return null;
  const [corpo, ass] = token.split(".");
  const esperado = crypto.createHmac("sha256", SEGREDO).update(corpo).digest("base64url");
  if (ass.length !== esperado.length || !crypto.timingSafeEqual(Buffer.from(ass), Buffer.from(esperado))) return null;
  try {
    const d = JSON.parse(Buffer.from(corpo, "base64url").toString());
    return d.exp > Date.now() ? d : null;
  } catch { return null; }
}

const novoId = (prefixo = "") => prefixo + crypto.randomBytes(8).toString("hex");

module.exports = { hashSenha, conferirSenha, hashCPF, mascararCPF, cpfValido, criarToken, lerToken, novoId, DURACAO };
