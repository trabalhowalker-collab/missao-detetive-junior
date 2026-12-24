// Painel admin — leads: GET lista (busca, filtro por status e plano, totais, cache de 3 min)
// e POST ações: marcar pago, reembolsar, bloquear, excluir, editar plano/upsell, pago em lote
// e acesso temporário (12h/24h). Marcar como pago vira PERMANENTE e limpa expira_em.
// Protegido pelo cookie admin (mdj_admin). Sem ele, 401.
const lib = require('../_lib');

const CACHE_MS = 3 * 60 * 1000;
const cache = new Map();

function exigeAdmin(req) {
  const s = lib.verificar((lib.lerCookies(req))[lib.ADMIN_COOKIE]);
  return !!(s && s.admin);
}

function normalizarContato(linha) {
  let telefone = null, email = null;
  if (lib.ehEmail(linha)) email = lib.normalizarEmail(linha);
  else { let t = lib.soDigitos(linha); if (t.length === 10 || t.length === 11) t = '55' + t; telefone = t || null; }
  return { telefone, email };
}

// Expiração de um acesso temporário: agora + horas (12 ou 24). Permanente: null.
function calcularExpiracao(tipo, horas) {
  if (tipo !== 'temporario') return null;
  const h = horas === 24 ? 24 : 12;
  return new Date(Date.now() + h * 3600 * 1000).toISOString();
}

module.exports = async (req, res) => {
  if (!exigeAdmin(req)) return lib.json(res, 401, { ok: false, erro: 'Não autorizado.' });
  const sb = lib.supabase();
  if (!sb) return lib.json(res, 500, { ok: false, erro: 'Servidor sem configuração de armazenamento.' });
  if (req.method === 'GET') {
    const busca = String(req.query.busca || '').trim();
    const status = String(req.query.status || '').trim();
    const plano = String(req.query.plano || '').trim();
    const chave = JSON.stringify({ busca, status, plano });
    const hit = cache.get(chave);
    if (hit && Date.now() - hit.quando < CACHE_MS) return lib.json(res, 200, hit.dados);
    let q = sb.from('acessos').select('*').order('criado_em', { ascending: false }).limit(500);
    if (status) q = q.eq('status', status);
    if (plano) q = q.eq('plano', plano);
    if (busca) {
      const tel = lib.soDigitos(busca);
      const texto = busca.replace(/[%_]/g, '');
      if (lib.ehEmail(busca)) q = q.eq('email', lib.normalizarEmail(busca));
      else if (tel) q = q.or(`telefone.ilike.%${tel}%,email.ilike.%${texto}%`);
      else q = q.or(`email.ilike.%${texto}%,telefone.ilike.%${texto}%`);
    }
    const { data, error } = await q;
    if (error) return lib.json(res, 500, { ok: false, erro: 'Erro ao listar os leads.' });
    const { data: todos } = await sb.from('acessos').select('status');
    const totais = { leads: (todos || []).length, pagos: 0, reembolsos: 0 };
    (todos || []).forEach((r) => { if (r.status === 'pago') totais.pagos++; if (r.status === 'reembolsado') totais.reembolsos++; });
    const saida = { ok: true, totais, leads: data || [] };
    cache.set(chave, { quando: Date.now(), dados: saida });
    return lib.json(res, 200, saida);
  }
  if (req.method === 'POST') {
    const corpo = await lib.lerCorpo(req);
    const acao = String(corpo.acao || '');
    const agora = new Date().toISOString();
    cache.clear();
    if (acao === 'pago-lote') {
      const plano = String(corpo.plano || 'basico');
      const tipo = String(corpo.tipo_acesso || 'permanente') === 'temporario' ? 'temporario' : 'permanente';
      const horas = parseInt(corpo.horas, 10) === 24 ? 24 : 12;
      const expira = calcularExpiracao(tipo, horas);
      const linhas = String(corpo.itens || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
      let criados = 0, atualizados = 0, erros = 0;
      for (const linha of linhas) {
        const c = normalizarContato(linha);
        if (!c.telefone && !c.email) { erros++; continue; }
        let ex = null;
        if (c.telefone) { const r = await sb.from('acessos').select('id').eq('telefone', c.telefone).maybeSingle(); ex = r.data; }
        if (!ex && c.email) { const r = await sb.from('acessos').select('id').eq('email', c.email).maybeSingle(); ex = r.data; }
        if (ex) {
          const { error } = await sb.from('acessos').update({ status: 'pago', plano, tipo_acesso: tipo, expira_em: expira, origem: 'admin-lote', atualizado_em: agora }).eq('id', ex.id);
          if (error) erros++; else atualizados++;
        } else {
          const { error } = await sb.from('acessos').insert({ telefone: c.telefone, email: c.email, plano, status: 'pago', tipo_acesso: tipo, expira_em: expira, upsells: [], origem: 'admin-lote' });
          if (error) erros++; else criados++;
        }
      }
      return lib.json(res, 200, { ok: true, criados, atualizados, erros, total: linhas.length, tipo_acesso: tipo, expira_em: expira });
    }
    const id = String(corpo.id || '');
    if (!id) return lib.json(res, 400, { ok: false, erro: 'Informe o id do lead.' });
    if (acao === 'excluir') {
      const { error } = await sb.from('acessos').delete().eq('id', id);
      if (error) return lib.json(res, 500, { ok: false, erro: 'Erro ao excluir.' });
      return lib.json(res, 200, { ok: true });
    }
    if (acao === 'temporario') {
      const horas = parseInt(corpo.horas, 10) === 24 ? 24 : 12;
      const expira = calcularExpiracao('temporario', horas);
      const { error } = await sb.from('acessos').update({ status: 'pago', tipo_acesso: 'temporario', expira_em: expira, atualizado_em: agora }).eq('id', id);
      if (error) return lib.json(res, 500, { ok: false, erro: 'Erro ao liberar temporário.' });
      return lib.json(res, 200, { ok: true, status: 'pago', tipo_acesso: 'temporario', expira_em: expira });
    }
    if (acao === 'editar') {
      const patch = { atualizado_em: agora };
      if (corpo.plano !== undefined) patch.plano = String(corpo.plano || '');
      if (corpo.upsells !== undefined) patch.upsells = Array.isArray(corpo.upsells) ? corpo.upsells : [];
      if (corpo.tipo_acesso === 'permanente') { patch.tipo_acesso = 'permanente'; patch.expira_em = null; }
      if (corpo.tipo_acesso === 'temporario') { patch.tipo_acesso = 'temporario'; patch.expira_em = calcularExpiracao('temporario', parseInt(corpo.horas, 10)); }
      const { error } = await sb.from('acessos').update(patch).eq('id', id);
      if (error) return lib.json(res, 500, { ok: false, erro: 'Erro ao editar.' });
      return lib.json(res, 200, { ok: true });
    }
    const mapa = { pago: 'pago', reembolsar: 'reembolsado', bloquear: 'bloqueado' };
    if (!mapa[acao]) return lib.json(res, 400, { ok: false, erro: 'Ação inválida.' });
    const patch = { status: mapa[acao], atualizado_em: agora };
    if (acao === 'pago') { patch.tipo_acesso = 'permanente'; patch.expira_em = null; }
    const { error } = await sb.from('acessos').update(patch).eq('id', id);
    if (error) return lib.json(res, 500, { ok: false, erro: 'Erro ao atualizar o status.' });
    return lib.json(res, 200, { ok: true, status: mapa[acao] });
  }
  return lib.json(res, 405, { ok: false });
};
