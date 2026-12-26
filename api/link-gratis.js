// Link magico gratis (12h, so o ebook de 30 atividades): POST /api/link-gratis { telefone | email }.
// Gera o token assinado e devolve o link; o registro temporario so e criado no
// primeiro uso do link, em /api/entrar, com o expira_em do token.
const lib = require('./_lib');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return lib.json(res, 405, { ok: false, erro: 'Método não permitido.' });
  const corpo = await lib.lerCorpo(req);
  const tel = lib.normalizarTelefone(lib.campo(corpo, 'telefone', 'phone', 'celular', 'whatsapp'));
  const email = lib.normalizarEmail(lib.campo(corpo, 'email', 'e-mail'));
  if (!tel && !email) return lib.json(res, 400, { ok: false, erro: 'Informe um telefone ou e-mail.' });
  if (tel && tel.length !== 13) return lib.json(res, 400, { ok: false, erro: 'Telefone inválido.' });
  if (email && !lib.ehEmail(email)) return lib.json(res, 400, { ok: false, erro: 'E-mail inválido.' });
  const magico = lib.gerarLinkMagico(lib.baseUrl(req), { tel, email, plano: 'basico', tipo_acesso: 'temporario' });
  return lib.json(res, 200, { ok: true, link_magico: magico.link, link: magico.link, telefone: tel, email, tipo_acesso: 'temporario', expira_em: magico.expira_em });
};
