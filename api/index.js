// Função da Vercel: recebe todas as chamadas /api/* e /uploads/* (veja vercel.json).
const { tratar } = require("../lib/app");

module.exports = async (req, res) => {
  const ok = await tratar(req, res);
  if (!ok) { res.statusCode = 404; res.end("Não encontrado"); }
};
