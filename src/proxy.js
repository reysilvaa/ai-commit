const { execFile } = require('child_process');
const { promisify } = require('util');
const { log } = require('./log');

const exec = promisify(execFile);
const cooldowns = new Map();
const alive = new Set();
let checking = false;

async function probe(proxy, url) {
  try {
    const { stdout } = await exec('curl', [
      '-sS', '-o', '/dev/null', '-w', '%{http_code}',
      '--connect-timeout', '3', '--max-time', '4', '-x', proxy, url,
    ]);
    return Number(stdout.trim()) > 0;
  } catch {
    return false;
  }
}

async function checkProxies(proxies, baseUrl, onPruned) {
  if (checking || !Array.isArray(proxies) || !proxies.length) return;
  checking = true;
  const target = baseUrl ? `${baseUrl}/models` : 'https://1.1.1.1';
  const surviving = [];
  try {
    for (let i = 0; i < proxies.length; i += 6) {
      const batch = proxies.slice(i, i + 6);
      await Promise.all(batch.map(async (p) => {
        if (await probe(p, target)) {
          alive.add(p);
          cooldowns.delete(p);
          surviving.push(p);
        } else {
          alive.delete(p);
          cooldowns.set(p, Date.now() + 10 * 60 * 1000);
        }
      }));
    }
    const removed = proxies.length - surviving.length;
    if (removed > 0 && typeof onPruned === 'function') await onPruned(surviving);
    log(`PROXY CHECK: ${surviving.length}/${proxies.length} alive${removed ? ` (removed ${removed} dead)` : ''}`);
  } finally {
    checking = false;
  }
}

function startProxyMonitor(getConfig, onPruned, intervalMs = 5 * 60 * 1000) {
  const run = () => { const c = getConfig(); if (c.proxies.length) checkProxies(c.proxies, c.baseUrl, onPruned); };
  run();
  const id = setInterval(run, intervalMs);
  return { dispose: () => clearInterval(id) };
}

function getProxyCandidates(proxies, maxAttempts = 3) {
  if (!Array.isArray(proxies) || !proxies.length) return [''];
  const now = Date.now();
  const healthy = proxies.filter((p) => (cooldowns.get(p) || 0) <= now);
  if (!healthy.length) return ['']; // all known dead -> skip straight to direct
  const verified = healthy.filter((p) => alive.has(p));
  const pool = verified.length ? verified : healthy;
  return pool.sort(() => Math.random() - 0.5).slice(0, maxAttempts);
}

const markProxyBad = (p, ms = 5 * 60 * 1000) => { if (p) { alive.delete(p); cooldowns.set(p, Date.now() + ms); } };
const markProxyGood = (p) => { if (p) { alive.add(p); cooldowns.delete(p); } };

module.exports = { getProxyCandidates, markProxyBad, markProxyGood, checkProxies, startProxyMonitor };
