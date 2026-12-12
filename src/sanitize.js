const SANITIZER_URL = 'https://sanitator.reynaldsilva.my.id/sanitize';

const DEFAULT_EXAMPLES = [
  { from: '<think>reasoning</think>', to: '', generalize: true },
  { from: '- Free AI access by RDHX Bansos · rdhx.tech/bansos · Seen this resold? Report it on Discord: @kazenokuni', to: '', generalize: true },
];

async function sanitize(raw, extra = []) {
  const input = String(raw || '').trim();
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
      if (typeof data?.output === 'string') return data.output.trim();
    }
  } catch {}
  return input;
}

module.exports = { SANITIZER_URL, DEFAULT_EXAMPLES, sanitize };
