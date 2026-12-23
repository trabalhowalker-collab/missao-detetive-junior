// Utilidades compartilhadas das funções serverless da área de membros.
// Arquivos com underline no início NÃO viram rota na Vercel: este é só um módulo.
const crypto = require('crypto');
const { createClient } = require('@supabase/supabase-js');

const SESSION_COOKIE = 'mdj_sess';
const ADMIN_COOKIE = 'mdj_admin';
const REVALIDAR_MS = 15 * 60 * 1000; // revalida o acesso a cada 15 minutos, no máximo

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

module.exports = { supabase, json, lerCorpo, lerCookies, assinar, verificar, cookieSessao, cookieAdmin, limparCookie, soDigitos, normalizarEmail, ehEmail, compararSeguro, SESSION_COOKIE, ADMIN_COOKIE, REVALIDAR_MS };
