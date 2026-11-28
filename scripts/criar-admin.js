// Cria (ou redefine a senha de) um administrador no banco (db.json local ou Supabase).
// Uso: npm run criar-admin -- LOGIN SENHA "Nome Completo"
const { db, carregar, salvar, gravar } = require("../lib/db");
const A = require("../lib/auth");

(async () => {
  const [login, senha, ...nomePartes] = process.argv.slice(2);
  if (!login || !senha) { console.log('Uso: npm run criar-admin -- LOGIN SENHA "Nome Completo"'); process.exit(1); }
  if (senha.length < 8) { console.log("A senha precisa ter pelo menos 8 caracteres."); process.exit(1); }
  await carregar();
  const ra = login.trim().toUpperCase();
  const nome = nomePartes.join(" ").trim() || "Administrador Geral";
  const existente = db().usuarios.find(u => u.ra === ra);
  if (existente) {
    Object.assign(existente, { papel: "admin", senhaHash: A.hashSenha(senha), versaoSessao: (existente.versaoSessao || 0) + 1, bloqueado: false });
    console.log(`Conta “${ra}” agora é administradora e teve a senha redefinida.`);
  } else {
    db().usuarios.push({ id: A.novoId("u_"), papel: "admin", nome, ra, senhaHash: A.hashSenha(senha), email: "", telefone: "", turma: "Administração", bloqueado: false, versaoSessao: 0, criadoEm: new Date().toISOString(), prefs: {} });
    console.log(`Administrador “${ra}” criado.`);
  }
  salvar();
  if (!(await gravar())) { console.log("O banco foi alterado ao mesmo tempo. Rode o comando de novo."); process.exit(1); }
})();
