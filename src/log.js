const listeners = new Set();
let channel;

function log(msg) {
  const time = new Date().toTimeString().slice(0, 8);
  const line = `[${time}] ${msg}`;
  try {
    if (!channel) channel = require('vscode').window.createOutputChannel('Asterisk Commit');
    channel.appendLine(line);
  } catch { }
  for (const fn of listeners) {
    try { fn(line); } catch { }
  }
}

function onLog(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

module.exports = { log, onLog };
