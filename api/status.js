// GET /api/status — diagnóstico temporário da conexão com o Supabase (sem expor segredos).
const lib = require('./_lib');

module.exports = async (req, res) => {
  const url = process.env.SUPABASE_URL || '';
  const key = process.env.SUPABASE_SERVICE_KEY || '';
  const sb = lib.supabase();
  let head = { ok: null, erro: null };
  let simples = { ok: null, erro: null, linhas: null };
  let probe = null;
  if (sb) {
    const r1 = await sb.from('acessos').select('id', { count: 'exact', head: true });
    head.ok = !r1.error;
    if (r1.error) head.erro = { message: r1.error.message, code: r1.error.code, details: r1.error.details, hint: r1.error.hint, name: r1.error.name, bruto: JSON.stringify(r1.error) };
    const r2 = await sb.from('acessos').select('id').limit(1);
    simples.ok = !r2.error;
    simples.linhas = Array.isArray(r2.data) ? r2.data.length : null;
    if (r2.error) simples.erro = { message: r2.error.message, code: r2.error.code, details: r2.error.details, hint: r2.error.hint, name: r2.error.name, bruto: JSON.stringify(r2.error) };
  }
  try {
    const r = await fetch(url.replace(/\/$/, '') + '/rest/v1/acessos?select=id&limit=1', {
      headers: { apikey: key, Authorization: 'Bearer ' + key, Accept: 'application/json' }
    });
    const texto = await r.text();
    probe = { http: r.status, corpo: texto.slice(0, 300) };
  } catch (e) {
    probe = { http: null, corpo: 'fetch falhou: ' + String((e && e.message) || e) };
  }
  lib.json(res, 200, {
    ok: true,
    storage: 'supabase',
    supabase_configurado: !!sb,
    tabela_acessos: head.ok,
    tabela_erro: head.erro ? head.erro.message : null,
    diagnostico: { head: head, simples: simples, probe_rest: probe },
    variaveis: {
      SUPABASE_URL: !!process.env.SUPABASE_URL,
      SUPABASE_SERVICE_KEY: !!process.env.SUPABASE_SERVICE_KEY,
      SESSION_SECRET: !!process.env.SESSION_SECRET,
      ADMIN_PASSWORD: !!process.env.ADMIN_PASSWORD,
      HOTMART_HOTTOK: !!process.env.HOTMART_HOTTOK
    },
    agora: new Date().toISOString()
  });
};
