const vscode = require('vscode');

const SECTION = 'aiCommitClean';
const DEFAULT_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'application/json',
};
const DEFAULT_PROMPT = [
  'Write a concise 1-line Conventional Commit message (e.g. feat(scope): description) based strictly on the provided git diff.',
  'Rules:',
  '- Pick exact type (feat/fix/refactor/perf/chore/docs/test) and scope from the changed files.',
  '- Describe WHAT changed and WHY, never mention unchanged or unrelated files.',
  '- Output ONLY the commit message: no quotes, no markdown, no explanation.',
].join('\n');

const toList = (v) => (Array.isArray(v) ? v : String(v || '').split('\n')).map((x) => String(x || '').trim()).filter(Boolean);
const norm = (raw) => ({
  baseUrl: String(raw.baseUrl || '').trim().replace(/\/+$/, ''),
  apiKey: String(raw.apiKey || '').trim(),
  model: String(raw.model || '').trim(),
  language: String(raw.language || '').trim() || 'Indonesian',
  customPrompt: String(raw.customPrompt || '').trim() || DEFAULT_PROMPT,
  extraWatermarkPatterns: toList(raw.extraWatermarkPatterns),
  proxies: toList(raw.proxies),
});

function getConfig() {
  const c = vscode.workspace.getConfiguration(SECTION);
  return norm({
    baseUrl: c.get('baseUrl'), apiKey: c.get('apiKey'), model: c.get('model'),
    language: c.get('language'), customPrompt: c.get('customPrompt'),
    extraWatermarkPatterns: c.get('extraWatermarkPatterns'), proxies: c.get('proxies'),
  });
}

async function saveConfig(raw) {
  const c = vscode.workspace.getConfiguration(SECTION);
  for (const [k, v] of Object.entries(norm(raw))) await c.update(k, v, vscode.ConfigurationTarget.Global);
}

async function saveProxies(list) {
  await vscode.workspace.getConfiguration(SECTION).update('proxies', toList(list), vscode.ConfigurationTarget.Global);
}

module.exports = { DEFAULT_HEADERS, DEFAULT_PROMPT, getConfig, saveConfig, saveProxies };
