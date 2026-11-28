"use strict";
const LOGO = "img/logo.webp", ICON = "img/icon.webp";
const CAT_ICON = { "Iluminação": "lightbulb", "Hidráulica": "droplets", "Elétrica": "zap", "Higiene": "sparkles", "Mobiliário": "armchair", "Estrutura": "building-2", "Climatização": "thermometer", "Outros": "more-horizontal" };
const ST = { recebido: { l: "Recebido", i: "inbox" }, analise: { l: "Em análise", i: "hourglass" }, resolvido: { l: "Resolvido", i: "check-circle-2" }, nao_resolvido: { l: "Não resolvido", i: "alert-circle" } };
const BLOCO_ICON = { "Bloco A": "building", "Bloco B": "building-2", "Salas de aula": "presentation", "Banheiros": "bath", "Área externa": "trees", "Outros": "layout-grid" };
let CFG = { escola: {}, locais: [], categorias: [], temAdmin: true };
let PUB = null;
let ME = null;
let REL = [];
let MUR = [];
let NOT = [];
let ESC = null;
let SUP = [];
let AREL = [], AUS = [], AMSG = [], AAUD = [];
let carregando = true;
let draft = { titulo: "", descricao: "", local: "", categoria: "", fotos: [] }, step = 1, lastSent = null, enviando = false;
let regDraft = { nome: "", cpf: "", ra: "", aceite: false }, termsFrom = "boas-vindas";
let muralFiltro = { status: "todos", local: "", ordem: "recentes", q: "" };
let filtroRel = "todos", filtroResp = "todas", popOpen = false, faqQ = "", faqTopic = "";
let aFiltro = { status: "todos", cat: "", local: "", q: "" }, aUsFiltro = "";
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ic = (n, cls = "") => `<i data-lucide="${n}" class="${cls}"></i>`;
const pad = n => String(n).padStart(2, "0");
const fD = iso => { const d = new Date(iso); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`; };
const fDT = iso => { const d = new Date(iso); return `${fD(iso)} às ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const first = n => { const p = String(n || "").trim().split(/\s+/); return p.length > 1 ? p[0] + " " + p[p.length - 1] : p[0]; };
const initials = n => String(n || "?").trim().split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join("").toUpperCase();
const badge = s => `<span class="badge st-${s}">${ic(ST[s].i)}${ST[s].l}</span>`;
const isAdmin = () => ME && ME.papel === "admin";
const escolaNome = () => CFG.escola.nome || "Minha escola";
const sorted = l => [...l].sort((a, b) => b.criadoEm.localeCompare(a.criadoEm));
const unread = () => REL.filter(r => !r.lidoPeloAluno).length;
const fotoUrl = f => (window.SOS_FOTO ? window.SOS_FOTO(f) : "/uploads/" + encodeURIComponent(f));
async function baixarJSON(nome, dados) {
  const texto = JSON.stringify(dados, null, 2);
  if (window.SOS_DOWNLOAD)
    return window.SOS_DOWNLOAD(nome, texto);
  const url = URL.createObjectURL(new Blob([texto], { type: "application/json" }));
  const l = document.createElement("a");
  l.href = url;
  l.download = nome;
  document.body.appendChild(l);
  l.click();
  l.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
function counts(list) { const c = { total: list.length, analise: 0, resolvido: 0, nao_resolvido: 0, recebido: 0 }; list.forEach(r => c[r.status]++); c.pendente = c.recebido; c.analise += c.recebido; return c; }
function toast(msg, type = "ok") { const t = document.createElement("div"); t.className = "toast " + type; t.innerHTML = ic(type === "err" ? "alert-circle" : type === "info" ? "info" : "check-circle-2") + `<div>${msg}</div>`; $("#toasts").appendChild(t); icons(); setTimeout(() => t.remove(), 4200); }
function icons() {
  try {
    lucide.createIcons();
  }
  catch (e) { }
}
function tema() {
  try {
    return JSON.parse(localStorage.getItem("sos-tema") || "{}");
  }
  catch {
    return {};
  }
}
function applyPrefs() {
  const p = Object.assign({ accent: "red", mode: "dark", fs: 1 }, tema(), ME && ME.prefs ? pick(ME.prefs, ["accent", "mode", "fs"]) : {});
  const r = document.documentElement;
  r.dataset.accent = p.accent;
  let m = p.mode;
  if (m === "auto")
    m = matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  r.dataset.mode = m;
  r.style.setProperty("--fs", p.fs || 1);
}
const pick = (o, ks) => {
  const r = {}; ks.forEach(k => {
    if (o[k] !== undefined)
      r[k] = o[k];
  }); return r;
};
matchMedia("(prefers-color-scheme: light)").addEventListener?.("change", applyPrefs);
async function api(method, url, body) {
  const opt = { method, headers: {}, credentials: "same-origin" };
  if (body !== undefined || method !== "GET") {
    opt.headers["Content-Type"] = "application/json";
    opt.body = JSON.stringify(body || {});
  }
  let res;
  try {
    res = await fetch(url, opt);
  }
  catch {
    throw new Error("Sem conexão com o servidor. Verifique sua internet e tente de novo.");
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && ME && !url.endsWith("/login")) {
    ME = null;
    go("entrar");
    throw new Error(data.erro || "Sua sessão terminou. Entre novamente.");
  }
  if (res.status === 413)
    throw new Error("As fotos ficaram grandes demais para enviar. Tente com menos fotos.");
  if (!res.ok)
    throw new Error(data.erro || "Algo deu errado. Tente de novo.");
  return data;
}
async function carregarAluno() {
  const [r, n, e, s, m] = await Promise.all([api("GET", "/api/relatos"), api("GET", "/api/notificacoes"), api("GET", "/api/escola"), api("GET", "/api/suporte"), api("GET", "/api/mural")]);
  REL = r.relatos;
  MUR = m.relatos;
  NOT = n.notificacoes;
  ESC = e.resumo;
  CFG.escola = e.escola;
  SUP = s.mensagens;
}
async function carregarAdmin() {
  const [r, u, m, a, e] = await Promise.all([api("GET", "/api/admin/relatos"), api("GET", "/api/admin/usuarios"), api("GET", "/api/admin/mensagens"), api("GET", "/api/admin/auditoria"), api("GET", "/api/escola")]);
  AREL = r.relatos;
  AUS = u.usuarios;
  AMSG = m.mensagens;
  AAUD = a.auditoria;
  ESC = e.resumo;
  CFG.escola = e.escola;
}
async function carregarPublico() {
  try {
    PUB = await api("GET", "/api/publico");
  }
  catch {
    PUB = null;
  }
}
async function recarregar() {
  if (!ME)
    return; try {
      isAdmin() ? await carregarAdmin() : await carregarAluno();
    }
  catch (e) { }
}
async function boot() {
  applyPrefs();
  render();
  try {
    CFG = Object.assign(CFG, await api("GET", "/api/config"));
  }
  catch (e) {
    toast(e.message, "err");
  }
  try {
    ME = (await api("GET", "/api/me")).usuario;
  }
  catch {
    ME = null;
  }
  if (ME)
    await recarregar();
  else
    await carregarPublico();
  carregando = false;
  render();
  setInterval(async () => {
    if (!ME || document.hidden || $("#modal"))
      return; const antes = isAdmin() ? AREL.length : unread(); await recarregar(); const depois = isAdmin() ? AREL.length : unread(); if (depois > antes)
      toast(isAdmin() ? "Chegou um novo relato." : "Você tem uma nova atualização nos seus relatos.", "info"); render();
  }, 30000);
}
const AUTH = ["site", "boas-vindas", "entrar", "cadastro", "termos"];
const ALUNO = ["inicio", "novo-relato", "meus-relatos", "mural", "respostas", "estatisticas", "escola", "ajuda", "configuracoes"];
const ADMIN = ["painel", "admin-relatos", "usuarios", "mensagens", "dados-escola", "registro", "configuracoes"];
function go(h) {
  if (location.hash === "#" + h)
    render();
  else
    location.hash = h;
}
function route() {
  let h = location.hash.slice(1) || "";
  if (!ME)
    return AUTH.includes(h) ? h : "site";
  if (h === "termos")
    return h;
  const ok = isAdmin() ? ADMIN : ALUNO;
  return ok.includes(h) ? h : ok[0];
}
window.addEventListener("hashchange", () => { popOpen = false; render(); window.scrollTo(0, 0); });
function render() {
  applyPrefs();
  if (carregando) {
    $("#root").innerHTML = `<div class="auth"><div class="auth-card"><img class="auth-logo" src="${LOGO}" alt="Estudantes S.O.S."><p class="auth-sub">Carregando…</p></div></div>`;
    return;
  }
  const h = route();
  const V = { "site": vSite, "boas-vindas": vWelcome, "entrar": vLogin, "cadastro": vRegister, "termos": vTerms, "inicio": vHome, "novo-relato": vNovo, "meus-relatos": vMeus, "mural": vMural, "respostas": vRespostas, "estatisticas": vStats, "escola": vEscola, "ajuda": vAjuda, "configuracoes": vConfig, "painel": vPainel, "admin-relatos": vAdminRelatos, "usuarios": vUsuarios, "mensagens": vMensagens, "dados-escola": vDadosEscola, "registro": vRegistro };
  const fn = V[h];
  if (h === "site")
    $("#root").innerHTML = fn();
  else if (!ME || h === "termos")
    $("#root").innerHTML = `<div class="auth">${fn()}</div>`;
  else
    $("#root").innerHTML = shell(h, fn());
  icons();
  after();
}
function shell(h, content) {
  const u = isAdmin() ? AREL.filter(r => r.status === "recebido").length : unread();
  const link = ([id, i, l, n]) => `<a href="#${id}" class="${h === id ? "on" : ""}" title="${l}">${ic(i)}<span class="lbl">${l}</span>${n ? `<span class="badge count">${n}</span><span class="nb"></span>` : ""}</a>`;
  const nav = isAdmin()
    ? [["painel", "layout-dashboard", "Painel"], ["admin-relatos", "inbox", "Relatos", u], ["usuarios", "users", "Usuários"], ["mensagens", "messages-square", "Mensagens", AMSG.filter(m => !m.resposta).length]]
    : [["inicio", "home", "Início"], ["novo-relato", "file-plus-2", "Fazer relato"], ["meus-relatos", "list", "Meus relatos"], ["mural", "users", "Mural da escola"], ["respostas", "message-square-text", "Respostas", u], ["estatisticas", "bar-chart-3", "Estatísticas"]];
  const extra = isAdmin()
    ? `${link(["dados-escola", "school", "Dados da escola"])}${link(["registro", "history", "Registro e backup"])}<div class="nav-sep"></div>${link(["configuracoes", "settings", "Minha conta"])}`
    : `<a href="#escola" class="school ${h === "escola" ? "on" : ""}" title="Minha escola">${ic("school")}<span class="lbl">${esc(escolaNome())}</span></a><div class="nav-sep"></div>${link(["ajuda", "help-circle", "Ajuda"])}${link(["configuracoes", "settings", "Configurações"])}`;
  const bottom = isAdmin()
    ? [["painel", "layout-dashboard", "Painel"], ["admin-relatos", "inbox", "Relatos"], ["usuarios", "users", "Usuários"], ["mensagens", "messages-square", "Mensagens"], ["dados-escola", "school", "Escola"]]
    : null;
  return `<div class="app">
  <aside class="side" aria-label="Menu principal">
    <img class="side-logo" src="${LOGO}" alt="Estudantes S.O.S.">
    <img class="side-icon" src="${ICON}" alt="Estudantes S.O.S.">
    ${isAdmin() ? `<span class="admin-tag">${ic("shield-check")}<span class="lbl">Administração</span></span>` : ""}
    <nav class="nav">${nav.map(link).join("")}<div class="nav-sep"></div>${extra}</nav>
    <div class="side-foot">
      <button class="me" data-a="conta" title="Ver perfil"><span class="avatar">${esc(initials(ME.nome))}</span><div><b>${esc(first(ME.nome))}</b><small>${isAdmin() ? "Administrador" : "Ver perfil"}</small></div></button>
      <button class="logout" data-a="sair" title="Sair da conta">${ic("log-out")}<span>Sair da conta</span></button>
    </div>
  </aside>
  <main class="main">
    <div class="mob-head"><img src="${LOGO}" alt="Estudantes S.O.S."><div style="display:flex;gap:8px;position:relative">${isAdmin() ? "" : bell()}<button class="icon-btn" data-a="mais" aria-label="Mais opções">${ic("menu")}</button></div></div>
    <div class="wrap">${content}</div>
  </main>
  <nav class="bottom-nav" aria-label="Navegação">${bottom
      ? bottom.map(b => `<a href="#${b[0]}" class="${h === b[0] ? "on" : ""}">${ic(b[1])}${b[2]}</a>`).join("")
      : `<a href="#inicio" class="${h === "inicio" ? "on" : ""}">${ic("home")}Início</a>
    <a href="#meus-relatos" class="${h === "meus-relatos" ? "on" : ""}">${ic("list")}Relatos</a>
    <a href="#novo-relato" class="fab ${h === "novo-relato" ? "on" : ""}"><span class="c">${ic("plus")}</span>Relatar</a>
    <a href="#respostas" class="${h === "respostas" ? "on" : ""}">${ic("message-square-text")}Respostas${u ? '<span class="dot" style="top:2px;right:22%"></span>' : ""}</a>
    <a href="#mural" class="${h === "mural" ? "on" : ""}">${ic("users")}Mural</a>`}</nav></div>`;
}
function bell() { const n = NOT.filter(x => !x.lida).length; return `<button class="icon-btn" data-a="bell" aria-label="Notificações">${ic("bell")}${n ? '<span class="dot"></span>' : ""}</button>${popOpen ? notifPop() : ""}`; }
function notifPop() {
  return `<div class="pop" role="dialog" aria-label="Notificações"><div style="display:flex;justify-content:space-between;align-items:center"><h3>Notificações</h3>${NOT.some(n => !n.lida) ? `<button class="see-all" data-a="ler-todas" style="padding:4px 6px">Marcar como lidas</button>` : ""}</div>${NOT.length ? NOT.slice(0, 10).map(n => `<button class="notif ${n.lida ? "" : "new"}" data-a="open-notif" data-id="${n.id}">${ic(n.lida ? "bell" : "bell-ring")}<div><p>${esc(n.texto)}</p><small>${fDT(n.em)}</small></div></button>`).join("") : `<p style="padding:8px;color:var(--fg-2)">Nenhuma notificação por enquanto. Quando a escola responder um relato, o aviso aparece aqui.</p>`}</div>`;
}
function pageHead(t, em, desc, icon, back = true, acao = "") {
  return `${back ? `<div class="topbar"><button class="back" data-a="voltar">${ic("chevron-left")} Voltar</button><div class="desk-bell" style="position:relative">${isAdmin() ? "" : bell()}</div></div>` : ""}
  <div class="ph"><div><div class="ph-rule"></div><h1>${t}<em>${em}</em></h1><p>${desc}</p></div>${acao || `<div class="ph-icon">${ic(icon)}</div>`}</div>`;
}
const empty = (icon, titulo, texto, botao = "") => `<div class="empty">${ic(icon)}<b>${titulo}</b><span>${texto}</span>${botao}</div>`;
function vSite() {
  const e = (PUB && PUB.escola) || CFG.escola || {};
  const n = PUB || { relatos: 0, resolvidos: 0, emAnalise: 0, alunos: 0 };
  const cats = [["Iluminação", "Lâmpadas queimadas, salas escuras"], ["Hidráulica", "Bebedouros, pias e vazamentos"], ["Elétrica", "Tomadas soltas, fios expostos"], ["Higiene", "Banheiros sem papel ou sabonete"], ["Mobiliário", "Carteiras e cadeiras quebradas"], ["Estrutura", "Rachaduras, portas, quadra"], ["Climatização", "Ventiladores e salas quentes"], ["Outros", "O que mais atrapalhar seus estudos"]];
  const faq = [
    ["Preciso pagar ou instalar alguma coisa?", "Não. O Estudantes S.O.S. funciona no navegador do celular ou do computador. É só criar a conta com seu RA."],
    ["A escola vê meu nome?", "Só se você permitir. Por padrão, a equipe vê apenas sua turma. Você muda isso em Configurações › Privacidade."],
    ["Quem responde os relatos?", "A equipe responsável da escola, pelo painel administrativo. Cada resposta e mudança de status chega para você como notificação."],
    ["Posso relatar uma emergência?", "Não. Em situações de risco à vida, à saúde ou à segurança, procure na hora um responsável da escola ou o serviço de emergência."]
  ];
  const nav = [["como-funciona", "Como funciona"], ["o-que-relatar", "O que relatar"], ["para-escola", "Para a escola"], ["duvidas", "Dúvidas"]];
  return `<div class="lp">
  <header class="lp-top"><div class="lp-in lp-bar">
    <button class="lp-brand" data-a="rolar" data-to="topo" aria-label="Início"><img src="${LOGO}" alt="Estudantes S.O.S."></button>
    <nav class="lp-nav" id="lp-menu">${nav.map(([id, l]) => `<button data-a="rolar" data-to="${id}">${l}</button>`).join("")}
      <span class="lp-nav-ctas"><button class="btn ghost" onclick="go('entrar')">Entrar</button><button class="btn primary" onclick="go('cadastro')">Criar conta</button></span></nav>
    <button class="icon-btn lp-burger" data-a="lp-menu" aria-label="Abrir menu">${ic("menu")}</button>
  </div></header>

  <section class="lp-hero" id="topo"><div class="lp-in lp-hero-grid">
    <div class="lp-hero-txt">
      ${e.nome ? `<span class="lp-school">${ic("school")}${esc(e.nome)}${e.campus ? " · " + esc(e.campus) : ""}</span>` : ""}
      <h1>Viu algo quebrado na escola? <span>Relate em um minuto.</span></h1>
      <p>Lâmpada queimada, bebedouro sem água, carteira quebrada. Com o Estudantes S.O.S. você avisa a equipe da escola com foto e acompanha cada passo até o problema ser resolvido.</p>
      <div class="lp-ctas"><button class="btn primary lp-big" onclick="go('cadastro')">${ic("file-plus-2")} Criar minha conta</button><button class="btn lp-big" onclick="go('entrar')">${ic("log-in")} Já tenho conta</button></div>
      <ul class="lp-checks"><li>${ic("check")}Grátis</li><li>${ic("check")}Funciona no celular</li><li>${ic("check")}Seu nome fica protegido</li></ul>
    </div>
    <div class="lp-stage" id="lp-stage" aria-hidden="true">
      <div class="lp-float">
        <div class="lp-3d" id="lp-3d" data-s="3">
          <div class="lp-phone">
            <div class="lp-notch"></div>
            <div class="lp-screen">
              <div class="lp-screen-top"><img src="${ICON}" alt=""><span>Meus relatos</span><span class="lp-bell">${ic("bell")}<i></i></span></div>
              <div class="lp-card">
                <div class="lp-card-h"><span class="rtitle">${ic("droplets")}Bebedouro sem água</span>
                  <span class="lp-badges"><span class="badge st-recebido b0">${ic("inbox")}Enviado</span><span class="badge st-analise b1">${ic("hourglass")}Em análise</span><span class="badge st-resolvido b2">${ic("check-circle-2")}Resolvido</span></span></div>
                <p class="meta">${ic("map-pin")} Bloco B · protocolo #ES0412</p>
                <div class="lp-photo">${ic("image")}<span>2 fotos anexadas</span></div>
                <div class="lp-steps">
                  <div class="k1"><span>${ic("send")}</span><b>Relato enviado</b><small>seg, 07:42</small></div>
                  <div class="k2"><span>${ic("hourglass")}</span><b>Em análise</b><small>seg, 10:15</small></div>
                  <div class="k3"><span>${ic("check-circle-2")}</span><b>Resolvido</b><small>ter, 09:03</small></div>
                </div>
                <div class="reply lp-reply"><span class="ri">${ic("school")}</span><div><b>Resposta da escola</b><p>O bebedouro foi consertado. Obrigado por avisar!</p></div></div>
              </div>
            </div>
            <div class="lp-glare"></div>
          </div>
          <div class="lp-chip lp-chip-a">${ic("bell-ring")}<div><b>A escola respondeu</b><small>agora</small></div></div>
          <div class="lp-chip lp-chip-b">${ic("camera")}<div><b>Foto anexada</b><small>Bloco B</small></div></div>
          <div class="lp-chip lp-chip-c">${ic("check-circle-2")}<div><b>Resolvido em 1 dia</b><small>protocolo #ES0412</small></div></div>
        </div>
      </div>
      <div class="lp-floor"></div>
      <p class="lp-exemplo">Exemplo de como um relato aparece no app</p>
    </div>
  </div></section>

  ${n.relatos ? `<section class="lp-num"><div class="lp-in lp-num-grid">
    <div><b class="tnum">${n.relatos}</b><span>relato${n.relatos !== 1 ? "s" : ""} enviado${n.relatos !== 1 ? "s" : ""}</span></div>
    <div><b class="tnum c-ok">${n.resolvidos}</b><span>problema${n.resolvidos !== 1 ? "s" : ""} resolvido${n.resolvidos !== 1 ? "s" : ""}</span></div>
    <div><b class="tnum c-info">${n.emAnalise}</b><span>em análise agora</span></div>
    <div><b class="tnum">${n.alunos}</b><span>aluno${n.alunos !== 1 ? "s" : ""} participando</span></div>
  </div><p class="lp-in lp-num-note">Números reais da ${esc(e.nome || "escola")}, atualizados a cada relato.</p></section>` : ""}

  <section class="lp-sec" id="como-funciona"><div class="lp-in">
    <h2>Do problema à solução, em três passos</h2>
    <p class="lp-lead">Você relata, a escola responde e tudo fica registrado. Nada se perde num recado de corredor.</p>
    <ol class="lp-flow">
      <li><span class="lp-flow-n">1</span>${ic("camera")}<h3>Relate</h3><p>Diga o que aconteceu, escolha o local e a categoria e anexe até 5 fotos.</p></li>
      <li><span class="lp-flow-n">2</span>${ic("hourglass")}<h3>A escola analisa</h3><p>A equipe recebe na hora, com protocolo, e muda o status conforme avança.</p></li>
      <li><span class="lp-flow-n">3</span>${ic("bell-ring")}<h3>Acompanhe</h3><p>Cada resposta e cada mudança chegam como notificação até o problema ser resolvido.</p></li>
    </ol>
  </div></section>

  <section class="lp-sec lp-alt" id="o-que-relatar"><div class="lp-in">
    <h2>O que você pode relatar</h2>
    <p class="lp-lead">Tudo que é da estrutura da escola e atrapalha o dia a dia.</p>
    <div class="lp-cats">${cats.map(([c, d]) => `<div class="lp-cat">${ic(CAT_ICON[c])}<b>${c}</b><small>${d}</small></div>`).join("")}</div>
  </div></section>

  <section class="lp-sec" id="para-escola"><div class="lp-in lp-two">
    <div class="lp-side">
      <h2>Para os alunos</h2>
      <ul class="lp-list">
        <li>${ic("file-plus-2")}<div><b>Relato com foto e protocolo</b><span>Cada relato ganha um número para acompanhar.</span></div></li>
        <li>${ic("bell")}<div><b>Notificações</b><span>Você sabe quando a escola responder ou mudar o status.</span></div></li>
        <li>${ic("users")}<div><b>Mural da escola</b><span>Veja os relatos dos colegas e apoie com “Eu também vi isso”.</span></div></li>
        <li>${ic("eye-off")}<div><b>Privacidade</b><span>Seu nome só aparece para a escola se você quiser.</span></div></li>
      </ul>
    </div>
    <div class="lp-side lp-side-adm">
      <h2>Para a escola</h2>
      <ul class="lp-list">
        <li>${ic("layout-dashboard")}<div><b>Painel administrativo</b><span>Todos os relatos em um lugar, com filtros por status, local e categoria.</span></div></li>
        <li>${ic("check-circle-2")}<div><b>Marcar como resolvido</b><span>Responda o aluno e atualize o status em um clique.</span></div></li>
        <li>${ic("users")}<div><b>Gestão de usuários</b><span>Suspenda contas, redefina senhas e crie outros administradores.</span></div></li>
        <li>${ic("database")}<div><b>Histórico e backup</b><span>Registro de cada ação e cópia completa do banco em JSON.</span></div></li>
      </ul>
    </div>
  </div></section>

  <section class="lp-sec lp-alt"><div class="lp-in lp-safe">
    <div class="ph-icon">${ic("shield-check")}</div>
    <div><h2>Seus dados protegidos</h2>
    <p class="lp-lead">Senhas criptografadas, CPF nunca guardado por inteiro e relatos que aparecem no mural sem o nome de quem enviou. O tratamento dos dados segue a LGPD.</p>
    <button class="link-btn" style="padding-left:0" data-a="termos-from" data-from="site">Ler os termos de uso</button></div>
  </div></section>

  <section class="lp-sec" id="duvidas"><div class="lp-in lp-narrow">
    <h2>Dúvidas frequentes</h2>
    <div class="faq">${faq.map(f => `<details><summary>${f[0]}${ic("chevron-down")}</summary><p>${f[1]}</p></details>`).join("")}</div>
  </div></section>

  <section class="lp-final"><div class="lp-in">
    <h2>Sua escola melhora quando alguém avisa.</h2>
    <p>Crie sua conta com o RA e faça o primeiro relato agora.</p>
    <div class="lp-ctas lp-center"><button class="btn primary lp-big" onclick="go('cadastro')">${ic("user-plus")} Criar minha conta</button><button class="btn lp-big" onclick="go('entrar')">Entrar</button></div>
  </div></section>

  <footer class="lp-foot"><div class="lp-in lp-foot-in">
    <img src="${LOGO}" alt="Estudantes S.O.S.">
    <p>${e.nome ? esc(e.nome) + (e.cidade ? " · " + esc(e.cidade) : "") + "<br>" : ""}O Estudantes S.O.S. não é um serviço de emergência. Em caso de risco, procure um responsável da escola.</p>
    <button class="link-btn" data-a="termos-from" data-from="site">Termos de uso</button>
  </div></footer>
  </div>`;
}
let celular = null;
function iniciarCelular() {
  if (celular) {
    celular.parar();
    celular = null;
  }
  const palco = $("#lp-stage"), obj = $("#lp-3d");
  if (!palco || !obj)
    return;
  const calmo = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let alvoX = -8, alvoY = 18, x = -30, y = 40, gx = 50, gy = 30, quadro = 0, vivo = true, mouse = false, etapa = 0, timer = 0;
  const hero = palco.closest(".lp-hero") || document;
  const mover = e => {
    const r = palco.getBoundingClientRect();
    const dx = (e.clientX - (r.left + r.width / 2)) / (window.innerWidth / 2);
    const dy = (e.clientY - (r.top + r.height / 2)) / (window.innerHeight / 2);
    alvoY = Math.max(-1, Math.min(1, dx)) * 24;
    alvoX = Math.max(-1, Math.min(1, dy)) * -16;
    gx = 50 + dx * 40;
    gy = 30 + dy * 40;
    mouse = true;
  };
  const sair = () => { mouse = false; };
  const passo = t => {
    if (!vivo)
      return;
    if (!mouse) {
      alvoY = 16 + Math.sin(t / 1600) * 10;
      alvoX = -6 + Math.cos(t / 2100) * 5;
    }
    const rolagem = Math.min(1, window.scrollY / 600);
    x += (alvoX - x) * 0.08;
    y += (alvoY - y) * 0.08;
    obj.style.setProperty("--rx", (x + rolagem * 18).toFixed(2) + "deg");
    obj.style.setProperty("--ry", (y - rolagem * 26).toFixed(2) + "deg");
    obj.style.setProperty("--gx", gx.toFixed(1) + "%");
    obj.style.setProperty("--gy", gy.toFixed(1) + "%");
    quadro = requestAnimationFrame(passo);
  };
  const etapas = [[0, 1400], [1, 1800], [3, 3400]];
  const ciclo = () => { etapa = (etapa + 1) % etapas.length; obj.dataset.s = etapas[etapa][0]; timer = setTimeout(ciclo, etapas[etapa][1]); };
  if (!calmo) {
    hero.addEventListener("pointermove", mover);
    hero.addEventListener("pointerleave", sair);
    quadro = requestAnimationFrame(passo);
    obj.dataset.s = 0;
    timer = setTimeout(ciclo, 1400);
    requestAnimationFrame(() => palco.classList.add("pronto"));
  }
  else {
    palco.classList.add("pronto", "parado");
  }
  celular = { parar() { vivo = false; cancelAnimationFrame(quadro); clearTimeout(timer); hero.removeEventListener("pointermove", mover); hero.removeEventListener("pointerleave", sair); } };
}
function vWelcome() {
  return `<div class="auth-card">
  <img class="auth-logo" src="${LOGO}" alt="Estudantes S.O.S.">
  <p class="auth-sub">Relate problemas na infraestrutura da sua escola e acompanhe cada resposta.</p>
  <button class="pill-btn white" onclick="go('entrar')">LOGIN</button>
  <span class="or">OU</span>
  <button class="pill-btn white" onclick="go('cadastro')">REGISTRA-SE</button>
  <button class="link-btn" data-a="termos-from" data-from="boas-vindas">Termos de serviços/usos</button>
  <button class="link-btn" onclick="go('site')">${ic("arrow-left")} Conhecer o projeto</button>
  ${CFG.temAdmin ? "" : `<p class="demo-note">Nenhum administrador cadastrado ainda. Veja no README como criar o primeiro.</p>`}</div>`;
}
function vLogin() {
  return `<div class="auth-card">
  <img class="auth-logo sm" src="${LOGO}" alt="Estudantes S.O.S.">
  <h1>FAÇA SEU LOGIN</h1>
  <form id="f-login" novalidate>
   <input class="input" id="l-ra" placeholder="RA" autocomplete="username" aria-label="RA">
   <input class="input" id="l-senha" type="password" placeholder="SENHA" autocomplete="current-password" aria-label="Senha">
   <div class="err" id="l-err"></div>
   <button class="btn primary block" type="submit">${ic("log-in")} Entrar</button>
  </form>
  <div style="display:flex;justify-content:space-between;width:100%;flex-wrap:wrap;gap:6px">
   <button class="link-btn" onclick="go('site')">Voltar</button>
   <button class="link-btn" data-a="esqueci">Esqueci minha senha</button>
   <button class="link-btn" onclick="go('cadastro')">Criar conta</button></div>
  <p class="demo-note">Administradores entram por aqui com o login e a senha de administrador.</p>
  <button class="link-btn" data-a="termos-from" data-from="entrar">Termos de serviços/usos</button></div>`;
}
function vRegister() {
  return `<div class="auth-card">
  <img class="auth-logo sm" src="${LOGO}" alt="Estudantes S.O.S.">
  <h1>REGISTRE-SE</h1>
  <form id="f-reg" novalidate>
   <input class="input" id="r-nome" placeholder="NOME COMPLETO" aria-label="Nome completo" autocomplete="name" value="${esc(regDraft.nome)}">
   <input class="input" id="r-cpf" placeholder="CPF" aria-label="CPF" inputmode="numeric" maxlength="14" value="${esc(regDraft.cpf)}">
   <input class="input" id="r-ra" placeholder="RA" aria-label="RA" value="${esc(regDraft.ra)}">
   <input class="input" id="r-senha" type="password" placeholder="SENHA" aria-label="Senha" autocomplete="new-password">
   <input class="input" id="r-conf" type="password" placeholder="CONFIRMAÇÃO DE SENHA" aria-label="Confirmação de senha" autocomplete="new-password">
   <label class="check"><input type="checkbox" id="r-aceite" ${regDraft.aceite ? "checked" : ""}><span>Li e aceito os <button type="button" class="link-btn" style="padding:0" data-a="termos-from" data-from="cadastro">termos de uso</button></span></label>
   <div class="err" id="r-err"></div>
   <button class="btn primary block" type="submit">${ic("user-plus")} Criar conta</button>
  </form>
  <button class="link-btn" onclick="go('entrar')">Já tenho conta</button></div>`;
}
const TERMOS = `<p class="upd">Última atualização: 06/10/2026</p>
<p><b>Bem-vindo ao Estudantes S.O.S.</b> Ao criar uma conta ou utilizar o aplicativo, você confirma que leu e concorda com estes Termos de Uso. Leia com atenção antes de continuar.</p>
<div><h3>1. Sobre o Estudantes S.O.S.</h3><p>O Estudantes S.O.S. é uma plataforma criada para facilitar o registro de problemas relacionados à infraestrutura das escolas. Por meio do aplicativo, estudantes podem informar situações como equipamentos danificados, problemas em salas, banheiros, iluminação, instalações elétricas, vazamentos, infiltrações e outras condições que afetem o ambiente escolar. Os relatos poderão ser encaminhados aos responsáveis competentes para análise e acompanhamento.</p></div>
<div><h3>2. Sua conta</h3><p>Algumas funções do aplicativo podem exigir a criação de uma conta. Ao se cadastrar, você deve fornecer informações verdadeiras e manter seus dados atualizados. Sua conta é pessoal. Não compartilhe sua senha ou outras informações de acesso com terceiros. Caso perceba qualquer acesso não autorizado, recomendamos que comunique imediatamente a equipe responsável pelo Estudantes S.O.S.</p></div>
<div><h3>3. Envio de relatos</h3><p>Ao fazer um relato, forneça informações verdadeiras e tente explicar o problema da forma mais clara possível. Você pode adicionar fotos e outras informações que ajudem na identificação da situação. Não é permitido:</p><ul><li>criar relatos falsos;</li><li>alterar fotos para criar evidências falsas;</li><li>utilizar o aplicativo para brincadeiras ou spam;</li><li>enviar conteúdo ofensivo, discriminatório ou ameaçador;</li><li>acusar ou expor pessoas sem necessidade;</li><li>utilizar dados ou contas de outras pessoas;</li><li>enviar conteúdo que não tenha relação com a finalidade do aplicativo.</li></ul><p>Relatos que violem essas regras poderão ser removidos. Em casos de uso indevido, o acesso à conta também poderá ser temporariamente limitado ou suspenso.</p></div>
<div><h3>4. Fotos e anexos</h3><p>As fotos enviadas devem ajudar a demonstrar o problema relatado. Evite fotografar rostos, documentos, senhas, telas contendo informações pessoais ou qualquer outro dado que não seja necessário para o relato. Não envie imagens íntimas, ofensivas, ilegais ou que exponham outras pessoas desnecessariamente.</p></div>
<div><h3>5. O que acontece depois do envio?</h3><p>Depois que um relato for enviado, ele poderá ser registrado no sistema e encaminhado aos responsáveis pela análise da situação. Dependendo do funcionamento adotado pelo Estudantes S.O.S., isso poderá incluir responsáveis pela unidade escolar e pela diretoria de ensino competente. O aplicativo poderá mostrar atualizações sobre o andamento do relato, quando essas informações estiverem disponíveis. O envio pelo Estudantes S.O.S. não significa que o problema será resolvido imediatamente. A análise, resposta e solução dependem dos órgãos e responsáveis competentes.</p></div>
<div><h3>6. Privacidade e seus dados</h3><p>Levamos a privacidade dos usuários a sério. Para que o aplicativo funcione, algumas informações poderão ser coletadas, como:</p><ul><li>dados necessários para cadastro e identificação da conta;</li><li>escola vinculada ao usuário;</li><li>informações incluídas nos relatos;</li><li>fotos e arquivos enviados;</li><li>data e horário de determinadas atividades no aplicativo;</li><li>informações técnicas necessárias para segurança e funcionamento do sistema.</li></ul><p>Essas informações poderão ser utilizadas para permitir o funcionamento do aplicativo, encaminhar e acompanhar relatos, manter a segurança da plataforma, prevenir fraudes e cumprir obrigações legais quando necessário. Os dados relacionados a um relato poderão ser compartilhados com os responsáveis que precisem analisá-lo, como a unidade escolar e a diretoria de ensino competente. O Estudantes S.O.S. não deverá divulgar publicamente os dados pessoais dos estudantes sem necessidade. O tratamento de dados pessoais deverá observar a legislação aplicável, incluindo a Lei Geral de Proteção de Dados Pessoais (LGPD – Lei nº 13.709/2018). Como o aplicativo poderá ser utilizado por estudantes menores de idade, a proteção e o melhor interesse de crianças e adolescentes deverão ser considerados no tratamento de seus dados.</p></div>
<div><h3>7. Segurança</h3><p>Adotamos medidas para ajudar a proteger as informações armazenadas no aplicativo. Mesmo assim, nenhum sistema conectado à internet pode garantir segurança absoluta. Você também é responsável por ajudar a manter sua conta segura, principalmente protegendo sua senha e não fornecendo seus dados de acesso para outras pessoas.</p></div>
<div><h3>8. Uso indevido</h3><p>Não tente acessar áreas restritas, contas de outros usuários ou informações para as quais você não possui autorização. Também é proibido tentar explorar falhas, prejudicar servidores, modificar o aplicativo sem autorização, automatizar ataques ou interferir no funcionamento da plataforma. Contas envolvidas em atividades desse tipo poderão ser bloqueadas.</p></div>
<div><h3>9. Situações de emergência</h3><p>O Estudantes S.O.S. não é um serviço de emergência. Caso exista uma situação que represente risco imediato à vida, à saúde ou à segurança de alguém, procure imediatamente um responsável da escola ou o serviço público de emergência adequado. Não espere uma resposta pelo aplicativo nesses casos.</p></div>
<div><h3>10. Disponibilidade do aplicativo</h3><p>Podemos realizar manutenções, atualizações e alterações no Estudantes S.O.S. Por esse motivo, determinadas funcionalidades poderão ficar temporariamente indisponíveis. Também poderemos adicionar, alterar ou remover funcionalidades quando isso for necessário para melhorar ou manter o serviço.</p></div>
<div><h3>11. Alterações destes termos</h3><p>Estes termos poderão ser atualizados para acompanhar mudanças no aplicativo, na legislação ou no funcionamento do serviço. Quando uma alteração importante exigir uma nova concordância, você poderá ser solicitado a aceitar a versão atualizada antes de continuar utilizando o aplicativo.</p></div>
<div><h3>12. Encerramento ou suspensão da conta</h3><p>O acesso ao Estudantes S.O.S. poderá ser limitado ou suspenso em casos de fraude, envio recorrente de relatos falsos, ataques ao sistema ou outras violações destes termos.</p></div>
<p>Ao selecionar “Li e aceito os termos de uso”, você confirma que teve acesso a este documento, leu suas condições e concorda com as regras para utilização do Estudantes S.O.S. Se você não concordar com estes termos, não deverá concluir o cadastro ou utilizar as funcionalidades que dependam dessa aceitação.</p>`;
function vTerms() {
  return `<div class="auth-card wide">
  <div style="display:flex;align-items:center;gap:16px;flex-wrap:wrap"><img src="${ICON}" alt="" style="width:64px"><h1>Termos de serviços/usos</h1></div>
  <div class="panel"><div class="terms">${TERMOS}</div></div>
  ${ME ? "" : `<label class="check" style="font-weight:700;color:var(--fg);font-size:1rem"><input type="checkbox" id="t-aceite" ${regDraft.aceite ? "checked" : ""}> Li e aceito os termos de uso</label>`}
  <div style="display:flex;gap:10px;flex-wrap:wrap"><button class="btn" data-a="termos-voltar">${ic("chevron-left")} Voltar</button>${!ME && termsFrom === "cadastro" ? `<button class="btn primary" data-a="termos-ok">Continuar cadastro</button>` : ""}</div></div>`;
}
function vHome() {
  const resp = REL.filter(r => r.respostas.length).sort((a, b) => b.atualizadoEm.localeCompare(a.atualizadoEm)).slice(0, 3);
  const c = counts(REL);
  return `<div class="topbar"><span></span><div class="desk-bell" style="position:relative">${bell()}</div></div>
  <section class="hero"><div><div class="ph-rule"></div><h1>Olá,<br>${esc(first(ME.nome))}</h1><p>Aqui você pode relatar problemas na infraestrutura da sua escola. Sua voz importa.</p></div><img class="hero-art" src="${ICON}" alt=""></section>
  <a class="cta" href="#novo-relato" style="text-decoration:none"><span class="cta-ic">${ic("file-plus-2")}</span><div><b>Fazer um relato</b><span>Descreva o problema que identificou na sua escola.</span></div><span class="go">${ic("chevron-right")}</span></a>
  <div class="home-cols">
   <section class="panel"><div class="panel-head"><div><h2>Respostas dos seus relatos</h2><p class="sub">As atualizações mais recentes da equipe da escola.</p></div>${resp.length ? `<button class="see-all" onclick="go('respostas')">Ver todas ${ic("chevron-right")}</button>` : ""}</div>
    <div class="rlist">${resp.length ? resp.map(r => { const ult = r.respostas[r.respostas.length - 1]; return `<button class="simple-item" data-a="detalhe" data-id="${r.id}"><div style="flex:1;min-width:0">${badge(r.status)}<p class="t">${esc(r.titulo)}</p><p>${esc(ult.texto)}</p><small>${fD(ult.em)}</small></div>${ic("chevron-right", "chev")}</button>`; }).join("")
      : empty("inbox", REL.length ? "Ainda sem respostas." : "Você ainda não fez nenhum relato.", REL.length ? "Quando a escola responder um relato seu, a resposta aparece aqui." : "Viu algo quebrado ou com problema na escola? Faça seu primeiro relato.", REL.length ? "" : `<a class="btn primary sm" href="#novo-relato">${ic("plus")} Fazer meu primeiro relato</a>`)}</div></section>
   <section class="panel"><div class="panel-head"><div><h2>Seu resumo</h2><p class="sub">Todos os relatos que você enviou.</p></div></div>
    <div class="mini-stats"><div class="mini"><b class="tnum">${c.total}</b><span>Relatos enviados</span></div><div class="mini"><b class="tnum c-info">${c.analise}</b><span>Em análise</span></div><div class="mini"><b class="tnum c-ok">${c.resolvido}</b><span>Resolvidos</span></div><div class="mini"><b class="tnum c-bad">${c.nao_resolvido}</b><span>Não resolvidos</span></div></div>
    <button class="btn block" style="margin-top:14px" onclick="go('estatisticas')">${ic("bar-chart-3")} Ver estatísticas</button></section>
  </div>`;
}
function stepper() {
  const s = [["Informar", "Descreva o problema"], ["Revisar", "Confira as informações"], ["Enviado", "Seu relato será analisado"]];
  return `<div class="stepper">${s.map((x, i) => `<div class="step ${i + 1 === step ? "on" : i + 1 < step ? "done" : ""}"><span class="n">${i + 1 < step ? ic("check") : i + 1}</span><b>${x[0]}</b><small>${x[1]}</small></div>`).join("")}</div>`;
}
function vNovo() {
  if (ME.bloqueado)
    return pageHead("Fazer um ", "relato", "", "file-plus-2") + empty("lock", "Sua conta está suspensa.", "Procure a secretaria da escola.");
  if (step === 1)
    return pageHead("Fazer um ", "relato", "Descreva o problema que identificou na sua escola de forma rápida e segura.", "file-plus-2") + stepper() + `
  <form class="panel stack" id="f-relato" novalidate style="gap:16px">
   <div class="field"><label for="d-titulo">Título do relato <span class="req">*</span></label><input class="input" id="d-titulo" maxlength="100" placeholder="Ex.: Problema na iluminação da sala 12" value="${esc(draft.titulo)}"><span class="counter tnum" id="c-titulo">${draft.titulo.length}/100</span></div>
   <div class="field"><label for="d-descricao">Descrição do problema <span class="req">*</span></label><textarea class="textarea" id="d-descricao" maxlength="500" placeholder="Descreva o que está acontecendo, onde é e, se possível, quando começou.">${esc(draft.descricao)}</textarea><span class="counter tnum" id="c-descricao">${draft.descricao.length}/500</span></div>
   <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px">
    <div class="field"><label for="d-local">Local do problema <span class="req">*</span></label><select class="select" id="d-local"><option value="">Selecione o local</option>${CFG.locais.map(l => `<option ${draft.local === l ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></div>
    <div class="field"><label for="d-categoria">Categoria <span class="req">*</span></label><select class="select" id="d-categoria"><option value="">Selecione a categoria</option>${CFG.categorias.map(l => `<option ${draft.categoria === l ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></div>
   </div>
   <div class="field"><span class="label">Adicionar evidências <span style="color:var(--fg-3);font-weight:500">(opcional)</span></span>
    <label class="drop" id="drop" for="d-files">${ic("upload-cloud")}<b>Clique para adicionar fotos</b><small>Até 5 imagens. Também dá para arrastar e soltar aqui. As fotos aparecem no mural da escola, então evite fotografar rostos e documentos.</small></label>
    <input type="file" id="d-files" accept="image/jpeg,image/png,image/webp" multiple hidden>
    <div class="slots">${[0, 1, 2, 3, 4].map(i => draft.fotos[i] ? `<div class="slot"><img src="${draft.fotos[i]}" alt="Evidência ${i + 1}"><button type="button" class="rm" data-a="rm-foto" data-i="${i}" aria-label="Remover foto">${ic("x")}</button></div>` : `<div class="slot">${ic("image-plus")}</div>`).join("")}</div></div>
   <div class="err" id="d-err"></div>
   <button class="btn primary block" type="submit">${ic("send")} Avançar para revisar ${ic("chevron-right")}</button>
  </form>`;
  if (step === 2)
    return pageHead("Revisar seu ", "relato", "Confira se todas as informações estão corretas antes de enviar.", "file-search") + stepper() + `
  <div class="grid-2"><div class="stack">
   <section class="panel"><div class="panel-head"><h2>Resumo do seu relato</h2><button class="btn sm" data-a="editar">${ic("pencil")} Editar</button></div>
    <dl style="margin:0"><div class="kv"><dt>Título</dt><dd>${esc(draft.titulo)}</dd></div><div class="kv"><dt>Descrição</dt><dd style="color:var(--fg-2)">${esc(draft.descricao)}</dd></div><div class="kv"><dt>Local</dt><dd>${ic("map-pin")} ${esc(draft.local)}</dd></div><div class="kv"><dt>Categoria</dt><dd>${ic(CAT_ICON[draft.categoria] || "wrench")} ${esc(draft.categoria)}</dd></div></dl></section>
   <section class="panel"><div class="panel-head"><h2>Evidências anexadas</h2><button class="btn sm" data-a="editar">${ic("pencil")} Editar</button></div>
    ${draft.fotos.length ? `<div class="slots">${draft.fotos.map((f, i) => `<div class="slot"><img src="${f}" alt="Evidência ${i + 1}"></div>`).join("")}</div>` : `<p style="color:var(--fg-3)">Nenhuma foto anexada. Fotos ajudam a equipe a entender o problema mais rápido.</p>`}</section>
   <div style="display:flex;gap:10px;flex-wrap:wrap"><button class="btn" data-a="editar">${ic("arrow-left")} Voltar e editar</button><button class="btn primary" data-a="enviar" style="flex:1;min-width:180px" ${enviando ? "disabled" : ""}>${ic("send")} ${enviando ? "Enviando…" : "Enviar relato"}</button></div>
  </div><div class="stack">
   <section class="panel"><h2 style="margin-bottom:12px">Para onde será enviado?</h2><div style="display:flex;gap:12px">${ic("school")}<div><b>${esc(escolaNome())}</b><p class="sub">${esc(CFG.escola.campus || "")}</p></div></div><p class="sub" style="margin-top:12px">Seu relato será encaminhado para a equipe responsável e aparecerá no mural da escola, sem o seu nome.</p></section>
   <section class="panel"><h2 style="margin-bottom:12px">O que acontece agora?</h2><div class="timeline">
    <div class="tl done"><span class="c">${ic("mail")}</span><div><b>Envio para a equipe</b><small>Seu relato vai para a equipe responsável.</small></div></div>
    <div class="tl"><span class="c">${ic("clock")}</span><div><b>Acompanhamento</b><small>Você acompanha o status em “Meus relatos”.</small></div></div>
    <div class="tl"><span class="c">${ic("message-square-text")}</span><div><b>Atualizações</b><small>Quando a escola responder, você recebe uma notificação.</small></div></div></div></section>
  </div></div>`;
  const r = lastSent;
  return pageHead("Relato ", "enviado", "Seu relato foi enviado com sucesso. Agora é só aguardar a análise da equipe responsável da sua escola.", "send") + stepper() + `
  <div class="grid-2"><section class="panel"><div class="panel-head"><h2>Resumo do seu relato</h2><span class="badge st-resolvido">${ic("check-circle-2")}Enviado</span></div>
   <dl style="margin:0"><div class="kv"><dt>Título</dt><dd>${esc(r.titulo)}</dd></div><div class="kv"><dt>Descrição</dt><dd style="color:var(--fg-2)">${esc(r.descricao)}</dd></div><div class="kv"><dt>Local</dt><dd>${ic("map-pin")} ${esc(r.local)}</dd></div><div class="kv"><dt>Categoria</dt><dd>${ic(CAT_ICON[r.categoria] || "wrench")} ${esc(r.categoria)}</dd></div><div class="kv"><dt>Enviado em</dt><dd>${ic("calendar")} ${fDT(r.criadoEm)}</dd></div><div class="kv"><dt>Protocolo</dt><dd class="copy-row"><span class="tnum">#${esc(r.protocolo)}</span><button data-a="copiar" data-v="${esc(r.protocolo)}" aria-label="Copiar protocolo">${ic("copy")}</button></dd></div></dl></section>
   <div class="stack"><section class="panel"><h2>Status atual</h2><div class="status-big">${ic(ST[r.status].i)}<b>${ST[r.status].l}</b><p>Seu relato chegou à equipe da ${esc(escolaNome())}.</p></div></section>
   <section class="panel"><h2 style="margin-bottom:12px">Próximos passos</h2><div class="timeline">
    <div class="tl done"><span class="c">${ic("file-check-2")}</span><div><b>Relato enviado</b><small>${fDT(r.criadoEm)}</small></div></div>
    <div class="tl"><span class="c">${ic("hourglass")}</span><div><b>Em análise</b><small>A equipe responsável vai avaliar sua solicitação.</small></div></div>
    <div class="tl"><span class="c">${ic("bell")}</span><div><b>Você será notificado</b><small>Cada atualização aparece aqui e no sino de notificações.</small></div></div></div></section></div></div>
  <div style="display:flex;gap:10px;flex-wrap:wrap"><button class="btn outline" style="flex:1" onclick="go('inicio')">${ic("home")} Voltar para o início</button><button class="btn" style="flex:1" data-a="novo">${ic("plus")} Fazer outro relato</button></div>`;
}
function thumb(r) { return `<div class="thumb">${r.fotos && r.fotos[0] ? `<img src="${fotoUrl(r.fotos[0])}" alt="" loading="lazy">` : ic(CAT_ICON[r.categoria] || "file-text")}</div>`; }
function relItem(r, opts = {}) {
  const ult = r.respostas[r.respostas.length - 1];
  return `<button class="ritem ${!opts.admin && !r.lidoPeloAluno ? "unread" : ""} ${opts.admin && r.status === "recebido" ? "unread" : ""}" data-a="${opts.admin ? "a-detalhe" : "detalhe"}" data-id="${r.id}">${thumb(r)}<div style="min-width:0">
  <div class="rtop"><span class="rtitle">${ic(CAT_ICON[r.categoria] || "wrench")}${esc(r.titulo)}</span>${badge(r.status)}</div>
  <div class="meta">${ic("map-pin")} ${esc(r.local)} · ${fDT(r.criadoEm)} · #${esc(r.protocolo)}</div>
  ${opts.admin ? `<div class="meta">${ic("user-round")} ${r.aluno.mostrarNome === false ? "Nome oculto pelo aluno" : esc(r.aluno.nome)}${r.aluno.turma ? " · " + esc(r.aluno.turma) : ""}</div>` : ""}
  <p class="rdesc">${esc(r.descricao)}</p>
  ${!opts.admin && ult ? `<div class="reply"><span class="ri">${ic("school")}</span><div><b>Resposta da escola</b><small>${fDT(ult.em)}</small><p>${esc(ult.texto)}</p></div></div>` : ""}
  ${opts.admin && r.apoios ? `<p class="meta c-acc">${ic("hand")} ${r.apoios} aluno${r.apoios > 1 ? "s" : ""} também ${r.apoios > 1 ? "viram" : "viu"} isso</p>` : ""}
  ${opts.admin && r.respostas.length ? `<p class="meta">${ic("message-square-text")} ${r.respostas.length} resposta${r.respostas.length > 1 ? "s" : ""} enviada${r.respostas.length > 1 ? "s" : ""}</p>` : ""}
 </div>${ic("chevron-right", "chev")}</button>`;
}
function muralItem(r) {
  const ult = r.respostas[r.respostas.length - 1];
  return `<div class="ritem mural-item" data-a="mural-detalhe" data-id="${r.id}" role="button" tabindex="0">${thumb(r)}<div style="min-width:0">
  <div class="rtop"><span class="rtitle">${ic(CAT_ICON[r.categoria] || "wrench")}${esc(r.titulo)}</span>${badge(r.status)}</div>
  <div class="meta">${ic("map-pin")} ${esc(r.local)} · ${fD(r.criadoEm)} · ${r.meu ? `<span class="mine">${ic("user-round")}Seu relato</span>` : `${ic("user-round")} Aluno anônimo`}</div>
  <p class="rdesc">${esc(r.descricao)}</p>
  ${ult ? `<div class="reply"><span class="ri">${ic("school")}</span><div><b>Resposta da escola</b><small>${fD(ult.em)}</small><p>${esc(ult.texto)}</p></div></div>` : ""}
  <div class="apoio-row">${r.meu ? `<span class="apoio-info">${ic("heart-handshake")}${r.apoios} aluno${r.apoios !== 1 ? "s" : ""} também ${r.apoios !== 1 ? "viram" : "viu"} isso</span>` : `<button class="apoio ${r.apoiei ? "on" : ""}" data-a="apoiar" data-id="${r.id}" aria-pressed="${r.apoiei}">${ic(r.apoiei ? "check" : "hand")}${r.apoiei ? "Você também viu" : "Eu também vi isso"}<span class="tnum">${r.apoios}</span></button>`}</div>
 </div></div>`;
}
function vMural() {
  const F = { todos: ["Todos", "layers", () => true], analise: ["Em análise", "hourglass", r => r.status === "analise" || r.status === "recebido"], resolvido: ["Resolvidos", "check-circle-2", r => r.status === "resolvido"], nao_resolvido: ["Não resolvidos", "alert-circle", r => r.status === "nao_resolvido"] };
  const q = muralFiltro.q.toLowerCase();
  let list = MUR.filter(F[muralFiltro.status][2]).filter(r => (!muralFiltro.local || r.local === muralFiltro.local) && (!q || (r.titulo + " " + r.descricao + " " + r.local + " " + r.categoria).toLowerCase().includes(q)));
  list = muralFiltro.ordem === "apoiados" ? list.sort((a, b) => b.apoios - a.apoios || b.criadoEm.localeCompare(a.criadoEm)) : list.sort((a, b) => b.criadoEm.localeCompare(a.criadoEm));
  const locais = [...new Set(MUR.map(r => r.local))].sort();
  return pageHead("Mural da ", "escola", "Veja o que os colegas relataram. Se você também viu o problema, apoie: relatos com mais apoios chamam mais atenção da escola.", "users") + `
  <div class="tabs">${Object.entries(F).map(([k, v]) => `<button class="tab ${muralFiltro.status === k ? "on" : ""}" data-a="mf-status" data-k="${k}">${ic(v[1])}${v[0]} <span class="tnum" style="color:var(--fg-3)">${MUR.filter(v[2]).length}</span></button>`).join("")}</div>
  <div class="filters"><div class="search" style="flex:1;min-width:220px">${ic("search")}<input class="input" id="mf-q" placeholder="Buscar no mural" value="${esc(muralFiltro.q)}" aria-label="Buscar no mural"></div>
   <select class="select" id="mf-local" aria-label="Filtrar por local"><option value="">Todos os locais</option>${locais.map(l => `<option ${muralFiltro.local === l ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>
   <div class="seg"><button class="${muralFiltro.ordem === "recentes" ? "on" : ""}" data-a="mf-ordem" data-k="recentes">Recentes</button><button class="${muralFiltro.ordem === "apoiados" ? "on" : ""}" data-a="mf-ordem" data-k="apoiados">Mais apoiados</button></div></div>
  <div class="rlist">${list.length ? list.map(muralItem).join("") : MUR.length ? empty("search-x", "Nenhum relato com esses filtros.", "Mude os filtros ou limpe a busca.") : empty("users", "O mural ainda está vazio.", "Quando os alunos enviarem relatos, eles aparecem aqui sem o nome de quem enviou.", `<button class="btn primary sm" data-a="novo">${ic("plus")} Fazer o primeiro relato</button>`)}</div>`;
}
function muralDetalhe(id) {
  const r = MUR.find(x => x.id === id);
  if (!r)
    return;
  modal(`<div class="modal-head"><div><h2>${esc(r.titulo)}</h2><p>${r.meu ? "Seu relato" : "Enviado por um aluno anônimo"} · ${fDT(r.criadoEm)}</p></div><button class="icon-btn" data-a="fechar" aria-label="Fechar">${ic("x")}</button></div>
   <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:6px">${badge(r.status)}<span class="chip">${ic(CAT_ICON[r.categoria] || "wrench")}${esc(r.categoria)}</span><span class="chip">${ic("map-pin")}${esc(r.local)}</span></div>
   <p style="color:var(--fg-2);margin:10px 0">${esc(r.descricao)}</p>
   ${fotosHtml(r)}
   ${r.respostas.map(rp => `<div class="reply"><span class="ri">${ic("school")}</span><div><b>Resposta da escola</b><small>${fDT(rp.em)}</small><p>${esc(rp.texto)}</p></div></div>`).join("")}
   <div class="modal-actions" style="justify-content:space-between;align-items:center">${r.meu ? `<span class="apoio-info">${ic("heart-handshake")}${r.apoios} apoio${r.apoios !== 1 ? "s" : ""}</span>` : `<button class="apoio ${r.apoiei ? "on" : ""}" data-a="apoiar" data-id="${r.id}" data-modal="1">${ic(r.apoiei ? "check" : "hand")}${r.apoiei ? "Você também viu" : "Eu também vi isso"}<span class="tnum">${r.apoios}</span></button>`}<button class="btn" data-a="fechar">Fechar</button></div>`, "wide");
}
function vMeus() {
  const F = { todos: ["Todos", "layers", () => true], analise: ["Em análise", "hourglass", r => r.status === "analise" || r.status === "recebido"], resolvido: ["Resolvidos", "check-circle-2", r => r.status === "resolvido"], nao_resolvido: ["Não resolvidos", "alert-circle", r => r.status === "nao_resolvido"] };
  const list = sorted(REL).filter(F[filtroRel][2]);
  return `<div class="ph"><div><div class="ph-rule"></div><h1>Meus <em>relatos</em></h1><p>Acompanhe todos os relatos que você já enviou e veja o andamento das respostas.</p></div><button class="btn primary" data-a="novo">${ic("send")} Novo relato</button></div>
  <div class="tabs" role="tablist">${Object.entries(F).map(([k, v]) => `<button class="tab ${filtroRel === k ? "on" : ""}" data-a="f-rel" data-k="${k}">${ic(v[1])}${v[0]} <span class="tnum" style="color:var(--fg-3)">${REL.filter(v[2]).length}</span></button>`).join("")}</div>
  <div class="rlist">${list.length ? list.map(r => relItem(r)).join("") : REL.length ? empty("inbox", "Nenhum relato neste filtro.", "Troque o filtro para ver os outros relatos.") : empty("file-plus-2", "Você ainda não fez nenhum relato.", "Seus relatos aparecem aqui assim que forem enviados.", `<button class="btn primary sm" data-a="novo">${ic("plus")} Fazer um relato</button>`)}</div>`;
}
function vRespostas() {
  const base = sorted(REL).filter(r => r.respostas.length || r.status !== "recebido");
  const F = { todas: ["Todas", "message-square-text", () => true], nao_lidas: ["Não lidas", "bell", r => !r.lidoPeloAluno], resolvidas: ["Resolvidas", "check-circle-2", r => r.status === "resolvido"], andamento: ["Em andamento", "hourglass", r => r.status === "analise" || r.status === "recebido"] };
  const list = base.filter(F[filtroResp][2]);
  const u = unread();
  return pageHead("Res", "postas", "Veja e acompanhe todas as respostas da equipe da sua escola sobre os seus relatos.", "message-square-text") + `
  <div class="tabs">${Object.entries(F).map(([k, v]) => `<button class="tab ${filtroResp === k ? "on" : ""}" data-a="f-resp" data-k="${k}">${ic(v[1])}${v[0]}${k === "nao_lidas" && u ? ` <span class="badge count">${u}</span>` : ""}</button>`).join("")}${u ? `<button class="tab" data-a="ler-todas" style="margin-left:auto">${ic("check-check")}Marcar todas como lidas</button>` : ""}</div>
  <div class="rlist">${list.length ? list.map(r => relItem(r)).join("") : empty("message-square", "Nada por aqui.", filtroResp === "nao_lidas" ? "Você já leu todas as atualizações." : "Quando a escola atualizar ou responder um relato seu, ele aparece aqui.")}</div>`;
}
function timelineHtml(r) {
  return `<div class="timeline">${r.historico.map((h, i) => `<div class="tl ${i === r.historico.length - 1 ? "now" : "done"}"><span class="c">${ic(h.tipo === "criado" ? "file-check-2" : h.tipo === "resposta" ? "message-square-text" : ST[h.status]?.i || "circle")}</span><div><b>${esc(h.texto)}</b><small>${fDT(h.em)}${h.tipo === "status" ? " · " + ST[h.status].l : ""}</small></div></div>`).join("")}</div>`;
}
function fotosHtml(r) { return r.fotos && r.fotos.length ? `<div class="slots" style="margin:10px 0">${r.fotos.map(f => `<button class="slot" data-a="zoom" data-src="${fotoUrl(f)}" aria-label="Ampliar foto"><img src="${fotoUrl(f)}" alt="Evidência" loading="lazy"></button>`).join("")}</div>` : ""; }
async function openDetalhe(id) {
  const r = REL.find(x => x.id === id);
  if (!r)
    return;
  if (!r.lidoPeloAluno) {
    r.lidoPeloAluno = true;
    NOT.forEach(n => {
      if (n.relatoId === id)
        n.lida = true;
    });
    api("POST", `/api/relatos/${id}/lido`).catch(() => { });
  }
  modal(`<div class="modal-head"><div><h2>${esc(r.titulo)}</h2><p>Protocolo <span class="tnum">#${esc(r.protocolo)}</span></p></div><button class="icon-btn" data-a="fechar" aria-label="Fechar">${ic("x")}</button></div>
   <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:6px">${badge(r.status)}<span class="chip">${ic(CAT_ICON[r.categoria] || "wrench")}${esc(r.categoria)}</span><span class="chip">${ic("map-pin")}${esc(r.local)}</span></div>
   <dl style="margin:0"><div class="kv"><dt>Descrição</dt><dd style="color:var(--fg-2)">${esc(r.descricao)}</dd></div><div class="kv"><dt>Enviado em</dt><dd>${fDT(r.criadoEm)}</dd></div></dl>
   ${fotosHtml(r)}
   ${r.respostas.map(rp => `<div class="reply"><span class="ri">${ic("school")}</span><div><b>Resposta da escola</b><small>${fDT(rp.em)}</small><p>${esc(rp.texto)}</p></div></div>`).join("")}
   <h3 style="font-size:1rem;margin:18px 0 10px">Andamento</h3>${timelineHtml(r)}`, "wide");
  render();
}
function hbars(arr, iconFn, tot) {
  const mx = Math.max(1, ...arr.map(x => x[1]));
  return arr.length ? `<div class="hbars">${arr.map(([n, v]) => `<div class="hb" data-tip="${esc(n)}: ${v} relato${v !== 1 ? "s" : ""}"><span class="nm">${ic(iconFn(n))}${esc(n)}</span><span class="ct tnum">${v}</span><span class="tr"><span class="fl" style="display:block;width:${v / mx * 100}%"></span></span><span class="pc tnum">${Math.round(v / (tot || 1) * 100)}%</span></div>`).join("")}</div>` : `<p class="sub">Sem dados ainda.</p>`;
}
const agrupar = (L, key) => { const m = {}; L.forEach(r => m[r[key]] = (m[r[key]] || 0) + 1); return Object.entries(m).sort((a, b) => b[1] - a[1]); };
function donut(c) {
  const tot = c.total || 1, R = 70, C = 2 * Math.PI * R;
  let off = 0;
  const seg = [["Resolvidos", c.resolvido, "var(--ok)"], ["Em análise", c.analise, "var(--info)"], ["Não resolvidos", c.nao_resolvido, "var(--bad)"]];
  const arcs = seg.map(([n, v, col]) => { const len = v / tot * C; const gap = v && v < tot ? 3 : 0; const s = `<circle cx="90" cy="90" r="${R}" fill="none" stroke="${col}" stroke-width="22" stroke-dasharray="${Math.max(len - gap, 0)} ${C}" stroke-dashoffset="${-off}" transform="rotate(-90 90 90)" data-tip="${n}: ${v} (${Math.round(v / tot * 100)}%)"></circle>`; off += len; return s; }).join("");
  return `<div class="donut-wrap"><svg class="donut" viewBox="0 0 180 180" role="img" aria-label="Gráfico de status"><circle cx="90" cy="90" r="${R}" fill="none" stroke="var(--muted-soft)" stroke-width="22"/>${c.total ? arcs : ""}<text x="90" y="88" text-anchor="middle" font-family="Sora" font-weight="800" font-size="30">${c.total}</text><text x="90" y="110" text-anchor="middle" font-size="12" style="fill:var(--fg-3)">relatos</text></svg>
   <div class="legend">${seg.map(([n, v, col]) => `<div class="lg"><i class="sw" style="background:${col}"></i><span>${n}</span><span class="v tnum">${v}</span><span class="p tnum">${Math.round(v / tot * 100)}%</span></div>`).join("")}<p class="sub">“Em análise” inclui relatos recebidos que ainda aguardam avaliação.</p></div></div>`;
}
function weekly(L, n = 6) {
  const end = new Date();
  end.setHours(23, 59, 59);
  end.setDate(end.getDate() + (6 - ((end.getDay() + 6) % 7)));
  const weeks = [];
  for (let i = n - 1; i >= 0; i--) {
    const e = new Date(end);
    e.setDate(e.getDate() - 7 * i);
    const s = new Date(e);
    s.setDate(s.getDate() - 6);
    s.setHours(0, 0, 0);
    weeks.push({ s, v: L.filter(r => { const d = new Date(r.criadoEm); return d >= s && d <= e; }).length });
  }
  const W = 560, H = 200, pl = 28, pb = 26, pt = 12, mx = Math.max(2, ...weeks.map(w => w.v)), yMax = Math.ceil(mx / 2) * 2, bw = (W - pl) / weeks.length, step = Math.max(1, yMax / 4);
  const y = v => pt + (H - pt - pb) * (1 - v / yMax);
  let grid = "";
  for (let t = 0; t <= yMax; t += step)
    grid += `<line class="gl" x1="${pl}" x2="${W}" y1="${y(t)}" y2="${y(t)}"/><text x="${pl - 8}" y="${y(t) + 4}" text-anchor="end">${t}</text>`;
  const bars = weeks.map((w, i) => { const tip = `Semana de ${fD(w.s)}: ${w.v} relato${w.v !== 1 ? "s" : ""}`; return `<rect class="bar" x="${pl + i * bw + bw * .28}" y="${y(w.v)}" width="${bw * .44}" height="${Math.max(H - pb - y(w.v), 0)}" rx="4" data-tip="${tip}"/><rect x="${pl + i * bw}" y="${pt}" width="${bw}" height="${H - pt - pb}" fill="transparent" data-tip="${tip}"/><text x="${pl + i * bw + bw / 2}" y="${H - 8}" text-anchor="middle">${pad(w.s.getDate())}/${pad(w.s.getMonth() + 1)}</text>`; }).join("");
  return `<div style="overflow-x:auto"><svg class="vchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Relatos por semana">${grid}${bars}</svg></div>`;
}
function tiles(c, enviadosLabel = "Relatos enviados") {
  return `<div class="tiles"><div class="tile t-acc">${ic("send")}<b class="tnum">${c.total}</b><span>${enviadosLabel}</span></div><div class="tile t-info">${ic("hourglass")}<b class="tnum">${c.analise}</b><span>Em análise</span></div><div class="tile t-ok">${ic("check-circle-2")}<b class="tnum">${c.resolvido}</b><span>Resolvidos</span></div><div class="tile t-bad">${ic("alert-circle")}<b class="tnum">${c.nao_resolvido}</b><span>Não resolvidos</span></div></div>`;
}
function vStats() {
  const c = counts(REL);
  return pageHead("Estatís", "ticas", "Veja um resumo dos seus relatos e acompanhe o andamento das respostas da escola.", "bar-chart-3") + tiles(c) +
    (REL.length ? `<section class="panel"><div class="panel-head"><div><h2>Status dos relatos</h2><p class="sub">Distribuição dos seus relatos por status.</p></div></div>${donut(c)}</section>
  <div class="home-cols" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,380px),1fr))">
   <section class="panel"><div class="panel-head"><div><h2>Relatos por categoria</h2><p class="sub">Os tipos de problema que você mais relata.</p></div></div>${hbars(agrupar(REL, "categoria"), n => CAT_ICON[n] || "wrench", c.total)}</section>
   <section class="panel"><div class="panel-head"><div><h2>Relatos por local</h2><p class="sub">Onde os problemas foram encontrados.</p></div></div>${hbars(agrupar(REL, "local"), () => "map-pin", c.total)}</section></div>
  <section class="panel"><div class="panel-head"><div><h2>Evolução dos relatos</h2><p class="sub">Relatos enviados por semana nas últimas 6 semanas.</p></div></div>${weekly(REL)}</section>`
      : empty("bar-chart-3", "Ainda não há dados.", "Os gráficos aparecem depois do seu primeiro relato.", `<button class="btn primary sm" data-a="novo">${ic("plus")} Fazer um relato</button>`));
}
function escolaCard() {
  const e = CFG.escola;
  return `<section class="panel school-card"><div class="school-img">${ic("school")}</div><div><h2>${esc(e.nome || "Escola ainda não configurada")}</h2><p class="sub">${esc(e.campus || (isAdmin() ? "Preencha os dados em “Dados da escola”." : "A administração ainda não preencheu os dados da escola."))}</p>${e.endereco || e.cidade ? `<p style="display:flex;gap:8px;margin-top:10px;color:var(--fg-2)">${ic("map-pin")}<span>${esc(e.endereco)}${e.cidade ? "<br>" + esc(e.cidade) : ""}</span></p>` : ""}<div class="chips"><span class="chip">${ic("school")}Unidade de ensino</span><span class="chip">${ic("users")}Comunidade escolar</span></div></div></section>`;
}
function blocosHtml(clicavel) {
  const g = ESC ? ESC.blocos : [];
  return `<div class="rlist">${g.map(b => `<${clicavel ? `button class="place" data-a="bloco" data-n="${esc(b.nome)}"` : `div class="place"`}><div class="thumb">${ic(BLOCO_ICON[b.nome] || "layout-grid")}</div><div style="min-width:0"><b>${esc(b.nome)}</b><div class="counts tnum"><span class="c-acc" title="Relatos">${ic("file-text")}${b.total}</span><span class="c-info" title="Em análise">${ic("hourglass")}${b.analise}</span><span class="c-ok" title="Resolvidos">${ic("check-circle-2")}${b.resolvido}</span><span class="c-bad" title="Não resolvidos">${ic("alert-circle")}${b.nao_resolvido}</span></div></div>${clicavel ? ic("chevron-right", "chev") : "<span></span>"}</${clicavel ? "button" : "div"}>`).join("")}</div>`;
}
function vEscola() {
  const g = ESC ? ESC.geral : { total: 0, analise: 0, resolvido: 0, nao_resolvido: 0 };
  return pageHead("Minha ", "escola", "Veja informações da sua escola e acompanhe os relatos enviados pela comunidade escolar.", "school") + escolaCard() + tiles(g) + `
  <section class="panel"><div class="panel-head"><div><h2>Blocos e locais</h2><p class="sub">Relatos de toda a comunidade escolar em cada parte da escola. Toque para ver os seus.</p></div></div>${blocosHtml(true)}</section>`;
}
const FAQ = [
  ["Como faço para enviar um relato?", "Toque em “Fazer relato”, preencha o título, a descrição, o local e a categoria. Se quiser, adicione até 5 fotos. Depois revise as informações e toque em “Enviar relato”.", "relato"],
  ["Quais tipos de problemas posso relatar?", "Qualquer problema de infraestrutura da escola: iluminação, hidráulica, parte elétrica, higiene, mobiliário, estrutura, climatização e outros. O app não serve para denúncias contra pessoas.", "tipos"],
  ["Meu relato é anônimo?", "No mural da escola, os outros alunos nunca veem quem enviou. Para a equipe da escola, por padrão aparece só a sua turma. Você pode mudar isso em Configurações › Privacidade › Mostrar meu nome nos relatos.", "privacidade"],
  ["Quanto tempo demora para ter uma resposta?", "Depende da equipe responsável e do tipo de problema. Cada mudança de status aparece em “Meus relatos” e no sino de notificações.", "acompanhamento"],
  ["Posso enviar fotos?", "Você pode anexar até 5 fotos por relato (JPG, PNG ou WEBP). As fotos aparecem no mural da escola, sem o seu nome. Evite fotografar rostos, documentos ou telas com dados pessoais.", "relato"],
  ["Como acompanho o andamento do meu relato?", "Em “Meus relatos” você vê o status de cada relato. Em “Respostas” ficam as mensagens da escola, e o sino avisa quando chega uma novidade.", "acompanhamento"],
  ["Como altero meus dados ou minha senha?", "Vá em Configurações › Minha conta › Editar dados. Para a senha, use Configurações › Minha conta › Segurança da conta.", "conta"],
  ["Esqueci minha senha, o que faço?", "Procure a secretaria ou a administração da escola. Eles podem redefinir sua senha pelo painel administrativo.", "conta"],
  ["O app não está funcionando, o que faço?", "Atualize a página e confira sua internet. Se continuar, mande uma mensagem pelo suporte abaixo.", "problemas"],
  ["É um serviço de emergência?", "Não. Em situações de risco à vida, à saúde ou à segurança, procure imediatamente um responsável da escola ou o serviço público de emergência.", "tipos"]
];
function vAjuda() {
  const T = [["relato", "file-plus-2", "Como fazer um relato", "Passo a passo completo", "var(--acc)"], ["tipos", "alert-circle", "Tipos de problemas", "Saiba quais problemas relatar", "var(--info)"], ["acompanhamento", "eye", "Acompanhamento", "Veja o status do seu relato", "var(--ok)"], ["privacidade", "lock", "Privacidade", "Seus dados estão seguros", "#f59e0b"], ["conta", "user-round", "Minha conta", "Gerencie suas informações", "#8b9cff"], ["problemas", "settings", "Problemas no app", "Erros e soluções", "var(--fg-2)"]];
  const q = faqQ.toLowerCase();
  const list = FAQ.filter(f => (!faqTopic || f[2] === faqTopic) && (!q || (f[0] + f[1]).toLowerCase().includes(q)));
  const e = CFG.escola;
  return pageHead("Aju", "da", "Tire suas dúvidas e encontre orientações de como usar o sistema.", "help-circle") + `
  <form class="search" id="f-busca">${ic("search")}<input class="input" id="busca" placeholder="Digite sua dúvida aqui..." value="${esc(faqQ)}" aria-label="Buscar dúvida"><button class="btn primary sm" type="submit">Buscar</button></form>
  <section class="panel"><div class="panel-head"><div><h2>Tópicos de ajuda</h2><p class="sub">Orientações rápidas sobre os principais assuntos.</p></div></div>
   <div class="topics">${T.map(t => `<button class="topic" data-a="topico" data-k="${t[0]}" style="${faqTopic === t[0] ? "border-color:var(--acc)" : ""}"><span class="ti" style="color:${t[4]}">${ic(t[1])}</span><div><b>${t[2]}</b><small>${t[3]}</small></div>${ic("chevron-right", "chev")}</button>`).join("")}</div></section>
  <section class="panel" id="faq"><div class="panel-head"><div><h2>Dúvidas frequentes</h2><p class="sub">${faqTopic || faqQ ? `${list.length} resultado${list.length !== 1 ? "s" : ""}` : "Respostas para as perguntas mais comuns."}</p></div>${faqTopic || faqQ ? `<button class="see-all" data-a="limpar-faq">Ver todas ${ic("chevron-right")}</button>` : ""}</div>
   <div class="faq">${list.length ? list.map(f => `<details ${list.length <= 2 ? "open" : ""}><summary>${esc(f[0])}${ic("chevron-down")}</summary><p>${esc(f[1])}</p></details>`).join("") : empty("search-x", "Nenhuma dúvida encontrada.", "Tente outras palavras ou fale com o suporte abaixo.")}</div></section>
  <section class="panel"><div class="panel-head"><div><h2>Precisa de mais ajuda?</h2><p class="sub">Entre em contato pelos canais de atendimento.</p></div></div>
   <div class="contacts"><div class="contact">${ic("message-square-text", "big")}<b>Suporte pelo app</b><small>Fale com a administração diretamente pelo sistema.</small><button class="btn sm" data-a="chat">Abrir suporte ${ic("chevron-right")}</button></div>
   ${e.email ? `<div class="contact">${ic("mail", "big")}<b>E-mail</b><small>Envie sua dúvida para o suporte.</small><span class="val copy-row">${esc(e.email)}<button data-a="copiar" data-v="${esc(e.email)}" aria-label="Copiar e-mail">${ic("copy")}</button></span></div>` : ""}
   ${e.telefone ? `<div class="contact">${ic("phone", "big")}<b>Telefone</b><small>Atendimento em horário comercial.</small><span class="val copy-row tnum">${esc(e.telefone)}<button data-a="copiar" data-v="${esc(e.telefone)}" aria-label="Copiar telefone">${ic("copy")}</button></span></div>` : ""}</div></section>
  <section class="panel"><div class="panel-head"><div><h2>Guia rápido</h2><p class="sub">Veja como usar o sistema em poucos passos.</p></div></div>
   <div class="guide">${[["file-plus-2", "Faça seu relato", "Descreva o problema e adicione imagens, se necessário.", "var(--acc)"], ["hourglass", "Aguarde a análise", "A equipe responsável vai avaliar seu relato.", "var(--info)"], ["check-circle-2", "Acompanhe o status", "Veja o andamento diretamente no app.", "var(--ok)"], ["bell", "Receba a resposta", "Você será notificado quando houver atualizações.", "#b9c3ff"]].map((g, i) => `<div class="g"><span class="gc" style="border-color:${g[3]};color:${g[3]}">${ic(g[0])}<em style="background:${g[3]}">${i + 1}</em></span><b>${g[1]}</b><small>${g[2]}</small></div>`).join("")}</div></section>`;
}
function chatModal() {
  modal(`<div class="modal-head"><div><h2>Suporte pelo app</h2><p>Envie sua mensagem. A resposta da administração aparece aqui e no sino.</p></div><button class="icon-btn" data-a="fechar" aria-label="Fechar">${ic("x")}</button></div>
   <div class="stack" style="max-height:300px;overflow:auto;margin-bottom:12px">${SUP.length ? SUP.map(m => `<div class="msg"><p>${esc(m.texto)}</p><small>Você · ${fDT(m.em)}</small>${m.resposta ? `<div class="reply"><span class="ri">${ic("school")}</span><div><b>${esc(m.resposta.adminNome || "Administração")}</b><small>${fDT(m.resposta.em)}</small><p>${esc(m.resposta.texto)}</p></div></div>` : `<small class="c-info">Aguardando resposta</small>`}</div>`).join("") : `<p class="sub">Você ainda não enviou mensagens.</p>`}</div>
   <form class="form" id="f-chat"><div class="field"><label for="ch-msg">Nova mensagem</label><textarea class="textarea" id="ch-msg" maxlength="1000" placeholder="Conte o que está acontecendo."></textarea></div><div class="modal-actions"><button class="btn primary" type="submit">${ic("send")} Enviar mensagem</button></div></form>`, "wide");
}
function sw(k, label, desc, icon) { return `<div class="set-row">${ic(icon)}<div><b>${label}</b><small>${desc}</small></div><label class="switch"><input type="checkbox" data-pref="${k}" id="p-${k}" ${ME.prefs[k] ? "checked" : ""} aria-label="${label}"><span></span></label></div>`; }
function profileBlock() {
  const u = ME;
  return `<div class="profile"><span class="avatar lg">${esc(initials(u.nome))}</span><div><h3>${esc(u.nome)}<span class="online"><i style="width:7px;height:7px;border-radius:50%;background:var(--ok);display:inline-block"></i>Online</span></h3><p>${isAdmin() ? "Administrador" : "Estudante"} · ${isAdmin() ? "Login" : "RA"} ${esc(u.ra)}</p><p>${esc(escolaNome())}${CFG.escola.campus ? " – " + esc(CFG.escola.campus) : ""}</p></div></div>
 <div class="pinfo"><div>${ic("mail")}<div><b>${esc(u.email || "Não informado")}</b><small>E-mail</small></div></div><div>${ic("phone")}<div><b>${esc(u.telefone || "Não informado")}</b><small>Telefone</small></div></div><div>${ic("users")}<div><b>${esc(u.turma || "Não informada")}</b><small>Turma</small></div></div></div>`;
}
function vConfig() {
  const p = Object.assign({ accent: "red", mode: "dark", fs: 1 }, tema(), pick(ME.prefs || {}, ["accent", "mode", "fs"]));
  return pageHead(isAdmin() ? "Minha " : "Configura", isAdmin() ? "conta" : "ções", "Personalize o sistema de acordo com suas preferências.", "settings") + `
  <section class="panel"><div class="panel-head"><div style="display:flex;gap:12px">${ic("user-round")}<div><h2>Minha conta</h2><p class="sub">Gerencie suas informações no sistema.</p></div></div><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn sm" data-a="seguranca">${ic("lock")} Alterar senha</button><button class="btn outline sm" data-a="editar-perfil">${ic("pencil")} Editar dados</button></div></div>${profileBlock()}</section>
  ${isAdmin() ? "" : `<section class="panel"><div class="panel-head"><div style="display:flex;gap:12px">${ic("bell")}<div><h2>Notificações</h2><p class="sub">Escolha sobre quais atualizações você deseja ser avisado.</p></div></div></div>
   ${sw("respostas", "Novas respostas no meu relato", "Receba um aviso quando sua escola responder.", "message-square-text")}${sw("status", "Atualizações de status", "Seja notificado sobre mudanças no andamento do seu relato.", "hourglass")}${sw("comunicados", "Comunicados da escola", "Receba avisos e informações importantes.", "megaphone")}${sw("lembretes", "Lembretes e prazos", "Avisos sobre prazos e solicitações pendentes.", "calendar")}</section>`}
  <section class="panel"><div class="panel-head"><div style="display:flex;gap:12px">${ic("palette")}<div><h2>Aparência</h2><p class="sub">Personalize a aparência do sistema.</p></div></div></div>
   <div class="themes">
    <button class="theme ${p.accent === "red" && p.mode === "dark" ? "on" : ""}" data-a="tema" data-t="padrao"><span style="color:#ff2a3c">${ic("monitor")}</span><b>Padrão</b><small>Tema escuro com detalhes em vermelho.</small></button>
    <button class="theme ${p.accent === "blue" && p.mode === "dark" ? "on" : ""}" data-a="tema" data-t="azul"><span style="color:#3d8bff">${ic("monitor")}</span><b>Azul</b><small>Tema escuro com detalhes em azul.</small></button>
    <button class="theme ${p.mode === "auto" ? "on" : ""}" data-a="tema" data-t="auto"><span>${ic("sun-moon")}</span><b>Automático</b><small>Segue o tema claro ou escuro do seu dispositivo.</small></button></div>
   <div class="set-row" style="margin-top:12px;border-top:1px solid var(--line)">${ic("sliders-horizontal")}<div><b>Tamanho do texto</b><small>Ajuste o tamanho da fonte do sistema.</small></div><div class="seg"><button class="${p.fs === .9 ? "on" : ""}" data-a="fs" data-v=".9" aria-label="Diminuir texto">A-</button><button class="${p.fs === 1 ? "on" : ""}" data-a="fs" data-v="1">Padrão</button><button class="${p.fs === 1.12 ? "on" : ""}" data-a="fs" data-v="1.12" aria-label="Aumentar texto">A+</button></div></div></section>
  ${isAdmin() ? "" : `<section class="panel"><div class="panel-head"><div style="display:flex;gap:12px">${ic("lock")}<div><h2>Privacidade</h2><p class="sub">Gerencie seus dados e sua privacidade.</p></div></div></div>
   ${sw("nome", "Mostrar meu nome nos relatos", "Quando desligado, a escola vê só sua turma.", "eye")}${sw("anon", "Compartilhar estatísticas anônimas", "Seus relatos entram nos números gerais da escola, sem identificação.", "bar-chart-3")}</section>`}
  <section class="panel"><div class="panel-head"><div style="display:flex;gap:12px">${ic("database")}<div><h2>Dados e armazenamento</h2><p class="sub">Gerencie os seus dados.</p></div></div></div>
   ${isAdmin() ? "" : `<div class="set-row">${ic("download")}<div><b>Baixar meus dados</b><small>Arquivo JSON com seu perfil, relatos e mensagens.</small></div><button class="btn sm" data-a="meus-dados">Baixar</button></div>`}
   <div class="set-row">${ic("trash-2")}<div><b>Excluir minha conta</b><small>Todos os seus dados serão removidos permanentemente.</small></div><button class="btn danger sm" data-a="excluir">Excluir</button></div></section>
  <section class="panel"><div class="panel-head"><div style="display:flex;gap:12px">${ic("info")}<div><h2>Sobre o sistema</h2><p class="sub">Informações da versão e termos de uso.</p></div></div></div>
   <div class="set-row">${ic("layers")}<div><b>Versão do sistema</b><small>v1.0.0</small></div><span></span></div>
   <button class="set-row row-btn" data-a="ver-termos">${ic("file-text")}<div><b>Termos de uso</b><small>Leia os termos de uso do sistema.</small></div>${ic("chevron-right")}</button>
   <button class="set-row row-btn" data-a="ver-privacidade">${ic("shield-check")}<div><b>Política de privacidade</b><small>Veja como seus dados são protegidos.</small></div>${ic("chevron-right")}</button></section>`;
}
function vPainel() {
  const c = counts(AREL);
  const pend = sorted(AREL).filter(r => r.status === "recebido").reverse().slice(0, 5);
  const alunos = AUS.filter(u => u.papel === "aluno").length;
  return pageHead("Painel ", "administrativo", `Acompanhe e responda os relatos da ${esc(escolaNome())}.`, "layout-dashboard", false) + `
  <div class="tiles tiles-5"><div class="tile t-acc">${ic("inbox")}<b class="tnum">${c.pendente}</b><span>Aguardando análise</span></div><div class="tile t-info">${ic("hourglass")}<b class="tnum">${c.analise - c.pendente}</b><span>Em análise</span></div><div class="tile t-ok">${ic("check-circle-2")}<b class="tnum">${c.resolvido}</b><span>Resolvidos</span></div><div class="tile t-bad">${ic("alert-circle")}<b class="tnum">${c.nao_resolvido}</b><span>Não resolvidos</span></div><div class="tile">${ic("users")}<b class="tnum">${alunos}</b><span>Alunos cadastrados</span></div></div>
  <div class="home-cols">
   <section class="panel"><div class="panel-head"><div><h2>Precisam de atenção</h2><p class="sub">Relatos recebidos que ainda ninguém analisou, do mais antigo para o mais novo.</p></div>${pend.length ? `<button class="see-all" data-a="ver-pendentes">Ver todos ${ic("chevron-right")}</button>` : ""}</div>
    <div class="rlist">${pend.length ? pend.map(r => relItem(r, { admin: true })).join("") : empty("check-check", "Tudo em dia.", AREL.length ? "Nenhum relato aguardando análise." : "Quando os alunos enviarem relatos, eles aparecem aqui.")}</div></section>
   <div class="stack">
    <section class="panel"><div class="panel-head"><div><h2>Status geral</h2><p class="sub">Todos os relatos da escola.</p></div></div>${donut(c)}</section>
    <section class="panel"><div class="panel-head"><div><h2>Mensagens do suporte</h2><p class="sub">${AMSG.filter(m => !m.resposta).length} sem resposta.</p></div><button class="see-all" onclick="go('mensagens')">Abrir ${ic("chevron-right")}</button></div></section>
   </div></div>
  ${AREL.length ? `<div class="home-cols" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,380px),1fr))">
   <section class="panel"><div class="panel-head"><div><h2>Por categoria</h2><p class="sub">Tipos de problema mais relatados.</p></div></div>${hbars(agrupar(AREL, "categoria"), n => CAT_ICON[n] || "wrench", c.total)}</section>
   <section class="panel"><div class="panel-head"><div><h2>Por local</h2><p class="sub">Onde os problemas aparecem.</p></div></div>${hbars(agrupar(AREL, "local"), () => "map-pin", c.total)}</section></div>
  <section class="panel"><div class="panel-head"><div><h2>Relatos por semana</h2><p class="sub">Últimas 8 semanas.</p></div></div>${weekly(AREL, 8)}</section>` : ""}`;
}
function vAdminRelatos() {
  const F = { todos: "Todos", recebido: "Recebidos", analise: "Em análise", resolvido: "Resolvidos", nao_resolvido: "Não resolvidos" };
  const q = aFiltro.q.toLowerCase();
  const list = sorted(AREL).filter(r => (aFiltro.status === "todos" || r.status === aFiltro.status) && (!aFiltro.cat || r.categoria === aFiltro.cat) && (!aFiltro.local || r.local === aFiltro.local) && (!q || [r.titulo, r.descricao, r.protocolo, r.aluno.mostrarNome === false ? "" : r.aluno.nome, r.aluno.turma].join(" ").toLowerCase().includes(q)));
  return pageHead("Re", "latos", "Analise os relatos, responda os alunos e marque como resolvido.", "inbox", false) + `
  <div class="tabs">${Object.entries(F).map(([k, v]) => `<button class="tab ${aFiltro.status === k ? "on" : ""}" data-a="af-status" data-k="${k}">${k === "todos" ? ic("layers") : ic(ST[k].i)}${v} <span class="tnum" style="color:var(--fg-3)">${k === "todos" ? AREL.length : AREL.filter(r => r.status === k).length}</span></button>`).join("")}</div>
  <div class="filters"><div class="search" style="flex:1;min-width:220px">${ic("search")}<input class="input" id="af-q" placeholder="Buscar por título, protocolo, aluno ou turma" value="${esc(aFiltro.q)}" aria-label="Buscar relatos"></div>
   <select class="select" id="af-cat" aria-label="Filtrar por categoria"><option value="">Todas as categorias</option>${CFG.categorias.map(x => `<option ${aFiltro.cat === x ? "selected" : ""}>${esc(x)}</option>`).join("")}</select>
   <select class="select" id="af-local" aria-label="Filtrar por local"><option value="">Todos os locais</option>${CFG.locais.map(x => `<option ${aFiltro.local === x ? "selected" : ""}>${esc(x)}</option>`).join("")}</select></div>
  <p class="sub">${list.length} relato${list.length !== 1 ? "s" : ""}</p>
  <div class="rlist">${list.length ? list.map(r => relItem(r, { admin: true })).join("") : empty("inbox", AREL.length ? "Nenhum relato com esses filtros." : "Nenhum relato ainda.", AREL.length ? "Mude os filtros ou limpe a busca." : "Os relatos dos alunos aparecem aqui assim que forem enviados.")}</div>`;
}
const MODELOS = ["Recebemos seu relato e a equipe de manutenção já foi acionada.", "O problema foi resolvido. Obrigado por avisar!", "Seu relato foi encaminhado à diretoria de ensino. Avisaremos assim que houver retorno.", "No momento não temos previsão para a solução. Seu relato continua registrado."];
function adminDetalhe(id) {
  const r = AREL.find(x => x.id === id);
  if (!r)
    return;
  modal(`<div class="modal-head"><div><h2>${esc(r.titulo)}</h2><p>Protocolo <span class="tnum">#${esc(r.protocolo)}</span> · enviado em ${fDT(r.criadoEm)}</p></div><button class="icon-btn" data-a="fechar" aria-label="Fechar">${ic("x")}</button></div>
   <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:6px">${badge(r.status)}<span class="chip">${ic(CAT_ICON[r.categoria] || "wrench")}${esc(r.categoria)}</span><span class="chip">${ic("map-pin")}${esc(r.local)}</span></div>
   <dl style="margin:0"><div class="kv"><dt>Aluno</dt><dd>${r.aluno.mostrarNome === false ? `<span style="color:var(--fg-3)">Nome oculto pelo aluno</span>` : esc(r.aluno.nome)}${r.aluno.turma ? ` · ${esc(r.aluno.turma)}` : ""}</dd></div><div class="kv"><dt>Descrição</dt><dd style="color:var(--fg-2)">${esc(r.descricao)}</dd></div></dl>
   ${fotosHtml(r)}
   ${r.respostas.length ? `<h3 class="mh">Respostas enviadas</h3>${r.respostas.map(rp => `<div class="reply"><span class="ri">${ic("school")}</span><div><small style="margin:0">${fDT(rp.em)}</small><p>${esc(rp.texto)}</p></div></div>`).join("")}` : ""}
   <h3 class="mh">Atualizar relato</h3>
   <form class="form" id="f-admin-relato" data-id="${r.id}">
    <div class="field"><span class="label">Status</span><div class="status-pick" role="radiogroup">${Object.keys(ST).map(s => `<label class="sp sp-${s}"><input type="radio" name="st" value="${s}" ${r.status === s ? "checked" : ""}><span>${ic(ST[s].i)}${ST[s].l}</span></label>`).join("")}</div></div>
    <div class="field"><label for="ar-resp">Resposta para o aluno <span style="color:var(--fg-3);font-weight:500">(opcional)</span></label><textarea class="textarea" id="ar-resp" maxlength="1000" placeholder="Escreva uma resposta. O aluno recebe uma notificação."></textarea>
     <div class="chips">${MODELOS.map((m, i) => `<button type="button" class="chip chip-btn" data-a="modelo" data-i="${i}">${esc(m.length > 42 ? m.slice(0, 40) + "…" : m)}</button>`).join("")}</div></div>
    <div class="err" id="ar-err"></div>
    <div class="modal-actions" style="justify-content:space-between"><button type="button" class="btn danger sm" data-a="a-remover" data-id="${r.id}">${ic("trash-2")} Remover relato</button><div style="display:flex;gap:8px;flex-wrap:wrap">${r.status !== "resolvido" ? `<button type="button" class="btn outline" data-a="a-resolver" data-id="${r.id}">${ic("check-circle-2")} Marcar como resolvido</button>` : ""}<button class="btn primary" type="submit">${ic("save")} Salvar</button></div></div>
   </form>
   <h3 class="mh">Histórico</h3>${timelineHtml(r)}`, "wide");
}
function vUsuarios() {
  const q = aUsFiltro.toLowerCase();
  const list = AUS.filter(u => !q || (u.nome + " " + u.ra + " " + (u.turma || "")).toLowerCase().includes(q)).sort((a, b) => (a.papel === b.papel ? a.nome.localeCompare(b.nome) : a.papel === "admin" ? -1 : 1));
  return pageHead("Usuá", "rios", "Alunos e administradores cadastrados no sistema.", "users", false, `<button class="btn primary" data-a="novo-admin">${ic("user-plus")} Novo administrador</button>`) + `
  <div class="search">${ic("search")}<input class="input" id="au-q" placeholder="Buscar por nome, RA ou turma" value="${esc(aUsFiltro)}" aria-label="Buscar usuários"></div>
  <section class="panel" style="padding:0;overflow:hidden"><div class="table-wrap"><table class="table"><thead><tr><th>Nome</th><th>RA / login</th><th>Turma</th><th>Relatos</th><th>Último acesso</th><th>Situação</th><th></th></tr></thead><tbody>
  ${list.length ? list.map(u => `<tr><td><b>${esc(u.nome)}</b>${u.papel === "admin" ? ` <span class="badge st-analise">${ic("shield-check")}Admin</span>` : ""}${u.cpfMascarado ? `<br><small class="sub">CPF ${esc(u.cpfMascarado)}</small>` : ""}</td><td class="tnum">${esc(u.ra)}</td><td>${esc(u.turma || "—")}</td><td class="tnum">${u.relatos}</td><td class="tnum">${u.ultimoAcesso ? fD(u.ultimoAcesso) : "—"}</td><td>${u.bloqueado ? `<span class="badge st-nao_resolvido">Suspenso</span>` : `<span class="badge st-resolvido">Ativo</span>`}</td>
   <td>${u.id === ME.id ? `<small class="sub">Você</small>` : `<div class="row-actions"><button class="btn sm" data-a="u-senha" data-id="${u.id}">${ic("key-round")} Senha</button><button class="btn sm ${u.bloqueado ? "" : "danger"}" data-a="u-bloq" data-id="${u.id}">${u.bloqueado ? "Reativar" : "Suspender"}</button></div>`}</td></tr>`).join("") : `<tr><td colspan="7">${empty("users", "Nenhum usuário encontrado.", "Os alunos aparecem aqui depois de se cadastrar.")}</td></tr>`}
  </tbody></table></div></section>`;
}
function vMensagens() {
  const ord = [...AMSG].sort((a, b) => (!!a.resposta - !!b.resposta) || b.em.localeCompare(a.em));
  return pageHead("Mensa", "gens", "Dúvidas e pedidos enviados pelo suporte do app.", "messages-square", false) + `
  <div class="rlist">${ord.length ? ord.map(m => `<section class="panel msg-card"><div class="rtop"><b>${esc(m.aluno.nome)}${m.aluno.ra ? ` <small class="sub">RA ${esc(m.aluno.ra)}</small>` : ""}</b>${m.resposta ? `<span class="badge st-resolvido">${ic("check")}Respondida</span>` : `<span class="badge st-recebido">${ic("clock")}Sem resposta</span>`}</div><p class="meta">${fDT(m.em)}</p><p style="margin-top:8px">${esc(m.texto)}</p>
    ${m.resposta ? `<div class="reply"><span class="ri">${ic("school")}</span><div><b>${esc(m.resposta.adminNome)}</b><small>${fDT(m.resposta.em)}</small><p>${esc(m.resposta.texto)}</p></div></div>` : `<form class="form" data-form="resp-msg" data-id="${m.id}" style="margin-top:12px"><textarea class="textarea" style="min-height:80px" maxlength="1000" placeholder="Escreva a resposta para o aluno" aria-label="Resposta"></textarea><div class="modal-actions" style="margin-top:0"><button class="btn primary sm" type="submit">${ic("send")} Responder</button></div></form>`}</section>`).join("") : empty("messages-square", "Nenhuma mensagem.", "Quando um aluno usar o suporte do app, a mensagem aparece aqui.")}</div>`;
}
function vDadosEscola() {
  const e = CFG.escola;
  const f = (k, l, ph) => `<div class="field"><label for="es-${k}">${l}</label><input class="input" id="es-${k}" value="${esc(e[k] || "")}" placeholder="${ph}" maxlength="120"></div>`;
  return pageHead("Dados da ", "escola", "Essas informações aparecem para os alunos em “Minha escola” e na Ajuda.", "school", false) + `
  <form class="panel form" id="f-escola" style="display:flex;flex-direction:column;gap:14px">
   <div class="grid-form">${f("nome", "Nome da escola", "Ex.: Escola Estadual …")}${f("campus", "Unidade / campus", "Ex.: Campus Centro")}${f("endereco", "Endereço", "Rua, número")}${f("cidade", "Bairro e cidade", "Bairro – Cidade/UF")}${f("email", "E-mail de suporte", "suporte@escola.com.br")}${f("telefone", "Telefone de suporte", "(11) 0000-0000")}</div>
   <div class="modal-actions"><button class="btn primary" type="submit">${ic("save")} Salvar dados da escola</button></div></form>
  ${escolaCard()}
  <section class="panel"><div class="panel-head"><div><h2>Blocos e locais</h2><p class="sub">Relatos de toda a escola por área.</p></div></div>${blocosHtml(false)}</section>`;
}
function vRegistro() {
  return pageHead("Registro e ", "backup", "Tudo o que os administradores fizeram no sistema, e a cópia do banco de dados.", "history", false) + `
  <section class="panel"><div class="panel-head"><div style="display:flex;gap:12px">${ic("database")}<div><h2>Banco de dados (db.json)</h2><p class="sub">${AUS.length} usuários · ${AREL.length} relatos · ${AMSG.length} mensagens. ${CFG.banco === "supabase" ? "O banco inteiro é um único documento JSON guardado no Supabase (tabela <code>estudantes_sos_db</code>). Cada cadastro, relato e alteração atualiza esse JSON." : "O servidor grava tudo em <code>data/db.json</code> e mantém uma cópia anterior em <code>data/db.backup.json</code>."}</p></div></div><button class="btn primary" data-a="backup">${ic("download")} Baixar backup JSON</button></div></section>
  <section class="panel"><div class="panel-head"><div><h2>Registro de ações</h2><p class="sub">As últimas 300 ações dos administradores.</p></div></div>
   ${AAUD.length ? `<div class="table-wrap"><table class="table"><thead><tr><th>Quando</th><th>Administrador</th><th>Ação</th><th>Sobre</th></tr></thead><tbody>${AAUD.map(a => `<tr><td class="tnum">${fDT(a.em)}</td><td>${esc(a.adminNome)}</td><td>${esc(a.acao)}</td><td>${esc(a.alvo)}</td></tr>`).join("")}</tbody></table></div>` : empty("history", "Nenhuma ação registrada ainda.", "Mudanças de status, respostas e alterações de usuários aparecem aqui.")}</section>`;
}
function modal(html, cls = "") {
  closeModal(); const b = document.createElement("div"); b.className = "modal-bg"; b.id = "modal"; b.innerHTML = `<div class="modal ${cls}" role="dialog" aria-modal="true">${html}</div>`; b.addEventListener("click", e => {
    if (e.target === b)
      closeModal();
  }); document.body.appendChild(b); icons(); const f = b.querySelector("textarea,input:not([type=radio]),button"); f && f.focus();
}
function closeModal() { const m = $("#modal"); m && m.remove(); }
document.addEventListener("keydown", e => {
  if ((e.key === "Enter" || e.key === " ") && e.target.matches && e.target.matches(".mural-item")) {
    e.preventDefault();
    muralDetalhe(e.target.dataset.id);
  }
  if (e.key === "Escape") {
    closeModal();
    if (popOpen) {
      popOpen = false;
      render();
    }
  }
});
function contaModal() {
  modal(`<div class="modal-head"><div><h2>Minha conta</h2><p>Gerencie seu perfil e outras opções da sua conta.</p></div><button class="icon-btn" data-a="fechar" aria-label="Fechar">${ic("x")}</button></div>${profileBlock()}
 <div class="menu-list">
  <button class="hl" data-a="editar-perfil">${ic("user-round")}<div><b>Editar meu perfil</b><small>Altere suas informações pessoais e dados de contato.</small></div>${ic("chevron-right")}</button>
  <button data-a="seguranca">${ic("lock")}<div><b>Segurança da conta</b><small>Altere sua senha.</small></div>${ic("chevron-right")}</button>
  <button data-a="ir-config">${ic("settings")}<div><b>${isAdmin() ? "Preferências" : "Notificações, aparência e privacidade"}</b><small>Abra as configurações.</small></div>${ic("chevron-right")}</button>
  <button class="out" data-a="sair">${ic("log-out")}<div><b>Sair da conta</b></div>${ic("chevron-right")}</button></div>`);
}
function editarPerfil() {
  const u = ME;
  modal(`<div class="modal-head"><div><h2>Editar meu perfil</h2><p>Atualize seus dados de contato.</p></div><button class="icon-btn" data-a="fechar" aria-label="Fechar">${ic("x")}</button></div>
 <form class="form" id="f-perfil" novalidate>
  <div class="field"><label for="e-nome">Nome completo</label><input class="input" id="e-nome" value="${esc(u.nome)}" autocomplete="name"></div>
  <div class="field"><label for="e-email">E-mail</label><input class="input" id="e-email" type="email" value="${esc(u.email)}" autocomplete="email"></div>
  <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px"><div class="field"><label for="e-tel">Telefone</label><input class="input" id="e-tel" value="${esc(u.telefone)}" inputmode="tel" maxlength="15"></div>
  ${isAdmin() ? "" : `<div class="field"><label for="e-turma">Turma</label><input class="input" id="e-turma" value="${esc(u.turma)}" maxlength="40" placeholder="Ex.: 1º ano EM"></div>`}</div>
  <div class="err" id="e-err"></div>
  <div class="modal-actions"><button type="button" class="btn" data-a="fechar">Cancelar</button><button class="btn primary" type="submit">${ic("check")} Salvar alterações</button></div></form>`);
}
function confirmar(titulo, texto, acao, label, extra = "", dataId = "") { modal(`<div class="modal-head"><div><h2>${titulo}</h2><p>${texto}</p></div></div>${extra}<div class="err" id="cf-err"></div><div class="modal-actions"><button class="btn" data-a="fechar">Cancelar</button><button class="btn primary" data-a="${acao}" data-id="${dataId}">${label}</button></div>`); }
async function acao(fn) {
  try {
    await fn();
  }
  catch (e) {
    toast(esc(e.message), "err");
  }
}
document.addEventListener("click", async (e) => {
  const t = e.target.closest("[data-a]");
  if (popOpen && !e.target.closest(".pop") && !(t && t.dataset.a === "bell")) {
    popOpen = false;
    render();
    return;
  }
  if (!t)
    return;
  const a = t.dataset.a, id = t.dataset.id;
  switch (a) {
    case "rolar": {
      const alvo = document.getElementById(t.dataset.to);
      if (alvo)
        alvo.scrollIntoView({ behavior: "smooth", block: "start" });
      $("#lp-menu")?.classList.remove("open");
      break;
    }
    case "lp-menu":
      $("#lp-menu").classList.toggle("open");
      break;
    case "voltar":
      history.length > 1 ? history.back() : go("");
      break;
    case "bell":
      popOpen = !popOpen;
      render();
      break;
    case "open-notif": {
      const n = NOT.find(x => x.id === id);
      popOpen = false;
      if (n) {
        n.lida = true;
        if (n.relatoId && REL.some(r => r.id === n.relatoId))
          openDetalhe(n.relatoId);
        else
          render();
      }
      break;
    }
    case "ler-todas":
      acao(async () => { await api("POST", "/api/notificacoes/lidas"); NOT.forEach(n => n.lida = true); REL.forEach(r => r.lidoPeloAluno = true); popOpen = false; render(); toast("Tudo marcado como lido."); });
      break;
    case "termos-from":
      termsFrom = t.dataset.from;
      captureReg();
      go("termos");
      break;
    case "termos-voltar": {
      const c = $("#t-aceite");
      if (c)
        regDraft.aceite = c.checked;
      go(ME ? "configuracoes" : termsFrom);
      break;
    }
    case "termos-ok": {
      const c = $("#t-aceite");
      if (!c.checked) {
        toast("Marque “Li e aceito os termos de uso” para continuar.", "err");
        return;
      }
      regDraft.aceite = true;
      go("cadastro");
      break;
    }
    case "esqueci":
      toast("Para redefinir sua senha, procure a secretaria ou a administração da escola com seu RA.", "info");
      break;
    case "sair":
      closeModal();
      confirmar("Sair da conta?", "Você vai voltar para a tela inicial.", "sair-ok", "Sair");
      break;
    case "sair-ok":
      acao(async () => { closeModal(); await api("POST", "/api/logout"); ME = null; REL = []; NOT = []; AREL = []; AUS = []; await carregarPublico(); go("site"); });
      break;
    case "conta":
      contaModal();
      break;
    case "mais":
      modal(`<div class="modal-head"><div><h2>Menu</h2></div><button class="icon-btn" data-a="fechar" aria-label="Fechar">${ic("x")}</button></div><div class="menu-list">
     ${(isAdmin() ? [["registro", "history", "Registro e backup", "Ações dos administradores e db.json"], ["configuracoes", "settings", "Minha conta", "Senha e aparência"]] : [["estatisticas", "bar-chart-3", "Estatísticas", "Seus números"], ["escola", "school", "Minha escola", escolaNome()], ["ajuda", "help-circle", "Ajuda", "Dúvidas e suporte"], ["configuracoes", "settings", "Configurações", "Conta, notificações e aparência"]]).map(m => `<button data-a="nav" data-h="${m[0]}">${ic(m[1])}<div><b>${m[2]}</b><small>${esc(m[3])}</small></div>${ic("chevron-right")}</button>`).join("")}
     <button class="out" data-a="sair">${ic("log-out")}<div><b>Sair da conta</b></div>${ic("chevron-right")}</button></div>`);
      break;
    case "nav":
      closeModal();
      go(t.dataset.h);
      break;
    case "ir-config":
      closeModal();
      go("configuracoes");
      break;
    case "fechar":
      closeModal();
      break;
    case "rm-foto":
      captureDraft();
      draft.fotos.splice(+t.dataset.i, 1);
      render();
      break;
    case "editar":
      step = 1;
      render();
      window.scrollTo(0, 0);
      break;
    case "enviar":
      enviar();
      break;
    case "novo":
      step = 1;
      draft = { titulo: "", descricao: "", local: "", categoria: "", fotos: [] };
      go("novo-relato");
      break;
    case "copiar":
      try {
        await navigator.clipboard.writeText(t.dataset.v);
        toast("Copiado: " + esc(t.dataset.v));
      }
      catch (_) {
        toast("Não foi possível copiar. Selecione o texto e copie manualmente.", "err");
      }
      break;
    case "mural-detalhe": muralDetalhe(id); break;
    case "mf-status": muralFiltro.status = t.dataset.k; render(); break;
    case "mf-ordem": muralFiltro.ordem = t.dataset.k; render(); break;
    case "apoiar": acao(async () => { const r = (await api("POST", `/api/relatos/${id}/apoiar`)).relato; const i = MUR.findIndex(x => x.id === id); if (i >= 0) MUR[i] = r; if (t.dataset.modal) muralDetalhe(id); render(); }); break;
    case "detalhe":
      openDetalhe(id);
      break;
    case "zoom": {
      const src = t.dataset.src;
      const b = document.createElement("div");
      b.className = "lightbox";
      b.innerHTML = `<img src="${esc(src)}" alt="Foto do relato"><button class="icon-btn" aria-label="Fechar">✕</button>`;
      b.addEventListener("click", () => b.remove());
      document.body.appendChild(b);
      break;
    }
    case "f-rel":
      filtroRel = t.dataset.k;
      render();
      break;
    case "f-resp":
      filtroResp = t.dataset.k;
      render();
      break;
    case "bloco": {
      const nome = t.dataset.n;
      const BL = { "Bloco A": l => l === "Bloco A", "Bloco B": l => l === "Bloco B", "Salas de aula": l => /^Sala /.test(l), "Banheiros": l => l === "Banheiros", "Área externa": l => l === "Área externa" };
      const m = BL[nome] || (l => ["Laboratório", "Biblioteca", "Cantina", "Corredores", "Outro local"].includes(l));
      const mine = sorted(REL).filter(r => m(r.local));
      modal(`<div class="modal-head"><div><h2>${esc(nome)}</h2><p>Seus relatos neste local:</p></div><button class="icon-btn" data-a="fechar" aria-label="Fechar">${ic("x")}</button></div><div class="rlist">${mine.length ? mine.map(r => relItem(r)).join("") : empty("inbox", "Você ainda não fez relatos aqui.", "Viu um problema nesse local? Relate agora.")}</div>`, "wide");
      break;
    }
    case "topico":
      faqTopic = faqTopic === t.dataset.k ? "" : t.dataset.k;
      faqQ = "";
      render();
      $("#faq")?.scrollIntoView({ behavior: "smooth", block: "start" });
      break;
    case "limpar-faq":
      faqTopic = "";
      faqQ = "";
      render();
      break;
    case "chat":
      acao(async () => { SUP = (await api("GET", "/api/suporte")).mensagens; chatModal(); });
      break;
    case "tema": {
      const v = t.dataset.t;
      const p = v === "padrao" ? { accent: "red", mode: "dark" } : v === "azul" ? { accent: "blue", mode: "dark" } : { mode: "auto" };
      salvarTema(p);
      toast("Aparência atualizada.");
      break;
    }
    case "fs":
      salvarTema({ fs: +t.dataset.v });
      break;
    case "meus-dados":
      acao(async () => { await baixarJSON("meus-dados-estudantes-sos.json", { exportadoEm: new Date().toISOString(), perfil: ME, relatos: REL, notificacoes: NOT, mensagens: SUP }); });
      break;
    case "backup":
      acao(async () => {
        const res = await fetch("/api/admin/backup", { credentials: "same-origin" }); if (!res.ok)
          throw new Error("Não foi possível gerar o backup."); await baixarJSON(`estudantes-sos-backup-${new Date().toISOString().slice(0, 10)}.json`, await res.json()); toast("Backup gerado.");
      });
      break;
    case "excluir":
      confirmar("Excluir sua conta?", "Seus dados, relatos e fotos serão apagados do servidor. Essa ação não pode ser desfeita.", "excluir-ok", "Excluir conta", `<div class="field"><label for="cf-senha">Digite sua senha para confirmar</label><input class="input" id="cf-senha" type="password" autocomplete="current-password"></div>`);
      break;
    case "excluir-ok":
      acao(async () => {
        try {
          await api("DELETE", "/api/me", { senha: $("#cf-senha").value });
        }
        catch (er) {
          $("#cf-err").textContent = er.message;
          return;
        } closeModal(); ME = null; go("site"); toast("Sua conta foi excluída.", "info");
      });
      break;
    case "editar-perfil":
      editarPerfil();
      break;
    case "seguranca":
      modal(`<div class="modal-head"><div><h2>Alterar senha</h2><p>Depois de alterar, outras sessões abertas são encerradas.</p></div><button class="icon-btn" data-a="fechar" aria-label="Fechar">${ic("x")}</button></div><form class="form" id="f-senha" novalidate><div class="field"><label for="s-atual">Senha atual</label><input class="input" id="s-atual" type="password" autocomplete="current-password"></div><div class="field"><label for="s-nova">Nova senha</label><input class="input" id="s-nova" type="password" autocomplete="new-password"></div><div class="field"><label for="s-conf">Confirmar nova senha</label><input class="input" id="s-conf" type="password" autocomplete="new-password"></div><div class="err" id="s-err"></div><div class="modal-actions"><button class="btn primary" type="submit">Alterar senha</button></div></form>`);
      break;
    case "ver-termos":
      modal(`<div class="modal-head"><div><h2>Termos de uso</h2></div><button class="icon-btn" data-a="fechar" aria-label="Fechar">${ic("x")}</button></div><div class="terms">${TERMOS}</div>`, "wide");
      break;
    case "ver-privacidade":
      modal(`<div class="modal-head"><div><h2>Política de privacidade</h2><p>Como o Estudantes S.O.S. trata os seus dados.</p></div><button class="icon-btn" data-a="fechar" aria-label="Fechar">${ic("x")}</button></div><div class="terms"><p>Coletamos apenas o necessário para o sistema funcionar: dados de cadastro, a escola vinculada, o conteúdo e as fotos dos relatos, datas de atividade e informações técnicas de segurança.</p><p>As senhas são guardadas com criptografia (scrypt) e nunca ficam visíveis, nem para a administração. Do CPF guardamos só uma versão criptografada, usada para impedir contas duplicadas, e os dígitos do meio.</p><p>Os relatos e as fotos aparecem no mural da escola para os alunos cadastrados, sempre sem o nome de quem enviou. A administração vê o relato completo; seu nome só aparece para ela se você permitir em Configurações › Privacidade.</p><p>Seus dados pessoais não são divulgados publicamente. O tratamento segue a LGPD (Lei nº 13.709/2018) e considera o melhor interesse de crianças e adolescentes. Você pode baixar ou excluir seus dados a qualquer momento em Configurações.</p></div>`, "wide");
      break;
    case "a-detalhe":
      adminDetalhe(id);
      break;
    case "ver-pendentes":
      aFiltro.status = "recebido";
      go("admin-relatos");
      break;
    case "af-status":
      aFiltro.status = t.dataset.k;
      render();
      break;
    case "modelo": {
      const ta = $("#ar-resp");
      ta.value = MODELOS[+t.dataset.i];
      ta.focus();
      break;
    }
    case "a-resolver":
      acao(async () => { const r = (await api("PATCH", `/api/admin/relatos/${id}`, { status: "resolvido", resposta: $("#ar-resp")?.value || "" })).relato; troca(r); closeModal(); await recarregar(); render(); toast("Relato marcado como resolvido. O aluno foi notificado."); });
      break;
    case "a-remover":
      confirmar("Remover este relato?", "Use para relatos falsos, ofensivos ou fora do propósito do app. O relato e as fotos serão apagados e o aluno será avisado.", "a-remover-ok", "Remover relato", `<div class="field"><label for="cf-motivo">Motivo (o aluno verá)</label><input class="input" id="cf-motivo" maxlength="200" placeholder="Ex.: conteúdo não relacionado à infraestrutura"></div>`, id);
      break;
    case "a-remover-ok":
      acao(async () => { await api("DELETE", `/api/admin/relatos/${id}`, { motivo: $("#cf-motivo").value }); AREL = AREL.filter(r => r.id !== id); closeModal(); await recarregar(); render(); toast("Relato removido."); });
      break;
    case "novo-admin":
      modal(`<div class="modal-head"><div><h2>Novo administrador</h2><p>Essa pessoa poderá ver todos os relatos, responder e gerenciar usuários.</p></div><button class="icon-btn" data-a="fechar" aria-label="Fechar">${ic("x")}</button></div><form class="form" id="f-novo-admin" novalidate><div class="field"><label for="na-nome">Nome completo</label><input class="input" id="na-nome"></div><div class="field"><label for="na-ra">Login</label><input class="input" id="na-ra" placeholder="Ex.: DIRECAO"></div><div class="field"><label for="na-email">E-mail (opcional)</label><input class="input" id="na-email" type="email"></div><div class="field"><label for="na-senha">Senha inicial (mínimo 8 caracteres)</label><input class="input" id="na-senha" type="password" autocomplete="new-password"></div><div class="err" id="na-err"></div><div class="modal-actions"><button class="btn primary" type="submit">${ic("user-plus")} Criar administrador</button></div></form>`);
      break;
    case "u-senha": {
      const u = AUS.find(x => x.id === id);
      modal(`<div class="modal-head"><div><h2>Redefinir senha</h2><p>${esc(u.nome)} · ${esc(u.ra)}. Passe a nova senha para a pessoa pessoalmente.</p></div><button class="icon-btn" data-a="fechar" aria-label="Fechar">${ic("x")}</button></div><form class="form" id="f-u-senha" data-id="${id}" novalidate><div class="field"><label for="us-nova">Nova senha (mínimo 6 caracteres)</label><input class="input" id="us-nova" type="text" autocomplete="off"></div><div class="err" id="us-err"></div><div class="modal-actions"><button class="btn primary" type="submit">Redefinir senha</button></div></form>`);
      break;
    }
    case "u-bloq": {
      const u = AUS.find(x => x.id === id);
      if (u.bloqueado)
        acao(async () => { await api("PATCH", `/api/admin/usuarios/${id}`, { bloqueado: false }); await recarregar(); render(); toast("Conta reativada."); });
      else
        confirmar("Suspender esta conta?", `${esc(u.nome)} não poderá entrar nem enviar relatos até ser reativado.`, "u-bloq-ok", "Suspender", "", id);
      break;
    }
    case "u-bloq-ok":
      acao(async () => { await api("PATCH", `/api/admin/usuarios/${id}`, { bloqueado: true }); closeModal(); await recarregar(); render(); toast("Conta suspensa."); });
      break;
  }
});
function troca(r) {
  const i = AREL.findIndex(x => x.id === r.id); if (i >= 0)
    AREL[i] = r;
}
async function salvarTema(p) {
  const atual = Object.assign(tema(), p);
  try {
    localStorage.setItem("sos-tema", JSON.stringify(atual));
  }
  catch { }
  if (ME) {
    ME.prefs = Object.assign(ME.prefs || {}, p);
    render();
    api("PATCH", "/api/me", { prefs: p }).catch(() => { });
  }
  else
    render();
}
document.addEventListener("change", e => {
  const p = e.target.dataset.pref;
  if (p) {
    const v = e.target.checked;
    ME.prefs[p] = v;
    api("PATCH", "/api/me", { prefs: { [p]: v } }).then(() => toast(v ? "Ativado." : "Desativado.", "info")).catch(er => { ME.prefs[p] = !v; e.target.checked = !v; toast(esc(er.message), "err"); });
  }
  if (e.target.id === "d-files")
    addFiles(e.target.files);
  if (e.target.id === "af-cat") {
    aFiltro.cat = e.target.value;
    render();
  }
  if (e.target.id === "af-local") {
    aFiltro.local = e.target.value;
    render();
  }
  if (e.target.id === "mf-local") {
    muralFiltro.local = e.target.value;
    render();
  }
});
function refocus(id, val) {
  const pos = val.length; render(); const b = $("#" + id); if (b) {
    b.focus();
    b.setSelectionRange(pos, pos);
  }
}
document.addEventListener("input", e => {
  const id = e.target.id;
  if (id === "d-titulo")
    $("#c-titulo").textContent = e.target.value.length + "/100";
  if (id === "d-descricao")
    $("#c-descricao").textContent = e.target.value.length + "/500";
  if (id === "r-cpf") {
    let v = e.target.value.replace(/\D/g, "").slice(0, 11);
    v = v.replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d{1,2})$/, "$1-$2");
    e.target.value = v;
  }
  if (id === "e-tel") {
    let v = e.target.value.replace(/\D/g, "").slice(0, 11);
    v = v.length > 10 ? v.replace(/(\d{2})(\d{5})(\d{0,4})/, "($1) $2-$3") : v.replace(/(\d{2})(\d{0,4})(\d{0,4})/, (m, a, b, c) => `(${a}) ${b}${c ? "-" + c : ""}`);
    e.target.value = v;
  }
  if (id === "busca") {
    faqQ = e.target.value;
    refocus(id, faqQ);
  }
  if (id === "af-q") {
    aFiltro.q = e.target.value;
    refocus(id, aFiltro.q);
  }
  if (id === "mf-q") {
    muralFiltro.q = e.target.value;
    refocus(id, muralFiltro.q);
  }
  if (id === "au-q") {
    aUsFiltro = e.target.value;
    refocus(id, aUsFiltro);
  }
  if (id && id.startsWith("d-"))
    captureDraft();
});
document.addEventListener("submit", e => {
  e.preventDefault();
  const f = e.target.id || e.target.dataset.form;
  const btn = e.target.querySelector("[type=submit]");
  const travar = async (fn) => {
    if (btn)
      btn.disabled = true; try {
        await fn();
      }
    finally {
      if (btn && btn.isConnected)
        btn.disabled = false;
    }
  };
  if (f === "f-login")
    travar(async () => {
      const ra = $("#l-ra").value.trim(), s = $("#l-senha").value;
      if (ra.length < 4)
        return $("#l-err").textContent = "Informe seu RA.";
      if (!s)
        return $("#l-err").textContent = "Informe sua senha.";
      try {
        ME = (await api("POST", "/api/login", { ra, senha: s })).usuario;
      }
      catch (er) {
        $("#l-err").textContent = er.message;
        return;
      }
      await recarregar();
      go(isAdmin() ? "painel" : "inicio");
      toast(`Bem-vindo, ${esc(first(ME.nome))}!`);
    });
  if (f === "f-reg")
    travar(async () => {
      captureReg();
      const s = $("#r-senha").value, c = $("#r-conf").value;
      let m = "";
      if (regDraft.nome.trim().split(/\s+/).length < 2)
        m = "Informe seu nome completo.";
      else if (regDraft.cpf.replace(/\D/g, "").length !== 11)
        m = "Informe os 11 números do CPF.";
      else if (regDraft.ra.trim().length < 4)
        m = "Informe seu RA (pelo menos 4 caracteres).";
      else if (s.length < 6)
        m = "A senha precisa ter pelo menos 6 caracteres.";
      else if (s !== c)
        m = "As senhas não são iguais.";
      else if (!regDraft.aceite)
        m = "Você precisa aceitar os termos de uso para criar a conta.";
      if (m)
        return $("#r-err").textContent = m;
      try {
        ME = (await api("POST", "/api/cadastro", { ...regDraft, senha: s })).usuario;
      }
      catch (er) {
        $("#r-err").textContent = er.message;
        return;
      }
      regDraft = { nome: "", cpf: "", ra: "", aceite: false };
      await recarregar();
      go("inicio");
      toast("Conta criada. Bem-vindo ao Estudantes S.O.S.!");
    });
  if (f === "f-relato") {
    captureDraft();
    let m = "";
    if (draft.titulo.trim().length < 5)
      m = "Dê um título com pelo menos 5 caracteres.";
    else if (draft.descricao.trim().length < 15)
      m = "Descreva o problema com um pouco mais de detalhe (mínimo 15 caracteres).";
    else if (!draft.local)
      m = "Selecione o local do problema.";
    else if (!draft.categoria)
      m = "Selecione a categoria do problema.";
    if (m) {
      $("#d-err").textContent = m;
      return;
    }
    step = 2;
    render();
    window.scrollTo(0, 0);
  }
  if (f === "f-perfil")
    travar(async () => {
      const body = { nome: $("#e-nome").value, email: $("#e-email").value, telefone: $("#e-tel").value };
      if ($("#e-turma"))
        body.turma = $("#e-turma").value;
      try {
        ME = (await api("PATCH", "/api/me", body)).usuario;
      }
      catch (er) {
        $("#e-err").textContent = er.message;
        return;
      }
      closeModal();
      render();
      toast("Perfil atualizado.");
    });
  if (f === "f-senha")
    travar(async () => {
      const a = $("#s-atual").value, n = $("#s-nova").value, c = $("#s-conf").value;
      if (n.length < 6)
        return $("#s-err").textContent = "A nova senha precisa ter pelo menos 6 caracteres.";
      if (n !== c)
        return $("#s-err").textContent = "As novas senhas não são iguais.";
      try {
        await api("POST", "/api/me/senha", { atual: a, nova: n });
      }
      catch (er) {
        $("#s-err").textContent = er.message;
        return;
      }
      closeModal();
      toast("Senha alterada.");
    });
  if (f === "f-chat")
    travar(async () => {
      const t = $("#ch-msg").value.trim(); if (t.length < 3) {
        toast("Escreva sua mensagem antes de enviar.", "err");
        return;
      } try {
        const m = (await api("POST", "/api/suporte", { texto: t })).mensagem;
        SUP.unshift(m);
        chatModal();
        toast("Mensagem enviada ao suporte.");
      }
      catch (er) {
        toast(esc(er.message), "err");
      }
    });
  if (f === "f-busca") {
    faqTopic = "";
    render();
    $("#faq")?.scrollIntoView({ behavior: "smooth" });
  }
  if (f === "f-admin-relato")
    travar(async () => {
      const st = e.target.querySelector("input[name=st]:checked").value, resp = $("#ar-resp").value.trim();
      try {
        const r = (await api("PATCH", `/api/admin/relatos/${e.target.dataset.id}`, { status: st, resposta: resp })).relato;
        troca(r);
      }
      catch (er) {
        $("#ar-err").textContent = er.message;
        return;
      }
      closeModal();
      await recarregar();
      render();
      toast("Relato atualizado. O aluno foi notificado.");
    });
  if (f === "f-novo-admin")
    travar(async () => {
      try {
        await api("POST", "/api/admin/usuarios", { nome: $("#na-nome").value, ra: $("#na-ra").value, email: $("#na-email").value, senha: $("#na-senha").value });
      }
      catch (er) {
        $("#na-err").textContent = er.message;
        return;
      } closeModal(); await recarregar(); render(); toast("Administrador criado.");
    });
  if (f === "f-u-senha")
    travar(async () => {
      try {
        await api("PATCH", `/api/admin/usuarios/${e.target.dataset.id}`, { novaSenha: $("#us-nova").value });
      }
      catch (er) {
        $("#us-err").textContent = er.message;
        return;
      } closeModal(); toast("Senha redefinida. A pessoa precisa entrar de novo com a nova senha.");
    });
  if (f === "resp-msg")
    travar(async () => {
      const t = e.target.querySelector("textarea").value.trim(); try {
        await api("POST", `/api/admin/mensagens/${e.target.dataset.id}/responder`, { texto: t });
      }
        catch (er) {
          toast(esc(er.message), "err");
          return;
        } await recarregar(); render(); toast("Resposta enviada.");
    });
  if (f === "f-escola")
    travar(async () => {
      const body = {};["nome", "campus", "endereco", "cidade", "email", "telefone"].forEach(k => body[k] = $("#es-" + k).value); try {
        CFG.escola = (await api("PUT", "/api/admin/escola", body)).escola;
      }
        catch (er) {
          toast(esc(er.message), "err");
          return;
        } await recarregar(); render(); toast("Dados da escola salvos.");
    });
});
function captureDraft() {
  ["titulo", "descricao", "local", "categoria"].forEach(k => {
    const el = $("#d-" + k); if (el)
      draft[k] = el.value;
  });
}
function captureReg() {
  [["nome", "r-nome"], ["cpf", "r-cpf"], ["ra", "r-ra"]].forEach(([k, id]) => {
    const el = $("#" + id); if (el)
      regDraft[k] = el.value;
  }); const c = $("#r-aceite"); if (c)
    regDraft.aceite = c.checked;
}
function addFiles(files) {
  captureDraft();
  const room = 5 - draft.fotos.length;
  const arr = [...files].filter(f => /^image\/(jpeg|png|webp)$/.test(f.type));
  if (!arr.length) {
    toast("Escolha fotos em JPG, PNG ou WEBP.", "err");
    return;
  }
  if (arr.length > room)
    toast(`Você pode enviar até 5 fotos. ${room ? `Adicionamos ${room}.` : "Remova uma para adicionar outra."}`, "info");
  Promise.all(arr.slice(0, room).map(shrink)).then(urls => { draft.fotos.push(...urls.filter(Boolean)); render(); });
}
function shrink(file) { return new Promise(res => { const fr = new FileReader(); fr.onload = () => { const im = new Image(); im.onload = () => { const k = Math.min(1, 1024 / Math.max(im.width, im.height)); const c = document.createElement("canvas"); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); c.getContext("2d").drawImage(im, 0, 0, c.width, c.height); res(c.toDataURL("image/jpeg", .72)); }; im.onerror = () => res(null); im.src = fr.result; }; fr.onerror = () => res(null); fr.readAsDataURL(file); }); }
async function enviar() {
  if (enviando)
    return;
  enviando = true;
  render();
  try {
    const r = (await api("POST", "/api/relatos", { titulo: draft.titulo, descricao: draft.descricao, local: draft.local, categoria: draft.categoria, fotos: draft.fotos })).relato;
    REL.unshift(r);
    lastSent = r;
    step = 3;
    draft = { titulo: "", descricao: "", local: "", categoria: "", fotos: [] };
    toast("Relato enviado. Protocolo #" + esc(r.protocolo));
    api("GET", "/api/escola").then(d => { ESC = d.resumo; }).catch(() => { });
  }
  catch (er) {
    toast(esc(er.message), "err");
  }
  enviando = false;
  render();
  window.scrollTo(0, 0);
}
function after() {
  iniciarCelular();
  const d = $("#drop");
  if (d) {
    ["dragover", "dragenter"].forEach(ev => d.addEventListener(ev, e => { e.preventDefault(); d.classList.add("over"); }));
    ["dragleave", "drop"].forEach(ev => d.addEventListener(ev, e => { e.preventDefault(); d.classList.remove("over"); }));
    d.addEventListener("drop", e => addFiles(e.dataTransfer.files));
  }
  document.querySelectorAll(".desk-bell").forEach(el => { el.style.display = matchMedia("(max-width:720px)").matches ? "none" : ""; });
}
let tip;
document.addEventListener("mousemove", e => {
  const t = e.target.closest && e.target.closest("[data-tip]"); if (!t) {
    tip && (tip.hidden = true);
    return;
  } if (!tip) {
    tip = document.createElement("div");
    tip.className = "chart-tip";
    document.body.appendChild(tip);
  } tip.hidden = false; tip.textContent = t.dataset.tip; const x = Math.min(e.clientX + 14, innerWidth - tip.offsetWidth - 8); tip.style.left = x + "px"; tip.style.top = (e.clientY + 14) + "px";
});
boot();
