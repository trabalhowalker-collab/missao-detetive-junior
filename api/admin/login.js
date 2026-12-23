// Login do painel admin: POST /api/admin/login com { senha } (ADMIN_PASSWORD).
// GET /api/admin/login retorna se a sessão admin está ativa. Cookie próprio (mdj_admin).
const lib = require('../_lib');

module.exports = async (req, res) => {
  if (req.method === 'GET') {
    const s = lib.verificar((lib.lerCookies(req))[lib.ADMIN_COOKIE]);
    return lib.json(res, 200, { admin: !!(s && s.admin) });
  }
  if (req.method !== 'POST') return lib.json(res, 405, { ok: false });
  const corpo = await lib.lerCorpo(req);
  const senha = String(corpo.senha || '');
  if (!process.env.ADMIN_PASSWORD || !lib.compararSeguro(senha, process.env.ADMIN_PASSWORD)) {
    return lib.json(res, 401, { ok: false, erro: 'Senha incorreta.' });
  }
  const sessao = { v: 1, admin: true, criadoEm: Date.now() };
  res.setHeader('Set-Cookie', lib.cookieAdmin(lib.assinar(sessao), 12 * 3600));
  return lib.json(res, 200, { ok: true });
};
