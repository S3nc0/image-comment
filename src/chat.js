const vscode = require('vscode');

// Claude Code and Antigravity take (uri, uris) like an Explorer menu command. Codex takes one uri at a time.
const TARGETS = [
  // Goes to the lead AI of the open thread. Listed only for people who have it.
  { id: 'threads', name: 'AI Threads', extension: 's3nc0.ai-threads', command: 'aiThreads.addToChat', many: true, optional: true },
  { id: 'claude', name: 'Claude Code', extension: 'anthropic.claude-code', command: 'claude-vscode.addToChat', many: true },
  { id: 'antigravity', name: 'Antigravity', extension: 'google.google-antigravity', command: 'antigravity.addFileToChat', many: true },
  { id: 'codex', name: 'Codex', extension: 'openai.chatgpt', command: 'chatgpt.addFileToThread', many: false },
];

const listTargets = () => TARGETS.map(t => ({ id: t.id, name: t.name, installed: !!vscode.extensions.getExtension(t.extension), optional: t.optional })).filter(t => t.installed || !t.optional);

async function addToChat(id, note, image) {
  const target = TARGETS.find(t => t.id === id);
  const extension = target && vscode.extensions.getExtension(target.extension);
  if (!extension) throw new Error(`${target?.name ?? 'That AI'} is not installed in VS Code.`);
  await extension.activate();
  if (!(await vscode.commands.getCommands(true)).includes(target.command)) {
    throw new Error(`This version of ${target.name} has no command for adding files to chat.`);
  }
  if (target.many) await vscode.commands.executeCommand(target.command, note, [note, image]);
  else for (const file of [note, image]) await vscode.commands.executeCommand(target.command, file);
  return target.name;
}

module.exports = { listTargets, addToChat };
