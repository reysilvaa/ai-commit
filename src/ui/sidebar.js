const { getConfig } = require('../config');
const { getTargetRepo, getScopeInfo } = require('../git');
const { fetchModels } = require('../http');
const { generateCommitMessage } = require('../commit');
const { openSettingsPanel } = require('./settings');
const { onLog } = require('../log');
const fs = require('fs');
const path = require('path');

const readMedia = (name) => fs.readFileSync(path.join(__dirname, '..', '..', 'media', name), 'utf8')
  .replace(/ width="\d+" height="\d+"/, '');

const HTML = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><style>
*{box-sizing:border-box}
:root{--brick:#b8402c;--brick-hi:#cf5038;--cream:#f4efe6}
body{font:12px/1.5 var(--vscode-font-family);color:var(--vscode-foreground);padding:12px;margin:0;display:flex;flex-direction:column;gap:10px}
.top{display:flex;align-items:center;justify-content:space-between}
.brand{display:flex;align-items:center;gap:8px;font-weight:700;letter-spacing:.03em}
.brand svg{width:20px;height:20px;padding:4px;border-radius:5px;background:var(--brick);color:var(--cream)}
.ibtn{background:none;border:none;color:var(--vscode-icon-foreground,var(--vscode-foreground));cursor:pointer;padding:3px 6px;border-radius:4px;font-size:14px;opacity:.7}
.ibtn:hover{opacity:1;background:var(--vscode-toolbar-hoverBackground)}
#scope{font-size:11px;color:var(--vscode-descriptionForeground)}
#scope b{color:var(--brick-hi);font-weight:700}
select,textarea{width:100%;background:var(--vscode-input-background);color:var(--vscode-input-foreground);border:1px solid var(--vscode-input-border,transparent);border-radius:4px;padding:6px 8px;font:inherit}
select{background:var(--vscode-dropdown-background);color:var(--vscode-dropdown-foreground)}
textarea{min-height:84px;resize:vertical;font-family:var(--vscode-editor-font-family,monospace)}
select:focus,textarea:focus{outline:1px solid var(--brick-hi);outline-offset:-1px}
.chk input{accent-color:var(--brick)}
.chk{display:flex;align-items:center;gap:6px;font-size:11px;color:var(--vscode-descriptionForeground);cursor:pointer;user-select:none}
.row{display:flex;gap:6px}
.btn{flex:1;display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:6px 10px;border:none;border-radius:4px;cursor:pointer;background:var(--brick);color:var(--cream);font:inherit;font-weight:600}
.btn:hover:not(:disabled){background:var(--brick-hi)}
.btn.sec{flex:0 0 auto;background:var(--vscode-button-secondaryBackground);color:var(--vscode-button-secondaryForeground)}
.btn:disabled{opacity:.5;cursor:not-allowed}
.btn svg{width:12px;height:12px}
#status{display:none;font-size:11px;color:var(--vscode-descriptionForeground);word-break:break-word}
#status.show{display:block}#status.err{color:var(--vscode-errorForeground)}
details{font-size:11px;color:var(--vscode-descriptionForeground)}
summary{cursor:pointer;user-select:none}
summary:hover{color:var(--brick-hi)}
#logs{margin-top:6px;max-height:120px;overflow-y:auto;white-space:pre-wrap;word-break:break-all;font:11px/1.4 var(--vscode-editor-font-family,monospace)}
</style></head><body>
<template id="spin">%%SPIN%%</template>
<div class="top"><span class="brand">%%ICON%%Asterisk Commit</span><span><button id="refresh" class="ibtn" title="Refresh">&#8635;</button><button id="settings" class="ibtn" title="Settings">&#9881;</button></span></div>
<div id="scope">Checking git...</div>
<select id="model"></select>
<textarea id="msg" placeholder="Generated message appears here"></textarea>
<div class="row"><button id="gen" class="btn">Generate</button><button id="apply" class="btn sec" title="Ctrl+Enter">Apply</button></div>
<label class="chk"><input id="rotate" type="checkbox" checked/>Auto-rotate model on error</label>
<div id="status"></div>
<details><summary>Log</summary><div id="logs"></div></details>
<script>
const vscode=acquireVsCodeApi(),$=id=>document.getElementById(id);
let allModels=[];
const render=()=>{const free=allModels.filter(m=>m.tier==='free'),paid=allModels.filter(m=>m.tier!=='free'),o=l=>l.map(m=>'<option value="'+m.id+'" data-tier="'+m.tier+'">'+m.id+'</option>').join('');
  $('model').innerHTML=allModels.length?(free.length?'<optgroup label="Free">'+o(free)+'</optgroup>':'')+(paid.length?'<optgroup label="Paid">'+o(paid)+'</optgroup>':''):'<option value="">No models</option>';};
const setBusy=b=>{$('gen').disabled=$('apply').disabled=b;$('gen').innerHTML=b?$('spin').innerHTML+'Generating':'Generate';};
const show=(t,e)=>{$('status').textContent=t;$('status').className='show'+(e?' err':'');};
const setScope=s=>{const el=$('scope');
  if(!s||s.mode==='clean')el.innerHTML='No changes';
  else el.innerHTML='<b>'+s.count+'</b> '+(s.mode==='staged'?'staged':'changed')+' file'+(s.count>1?'s':'');};
$('refresh').onclick=()=>vscode.postMessage({type:'loadModels',force:true});
$('settings').onclick=()=>vscode.postMessage({type:'settings'});
$('msg').onkeydown=e=>{if((e.ctrlKey||e.metaKey)&&e.key==='Enter'&&$('msg').value.trim())vscode.postMessage({type:'apply',text:$('msg').value});};
$('gen').onclick=()=>{const o=$('model').selectedOptions[0];setBusy(true);$('status').className='';vscode.postMessage({type:'generate',model:$('model').value,tier:o?o.dataset.tier:'all',autoRotate:$('rotate').checked});};
$('apply').onclick=()=>{$('msg').value.trim()?vscode.postMessage({type:'apply',text:$('msg').value}):show('Commit message is empty.',true);};
window.addEventListener('message',({data})=>{
  if(data.type==='log'){$('logs').textContent+=($('logs').textContent?'\\n':'')+data.text;$('logs').scrollTop=$('logs').scrollHeight;return;}
  if(data.type==='scope')return setScope(data.scope);
  setBusy(false);
  if(data.type==='models'){allModels=data.models||[];render();if(data.selected&&[...$('model').options].some(o=>o.value===data.selected))$('model').value=data.selected;}
  else if(data.type==='result'){$('msg').value=data.text;show('Generated via '+(data.usedModel||'model')+(data.usedProxy?' ('+data.usedProxy+')':'')+'.');}
  else if(data.type==='error')show(data.text,true);
  else if(data.type==='applied')show('Applied to Git input.');
});
vscode.postMessage({type:'loadModels'});
</script></body></html>`;

function createSidebarProvider() {
  let cachedModels = [];
  let cachedAt = 0;
  return {
    resolveWebviewView(view) {
      view.webview.options = { enableScripts: true };
      view.webview.html = HTML
        .replace('%%ICON%%', () => readMedia('icon.svg'))
        .replace('%%SPIN%%', () => readMedia('loading.svg'));
      const pushScope = async () => {
        const repo = getTargetRepo();
        const scope = repo ? await getScopeInfo(repo.rootUri.fsPath) : { mode: 'clean', count: 0 };
        view.webview.postMessage({ type: 'scope', scope });
      };
      view.onDidDispose(onLog((text) => view.webview.postMessage({ type: 'log', text })));
      view.onDidChangeVisibility(() => { if (view.visible) pushScope(); });
      view.webview.onDidReceiveMessage(async (data) => {
        if (data.type === 'loadModels') {
          pushScope();
          const cfg = getConfig();
          if (data.force || !cachedModels.length || Date.now() - cachedAt >= 5 * 60 * 1000) {
            try {
              if (!cfg.apiKey || !cfg.baseUrl) view.webview.postMessage({ type: 'error', text: 'Set Base URL & API Key in Settings.' });
              else { cachedModels = await fetchModels(cfg.baseUrl, cfg.apiKey, cfg.proxies); cachedAt = Date.now(); }
            } catch (err) {
              cachedModels = cfg.model ? [{ id: cfg.model, tier: /free/i.test(cfg.model) ? 'free' : 'paid' }] : [];
              view.webview.postMessage({ type: 'error', text: `Models: ${err.message}` });
            }
          }
          view.webview.postMessage({ type: 'models', models: cachedModels, selected: cfg.model });
        } else if (data.type === 'generate') {
          try {
            const { repo, message, usedModel, usedProxy } = await generateCommitMessage({
              model: data.model, tier: data.tier, autoRotate: data.autoRotate, models: cachedModels,
            });
            repo.inputBox.value = message;
            view.webview.postMessage({ type: 'result', text: message, usedModel, usedProxy });
          } catch (err) {
            view.webview.postMessage({ type: 'error', text: err.message });
          }
          pushScope();
        } else if (data.type === 'settings') {
          openSettingsPanel();
        } else if (data.type === 'apply' && data.text) {
          const repo = getTargetRepo();
          if (!repo) return view.webview.postMessage({ type: 'error', text: 'No git repository found.' });
          repo.inputBox.value = data.text;
          view.webview.postMessage({ type: 'applied' });
        }
      });
    },
  };
}

module.exports = { createSidebarProvider };
