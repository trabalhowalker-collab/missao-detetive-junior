// GET /api/me — valida o cookie de sessão e revalida o acesso no Supabase a cada 15 minutos.
// Um reembolso derruba o acesso na próxima verificação.
const lib = require('./_lib');

module.exports = async (req, res) => {
  const sessao = lib.verificar((lib.lerCookies(req))[lib.SESSION_COOKIE]);
  if (!sessao || !sessao.id) {
    res.setHeader('Set-Cookie', lib.limparCookie(lib.SESSION_COOKIE));
    return lib.json(res, 401, { ok: false, erro: 'Sessão inválida. Entre novamente.' });
  }
  // Dentro da janela de 15 minutos, confia no cookie e poupa leituras do banco.
  if (Date.now() - (sessao.verificadoEm || 0) < lib.REVALIDAR_MS) {
    return lib.json(res, 200, { ok: true, plano: sessao.plano || null, telefone: sessao.tel || null, email: sessao.email || null });
  }
  const sb = lib.supabase();
  if (!sb) return lib.json(res, 500, { ok: false, erro: 'Servidor sem configuração de armazenamento.' });
  const { data, error } = await sb.from('acessos').select('*').eq('id', sessao.id).maybeSingle();
  if (error || !data || data.status !== 'pago') {
    res.setHeader('Set-Cookie', lib.limparCookie(lib.SESSION_COOKIE));
    return lib.json(res, 401, { ok: false, erro: 'Seu acesso foi revogado. Fale com o responsável.' });
  }
  const nova = { v: 1, id: data.id, tel: data.telefone || null, email: data.email || null, plano: data.plano || null, verificadoEm: Date.now() };
  res.setHeader('Set-Cookie', lib.cookieSessao(lib.assinar(nova), 30 * 24 * 3600));
  return lib.json(res, 200, { ok: true, plano: data.plano || null, telefone: data.telefone || null, email: data.email || null });
};
