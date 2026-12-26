// Entrada por link magico: GET /api/entrar?token=... ou POST /api/entrar { token }.
// Valida o token assinado (lib.validarLinkMagico), busca o acesso no Supabase e
// cria a sessao (cookie mdj_sess), igual ao login. Acesso temporario usa o
// expira_em do registro e nunca e estendido pelo link; link expirado nao cria acesso.
const lib = require('./_lib');

module.exports = async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'POST') return lib.json(res, 405, { ok: false, erro: 'Método não permitido.' });
  const corpo = req.method === 'POST' ? await lib.lerCorpo(req) : {};
  const token = String((req.method === 'GET' ? req.query && req.query.token : (corpo && corpo.token) || (req.query && req.query.token)) || '');
  const dados = lib.validarLinkMagico(token);
  if (!dados) return lib.json(res, 401, { ok: false, erro: 'Link inválido ou expirado. Entre com seu telefone ou e-mail.' });
  const tel = lib.normalizarTelefone(dados.tel || '');
  const email = lib.normalizarEmail(dados.email || '');
  if (!tel && !email) return lib.json(res, 401, { ok: false, erro: 'Link inválido ou expirado. Entre com seu telefone ou e-mail.' });
  const tipoToken = dados.tipo_acesso === 'temporario' ? 'temporario' : 'permanente';
  try {
    const sb = lib.supabase();
    if (!sb) return lib.json(res, 500, { ok: false, erro: 'Servidor sem configuração de armazenamento.' });
    let registros = [];
    if (tel) {
      const r = await sb.from('acessos').select('*').eq('telefone', tel).eq('status', 'pago');
      if (r.error) throw r.error;
      registros = r.data || [];
    }
    if (registros.length === 0 && email) {
      const r = await sb.from('acessos').select('*').eq('email', email).eq('status', 'pago');
      if (r.error) throw r.error;
      registros = r.data || [];
    }
    let registro = registros[0] || null;
    if (registro && registro.tipo_acesso === 'temporario' && registro.expira_em && new Date(registro.expira_em).getTime() <= Date.now()) {
      return lib.json(res, 401, { ok: false, erro: 'Seu acesso gratuito expirou. Faça o pagamento para liberar os livros.' });
    }
    if (!registro && tipoToken === 'temporario') {
      // Primeiro uso do link gratis: cria o acesso temporario de 12h com o
      // expira_em do token, sem estender um acesso ja existente.
      const expira = dados.exp ? new Date(Number(dados.exp)).toISOString() : new Date(Date.now() + 12 * 3600 * 1000).toISOString();
      const r = await sb.from('acessos').insert({
        telefone: tel || null,
        email: email || null,
        plano: dados.plano || 'basico',
        status: 'pago',
        tipo_acesso: 'temporario',
        expira_em: expira,
        upsells: [],
        origem: 'link-magico-gratis',
      }).select('id').single();
      if (r.error) throw r.error;
      registro = { id: r.data.id, telefone: tel, email, plano: dados.plano || 'basico', tipo_acesso: 'temporario', expira_em: expira };
    }
    if (!registro) return lib.json(res, 401, { ok: false, erro: 'Não encontramos esse telefone ou e-mail. Entre com seu telefone ou e-mail.' });
    const sessao = {
      v: 1,
      id: registro.id,
      tel: registro.telefone || tel,
      email: registro.email || email,
      plano: registro.plano,
      tipo_acesso: registro.tipo_acesso,
      expira_em: registro.expira_em || null,
      verificadoEm: Date.now(),
    };
    res.setHeader('Set-Cookie', lib.cookieSessao(lib.assinar(sessao), 30 * 24 * 3600));
    return lib.json(res, 200, {
      ok: true,
      plano: sessao.plano,
      telefone: sessao.tel,
      email: sessao.email,
      tipo_acesso: sessao.tipo_acesso,
      expira_em: sessao.expira_em,
    });
  } catch (e) {
    return lib.json(res, 500, { ok: false, erro: 'Não foi possível entrar agora. Tente novamente.' });
  }
};
