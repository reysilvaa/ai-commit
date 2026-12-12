const { getConfig } = require('../config');
const { getTargetRepo, getScopeInfo } = require('../git');
const { fetchModels } = require('../http');
const { generateCommitMessage } = require('../commit');
const { openSettingsPanel } = require('./settings');
const { onLog } = require('../log');

const HTML = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><style>
*{box-sizing:border-box}
body{font:12px/1.45 var(--vscode-font-family);color:var(--vscode-foreground);padding:12px;margin:0}
.bar,.row,.head{display:flex;align-items:center;justify-content:space-between;gap:6px}
.bar{margin-bottom:10px}.title{font-size:11px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;opacity:.85}
.pill{display:inline-flex;align-items:center;gap:5px;padding:3px 8px;border-radius:999px;font-size:11px;font-weight:600;margin-bottom:10px;background:var(--vscode-badge-background);color:var(--vscode-badge-foreground)}
.pill.staged{background:var(--vscode-gitDecoration-addedResourceForeground,#2e7d32);color:#fff}
.pill.clean{opacity:.55}
.card{padding:8px;border-radius:6px;background:var(--vscode-sideBarSectionHeader-background,rgba(128,128,128,.08));border:1px solid var(--vscode-panel-border,rgba(128,128,128,.2));margin-bottom:10px}
.grid{display:grid;grid-template-columns:76px 1fr;gap:6px;margin-bottom:8px}
select,textarea{width:100%;background:var(--vscode-input-background);color:var(--vscode-input-foreground);border:1px solid var(--vscode-input-border,rgba(128,128,128,.25));border-radius:4px;padding:6px 8px;font:inherit}
select{background:var(--vscode-dropdown-background);color:var(--vscode-dropdown-foreground)}
textarea{min-height:92px;resize:vertical;font-family:var(--vscode-editor-font-family,monospace);line-height:1.45}
select:focus,textarea:focus{outline:1px solid var(--vscode-focusBorder)}
.chk{display:flex;align-items:center;gap:6px;font-size:11.5px;color:var(--vscode-descriptionForeground);cursor:pointer;user-select:none}
.btn{flex:1;padding:7px 10px;border:none;border-radius:4px;cursor:pointer;background:var(--vscode-button-background);color:var(--vscode-button-foreground);font:inherit;font-weight:600;transition:opacity .12s}
.btn:hover:not(:disabled){background:var(--vscode-button-hoverBackground)}
.btn.sec{background:var(--vscode-button-secondaryBackground);color:var(--vscode-button-secondaryForeground)}
.btn.sec:hover:not(:disabled){background:var(--vscode-button-secondaryHoverBackground)}
.btn:disabled{opacity:.5;cursor:not-allowed}
.ibtn,.link{background:none;border:none;color:var(--vscode-foreground);cursor:pointer;padding:3px 6px;border-radius:4px;font-size:13px}
.ibtn:hover{background:var(--vscode-toolbar-hoverBackground)}
.link{color:var(--vscode-textLink-foreground);font-size:11px;padding:0}
.status{display:none;margin-top:8px;padding:7px 9px;border-radius:4px;border-left:3px solid var(--vscode-textLink-foreground);background:var(--vscode-textBlockQuote-background,rgba(128,128,128,.12));word-break:break-word;font-size:11.5px}
.status.show{display:block}.status.err{border-left-color:var(--vscode-errorForeground);color:var(--vscode-errorForeground);background:var(--vscode-inputValidation-errorBackground,rgba(255,0,0,.1))}
.logs{max-height:140px;overflow-y:auto;padding:7px 8px;border-radius:4px;font:11px/1.4 var(--vscode-editor-font-family,monospace);white-space:pre-wrap;word-break:break-all;background:var(--vscode-terminal-background,var(--vscode-input-background));color:var(--vscode-descriptionForeground);border:1px solid var(--vscode-panel-border,rgba(128,128,128,.2))}
.head{margin:10px 0 4px;font-size:11px;font-weight:600;color:var(--vscode-descriptionForeground)}
</style></head><body>
<div class="bar"><span class="title">AI Commit Clean</span><div><button id="refresh" class="ibtn" title="Refresh Models & Scope">↻</button><button id="settings" class="ibtn" title="Settings">⚙</button></div></div>
<div id="scope" class="pill">Checking git...</div>
<div class="card">
  <div class="grid"><select id="tier"><option value="free">Free</option><option value="paid">Paid</option><option value="all">All</option></select><select id="model"></select></div>
  <label class="chk"><input id="rotate" type="checkbox" checked/>Auto-rotate model on error</label>
</div>
<div class="head" style="margin-top:0"><label for="msg">Commit Message</label><span id="count">0 chars</span></div>
<textarea id="msg" placeholder="Click Generate to analyze git diff..."></textarea>
<div class="row" style="margin-top:8px"><button id="gen" class="btn">Generate</button><button id="apply" class="btn sec" title="Ctrl+Enter">Apply to Git</button></div>
<div id="status" class="status"></div>
<div class="head"><span>Activity Log</span><button id="clearLog" class="link" type="button">Clear</button></div>
<div id="logs" class="logs"></div>
<script>
const vscode=acquireVsCodeApi(),$=id=>document.getElementById(id);
let allModels=[];
const render=()=>{const t=$('tier').value,l=allModels.filter(m=>t==='all'||m.tier===t);$('model').innerHTML=l.length?l.map(m=>'<option value="'+m.id+'">'+m.id+'</option>').join(''):'<option value="">No models</option>';};
const setBusy=b=>{$('gen').disabled=$('apply').disabled=b;$('gen').textContent=b?'Generating...':'Generate';};
const show=(t,e)=>{$('status').textContent=t;$('status').className='status show'+(e?' err':'');};
const setScope=s=>{
  const el=$('scope');
  if(!s||s.mode==='clean'){el.className='pill clean';el.textContent='● Clean (0 changes)';}
  else if(s.mode==='staged'){el.className='pill staged';el.textContent='● STAGED ('+s.count+' file'+(s.count>1?'s':'')+')';}
  else{el.className='pill';el.textContent='● ALL CHANGES ('+s.count+' file'+(s.count>1?'s':'')+')';}
};
$('tier').onchange=render;
$('refresh').onclick=()=>vscode.postMessage({type:'loadModels',force:true});
$('settings').onclick=()=>vscode.postMessage({type:'settings'});
$('clearLog').onclick=()=>$('logs').textContent='';
$('msg').oninput=()=>$('count').textContent=$('msg').value.length+' chars';
$('msg').onkeydown=e=>{if((e.ctrlKey||e.metaKey)&&e.key==='Enter'&&$('msg').value.trim())vscode.postMessage({type:'apply',text:$('msg').value});};
$('gen').onclick=()=>{setBusy(true);$('status').className='status';vscode.postMessage({type:'generate',model:$('model').value,tier:$('tier').value,autoRotate:$('rotate').checked});};
$('apply').onclick=()=>{$('msg').value.trim()?vscode.postMessage({type:'apply',text:$('msg').value}):show('Commit message is empty.',true);};
window.addEventListener('message',({data})=>{
  if(data.type==='log'){$('logs').textContent+=($('logs').textContent?'\\n':'')+data.text;$('logs').scrollTop=$('logs').scrollHeight;return;}
  if(data.type==='scope')return setScope(data.scope);
  setBusy(false);
  if(data.type==='models'){allModels=data.models||[];$('tier').value=allModels.some(m=>m.tier==='free')?'free':'paid';render();if(data.selected&&[...$('model').options].some(o=>o.value===data.selected))$('model').value=data.selected;}
  else if(data.type==='result'){$('msg').value=data.text;$('count').textContent=data.text.length+' chars';show('Generated via '+(data.usedModel||'model')+(data.usedProxy?' ('+data.usedProxy+')':'')+'.');}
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
      view.webview.html = HTML;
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
