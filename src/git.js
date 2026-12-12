const vscode = require('vscode');
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');

const exec = promisify(execFile);
const EXCLUDES = [':(exclude)*lock*', ':(exclude)*.min.*', ':(exclude)*.map', ':(exclude)*.vsix', ':(exclude)*.svg'];
const NOISE_RE = /lock|\.min\.|\.map$|\.vsix$|\.png$|\.jpg$|\.webp$|\.svg$/i;
const MAX_DIFF_CHARS = 16000;

const runGit = (cwd, args) => exec('git', args, { cwd, maxBuffer: 4 * 1024 * 1024 }).then((r) => r.stdout, () => '');
const linesOf = (s) => s.split('\n').map((x) => x.trim()).filter(Boolean);

function getTargetRepo() {
  const repos = vscode.extensions.getExtension('vscode.git')?.exports?.getAPI(1)?.repositories || [];
  const active = vscode.window.activeTextEditor?.document?.uri?.fsPath;
  return (active && repos.find((r) => active.startsWith(r.rootUri.fsPath))) || repos[0];
}

async function getScopeInfo(cwd) {
  const staged = linesOf(await runGit(cwd, ['diff', '--cached', '--name-only']));
  if (staged.length) return { mode: 'staged', count: staged.length };
  const [unstaged, untracked] = await Promise.all([
    runGit(cwd, ['diff', '--name-only']),
    runGit(cwd, ['ls-files', '--others', '--exclude-standard']),
  ]);
  const count = new Set([...linesOf(unstaged), ...linesOf(untracked)]).size;
  return { mode: count ? 'all' : 'clean', count };
}

function clampLines(text, limit) {
  if (text.length <= limit) return text;
  const cut = text.lastIndexOf('\n', limit);
  const kept = text.slice(0, cut > 150 ? cut : limit);
  return `${kept}\n... (${text.slice(kept.length).split('\n').length} lines truncated)`;
}

function formatBudgetedDiff(rawDiff, budget = MAX_DIFF_CHARS) {
  const chunks = rawDiff.split(/^diff --git /m).filter((s) => s.trim()).map((p) => {
    const lines = p.split('\n');
    const m = (lines[0] || '').match(/^a\/(.+?)\s+b\/(.+)$/);
    return { file: m ? m[2] : lines[0].trim(), body: lines.filter((l) => /^(@@|[+-](?![+-]{2})| )/.test(l)).join('\n').trim() };
  }).filter((c) => c.body);

  let rem = budget;
  return chunks.map((c, i) => {
    const block = `### ${c.file}\n${clampLines(c.body, Math.max(400, Math.floor(rem / (chunks.length - i))))}`;
    rem = Math.max(0, rem - block.length);
    return block;
  }).join('\n\n');
}

function readUntracked(cwd, files, budget = 4000) {
  const valid = files.filter((f) => !NOISE_RE.test(f));
  let rem = budget;
  return valid.map((rel, i) => {
    if (rem <= 100) return '';
    const share = Math.max(300, Math.floor(rem / (valid.length - i)));
    try {
      const buf = fs.readFileSync(path.join(cwd, rel));
      if (buf.includes(0)) return '';
      const text = clampLines(buf.toString('utf8', 0, Math.min(buf.length, share + 200)).trim(), share);
      if (!text) return '';
      const block = `### [NEW] ${rel}\n${text}`;
      rem -= block.length;
      return block;
    } catch { return ''; }
  }).filter(Boolean).join('\n\n');
}

async function getChanges(cwd) {
  const base = ['diff', '--no-color', '--no-ext-diff', '-U2'];
  const stagedFiles = linesOf(await runGit(cwd, ['diff', '--cached', '--name-only']));
  if (stagedFiles.length) {
    const [staged, ns, stat] = await Promise.all([
      runGit(cwd, [...base, '--cached', '--', '.', ...EXCLUDES]),
      runGit(cwd, ['diff', '--cached', '--name-status', '--no-color']),
      runGit(cwd, ['diff', '--cached', '--stat', '--no-color']),
    ]);
    const diff = formatBudgetedDiff(staged);
    return [
      `## Scope\nSTAGED (${stagedFiles.length} files)`,
      `## Changed Files\n${ns.trim()}\n\n${stat.trim()}`,
      diff && `## Diff by File\n${diff}`,
    ].filter(Boolean).join('\n\n');
  }

  const [unstaged, ns, stat, rawNew] = await Promise.all([
    runGit(cwd, [...base, '--', '.', ...EXCLUDES]),
    runGit(cwd, ['diff', '--name-status', '--no-color']),
    runGit(cwd, ['diff', '--stat', '--no-color']),
    runGit(cwd, ['ls-files', '--others', '--exclude-standard']),
  ]);
  const newFiles = linesOf(rawNew);
  const diff = formatBudgetedDiff(unstaged, MAX_DIFF_CHARS - (newFiles.length ? 4000 : 0));
  const untracked = newFiles.length ? readUntracked(cwd, newFiles) : '';
  if (!diff && !untracked && !ns.trim()) return '';

  return [
    '## Scope\nALL WORKING TREE CHANGES (no staged files)',
    (ns.trim() || stat.trim()) && `## Changed Files\n${[ns.trim(), stat.trim()].filter(Boolean).join('\n\n')}`,
    newFiles.length && `## New Files\n${newFiles.slice(0, 30).join('\n')}`,
    diff && `## Diff by File\n${diff}`,
    untracked && `## New File Contents\n${untracked}`,
  ].filter(Boolean).join('\n\n');
}

module.exports = { getTargetRepo, getScopeInfo, getChanges, formatBudgetedDiff };
