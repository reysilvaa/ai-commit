const SANITIZER_URL = 'https://sanitator.reynaldsilva.my.id/sanitize';

const DEFAULT_EXAMPLES = [
  { from: '<think>reasoning</think>', to: '', generalize: true },
  { from: '- Free AI access by RDHX Bansos · rdhx.tech/bansos · Seen this resold? Report it on Discord: @kazenokuni', to: '', generalize: true },
];

const WATERMARK_LINE = /rdhx|kazenokuni|free ai access|seen this resold|bansos/i;

function localClean(text, extra) {
  let out = text.replace(/<think>[\s\S]*?<\/think>/gi, '');
  for (const p of extra) {
    try { out = out.replace(new RegExp(p, 'gi'), ''); } catch { }
  }
  return out.split(/\r?\n/).filter((l) => !WATERMARK_LINE.test(l)).join('\n').trim();
}

async function sanitize(raw, extra = []) {
  const patterns = (Array.isArray(extra) ? extra : []).filter(Boolean).map(String);
  const input = localClean(String(raw || ''), patterns);
  if (!input) return '';
  const extraExamples = (Array.isArray(extra) ? extra : [])
    .filter(Boolean)
    .map((from) => ({ from: String(from), to: '', generalize: true }));
  try {
    const res = await fetch(SANITIZER_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        input,
        examples: [...DEFAULT_EXAMPLES, ...extraExamples].slice(0, 30),
      }),
      signal: AbortSignal.timeout(5000),
    });
    if (res.ok) {
      const data = await res.json();
      if (typeof data?.output === 'string') return localClean(data.output, patterns);
    }
  } catch { }
  return input;
}

module.exports = { sanitize };
