const { execFile } = require('child_process');
const { promisify } = require('util');
const { DEFAULT_HEADERS } = require('./config');
const { sanitize } = require('./sanitize');
const { getProxyCandidates, markProxyBad, markProxyGood } = require('./proxy');
const { log } = require('./log');

const exec = promisify(execFile);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const mask = (p) => (p ? String(p).replace(/\/\/[^@/]+@/, '//***@') : 'direct');
const errText = (e) => String(e.stderr || e.message || e).replace(/Bearer\s+\S+/gi, 'Bearer ***').trim().split('\n')[0];
const shouldRotate = (s) => s === 0 || s === 403 || s === 407 || s === 429 || s >= 500;

async function singleReq(url, { method = 'GET', headers = {}, body, timeoutMs = 20000, proxy = '' } = {}) {
  const h = { ...DEFAULT_HEADERS, ...headers };
  if (!proxy) {
    const res = await fetch(url, { method, headers: h, body, signal: AbortSignal.timeout(timeoutMs) });
    return { ok: res.ok, status: res.status, text: await res.text(), proxy: '' };
  }
  const args = ['-sS', '-w', '\n%{http_code}', '--connect-timeout', '4', '--max-time', String(Math.ceil(timeoutMs / 1000)), '-x', proxy, '-X', method];
  for (const [k, v] of Object.entries(h)) args.push('-H', `${k}: ${v}`);
  if (body !== undefined) args.push('-d', body);
  const { stdout } = await exec('curl', [...args, url], { maxBuffer: 2 * 1024 * 1024 });
  const i = stdout.lastIndexOf('\n');
  const status = Number(i >= 0 ? stdout.slice(i + 1).trim() : 0);
  return { ok: status >= 200 && status < 300, status, text: i >= 0 ? stdout.slice(0, i) : stdout, proxy };
}

async function httpRequest(url, { proxies = [], ...opts } = {}) {
  const cands = getProxyCandidates(proxies);
  const hasProxy = cands[0] !== '';
  const attempts = hasProxy ? [...cands, ''] : ['', ''];
  const pathUrl = url.replace(/^https?:\/\/[^/]+/, '');

  let lastRes, lastErr;
  for (let i = 0; i < attempts.length; i++) {
    const proxy = attempts[i];
    const tag = mask(proxy);
    const t0 = Date.now();
    try {
      if (hasProxy && !proxy) log(`FALLBACK direct (all proxies failed)`);
      log(`REQ ${opts.method || 'GET'} ${pathUrl} (${tag})`);
      const res = await singleReq(url, { ...opts, proxy });
      log(`RES ${res.status} (${tag}, ${Date.now() - t0}ms)`);
      if (res.ok) { markProxyGood(proxy); return res; }
      lastRes = res;
      if (proxy && shouldRotate(res.status)) {
        const cd = res.status === 403 ? 15 * 60 * 1000 : 5 * 60 * 1000;
        markProxyBad(proxy, cd);
        log(`COOLDOWN ${tag} ${cd / 60000}m (HTTP ${res.status})`);
      } else if (!proxy && (res.status === 429 || res.status >= 500)) {
        log(`RETRY direct (HTTP ${res.status})`);
      } else return res;
    } catch (err) {
      const msg = errText(err);
      lastErr = new Error(msg);
      if (proxy) { markProxyBad(proxy); log(`ERR ${tag}: ${msg} -> cooldown 5m`); }
      else if (err.name !== 'TimeoutError' && err.name !== 'AbortError') { log(`ERR direct: ${msg}`); throw lastErr; }
    }
    if (i < attempts.length - 1) await sleep(400 * (i + 1) + Math.floor(Math.random() * 400));
  }
  if (lastRes) return lastRes;
  throw lastErr || new Error('Request failed.');
}

async function fetchModels(baseUrl, apiKey, proxies) {
  const res = await httpRequest(`${baseUrl}/models`, { timeoutMs: 10000, proxies, headers: { Authorization: `Bearer ${apiKey}` } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const list = JSON.parse(res.text)?.data;
  return (Array.isArray(list) ? list : []).map((m) => m?.id).filter(Boolean).sort((a, b) => a.localeCompare(b))
    .map((id) => ({ id, tier: /free/i.test(id) ? 'free' : 'paid' }));
}

async function requestCommit(baseUrl, apiKey, model, systemPrompt, changes, extraPatterns, proxies) {
  try {
    const res = await httpRequest(`${baseUrl}/chat/completions`, {
      method: 'POST', timeoutMs: 20000, proxies,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model, temperature: 0.2,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: `Follow the system instructions strictly.\n\n${changes}` },
        ],
      }),
    });
    if (!res.ok) { const e = new Error(`HTTP ${res.status}: ${res.text.slice(0, 200)}`); e.status = res.status; throw e; }
    const message = await sanitize(JSON.parse(res.text)?.choices?.[0]?.message?.content, extraPatterns);
    if (!message) throw new Error('Empty commit message.');
    return { message, usedProxy: mask(res.proxy) };
  } catch (err) {
    if (err.name === 'TimeoutError' || err.name === 'AbortError') throw new Error('Request timeout (20s)');
    throw err;
  }
}

module.exports = { httpRequest, fetchModels, requestCommit };
