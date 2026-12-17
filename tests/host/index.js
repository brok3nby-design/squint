'use strict';

const assert = require('node:assert/strict');
const { setTimeout: delay } = require('node:timers/promises');
const vscode = require('vscode');

const { commands, languages, window, workspace, Range, Selection } = vscode;

function warnings(uri) {
  return languages.getDiagnostics(uri)
    .filter(d => d.source === 'Squint')
    .sort((a, b) => a.range.start.compareTo(b.range.start));
}

async function expectWarnings(uri, ...expected) {
  // Diagnostics can make a round trip through the workbench after a command.
  const deadline = Date.now() + 5000;
  let actual;
  do {
    actual = warnings(uri);
    if (actual.length === expected.length) break;
    await delay(30);
  } while (Date.now() < deadline);
  assert.equal(actual.length, expected.length, 'Unexpected number of Squint findings');
  for (const [i, d] of actual.entries()) {
    assert.equal(d.severity, vscode.DiagnosticSeverity.Warning);
    assert.ok(d.range.isEqual(expected[i]), `Wrong token: ${JSON.stringify(d.range)}`);
  }
}

async function applyRoleFix(doc, argument) {
  const actions = await commands.executeCommand('vscode.executeCodeActionProvider',
    doc.uri, argument, vscode.CodeActionKind.QuickFix.value, 10);
  const fix = actions.find(a => a.edit?.get(doc.uri)?.some(e =>
    e.range.isEqual(argument) && e.newText === 'role'));
  assert.ok(fix, 'Expected a Quick Fix replacing the stale argument with role');
  assert.equal(fix.edit.entries().length, 1);
  assert.equal(fix.edit.get(doc.uri).length, 1);
  assert.equal(await workspace.applyEdit(fix.edit), true);
}

// The real clipboard action enters the paste provider. Dispatching 'paste'
// with a string would bypass that hook. Only run in the opt-in test profile.
async function testPaste() {
  const clipboard = vscode.env.clipboard;
  const original = await clipboard.readText();
  if (!original) {
    console.log('SKIP  native paste needs a temporary plain-text clipboard');
    return;
  }
  const config = workspace.getConfiguration('squint');
  const previous = config.inspect('checkOnPaste').globalValue;
  const setEnabled = value => config.update('checkOnPaste', value, vscode.ConfigurationTarget.Global);
  const doc = await workspace.openTextDocument({
    language: 'plaintext',
    content: 'name: row.name,\r\nemail: row.email,\r\nrole: row.email,\r\n\r\n/* 🔎 */ '
  });
  const editor = await window.showTextDocument(doc, { preview: false });
  const base = doc.getText();
  const start = doc.positionAt(base.length);
  const block = ['setRole(email);', 'setName(name);', 'setEmail(email);']
    .join(doc.eol === vscode.EndOfLine.CRLF ? '\r\n' : '\n');
  const argument = new Range(start.translate(0, 8), start.translate(0, 13));
  const reset = async () => {
    const end = doc.positionAt(doc.getText().length);
    assert.equal(await editor.edit(edit => edit.delete(new Range(start, end))), true);
    assert.equal(doc.getText(), base);
  };
  const fixturePresent = async () =>
    (await clipboard.readText()).replaceAll('\r\n', '\n') === block.replaceAll('\r\n', '\n');
  let wroteFixture = false;
  const paste = async (selections = [new Selection(start, start)], expected = base + block) => {
    assert.ok(window.activeTextEditor?.document === doc, 'Test editor lost focus');
    assert.ok(await fixturePresent(), 'Clipboard changed during the test');
    editor.selections = selections;
    await commands.executeCommand('editor.action.clipboardPasteAction');
    const deadline = Date.now() + 5000;
    while (doc.getText() !== expected && Date.now() < deadline) await delay(30);
    assert.ok(doc.getText() === expected, 'Expected an unmodified native paste');
  };
  try {
    await setEnabled(false);
    assert.ok(await clipboard.readText() === original, 'Clipboard changed before the paste test');
    await clipboard.writeText(block);
    wroteFixture = true;
    await paste();
    await delay(350); // Allow any queued diagnostics to reach the workbench.
    assert.equal(warnings(doc.uri).length, 0, 'Disabled paste checks should stay quiet');
    await reset();
    console.log('PASS  opt-out leaves native paste alone');

    await commands.executeCommand('squint.toggleCheckOnPaste');
    assert.equal(workspace.getConfiguration('squint').get('checkOnPaste'), true);
    assert.equal(await editor.edit(edit => edit.insert(start, block)), true);
    assert.equal(doc.getText(), base + block);
    await delay(350);
    assert.equal(warnings(doc.uri).length, 0, 'A multiline edit is not a paste');
    await reset();
    console.log('PASS  ordinary multiline edits do not trigger paste checks');

    await paste();
    // The earlier field mismatch must remain outside both the scan and the fix.
    await expectWarnings(doc.uri, argument);
    await applyRoleFix(doc, argument);
    assert.equal(doc.getText(), base + block.replace('setRole(email)', 'setRole(role)'));
    await expectWarnings(doc.uri);
    console.log('PASS  opt-in checks only pasted text, including partial lines and Quick Fix');

    await reset();
    const editorSettings = workspace.getConfiguration('editor');
    const oldFormat = editorSettings.inspect('formatOnPaste').globalValue;
    const formatter = languages.registerDocumentRangeFormattingEditProvider('plaintext', {
      provideDocumentRangeFormattingEdits(document, range) {
        if (document === doc && range.start.isEqual(start)) {
          return [vscode.TextEdit.insert(argument.start, ' ')];
        }
      }
    });
    try {
      await editorSettings.update('formatOnPaste', true, vscode.ConfigurationTarget.Global);
      editor.selection = new Selection(start, start);
      assert.ok(await fixturePresent(), 'Clipboard changed during the test');
      await commands.executeCommand('editor.action.clipboardPasteAction');
      const end = Date.now() + 5000;
      const formatted = base + block.replace('setRole(email)', 'setRole( email)');
      while (doc.getText() !== formatted && Date.now() < end) await delay(30);
      assert.ok(doc.getText() === formatted, 'Test formatter should have inserted one space');
      await expectWarnings(doc.uri, new Range(argument.start.translate(0, 1), argument.end.translate(0, 1)));
      console.log('PASS  format on paste keeps the warning on the correct token');
    } finally {
      formatter.dispose();
      await editorSettings.update('formatOnPaste', oldFormat, vscode.ConfigurationTarget.Global);
    }

    await paste([new Selection(start, doc.positionAt(doc.getText().length))]);
    await expectWarnings(doc.uri, argument);
    console.log('PASS  paste replacing an existing block uses only new text');

    await reset();
    const blank = new Selection(3, 0, 3, 0);
    const offset = doc.offsetAt(blank.start);
    await paste([new Selection(start, start), blank], base.slice(0, offset) + block + base.slice(offset) + block);
    await expectWarnings(doc.uri, new Range(3, 8, 3, 13),
      new Range(argument.start.translate(2), argument.end.translate(2)));
    await commands.executeCommand('squint.toggleCheckOnPaste');
    assert.equal(workspace.getConfiguration('squint').get('checkOnPaste'), false);
    await expectWarnings(doc.uri);
    console.log('PASS  multi-cursor paste and disabling clears automatic findings');
  } finally {
    try {
      if (wroteFixture && await fixturePresent()) await clipboard.writeText(original);
    } finally {
      await setEnabled(previous);
      if (doc.isUntitled && window.activeTextEditor?.document === doc) {
        await commands.executeCommand('workbench.action.revertAndCloseActiveEditor');
      }
    }
  }
}

async function run() {
  assert.equal(workspace.getConfiguration('squint').inspect('checkOnPaste')?.defaultValue,
    false, 'Checking pasted text must be opt-in');
  const installed = vscode.extensions.getExtension('brok3nby-design.squint');
  const deadline = Date.now() + 10000;
  while (!installed?.isActive && Date.now() < deadline) await delay(50);
  assert.ok(installed?.isActive, 'Squint should activate before a manual command');
  console.log('PASS  startup activation and opt-in default');
  if (process.env.SQUINT_PASTE_TEST === '1') await testPaste();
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
    await applyRoleFix(doc, argument);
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
