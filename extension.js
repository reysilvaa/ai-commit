const vscode = require('vscode');
const { getConfig, saveProxies } = require('./src/config');
const { startProxyMonitor } = require('./src/proxy');
const { generateCommitMessage } = require('./src/commit');
const { createSidebarProvider } = require('./src/ui/sidebar');
const { openSettingsPanel } = require('./src/ui/settings');

function activate(context) {
  context.subscriptions.push(
    startProxyMonitor(getConfig, saveProxies),
    vscode.window.registerWebviewViewProvider('aiCommitClean.view', createSidebarProvider()),
    vscode.commands.registerCommand('aiCommitClean.settings', openSettingsPanel),
    vscode.commands.registerCommand('aiCommitClean.generate', async () => {
      await vscode.window.withProgress(
        { location: vscode.ProgressLocation.SourceControl, title: 'Generating commit...' },
        async () => {
          try {
            const { repo, message } = await generateCommitMessage();
            repo.inputBox.value = message;
          } catch (err) {
            vscode.window.showErrorMessage(`AI Commit Clean: ${err.message}`);
          }
        },
      );
    }),
  );
}

function deactivate() {}

module.exports = { activate, deactivate };
