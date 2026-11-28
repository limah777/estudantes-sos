// Banco de dados em JSON.
// - Com SUPABASE_URL e SUPABASE_SERVICE_KEY definidos: o JSON inteiro fica numa linha
//   da tabela "estudantes_sos_db" do Supabase (coluna "dados", tipo jsonb).
// - Sem essas variáveis: o JSON fica no arquivo data/db.json (para rodar no computador).
// Cada gravação confere a "versao" para não apagar a alteração de outra pessoa feita ao mesmo tempo.
const fs = require("fs");
const path = require("path");

const SUPA_URL = (process.env.SUPABASE_URL || "").replace(/\/+$/, "");
const SUPA_KEY = process.env.SUPABASE_SERVICE_KEY || "";
const USA_SUPABASE = !!(SUPA_URL && SUPA_KEY);
const TABELA = "estudantes_sos_db";

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "..", "data");
const DB_FILE = path.join(DATA_DIR, "db.json");
const BACKUP_FILE = path.join(DATA_DIR, "db.backup.json");
const UPLOADS_DIR = path.join(DATA_DIR, "uploads");

const VAZIO = () => ({
  versao: 1,
  escola: { nome: "", campus: "", endereco: "", cidade: "", email: "", telefone: "" },
  usuarios: [],
  relatos: [],
  notificacoes: [],
  mensagens: [],
  auditoria: []
});

let dados = null;      // o JSON em memória
let versaoLinha = 0;   // versão da linha no Supabase quando foi lida
let sujo = false;      // houve alteração nesta requisição?

function cabecalhos(extra = {}) {
  const h = { apikey: SUPA_KEY, "Content-Type": "application/json", ...extra };
  // chaves antigas (JWT) também vão no Authorization; as novas (sb_secret_...) só no apikey
  if (!SUPA_KEY.startsWith("sb_")) h.Authorization = `Bearer ${SUPA_KEY}`;
  return h;
}
async function supa(metodo, caminho, corpo, extra) {
  const res = await fetch(`${SUPA_URL}/rest/v1/${caminho}`, { method: metodo, headers: cabecalhos(extra), body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const texto = await res.text();
  if (!res.ok) {
    const e = new Error(`Supabase respondeu ${res.status}: ${texto.slice(0, 300)}`);
    e.status = 500; e.supabase = true;
    if (/relation .* does not exist|Could not find the table/i.test(texto)) e.message = "A tabela estudantes_sos_db não existe no Supabase. Rode o arquivo supabase.sql no SQL Editor.";
    throw e;
  }
  return texto ? JSON.parse(texto) : null;
}

const normalizar = d => Object.assign(VAZIO(), d || {});

// Lê o banco. No Supabase, lê de novo a cada requisição (a Vercel não guarda memória entre chamadas).
async function carregar() {
  sujo = false;
  if (USA_SUPABASE) {
    let linhas = await supa("GET", `${TABELA}?id=eq.1&select=dados,versao`);
    if (!linhas.length) {
      await supa("POST", TABELA, { id: 1, dados: VAZIO(), versao: 0 }, { Prefer: "resolution=ignore-duplicates,return=minimal" });
      linhas = await supa("GET", `${TABELA}?id=eq.1&select=dados,versao`);
    }
    dados = normalizar(linhas[0].dados);
    versaoLinha = linhas[0].versao;
    return dados;
  }
  if (dados) return dados;
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  if (!fs.existsSync(DB_FILE)) { dados = VAZIO(); gravarArquivo(); return dados; }
  try { dados = JSON.parse(fs.readFileSync(DB_FILE, "utf8")); }
  catch (e) { console.error("db.json corrompido. Usando a cópia de segurança…", e.message); dados = JSON.parse(fs.readFileSync(BACKUP_FILE, "utf8")); }
  dados = normalizar(dados);
  return dados;
}

function gravarArquivo() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = DB_FILE + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(dados, null, 2));
  if (fs.existsSync(DB_FILE)) fs.copyFileSync(DB_FILE, BACKUP_FILE);
  fs.renameSync(tmp, DB_FILE);
}

// Marca que o banco mudou; a gravação acontece no fim da requisição (gravar()).
function salvar() { sujo = true; }
const estaSujo = () => sujo;

// Grava. Devolve false se outra pessoa gravou antes (aí a requisição é refeita com os dados novos).
async function gravar() {
  if (!sujo) return true;
  if (USA_SUPABASE) {
    const r = await supa("PATCH", `${TABELA}?id=eq.1&versao=eq.${versaoLinha}`, { dados, versao: versaoLinha + 1, atualizado_em: new Date().toISOString() }, { Prefer: "return=representation" });
    if (!r || !r.length) return false;
    versaoLinha++; sujo = false; return true;
  }
  gravarArquivo(); sujo = false; return true;
}

function db() { if (!dados) throw new Error("Banco ainda não carregado."); return dados; }

module.exports = { db, carregar, salvar, gravar, estaSujo, gravarArquivo, USA_SUPABASE, SUPA_URL, SUPA_KEY, cabecalhos, DATA_DIR, DB_FILE, UPLOADS_DIR };
