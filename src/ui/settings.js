const vscode = require('vscode');
const { DEFAULT_PROMPT, getConfig, saveConfig, saveProxies } = require('../config');
const { checkProxies } = require('../proxy');

let panel;

function openSettingsPanel() {
  if (panel) return panel.reveal();
  panel = vscode.window.createWebviewPanel('aiCommitCleanSettings', 'Asterisk Commit Settings', vscode.ViewColumn.One, { enableScripts: true });
  panel.onDidDispose(() => { panel = undefined; });

  panel.webview.onDidReceiveMessage(async (msg) => {
    if (msg.type === 'ready') {
      const cfg = getConfig();
      panel.webview.postMessage({
        type: 'init',
        defaultPrompt: DEFAULT_PROMPT,
        cfg: { ...cfg, extraWatermarkPatterns: cfg.extraWatermarkPatterns.join('\n'), proxies: cfg.proxies.join('\n') },
      });
    } else if (msg.type === 'save') {
      await saveConfig(msg.cfg || {});
      const cfg = getConfig();
      if (cfg.proxies.length) {
        checkProxies(cfg.proxies, cfg.baseUrl, async (surviving) => {
          await saveProxies(surviving);
          if (panel) panel.webview.postMessage({ type: 'proxies', value: surviving.join('\n') });
        });
      }
      panel.webview.postMessage({ type: 'saved' });
    }
  });

  panel.webview.html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><style>
body{font:13px var(--vscode-font-family);color:var(--vscode-foreground);padding:16px;max-width:640px}
label{display:block;margin:12px 0 4px;font-size:12px;font-weight:600}
input,textarea{width:100%;box-sizing:border-box;padding:6px 8px;background:var(--vscode-input-background);color:var(--vscode-input-foreground);border:1px solid var(--vscode-input-border,transparent);font:inherit}
textarea{min-height:72px;resize:vertical;font-family:monospace}
.row{display:flex;align-items:center;gap:10px;margin-top:16px}
h2{margin:0 0 4px;font-size:16px;border-left:4px solid #b8402c;padding-left:10px}
input:focus,textarea:focus{outline:1px solid #cf5038;outline-offset:-1px}
button{padding:6px 14px;background:#b8402c;color:#f4efe6;border:none;border-radius:3px;font-weight:600;cursor:pointer}button:hover{background:#cf5038}
#reset{float:right;padding:2px 8px;font-size:11px}#status{font-size:12px;color:var(--vscode-testing-iconPassed,#4caf50)}
</style></head><body>
<h2>Asterisk Commit Settings</h2>
<label>Base URL</label><input id="baseUrl"/>
<label>API Key</label><input id="apiKey" type="password"/>
<label>Model (kosong = auto-pick)</label><input id="model"/>
<label>Language</label><input id="language"/>
<label>System Prompt & Rules <button id="reset" type="button">Reset Default</button></label><textarea id="customPrompt" style="min-height:130px"></textarea>
<label>Proxies (1 per baris)</label><textarea id="proxies"></textarea>
<label>Extra Watermark Patterns (1 regex per baris)</label><textarea id="extraWatermarkPatterns"></textarea>
<div class="row"><button id="save">Save</button><span id="status"></span></div>
<script>
const vscode=acquireVsCodeApi(),$=id=>document.getElementById(id);
const fields=['baseUrl','apiKey','model','language','customPrompt','proxies','extraWatermarkPatterns'];
let defPrompt='';
window.addEventListener('message',({data})=>{
  if(data.type==='init'){defPrompt=data.defaultPrompt||'';fields.forEach(f=>$(f).value=data.cfg[f]??'');}
  if(data.type==='proxies')$('proxies').value=data.value??'';
  if(data.type==='saved'){$('status').textContent='Saved âœ“';setTimeout(()=>$('status').textContent='',2000);}
});
$('reset').onclick=()=>{if(defPrompt)$('customPrompt').value=defPrompt;};
$('save').onclick=()=>vscode.postMessage({type:'save',cfg:Object.fromEntries(fields.map(f=>[f,$(f).value]))});
vscode.postMessage({type:'ready'});
</script></body></html>`;
}

module.exports = { openSettingsPanel };
