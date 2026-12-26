// POST /api/login — entra direto, sem senha e sem link novo, se o telefone ou e-mail estiver liberado.
// Somente LEITURA no banco: o login nunca grava nada (a prévia de link do WhatsApp não grava nada).
// Acesso temporário: se expira_em estiver no passado, o login é negado mesmo com status pago.
const lib = require('./_lib');


module.exports = async (req, res) => {
  if (req.method !== 'POST') return lib.json(res, 405, { ok: false, erro: 'Método não permitido.' });
  const corpo = await lib.lerCorpo(req);
  const entrada = String(lib.campo(corpo, 'identificador', 'telefone', 'phone', 'email', 'e-mail') || '').trim();
  if (!entrada) { lib.log400('login', 'Sem identificador.', corpo); return lib.json(res, 400, { ok: false, erro: 'Informe o telefone ou o e-mail da compra.' }); }
  const sb = lib.supabase();
  if (!sb) return lib.json(res, 500, { ok: false, erro: 'Servidor sem configuração de armazenamento.' });
  let consulta;
  if (lib.ehEmail(entrada)) {
    const email = lib.normalizarEmail(entrada);
    consulta = sb.from('acessos').select('*').eq('email', email).maybeSingle();
  } else {
    let tel = lib.normalizarTelefone(entrada);
    // Telefone de 12 dígitos sem o 9 ganha o 9 apos o DDD (lib.normalizarTelefone).
    consulta = sb.from('acessos').select('*').eq('telefone', tel).maybeSingle();
  }
  const { data, error } = await consulta;
  if (error) return lib.json(res, 500, { ok: false, erro: 'Erro ao consultar o acesso.' });
  if (!data || data.status !== 'pago') {
    return lib.json(res, 403, { ok: false, erro: 'Não encontramos esse telefone ou e-mail. Confira o número digitado e tente de novo.' });
  }
  if (data.expira_em && Date.parse(data.expira_em) <= Date.now()) {
    return lib.json(res, 403, { ok: false, erro: 'Seu acesso temporário expirou. Efetue o pagamento para liberar o acesso completo.' });
  }
  const sessao = { v: 1, id: data.id, tel: data.telefone || null, email: data.email || null, plano: data.plano || null, tipo_acesso: data.tipo_acesso || 'permanente', expira_em: data.expira_em || null, verificadoEm: Date.now() };
  res.setHeader('Set-Cookie', lib.cookieSessao(lib.assinar(sessao), 30 * 24 * 3600));
  return lib.json(res, 200, { ok: true, plano: data.plano || null, telefone: data.telefone || null, email: data.email || null, tipo_acesso: data.tipo_acesso || 'permanente', expira_em: data.expira_em || null });
};
