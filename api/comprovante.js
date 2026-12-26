// POST /api/comprovante?token=... — webhook do validador de comprovante (Robychat).
// A Robychat chama quando a IA confirma o pagamento por comprovante (Pix).
// Recebe {telefone, valor, plano} e libera o acesso PERMANENTE, criando o
// registro se não existir. Chamada repetida não duplica o registro.
// Token: variável de ambiente COMPROVANTE_SECRET (segredo próprio, diferente
// do hottok da Hotmart). Aceito na query (?token=...), no cabeçalho
// x-comprovante-token ou no corpo {token}.
// Valor aceito: 14.90 (basico) ou 19.90 (completo). O plano pode vir no corpo
// ou ser derivado do valor.
const lib = require('./_lib');

// Valor normalizado por lib.normalizarValor (aceita R$ 19,90, 19,90 e centavos).

function normalizarPlano(p, valor) {
  const s = String(p || '').toLowerCase();
  if (s.includes('complet')) return 'completo';
  if (s.includes('basic')) return 'basico';
  if (valor === 19.9) return 'completo';
  if (valor === 14.9) return 'basico';
  return null;
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') return lib.json(res, 405, { ok: false, erro: 'Método não permitido.' });
  const corpo = await lib.lerCorpo(req);
  const token = req.query.token || req.query.TOKEN || req.headers['x-comprovante-token'] || corpo.token || '';
  if (!process.env.COMPROVANTE_SECRET || !lib.compararSeguro(String(token), process.env.COMPROVANTE_SECRET)) {
    return lib.json(res, 401, { ok: false, erro: 'token inválido.' });
  }
  const sb = lib.supabase();
  if (!sb) return lib.json(res, 500, { ok: false, erro: 'Servidor sem configuração de armazenamento.' });
  let telefone = lib.normalizarTelefone(lib.campo(corpo, 'telefone', 'phone', 'celular', 'whatsapp'));
  // Telefone de 12 dígitos sem o 9 ganha o 9 apos o DDD (lib.normalizarTelefone).
  if (!telefone) { lib.log400('comprovante', 'Telefone inválido.', corpo); return lib.json(res, 400, { ok: false, erro: 'Telefone inválido.' }); }
  const valor = lib.normalizarValor(lib.campo(corpo, 'valor', 'value', 'preco', 'price'));
  if (valor !== 14.9 && valor !== 19.9) { lib.log400('comprovante', 'Valor inválido.', corpo); return lib.json(res, 400, { ok: false, erro: 'Valor inválido. Use 14.90 ou 19.90.' }); }
  const plano = normalizarPlano(lib.campo(corpo, 'plano', 'plan', 'produto', 'product'), valor);
  if (!plano) { lib.log400('comprovante', 'Plano inválido.', corpo); return lib.json(res, 400, { ok: false, erro: 'Plano inválido.' }); }
  const email = lib.normalizarEmail(lib.campo(corpo, 'email', 'e-mail') || '') || null;
  // Busca registro existente por telefone (ou e-mail, se informado).
  let existente = null;
  const r1 = await sb.from('acessos').select('*').eq('telefone', telefone).maybeSingle();
  existente = r1.data || null;
  if (!existente && email) {
    const r2 = await sb.from('acessos').select('*').eq('email', email).maybeSingle();
    existente = r2.data || null;
  }
  // Link magico (7 dias) para a Robychat mandar na mensagem de pagamento confirmado.
  const magico = lib.gerarLinkMagico(lib.baseUrl(req), { tel: telefone, email, plano, tipo_acesso: 'permanente' });
  const agora = new Date().toISOString();
  if (existente) {
    // Pagamento confirmado vira PERMANENTE: limpa expira_em (mesma regra do webhook Hotmart).
    const patch = { status: 'pago', tipo_acesso: 'permanente', expira_em: null, plano, atualizado_em: agora, origem: 'comprovante-robychat' };
    if (telefone && existente.telefone !== telefone) patch.telefone = telefone;
    const { error } = await sb.from('acessos').update(patch).eq('id', existente.id);
    if (error) return lib.json(res, 500, { ok: false, erro: 'Erro ao atualizar o acesso.' });
    return lib.json(res, 200, { ok: true, id: existente.id, telefone, plano, tipo_acesso: 'permanente', criado: false, link_magico: magico.link, link: magico.link });
  }
  const { data, error } = await sb.from('acessos').insert({ telefone, email, plano, status: 'pago', tipo_acesso: 'permanente', expira_em: null, upsells: [], origem: 'comprovante-robychat' }).select('id').single();
  if (error) return lib.json(res, 500, { ok: false, erro: 'Erro ao gravar o acesso.' });
  return lib.json(res, 200, { ok: true, id: data.id, telefone, plano, tipo_acesso: 'permanente', criado: true, link_magico: magico.link, link: magico.link });
};
