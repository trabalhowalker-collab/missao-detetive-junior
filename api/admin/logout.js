// POST /api/admin/logout — apaga o cookie do admin.
const lib = require('../_lib');

module.exports = async (req, res) => {
  res.setHeader('Set-Cookie', lib.limparCookie(lib.ADMIN_COOKIE));
  return lib.json(res, 200, { ok: true });
};





