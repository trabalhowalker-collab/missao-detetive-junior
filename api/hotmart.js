// POST /api/hotmart?hottok=... — webhook da Hotmart.
// Valida o hottok e trata: compra aprovada (libera e grava plano e upsell),
// reembolso e chargeback (bloqueiam o acesso) e cancelamento (bloqueia).
// Compra repetida não duplica o registro: busca por telefone ou e-mail e atualiza.
// Compra aprovada transforma acesso temporário em PERMANENTE: limpa expira_em.
// Observação: o tratamento de reembolso/chargeback aqui é operacional, para os
// eventos que a Hotmart reportar (outros meios de pagamento). No Pix não há reembolso.
const lib = require('./_lib');

// Contato do comprador: e-mail e/ou telefone normalizados.
function extrairContato(dados) {
  const comprador = (dados && (dados.buyer || dados.comprador)) || {};
  const email = lib.normalizarEmail(comprador.email || dados.email || '');
  let tel = lib.normalizarTelefone(comprador.phone || comprador.checkout_phone || comprador.phone_checkout_number || dados.telefone || dados.phone || '');
  // Telefone de 12 dígitos sem o 9 ganha o 9 apos o DDD (lib.normalizarTelefone).
  return { email: email || null, telefone: tel || null };
}

// Planos basico e completo liberam os mesmos 12 livros; a diferença é só o preço pago.
// Normaliza o nome do produto/plano que vem da Hotmart para 'basico' ou 'completo'.
function nomePlano(dados) {
  const produto = (dados && (dados.product || dados.produto)) || {};
  const nome = String(produto.name || produto.nome || dados.plano || dados.plan || 'basico').toLowerCase();
  if (nome.includes('complet')) return 'completo';
  return 'basico';
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') return lib.json(res, 405, { ok: false, erro: 'Método não permitido.' });
  const hottok = req.query.hottok || req.query.HOTTOK || '';
  if (!process.env.HOTMART_HOTTOK || !lib.compararSeguro(hottok, process.env.HOTMART_HOTTOK)) {
    return lib.json(res, 401, { ok: false, erro: 'hottok inválido.' });
  }
  const corpo = await lib.lerCorpo(req);
  const evento = String(corpo.event || corpo.evento || '').toUpperCase();
  const dados = corpo.data || corpo.dados || {};
  const sb = lib.supabase();
  if (!sb) return lib.json(res, 500, { ok: false, erro: 'Servidor sem configuração de armazenamento.' });
  const contato = extrairContato(dados);
  if (!contato.email && !contato.telefone) { lib.log400('hotmart', 'Sem telefone ou e-mail no evento.', corpo); return lib.json(res, 400, { ok: false, erro: 'Sem telefone ou e-mail no evento.' }); }
  let status = null;
  if (evento === 'PURCHASE_APPROVED' || evento === 'PURCHASE_COMPLETE' || evento === 'PURCHASE_APROVADA') status = 'pago';
  else if (evento === 'PURCHASE_REFUNDED' || evento === 'PURCHASE_REEMBOLSADA') status = 'reembolsado';
  else if (evento === 'PURCHASE_CHARGEBACK' || evento === 'PURCHASE_CANCELED' || evento === 'PURCHASE_CANCELADA') status = 'bloqueado';
  else return lib.json(res, 200, { ok: true, ignorado: true, evento });
  // Busca registro existente por telefone ou e-mail.
  let existente = null;
  if (contato.telefone) {
    const r = await sb.from('acessos').select('*').eq('telefone', contato.telefone).maybeSingle();
    existente = r.data || null;
  }
  if (!existente && contato.email) {
    const r = await sb.from('acessos').select('*').eq('email', contato.email).maybeSingle();
    existente = r.data || null;
  }
  const plano = nomePlano(dados);
  const agora = new Date().toISOString();
  // Link magico (7 dias) para mandar na mensagem de pagamento confirmado (so quando pago).
  const magico = status === 'pago' ? lib.gerarLinkMagico(lib.baseUrl(req), { tel: contato.telefone, email: contato.email, plano, tipo_acesso: 'permanente' }) : null;
  if (existente) {
    const upsells = Array.isArray(existente.upsells) ? existente.upsells.slice() : [];
    let novoPlano = existente.plano || plano;
    if (status === 'pago' && plano !== 'basico' && plano !== existente.plano && !upsells.includes(plano)) upsells.push(plano);
    const patch = { status, plano: novoPlano, upsells, origem: 'hotmart', atualizado_em: agora };
    if (status === 'pago') { patch.tipo_acesso = 'permanente'; patch.expira_em = null; }
    const { error } = await sb.from('acessos').update(patch).eq('id', existente.id);
    if (error) return lib.json(res, 500, { ok: false, erro: 'Erro ao atualizar o acesso.' });
    return lib.json(res, 200, { ok: true, evento, id: existente.id, status, ...(magico ? { link_magico: magico.link, link: magico.link } : {}) });
  }
  const { data, error } = await sb.from('acessos').insert({ telefone: contato.telefone, email: contato.email, plano, status, tipo_acesso: 'permanente', expira_em: null, upsells: [], origem: 'hotmart' }).select('id').single();
  if (error) return lib.json(res, 500, { ok: false, erro: 'Erro ao gravar o acesso.' });
  return lib.json(res, 200, { ok: true, evento, id: data.id, status, ...(magico ? { link_magico: magico.link, link: magico.link } : {}) });
};
