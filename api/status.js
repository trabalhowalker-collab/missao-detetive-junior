// GET /api/status — mostra se o armazenamento é o Supabase (sem expor segredos).
const lib = require('./_lib');

module.exports = async (req, res) => {
  const sb = lib.supabase();
  let tabelaOk = null;
  let tabelaErro = null;
  if (sb) {
    const { error } = await sb.from('acessos').select('id', { count: 'exact', head: true });
    tabelaOk = !error;
    if (error) tabelaErro = error.message;
  }
  lib.json(res, 200, {
    ok: true,
    storage: 'supabase',
    supabase_configurado: !!sb,
    tabela_acessos: tabelaOk,
    tabela_erro: tabelaErro,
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
