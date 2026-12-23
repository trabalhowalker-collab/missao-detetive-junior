// POST /api/logout — apaga o cookie de sessão.
const lib = require('./_lib');

module.exports = async (req, res) => {
  res.setHeader('Set-Cookie', lib.limparCookie(lib.SESSION_COOKIE));
  return lib.json(res, 200, { ok: true });
};





