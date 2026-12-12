const { getConfig } = require('./config');
const { getTargetRepo, getChanges } = require('./git');
const { fetchModels, requestCommit } = require('./http');
const { log } = require('./log');

async function generateCommitMessage(opts = {}) {
  const repo = getTargetRepo();
  if (!repo) throw new Error('No git repository found.');

  const cfg = getConfig();
  if (!cfg.apiKey) throw new Error('Set aiCommitClean.apiKey in Settings.');

  const changes = await getChanges(repo.rootUri.fsPath);
  if (!changes) throw new Error('No changes to commit.');

  const hasLangInPrompt = /language\s*:/i.test(cfg.customPrompt);
  const systemPrompt = hasLangInPrompt
    ? cfg.customPrompt
    : `${cfg.customPrompt}\nLanguage: ${cfg.language}.`;

  log(`DIFF ${changes.length} chars | proxies=${cfg.proxies.length} | prompt=${systemPrompt.slice(0, 60).replace(/\n/g, ' ')}...`);

  let models = opts.models || [];
  if (!models.length && !opts.model && !cfg.model) {
    models = await fetchModels(cfg.baseUrl, cfg.apiKey, cfg.proxies);
  }

  const configuredModel = opts.model || cfg.model;
  const pool = models
    .filter((m) => !opts.tier || opts.tier === 'all' || m.tier === opts.tier)
    .map((m) => m.id);

  let candidates = configuredModel ? [configuredModel] : [];
  if ((opts.autoRotate || !candidates.length) && pool.length) {
    candidates = configuredModel
      ? [configuredModel, ...pool.filter((id) => id !== configuredModel)]
      : pool;
  }
  if (!candidates.length) throw new Error('No models available from /models endpoint.');

  let lastErr;
  for (const model of candidates) {
    try {
      const { message, usedProxy } = await requestCommit(
        cfg.baseUrl,
        cfg.apiKey,
        model,
        systemPrompt,
        changes,
        cfg.extraWatermarkPatterns,
        cfg.proxies,
      );
      return { repo, message, usedModel: model, usedProxy };
    } catch (err) {
      if (err.status === 401 || err.status === 403 || err.status === 429) throw err;
      lastErr = err;
    }
  }
  throw lastErr || new Error('All models failed.');
}

module.exports = { generateCommitMessage };
