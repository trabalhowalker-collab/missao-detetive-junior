// Utilidades compartilhadas das funções serverless da área de membros.
// Arquivos com underline no início NÃO viram rota na Vercel: este é só um módulo.
const crypto = require('crypto');
const { createClient } = require('@supabase/supabase-js');

const SESSION_COOKIE = 'mdj_sess';
const ADMIN_COOKIE = 'mdj_admin';
const REVALIDAR_MS = 15 * 60 * 1000; // revalida o acesso a cada 15 minutos, no máximo

// Normaliza telefone para 13 digitos (55 + DDD + 9 + numero).
// Aceita 10/11 digitos (prefixa 55) e 12 digitos sem o 9 (55 + DDD + 8 digitos),
// inserindo o 9 apos o DDD. 13 digitos sao mantidos como estao.
function normalizarTelefone(v) {
  const d = String(v == null ? '' : v).replace(/\D/g, '');
  if (d.length === 10 || d.length === 11) return '55' + d;
  if (d.length === 12 && d.startsWith('55')) return d.slice(0, 4) + '9' + d.slice(4);
  return d;
}

// Normaliza valor: aceita numero (19.90), centavos (1990 -> 19.90) e
// formato BR ("R$ 19,90" / "19,90" / "1.990,00"). Retorna numero ou null.
function normalizarValor(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) return null;
    return Number.isInteger(v) && Math.abs(v) >= 100 ? v / 100 : v;
  }
  const s = String(v).trim().replace(/R\$\s*/i, '').replace(/\s/g, '');
  if (!s) return null;
  if (/^-?\d+$/.test(s)) {
    const n = parseInt(s, 10);
    return Math.abs(n) >= 100 ? n / 100 : n;
  }
  const limpo = s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s;
  const n = parseFloat(limpo);
  return Number.isFinite(n) ? n : null;
}

// Busca um campo no corpo e em subobjetos data/dados, sob varios nomes.
function campo(corpo, ...nomes) {
  const fontes = [corpo, corpo && corpo.data, corpo && corpo.dados].filter(
    (f) => f && typeof f === 'object'
  );
  for (const f of fontes) {
    for (const nome of nomes) {
      const v = f[nome];
      if (v !== undefined && v !== null && v !== '') return v;
    }
  }
  return undefined;
}

// Registra 400 no log com APENAS as chaves recebidas (sem valores, sem token).
function log400(rota, motivo, corpo) {
  const chaves = (o) => (o && typeof o === 'object' ? Object.keys(o) : []);
  console.error(JSON.stringify({
    rota,
    erro: motivo,
    chaves: chaves(corpo),
    chavesData: chaves(corpo && corpo.data),
    chavesDados: chaves(corpo && corpo.dados),
  }));
}

// Link magico: token assinado com SESSION_SECRET (mesmo HMAC da sessao).
// Carrega telefone/e-mail, plano e tipo de acesso, e expira em `exp` (ms desde epoch).
// Validade: 7 dias para acesso pago (permanente), 12 horas para acesso gratis (temporario).
const LINK_MAGICO_PAGO_HORAS = 7 * 24;
const LINK_MAGICO_GRATIS_HORAS = 12;
function baseUrl(req) {
  const proto = String((req.headers && req.headers['x-forwarded-proto']) || 'https').split(',')[0].trim() || 'https';
  return proto + '://' + req.headers.host;
}
function gerarLinkMagico(base, dados) {
  const horas = dados.tipo_acesso === 'temporario' ? LINK_MAGICO_GRATIS_HORAS : LINK_MAGICO_PAGO_HORAS;
  const expira = Date.now() + horas * 3600 * 1000;
  const token = assinar({
    v: 1,
    tipo: 'magico',
    tel: dados.tel || dados.telefone || null,
    email: dados.email || null,
    plano: dados.plano || null,
    tipo_acesso: dados.tipo_acesso || 'permanente',
    exp: expira,
  });
  const raiz = String(base || '').replace(/\/+$/, '');
  return { link: raiz + '/?token=' + encodeURIComponent(token), expira_em: new Date(expira).toISOString(), horas };
}
// Valida um token de link magico: assinatura, tipo e validade. Retorna o payload ou null.
function validarLinkMagico(token) {
  const d = verificar(token);
  if (!d || d.tipo !== 'magico' || !d.exp || Number(d.exp) <= Date.now()) return null;
  return d;
}

function supabase() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

function json(res, status, obj) {
  res.status(status).setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(obj));
}

function lerCorpo(req) {
  return new Promise((resolve) => {
    let dados = '';
    req.on('data', (c) => { dados += c; if (dados.length > 1e6) req.destroy(); });
    req.on('end', () => { try { resolve(dados ? JSON.parse(dados) : {}); } catch (e) { resolve({}); } });
    req.on('error', () => resolve({}));
  });
}

function lerCookies(req) {
  const out = {};
  const cab = req.headers.cookie || '';
  cab.split(';').forEach((p) => {
    const i = p.indexOf('=');
    if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim());
  });
  return out;
}

function b64url(str) { return Buffer.from(str).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
function deB64url(s) { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return Buffer.from(s, 'base64'); }

// Sessão por cookie assinado (HMAC-SHA256 com SESSION_SECRET).
function assinar(dados) {
  const carga = b64url(JSON.stringify(dados));
  const sig = crypto.createHmac('sha256', process.env.SESSION_SECRET || '').update(carga).digest('hex');
  return carga + '.' + sig;
}

function verificar(token) {
  try {
    if (!token || typeof token !== 'string') return null;
    const partes = token.split('.');
    if (partes.length !== 2) return null;
    const esperado = crypto.createHmac('sha256', process.env.SESSION_SECRET || '').update(partes[0]).digest('hex');
    const a = Buffer.from(esperado);
    const b = Buffer.from(partes[1]);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    return JSON.parse(deB64url(partes[0]).toString('utf8'));
  } catch (e) { return null; }
}

function cookieComNome(nome, valor, maxAgeSeg) {
  return [nome + '=' + valor, 'Path=/', 'HttpOnly', 'SameSite=Lax', 'Secure', 'Max-Age=' + maxAgeSeg].join('; ');
}
function cookieSessao(valor, maxAgeSeg) { return cookieComNome(SESSION_COOKIE, valor, maxAgeSeg); }
function cookieAdmin(valor, maxAgeSeg) { return cookieComNome(ADMIN_COOKIE, valor, maxAgeSeg); }
function limparCookie(nome) { return nome + '=; Path=/; HttpOnly; SameSite=Lax; Secure; Max-Age=0'; }

function soDigitos(s) { return (s || '').replace(/\D/g, ''); }
function normalizarEmail(s) { return (s || '').trim().toLowerCase(); }
function ehEmail(s) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s || ''); }

function compararSeguro(a, b) {
  const x = Buffer.from(String(a || ''));
  const y = Buffer.from(String(b || ''));
  if (x.length !== y.length) return false;
  return crypto.timingSafeEqual(x, y);
}

module.exports = { supabase, json, lerCorpo, lerCookies, assinar, verificar, cookieSessao, cookieAdmin, limparCookie, soDigitos, normalizarEmail, ehEmail, compararSeguro, SESSION_COOKIE, ADMIN_COOKIE, REVALIDAR_MS, normalizarTelefone, normalizarValor, campo, log400, gerarLinkMagico, validarLinkMagico, baseUrl, LINK_MAGICO_PAGO_HORAS, LINK_MAGICO_GRATIS_HORAS };
