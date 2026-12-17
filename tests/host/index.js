'use strict';

const assert = require('node:assert/strict');
const { setTimeout: delay } = require('node:timers/promises');
const vscode = require('vscode');

const { commands, languages, window, workspace, Range, Selection } = vscode;

async function expectWarnings(uri, ...expected) {
  // Diagnostics can make a round trip through the workbench after a command.
  const deadline = Date.now() + 5000;
  let actual;
  do {
    actual = languages.getDiagnostics(uri)
      .filter(d => d.source === 'Squint')
      .sort((a, b) => a.range.start.compareTo(b.range.start));
    if (actual.length === expected.length) break;
    await delay(30);
  } while (Date.now() < deadline);
  assert.equal(actual.length, expected.length, 'Unexpected number of Squint findings');
  for (const [i, d] of actual.entries()) {
    assert.equal(d.severity, vscode.DiagnosticSeverity.Warning);
    assert.ok(d.range.isEqual(expected[i]), `Wrong token: ${JSON.stringify(d.range)}`);
  }
}

async function run() {
  const prefix = '/* 🔎 */ ';
  const rows = [
    'name: row.name,',
    'email: row.email,',
    'role: row.email,',
    '',
    prefix + 'setRole(email);',
    'setName(name);',
    'setEmail(email);',
  ];
  const content = rows.join('\r\n');
  const doc = await workspace.openTextDocument({ language: 'plaintext', content });
  const editor = await window.showTextDocument(doc, { preview: false });
  const check = async (...selections) => {
    editor.selections = selections;
    await commands.executeCommand('squint.checkSelection');
  };
  const clear = async () => {
    await commands.executeCommand('squint.clearFindings');
    await expectWarnings(doc.uri);
  };
  try {
    if (doc.eol !== vscode.EndOfLine.CRLF) {
      await editor.edit(edit => edit.setEndOfLine(vscode.EndOfLine.CRLF));
    }
    assert.equal(doc.getText(), content);
    const first = new Selection(0, 0, 3, 0);
    // Select backwards, starting partway through a line after a UTF-16 surrogate pair.
    const second = new Selection(6, rows[6].length, 4, prefix.length);
    const field = new Range(2, 10, 2, 15);
    const argument = new Range(4, prefix.length + 8, 4, prefix.length + 13);

    await check(first, second);
    await expectWarnings(doc.uri, field, argument);
    await clear();
    console.log('PASS  multiple selections, exact warning ranges and Clear Findings');

    await check(second);
    await expectWarnings(doc.uri, argument);
    assert.equal(doc.getText(), content, 'Checking must not edit the document');
    console.log('PASS  selection-only scope, reversed mid-line selection and CRLF');

    await check(first, second);
    await expectWarnings(doc.uri, field, argument);
    const actions = await commands.executeCommand('vscode.executeCodeActionProvider',
      doc.uri, argument, vscode.CodeActionKind.QuickFix.value, 10);
    const fix = actions.find(a => a.edit?.get(doc.uri)?.some(e =>
      e.range.isEqual(argument) && e.newText === 'role'));
    assert.ok(fix, 'Expected a Quick Fix replacing the stale argument with role');
    assert.equal(fix.edit.entries().length, 1);
    assert.equal(fix.edit.get(doc.uri).length, 1);
    assert.equal(await workspace.applyEdit(fix.edit), true);
    assert.equal(doc.getText(), content.replace('setRole(email)', 'setRole(role)'));
    await expectWarnings(doc.uri, field);
    console.log('PASS  single-token Quick Fix keeps the other block under review');

    await check(new Selection(1, 2, 1, 2));
    await expectWarnings(doc.uri);
    console.log('PASS  an empty selection never scans the file');
    await check(first);
    await expectWarnings(doc.uri, field);
    assert.equal(await editor.edit(edit => edit.replace(field, 'role')), true);
    await expectWarnings(doc.uri);
    console.log('PASS  manual edits remove obsolete warnings');
  } finally {
    if (doc.isUntitled && window.activeTextEditor?.document === doc) {
      await commands.executeCommand('workbench.action.revertAndCloseActiveEditor');
    }
  }
}

module.exports = { run };
