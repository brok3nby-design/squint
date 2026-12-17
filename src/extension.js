'use strict';

const vscode = require('vscode');
const { scan } = require('./engine');

// Offsets from the scanner and VS Code are both UTF-16. Only the first line
// of a partial selection needs the column of the selection added back.
function tokenRange(start, token) {
  const line = start.line + token.line - 1;
  const indent = token.line === 1 ? start.character : 0;
  return new vscode.Range(line, indent + token.start, line, indent + token.end);
}

function finding(document, start, hit) {
  const range = tokenRange(start, hit);
  const witness = hit.examples.find(e => e.right === hit.actual) || hit.examples[0];
  const example = tokenRange(start, witness);
  const message = 'Expected “' + hit.expected + '” if “' + hit.reference.raw +
    '” follows the pattern on ' + hit.support + ' of ' + hit.total + ' lines.';
  const diagnostic = new vscode.Diagnostic(range, message, vscode.DiagnosticSeverity.Warning);
  diagnostic.source = 'Squint';
  diagnostic.code = 'mismatch';
  diagnostic.relatedInformation = [new vscode.DiagnosticRelatedInformation(
    new vscode.Location(document.uri, example),
    'Line ' + (example.start.line + 1) + ' pairs “' + witness.left + '” with “' + witness.right + '”.'
  )];
  return { diagnostic, actual: hit.actual, expected: hit.expected };
}

function activate(context) {
  const { window, workspace, languages, commands } = vscode;
  const diagnostics = languages.createDiagnosticCollection('squint');
  const hint = window.createTextEditorDecorationType({
    after: { margin: '0 0 0 2em', color: new vscode.ThemeColor('editorWarning.foreground'), fontStyle: 'italic' }
  });
  const results = new Map();

  function decorate(editor) {
    const doc = editor.document;
    const state = results.get(doc);
    const marks = state?.items.map(({ diagnostic, expected }) => {
      const end = doc.lineAt(diagnostic.range.start.line).range.end;
      return {
        range: new vscode.Range(end, end),
        renderOptions: { after: { contentText: 'Squint → ' + expected + '?' } }
      };
    }) || [];
    editor.setDecorations(hint, marks);
  }

  function update(document, state) {
    if (state) {
      results.set(document, state);
      diagnostics.set(document.uri, state.items.map(item => item.diagnostic));
    } else {
      results.delete(document);
      diagnostics.delete(document.uri);
    }
    for (const editor of window.visibleTextEditors) {
      if (editor.document === document) decorate(editor);
    }
  }

  function check(document, spans) {
    const items = [];
    let patterns = 0, skipped = 0;
    for (const { from, to } of spans) {
      const range = new vscode.Range(document.positionAt(from), document.positionAt(to));
      // Bound the allocation before copying a large selection out of the editor.
      if (to - from > 100000 || range.end.line - range.start.line >= 1500) {
        update(document);
        window.setStatusBarMessage('Squint · Select up to 1,500 lines and 100,000 characters per block.', 6000);
        return;
      }
      const report = scan(document.getText(range));
      patterns += report.patterns;
      skipped += report.skipped;
      for (const hit of report.findings) items.push(finding(document, range.start, hit));
    }

    update(document, items.length ? { version: document.version, spans, items } : undefined);
    let summary = patterns ? 'No mismatches found.' : 'No clear pattern. Select at least three similar lines.';
    if (items.length) summary = items.length + (items.length === 1 ? ' possible mismatch.' : ' possible mismatches.');
    if (skipped) summary += ' Skipped ' + skipped + ' complex line' + (skipped === 1 ? '.' : 's.');
    window.setStatusBarMessage('Squint · ' + summary, 5000);
  }

  function checkSelection() {
    const editor = window.activeTextEditor;
    const selected = editor?.selections.filter(s => !s.isEmpty);
    if (!selected?.length) {
      if (editor) update(editor.document);
      window.setStatusBarMessage('Squint · Select at least three similar lines first.', 5000);
      return;
    }
    const doc = editor.document;
    const spans = selected.map(s => ({ from: doc.offsetAt(s.start), to: doc.offsetAt(s.end) }));
    check(doc, spans);
  }

  function onChange({ document, contentChanges }) {
    const state = results.get(document);
    if (!state || !contentChanges.length) return;
    // VS Code can split a single Quick Fix into several minimal edits. Only
    // keep tracking if they replace exactly one flagged token as suggested.
    const delta = contentChanges.reduce((sum, c) => sum + c.text.length - c.rangeLength, 0);
    const fixed = state.items.find(({ diagnostic, expected, actual }) => {
      const { range } = diagnostic;
      if (expected.length - actual.length !== delta ||
          !contentChanges.every(c => range.contains(c.range))) return false;
      const end = range.start.translate(0, expected.length);
      return document.getText(new vscode.Range(range.start, end)) === expected;
    });
    if (!fixed) {
      update(document);
      return;
    }
    const offset = document.offsetAt(fixed.diagnostic.range.start);
    const shift = n => n > offset ? n + delta : n;
    check(document, state.spans.map(s => ({ from: shift(s.from), to: shift(s.to) })));
  }

  const provider = {
    provideCodeActions(document, range) {
      const state = results.get(document);
      if (!state || document.version !== state.version) return [];
      const actions = [];
      for (const { diagnostic, actual, expected } of state.items) {
        if (!range.intersection(diagnostic.range) || document.getText(diagnostic.range) !== actual) continue;
        const action = new vscode.CodeAction(
          'Squint: Replace “' + actual + '” with “' + expected + '”', vscode.CodeActionKind.QuickFix
        );
        action.diagnostics = [diagnostic];
        action.edit = new vscode.WorkspaceEdit();
        action.edit.replace(document.uri, diagnostic.range, expected);
        actions.push(action);
      }
      return actions;
    }
  };
  context.subscriptions.push(
    diagnostics, hint,
    commands.registerCommand('squint.checkSelection', checkSelection),
    commands.registerCommand('squint.clearFindings', () => {
      if (window.activeTextEditor) update(window.activeTextEditor.document);
    }),
    languages.registerCodeActionsProvider('*', provider, { providedCodeActionKinds: [vscode.CodeActionKind.QuickFix] }),
    workspace.onDidChangeTextDocument(onChange),
    workspace.onDidCloseTextDocument(doc => {
      if (results.has(doc)) update(doc);
    }),
    window.onDidChangeVisibleTextEditors(editors => {
      for (const editor of editors) decorate(editor);
    })
  );
}

module.exports = { activate };
