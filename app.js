const path = require("path");
const { db, salvar, carregar, gravar } = require("./db");
const F = require("./fotos");
const A = require("./auth");
const PRODUCAO = process.env.NODE_ENV === "production";
const LOCAIS = ["Sala 08", "Sala 12", "Bloco A", "Bloco B", "Banheiros", "Laboratório", "Biblioteca", "Cantina", "Área externa", "Corredores", "Outro local"];
const CATEGORIAS = ["Iluminação", "Hidráulica", "Elétrica", "Higiene", "Mobiliário", "Estrutura", "Climatização", "Outros"];
const STATUS = ["recebido", "analise", "resolvido", "nao_resolvido"];
const STATUS_NOME = { recebido: "Recebido", analise: "Em análise", resolvido: "Resolvido", nao_resolvido: "Não resolvido" };
const BLOCOS = [
  ["Bloco A", l => l === "Bloco A"],
  ["Bloco B", l => l === "Bloco B"],
  ["Salas de aula", l => /^Sala /.test(l)],
  ["Banheiros", l => l === "Banheiros"],
  ["Área externa", l => l === "Área externa"],
  ["Outros", l => ["Laboratório", "Biblioteca", "Cantina", "Corredores", "Outro local"].includes(l)]
];
function enviar(res, status, corpo, extra = {}) {
  const json = JSON.stringify(corpo);
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...extra });
  res.end(json);
}
const erro = (res, status, msg) => enviar(res, status, { erro: msg });
function lerCorpo(req, limite = 4 * 1024 * 1024) {
  if (req.body !== undefined && req.body !== null) {
    let b = req.body;
    if (Buffer.isBuffer(b))
      b = b.toString("utf8");
    if (typeof b === "string") {
      try {
        return Promise.resolve(b ? JSON.parse(b) : {});
      }
      catch {
        return Promise.reject(Object.assign(new Error("JSON inválido."), { status: 400 }));
      }
    }
    return Promise.resolve(typeof b === "object" ? b : {});
  }
  if (req.readableEnded || req.complete)
    return Promise.resolve({});
  return new Promise((ok, falha) => {
    let tam = 0;
    const partes = [];
    req.on("data", c => {
      tam += c.length; if (tam > limite) {
        falha(Object.assign(new Error("As fotos ficaram grandes demais. Envie menos fotos ou fotos menores."), { status: 413 }));
        req.destroy();
      }
      else
        partes.push(c);
    });
    req.on("end", () => {
      if (!partes.length)
        return ok({});
      try {
        ok(JSON.parse(Buffer.concat(partes).toString("utf8")));
      }
      catch {
        falha(Object.assign(new Error("JSON inválido."), { status: 400 }));
      }
    });
    req.on("error", falha);
  });
}
function cookies(req) {
  const o = {};
  (req.headers.cookie || "").split(";").forEach(p => {
    const i = p.indexOf("="); if (i > 0)
      o[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim());
  });
  return o;
}
function cookieSessao(token, maxAge) {
  return `sos_sessao=${token}; HttpOnly; Path=/; SameSite=Strict; Max-Age=${maxAge}${PRODUCAO ? "; Secure" : ""}`;
}
function usuarioDaSessao(req) {
  const t = A.lerToken(cookies(req).sos_sessao);
  if (!t)
    return null;
  const u = db().usuarios.find(x => x.id === t.id);
  if (!u || (u.versaoSessao || 0) !== t.v)
    return null;
  return u;
}
const agora = () => new Date().toISOString();
const texto = (v, max) => String(v ?? "").trim().slice(0, max);
function publicoUsuario(u) {
  const { senhaHash, cpfHash, versaoSessao, ...resto } = u;
  return resto;
}
function auditar(admin, acao, alvo) {
  const d = db();
  d.auditoria.unshift({ id: A.novoId("a_"), em: agora(), adminId: admin.id, adminNome: admin.nome, acao, alvo });
  if (d.auditoria.length > 2000)
    d.auditoria.length = 2000;
}
function notificar(usuarioId, textoNotif, relatoId) {
  db().notificacoes.unshift({ id: A.novoId("n_"), usuarioId, texto: textoNotif, relatoId: relatoId || null, em: agora(), lida: false });
  if (db().notificacoes.length > 5000)
    db().notificacoes.length = 5000;
}
function protocolo() {
  const d = new Date();
  const p = n => String(n).padStart(2, "0");
  return `ES${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}${p(d.getHours())}${p(d.getMinutes())}${Math.floor(Math.random() * 90 + 10)}`;
}
const tentativas = new Map();
function bloqueadoPorTentativas(chave) {
  const t = tentativas.get(chave);
  if (!t)
    return false;
  if (Date.now() - t.inicio > 15 * 60 * 1000) {
    tentativas.delete(chave);
    return false;
  }
  return t.n >= 10;
}
function falhou(chave) {
  const t = tentativas.get(chave) || { n: 0, inicio: Date.now() };
  t.n++;
  tentativas.set(chave, t);
}
let fotosParaApagar = [];
async function salvarFoto(dataUrl) {
  const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ""));
  if (!m)
    throw Object.assign(new Error("Envie as fotos em JPG, PNG ou WEBP."), { status: 400 });
  const buf = Buffer.from(m[2], "base64");
  if (buf.length > 3 * 1024 * 1024)
    throw Object.assign(new Error("Cada foto pode ter no máximo 3 MB."), { status: 400 });
  const nome = A.novoId("f_") + "." + (m[1] === "jpeg" ? "jpg" : m[1]);
  await F.guardar(nome, buf);
  return nome;
}
function apagarFotos(lista) { fotosParaApagar.push(...(lista || [])); }
function resumoEscola() {
  const rel = db().relatos;
  const conta = lista => ({
    total: lista.length,
    analise: lista.filter(r => r.status === "analise" || r.status === "recebido").length,
    resolvido: lista.filter(r => r.status === "resolvido").length,
    nao_resolvido: lista.filter(r => r.status === "nao_resolvido").length
  });
  return { geral: conta(rel), blocos: BLOCOS.map(([nome, m]) => ({ nome, ...conta(rel.filter(r => m(r.local))) })) };
}
function relatoParaAluno(r) {
  const { historico, apoios, ...resto } = r;
  return { ...resto, apoios: (apoios || []).length, historico: historico.map(({ adminId, ...h }) => h) };
}
function relatoParaMural(r, u) {
  const apoios = r.apoios || [];
  return {
    id: r.id, protocolo: r.protocolo, titulo: r.titulo, descricao: r.descricao, local: r.local, categoria: r.categoria,
    fotos: r.fotos, status: r.status, criadoEm: r.criadoEm, atualizadoEm: r.atualizadoEm,
    respostas: r.respostas.map(x => ({ texto: x.texto, em: x.em })),
    apoios: apoios.length, apoiei: apoios.includes(u.id), meu: r.alunoId === u.id
  };
}
function relatoParaAdmin(r) {
  const aluno = db().usuarios.find(u => u.id === r.alunoId);
  return { ...r, apoios: (r.apoios || []).length, aluno: aluno ? { id: aluno.id, nome: aluno.nome, ra: aluno.ra, turma: aluno.turma, mostrarNome: aluno.prefs?.nome !== false } : { nome: "Conta excluída" } };
}
const rotas = [];
const rota = (metodo, padrao, papel, fn) => {
  const chaves = [];
  const re = new RegExp("^" + padrao.replace(/:(\w+)/g, (_, k) => { chaves.push(k); return "([^/]+)"; }) + "$");
  rotas.push({ metodo, re, chaves, papel, fn });
};
rota("GET", "/api/config", null, (req, res) => enviar(res, 200, { escola: db().escola, locais: LOCAIS, categorias: CATEGORIAS, status: STATUS_NOME, temAdmin: db().usuarios.some(u => u.papel === "admin"), banco: require("./db").USA_SUPABASE ? "supabase" : "arquivo" }));
rota("GET", "/api/publico", null, (req, res) => {
  const d = db(), r = d.relatos;
  enviar(res, 200, {
    escola: { nome: d.escola.nome, campus: d.escola.campus, cidade: d.escola.cidade },
    relatos: r.length,
    resolvidos: r.filter(x => x.status === "resolvido").length,
    emAnalise: r.filter(x => x.status === "analise" || x.status === "recebido").length,
    alunos: d.usuarios.filter(u => u.papel === "aluno").length
  });
});
rota("POST", "/api/cadastro", null, async (req, res) => {
  const b = req.corpo;
  const nome = texto(b.nome, 80), ra = texto(b.ra, 30).toUpperCase(), cpf = String(b.cpf || "").replace(/\D/g, ""), senha = String(b.senha || "");
  if (nome.split(/\s+/).length < 2)
    return erro(res, 400, "Informe seu nome completo.");
  if (!A.cpfValido(cpf))
    return erro(res, 400, "CPF inválido. Confira os 11 números.");
  if (ra.length < 4)
    return erro(res, 400, "Informe seu RA (pelo menos 4 caracteres).");
  if (senha.length < 6)
    return erro(res, 400, "A senha precisa ter pelo menos 6 caracteres.");
  if (!b.aceite)
    return erro(res, 400, "Você precisa aceitar os termos de uso para criar a conta.");
  const d = db();
  if (d.usuarios.some(u => u.ra === ra))
    return erro(res, 409, "Já existe uma conta com esse RA. Use “Entrar”.");
  const ch = A.hashCPF(cpf);
  if (d.usuarios.some(u => u.cpfHash === ch))
    return erro(res, 409, "Já existe uma conta com esse CPF.");
  const u = {
    id: A.novoId("u_"), papel: "aluno", nome, ra, cpfHash: ch, cpfMascarado: A.mascararCPF(cpf),
    senhaHash: A.hashSenha(senha), email: "", telefone: "", turma: "", bloqueado: false, versaoSessao: 0,
    aceitouTermosEm: agora(), criadoEm: agora(),
    prefs: { respostas: true, status: true, comunicados: false, lembretes: true, perfil: true, nome: false, anon: true }
  };
  d.usuarios.push(u);
  salvar();
  enviar(res, 201, { usuario: publicoUsuario(u) }, { "Set-Cookie": cookieSessao(A.criarToken(u), A.DURACAO / 1000) });
});
rota("POST", "/api/login", null, async (req, res) => {
  const b = req.corpo;
  const ra = texto(b.ra, 30).toUpperCase(), senha = String(b.senha || "");
  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || req.socket?.remoteAddress || "";
  const chave = ip + "|" + ra;
  if (bloqueadoPorTentativas(chave))
    return erro(res, 429, "Muitas tentativas. Aguarde 15 minutos e tente de novo.");
  const u = db().usuarios.find(x => x.ra === ra);
  if (!u || !A.conferirSenha(senha, u.senhaHash)) {
    falhou(chave);
    return erro(res, 401, "RA ou senha incorretos.");
  }
  if (u.bloqueado)
    return erro(res, 403, "Sua conta está suspensa. Procure a secretaria da escola.");
  tentativas.delete(chave);
  u.ultimoAcesso = agora();
  salvar();
  enviar(res, 200, { usuario: publicoUsuario(u) }, { "Set-Cookie": cookieSessao(A.criarToken(u), A.DURACAO / 1000) });
});
rota("POST", "/api/logout", null, (req, res) => enviar(res, 200, { ok: true }, { "Set-Cookie": cookieSessao("", 0) }));
rota("GET", "/api/me", "logado", (req, res, u) => enviar(res, 200, { usuario: publicoUsuario(u) }));
rota("PATCH", "/api/me", "logado", async (req, res, u) => {
  const b = req.corpo;
  if (b.nome !== undefined) {
    const n = texto(b.nome, 80);
    if (n.split(/\s+/).length < 2)
      return erro(res, 400, "Informe seu nome completo.");
    u.nome = n;
  }
  if (b.email !== undefined) {
    const e = texto(b.email, 120);
    if (e && !/^\S+@\S+\.\S+$/.test(e))
      return erro(res, 400, "Informe um e-mail válido, como nome@email.com.");
    u.email = e;
  }
  if (b.telefone !== undefined)
    u.telefone = texto(b.telefone, 20);
  if (b.turma !== undefined)
    u.turma = texto(b.turma, 40);
  if (b.prefs && typeof b.prefs === "object") {
    for (const k of ["respostas", "status", "comunicados", "lembretes", "perfil", "nome", "anon"])
      if (typeof b.prefs[k] === "boolean")
        u.prefs[k] = b.prefs[k];
    for (const k of ["accent", "mode"])
      if (typeof b.prefs[k] === "string")
        u.prefs[k] = b.prefs[k].slice(0, 10);
    if (typeof b.prefs.fs === "number")
      u.prefs.fs = Math.min(1.2, Math.max(0.85, b.prefs.fs));
  }
  salvar();
  enviar(res, 200, { usuario: publicoUsuario(u) });
});
rota("POST", "/api/me/senha", "logado", async (req, res, u) => {
  const b = req.corpo;
  if (!A.conferirSenha(String(b.atual || ""), u.senhaHash))
    return erro(res, 400, "A senha atual está incorreta.");
  if (String(b.nova || "").length < 6)
    return erro(res, 400, "A nova senha precisa ter pelo menos 6 caracteres.");
  u.senhaHash = A.hashSenha(String(b.nova));
  u.versaoSessao = (u.versaoSessao || 0) + 1;
  salvar();
  enviar(res, 200, { ok: true }, { "Set-Cookie": cookieSessao(A.criarToken(u), A.DURACAO / 1000) });
});
rota("DELETE", "/api/me", "logado", async (req, res, u) => {
  const b = req.corpo;
  if (!A.conferirSenha(String(b.senha || ""), u.senhaHash))
    return erro(res, 400, "Senha incorreta. A conta não foi excluída.");
  const d = db();
  if (u.papel === "admin" && d.usuarios.filter(x => x.papel === "admin").length === 1)
    return erro(res, 400, "Você é o único administrador. Crie outro administrador antes de excluir esta conta.");
  d.relatos.filter(r => r.alunoId === u.id).forEach(r => apagarFotos(r.fotos));
  d.relatos = d.relatos.filter(r => r.alunoId !== u.id);
  d.notificacoes = d.notificacoes.filter(n => n.usuarioId !== u.id);
  d.mensagens = d.mensagens.filter(m => m.alunoId !== u.id);
  d.usuarios = d.usuarios.filter(x => x.id !== u.id);
  salvar();
  enviar(res, 200, { ok: true }, { "Set-Cookie": cookieSessao("", 0) });
});
rota("GET", "/api/relatos", "logado", (req, res, u) => enviar(res, 200, { relatos: db().relatos.filter(r => r.alunoId === u.id).map(relatoParaAluno) }));
rota("POST", "/api/relatos", "logado", async (req, res, u) => {
  const b = req.corpo;
  const titulo = texto(b.titulo, 100), descricao = texto(b.descricao, 500), local = texto(b.local, 40), categoria = texto(b.categoria, 40);
  if (titulo.length < 5)
    return erro(res, 400, "Dê um título com pelo menos 5 caracteres.");
  if (descricao.length < 15)
    return erro(res, 400, "Descreva o problema com pelo menos 15 caracteres.");
  if (!LOCAIS.includes(local))
    return erro(res, 400, "Selecione o local do problema.");
  if (!CATEGORIAS.includes(categoria))
    return erro(res, 400, "Selecione a categoria do problema.");
  const fotosIn = Array.isArray(b.fotos) ? b.fotos.slice(0, 5) : [];
  const fotos = [];
  try {
    for (const f of fotosIn)
      fotos.push(await salvarFoto(f));
  }
  catch (e) {
    F.apagar(fotos).catch(() => { });
    throw e;
  }
  const r = {
    id: A.novoId("r_"), protocolo: protocolo(), alunoId: u.id, titulo, descricao, local, categoria, fotos,
    status: "recebido", criadoEm: agora(), atualizadoEm: agora(), lidoPeloAluno: true, respostas: [],
    historico: [{ em: agora(), tipo: "criado", status: "recebido", texto: "Relato enviado." }]
  };
  db().relatos.unshift(r);
  salvar();
  enviar(res, 201, { relato: relatoParaAluno(r) });
});
rota("GET", "/api/mural", "logado", (req, res, u) => enviar(res, 200, { relatos: db().relatos.map(r => relatoParaMural(r, u)) }));
rota("POST", "/api/relatos/:id/apoiar", "logado", (req, res, u, p) => {
  const r = db().relatos.find(x => x.id === p.id);
  if (!r)
    return erro(res, 404, "Relato não encontrado.");
  if (r.alunoId === u.id)
    return erro(res, 400, "Esse relato é seu. Os apoios vêm dos outros alunos.");
  r.apoios = r.apoios || [];
  const i = r.apoios.indexOf(u.id);
  if (i >= 0)
    r.apoios.splice(i, 1);
  else
    r.apoios.push(u.id);
  salvar();
  enviar(res, 200, { relato: relatoParaMural(r, u) });
});
rota("POST", "/api/relatos/:id/lido", "logado", (req, res, u, p) => {
  const r = db().relatos.find(x => x.id === p.id && x.alunoId === u.id);
  if (!r)
    return erro(res, 404, "Relato não encontrado.");
  r.lidoPeloAluno = true;
  db().notificacoes.forEach(n => {
    if (n.usuarioId === u.id && n.relatoId === r.id)
      n.lida = true;
  });
  salvar();
  enviar(res, 200, { ok: true });
});
rota("GET", "/api/notificacoes", "logado", (req, res, u) => enviar(res, 200, { notificacoes: db().notificacoes.filter(n => n.usuarioId === u.id).slice(0, 50) }));
rota("POST", "/api/notificacoes/lidas", "logado", (req, res, u) => {
  db().notificacoes.forEach(n => {
    if (n.usuarioId === u.id)
      n.lida = true;
  });
  db().relatos.forEach(r => {
    if (r.alunoId === u.id)
      r.lidoPeloAluno = true;
  });
  salvar();
  enviar(res, 200, { ok: true });
});
rota("GET", "/api/escola", "logado", (req, res) => enviar(res, 200, { escola: db().escola, resumo: resumoEscola() }));
rota("GET", "/api/suporte", "logado", (req, res, u) => enviar(res, 200, { mensagens: db().mensagens.filter(m => m.alunoId === u.id) }));
rota("POST", "/api/suporte", "logado", async (req, res, u) => {
  const b = req.corpo;
  const t = texto(b.texto, 1000);
  if (t.length < 3)
    return erro(res, 400, "Escreva sua mensagem antes de enviar.");
  const m = { id: A.novoId("m_"), alunoId: u.id, texto: t, em: agora(), resposta: null };
  db().mensagens.unshift(m);
  salvar();
  enviar(res, 201, { mensagem: m });
});
rota("GET", "/uploads/:arquivo", "logado", async (req, res, u, p) => {
  const nome = path.basename(p.arquivo);
  const r = db().relatos.find(x => x.fotos.includes(nome));
  if (!r)
    return erro(res, 404, "Arquivo não encontrado.");
  const buf = await F.ler(nome);
  if (!buf)
    return erro(res, 404, "Arquivo não encontrado.");
  res.writeHead(200, { "Content-Type": F.tipoDe(nome), "Cache-Control": "private, max-age=86400" });
  res.end(buf);
});
rota("GET", "/api/admin/relatos", "admin", (req, res) => enviar(res, 200, { relatos: db().relatos.map(relatoParaAdmin) }));
rota("PATCH", "/api/admin/relatos/:id", "admin", async (req, res, adm, p) => {
  const b = req.corpo;
  const r = db().relatos.find(x => x.id === p.id);
  if (!r)
    return erro(res, 404, "Relato não encontrado.");
  const resposta = texto(b.resposta, 1000);
  const novoStatus = b.status && STATUS.includes(b.status) && b.status !== r.status ? b.status : null;
  if (!novoStatus && !resposta)
    return erro(res, 400, "Mude o status ou escreva uma resposta.");
  if (novoStatus) {
    r.historico.push({ em: agora(), tipo: "status", status: novoStatus, texto: `Status alterado para ${STATUS_NOME[novoStatus]}.`, adminId: adm.id });
    r.status = novoStatus;
    if (novoStatus === "resolvido")
      r.resolvidoEm = agora();
    auditar(adm, `Mudou o status para ${STATUS_NOME[novoStatus]}`, `${r.protocolo} – ${r.titulo}`);
  }
  if (resposta) {
    r.respostas.push({ id: A.novoId("rp_"), texto: resposta, em: agora(), adminId: adm.id });
    r.historico.push({ em: agora(), tipo: "resposta", status: r.status, texto: "A escola respondeu.", adminId: adm.id });
    auditar(adm, "Respondeu o relato", `${r.protocolo} – ${r.titulo}`);
  }
  r.atualizadoEm = agora();
  r.lidoPeloAluno = false;
  const aluno = db().usuarios.find(u => u.id === r.alunoId);
  if (aluno) {
    if (resposta && aluno.prefs?.respostas !== false)
      notificar(aluno.id, `A escola respondeu: ${r.titulo}`, r.id);
    else if (novoStatus && aluno.prefs?.status !== false)
      notificar(aluno.id, `“${r.titulo}” agora está: ${STATUS_NOME[novoStatus]}`, r.id);
  }
  salvar();
  enviar(res, 200, { relato: relatoParaAdmin(r) });
});
rota("DELETE", "/api/admin/relatos/:id", "admin", async (req, res, adm, p) => {
  const d = db();
  const r = d.relatos.find(x => x.id === p.id);
  if (!r)
    return erro(res, 404, "Relato não encontrado.");
  const b = req.corpo;
  apagarFotos(r.fotos);
  d.relatos = d.relatos.filter(x => x.id !== r.id);
  d.notificacoes = d.notificacoes.filter(n => n.relatoId !== r.id);
  notificar(r.alunoId, `Seu relato “${r.titulo}” foi removido pela administração${b.motivo ? ": " + texto(b.motivo, 200) : "."}`, null);
  auditar(adm, "Removeu o relato", `${r.protocolo} – ${r.titulo}`);
  salvar();
  enviar(res, 200, { ok: true });
});
rota("GET", "/api/admin/usuarios", "admin", (req, res) => {
  const rel = db().relatos;
  enviar(res, 200, { usuarios: db().usuarios.map(u => ({ ...publicoUsuario(u), relatos: rel.filter(r => r.alunoId === u.id).length })) });
});
rota("POST", "/api/admin/usuarios", "admin", async (req, res, adm) => {
  const b = req.corpo;
  const nome = texto(b.nome, 80), ra = texto(b.ra, 30).toUpperCase(), senha = String(b.senha || "");
  if (nome.split(/\s+/).length < 2)
    return erro(res, 400, "Informe o nome completo.");
  if (ra.length < 4)
    return erro(res, 400, "O login precisa ter pelo menos 4 caracteres.");
  if (senha.length < 8)
    return erro(res, 400, "A senha de administrador precisa ter pelo menos 8 caracteres.");
  if (db().usuarios.some(u => u.ra === ra))
    return erro(res, 409, "Esse login já está em uso.");
  const u = { id: A.novoId("u_"), papel: "admin", nome, ra, senhaHash: A.hashSenha(senha), email: texto(b.email, 120), telefone: "", turma: "Administração", bloqueado: false, versaoSessao: 0, criadoEm: agora(), prefs: {} };
  db().usuarios.push(u);
  auditar(adm, "Criou o administrador", `${nome} (${ra})`);
  salvar();
  enviar(res, 201, { usuario: publicoUsuario(u) });
});
rota("PATCH", "/api/admin/usuarios/:id", "admin", async (req, res, adm, p) => {
  const b = req.corpo;
  const u = db().usuarios.find(x => x.id === p.id);
  if (!u)
    return erro(res, 404, "Usuário não encontrado.");
  if (u.id === adm.id)
    return erro(res, 400, "Você não pode alterar a própria conta por aqui.");
  if (typeof b.bloqueado === "boolean") {
    u.bloqueado = b.bloqueado;
    u.versaoSessao = (u.versaoSessao || 0) + 1;
    auditar(adm, b.bloqueado ? "Suspendeu a conta" : "Reativou a conta", `${u.nome} (${u.ra})`);
  }
  if (b.novaSenha) {
    if (String(b.novaSenha).length < 6)
      return erro(res, 400, "A nova senha precisa ter pelo menos 6 caracteres.");
    u.senhaHash = A.hashSenha(String(b.novaSenha));
    u.versaoSessao = (u.versaoSessao || 0) + 1;
    auditar(adm, "Redefiniu a senha", `${u.nome} (${u.ra})`);
  }
  salvar();
  enviar(res, 200, { usuario: publicoUsuario(u) });
});
rota("GET", "/api/admin/mensagens", "admin", (req, res) => {
  const us = db().usuarios;
  enviar(res, 200, { mensagens: db().mensagens.map(m => { const a = us.find(u => u.id === m.alunoId); return { ...m, aluno: a ? { nome: a.nome, ra: a.ra } : { nome: "Conta excluída" } }; }) });
});
rota("POST", "/api/admin/mensagens/:id/responder", "admin", async (req, res, adm, p) => {
  const b = req.corpo;
  const m = db().mensagens.find(x => x.id === p.id);
  if (!m)
    return erro(res, 404, "Mensagem não encontrada.");
  const t = texto(b.texto, 1000);
  if (t.length < 2)
    return erro(res, 400, "Escreva a resposta.");
  m.resposta = { texto: t, em: agora(), adminNome: adm.nome };
  notificar(m.alunoId, "O suporte respondeu sua mensagem.", null);
  auditar(adm, "Respondeu mensagem do suporte", m.texto.slice(0, 60));
  salvar();
  enviar(res, 200, { mensagem: m });
});
rota("PUT", "/api/admin/escola", "admin", async (req, res, adm) => {
  const b = req.corpo;
  const e = db().escola;
  for (const k of ["nome", "campus", "endereco", "cidade", "email", "telefone"])
    if (b[k] !== undefined)
      e[k] = texto(b[k], 120);
  auditar(adm, "Atualizou os dados da escola", e.nome);
  salvar();
  enviar(res, 200, { escola: e });
});
rota("GET", "/api/admin/auditoria", "admin", (req, res) => enviar(res, 200, { auditoria: db().auditoria.slice(0, 300) }));
rota("GET", "/api/admin/backup", "admin", (req, res, adm) => {
  auditar(adm, "Baixou o backup do banco", "db.json");
  salvar();
  const nome = `estudantes-sos-backup-${new Date().toISOString().slice(0, 10)}.json`;
  res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": `attachment; filename="${nome}"`, "Cache-Control": "no-store" });
  res.end(JSON.stringify(db(), null, 2));
});
function criarAdminPorAmbiente() {
  const ra = (process.env.ADMIN_RA || "").trim().toUpperCase(), senha = process.env.ADMIN_SENHA || "";
  const d = db();
  if (!ra || !senha || d.usuarios.some(u => u.ra === ra))
    return;
  d.usuarios.push({ id: A.novoId("u_"), papel: "admin", nome: process.env.ADMIN_NOME || "Administrador Geral", ra, senhaHash: A.hashSenha(senha), email: "", telefone: "", turma: "Administração", bloqueado: false, versaoSessao: 0, criadoEm: agora(), prefs: {} });
  salvar();
  console.log(`Administrador “${ra}” criado a partir das variáveis de ambiente.`);
}
function rascunho() {
  return {
    status: 200, cab: {}, corpo: "", headersSent: false,
    setHeader(k, v) { this.cab[k] = v; },
    writeHead(s, h = {}) { this.status = s; Object.assign(this.cab, h); this.headersSent = true; return this; },
    end(b) {
      if (b !== undefined)
        this.corpo = b;
    }
  };
}
async function executar(req, url) {
  for (let tentativa = 0; tentativa < 12; tentativa++) {
    if (tentativa)
      await new Promise(ok => setTimeout(ok, 40 + Math.random() * 120 * Math.min(tentativa, 5)));
    fotosParaApagar = [];
    await carregar();
    criarAdminPorAmbiente();
    const res = rascunho();
    let achou = false;
    for (const r of rotas) {
      if (r.metodo !== req.method)
        continue;
      const m = r.re.exec(url.pathname);
      if (!m)
        continue;
      achou = true;
      const params = {};
      r.chaves.forEach((k, i) => params[k] = decodeURIComponent(m[i + 1]));
      let u = null;
      if (r.papel) {
        u = usuarioDaSessao(req);
        if (!u) {
          erro(res, 401, "Sua sessão terminou. Entre novamente.");
          break;
        }
        if (u.bloqueado) {
          erro(res, 403, "Sua conta está suspensa. Procure a secretaria da escola.");
          break;
        }
        if (r.papel === "admin" && u.papel !== "admin") {
          erro(res, 403, "Área restrita a administradores.");
          break;
        }
      }
      await r.fn(req, res, u, params);
      break;
    }
    if (!achou)
      erro(res, 404, "Rota não encontrada.");
    if (!(await gravar()))
      continue;
    if (fotosParaApagar.length)
      await F.apagar(fotosParaApagar).catch(() => { });
    return res;
  }
  return Object.assign(rascunho(), { status: 503, cab: { "Content-Type": "application/json; charset=utf-8" }, corpo: JSON.stringify({ erro: "Muitas alterações ao mesmo tempo. Tente de novo." }) });
}
async function tratar(req, res) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "same-origin");
  const url = new URL(req.url, "http://localhost");
  if (!url.pathname.startsWith("/api/") && !url.pathname.startsWith("/uploads/"))
    return false;
  try {
    if (req.method !== "GET" && !(req.headers["content-type"] || "").includes("application/json")) {
      erro(res, 415, "Envie os dados em JSON.");
      return true;
    }
    req.corpo = req.method === "GET" ? {} : await lerCorpo(req);
    const r = await executar(req, url);
    res.writeHead(r.status, r.cab);
    res.end(r.corpo);
  }
  catch (e) {
    if (!e.status || e.supabase)
      console.error(e);
    if (!res.headersSent)
      erro(res, e.status || 500, e.status && !e.supabase ? e.message : (e.supabase ? "Não foi possível acessar o banco de dados. " + e.message : "Erro interno no servidor. Tente de novo em instantes."));
  }
  return true;
}
module.exports = { tratar };
