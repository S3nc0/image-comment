const vscode = require('vscode');
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { commentMarkdown } = require('./comment');
const { listTargets, addToChat } = require('./chat');

class View {
  constructor(context, output, uri, panel) {
    Object.assign(this, { context, output, uri, panel });
    const { webview } = panel, folder = vscode.Uri.joinPath(uri, '..'), page = vscode.Uri.joinPath(context.extensionUri, 'webview');
    webview.options = { enableScripts: true, localResourceRoots: [page, folder] };
    const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(folder, '*'));
    const changed = changedUri => {
      if (changedUri.toString() !== uri.toString()) return;
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.load(), 200);
    };
    const parts = [watcher, watcher.onDidChange(changed), watcher.onDidCreate(changed), webview.onDidReceiveMessage(m => this.receive(m))];
    panel.onDidDispose(() => { this.disposed = true; clearTimeout(this.timer); parts.forEach(p => p.dispose()); });
    const at = name => webview.asWebviewUri(vscode.Uri.joinPath(page, name));
    const csp = `default-src 'none'; img-src blob:; connect-src ${webview.cspSource}; style-src ${webview.cspSource} 'unsafe-inline'; script-src ${webview.cspSource};`;
    webview.html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}">
<link rel="stylesheet" href="${at('viewer.css')}"><title>Image Comment</title></head><body><script src="${at('viewer.js')}"></script></body></html>`;
  }

  post(message) { if (!this.disposed) this.panel.webview.postMessage(message); }

  async load() {
    try {
      const { size, mtime } = await vscode.workspace.fs.stat(this.uri);
      const url = this.panel.webview.asWebviewUri(this.uri).with({ query: `v=${mtime}-${size}` }).toString();
      this.post({ type: 'image', url, size, svg: /\.svg$/i.test(this.uri.path) });
    } catch (error) { this.post({ type: 'error', text: `Could not read this image. ${error.message}` }); }
  }

  async receive(m) {
    if (m.type === 'ready') {
      this.post({ type: 'targets', targets: listTargets(), last: this.context.globalState.get('target') });
      return this.load();
    }
    try {
      if (m.type === 'copy') {
        await vscode.env.clipboard.writeText(commentMarkdown(m.comment, this.uri.fsPath, m.details));
        this.post({ type: 'status', text: 'Comment copied' });
      } else if (m.type === 'comment') await this.comment(m);
      else if (m.type === 'again' && this.last) await this.add(true);
    } catch (error) {
      this.output.appendLine(String(error.stack ?? error));
      this.post({ type: 'commentFailed', text: `${error.message} Use Copy and paste it into your chat instead.` });
    }
  }

  async comment(m) {
    if (this.uri.scheme !== 'file') throw new Error('Save this image on disk first.');
    const folder = vscode.workspace.getWorkspaceFolder(this.uri) ?? vscode.workspace.workspaceFolders?.find(f => f.uri.scheme === 'file');
    const dir = path.join(folder?.uri.fsPath ?? path.dirname(this.uri.fsPath), '.image-comments');
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, '.gitignore'), '*\n', { flag: 'wx' }).catch(e => { if (e.code !== 'EEXIST') throw e; });
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-') + '-' + crypto.randomBytes(2).toString('hex');
    const crop = path.join(dir, `comment-${stamp}.png`), note = path.join(dir, `comment-${stamp}.md`);
    await fs.writeFile(crop, Buffer.from(m.image.replace(/^data:image\/png;base64,/, ''), 'base64'));
    await fs.writeFile(note, commentMarkdown(m.comment, this.uri.fsPath, m.details, crop));
    this.last = [m.target, vscode.Uri.file(note), vscode.Uri.file(crop)];
    await this.context.globalState.update('target', m.target);
    await this.add();
  }

  async add(again = false) {
    const name = await addToChat(...this.last);
    this.post({ type: 'commentAdded', again, text: `Added to ${name}. Check the message box, then send it.` });
  }
}

exports.activate = context => {
  const output = vscode.window.createOutputChannel('Image Comment');
  const provider = {
    openCustomDocument: uri => ({ uri, dispose() {} }),
    resolveCustomEditor: (document, panel) => { new View(context, output, document.uri, panel); },
  };
  const options = { webviewOptions: { retainContextWhenHidden: true }, supportsMultipleEditorsPerDocument: true };
  context.subscriptions.push(output, ...['preview', 'svg'].map(v => vscode.window.registerCustomEditorProvider(`imageComment.${v}`, provider, options)));
};
