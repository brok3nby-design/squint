const test = require('node:test');
const assert = require('node:assert/strict');
const { createPasteTracker } = require('../src/paste');
const { scan } = require('../src/engine');
const manifest = require('../package.json');

const block = 'name: row.name,\r\nemail: row.email,\r\nrole: row.email,';
const doc = () => ({ version: 5, offsetAt: n => n });
const cursor = (start, end = start) => ({ start, end });
const edit = (rangeOffset, rangeLength = 0, text = block) => ({ rangeOffset, rangeLength, text });

function fixture(...ranges) {
  const tracker = createPasteTracker();
  const document = doc();
  tracker.begin(document, ranges);
  document.version++;
  const consume = (...contentChanges) => tracker.consume({ document, contentChanges });
  return { tracker, document, consume };
}

test('automatic mode is optional and can start before the first command', () => {
  assert.equal(manifest.contributes.configuration.properties['squint.checkOnPaste'].default, false);
  assert.ok(manifest.activationEvents.includes('onStartupFinished'));
  assert.ok(manifest.files.includes('src/paste.js'));
});

test('past a UTF-16 prefix, scan only the replacement, once', () => {
  const prefix = '/* 🔎 */ ';
  const suffix = '\r\n' + block;
  const from = prefix.length;
  const { consume } = fixture(cursor(from, from + 9));
  const [span] = consume(edit(from, 9));
  const inserted = (prefix + block + suffix).slice(span.from, span.to);
  assert.equal(inserted, block);
  assert.deepEqual(scan(inserted).findings.map(f => f.expected), ['role']);
  assert.deepEqual(consume(edit(from, 9)), []);
});

test('multi-cursor changes can arrive in reverse order, with unequal replacements', () => {
  const { consume } = fixture(cursor(50, 54), cursor(4, 9), cursor(25));
  const changes = [edit(50, 4), edit(25), edit(4, 5, 'xy')];
  const after = ' '.repeat(4) + 'xy' + ' '.repeat(16) + block + ' '.repeat(25) + block;
  const spans = consume(...changes);
  assert.deepEqual(spans.map(s => after.slice(s.from, s.to)), [block, block]);
  assert.equal(changes[0].rangeOffset, 50);
});

test('skip short and oversize pastes, including two-line CRLF', () => {
  for (const text of ['', 'a', 'a\nb', 'a\r\nb', '\n\n' + 'a'.repeat(99999)]) {
    assert.deepEqual(fixture(cursor(0)).consume(edit(0, 0, text)), []);
  }
});

test('reject undo, redo, stale versions and unrelated edits', () => {
  for (const reason of [1, 2]) {
    const { document, tracker } = fixture(cursor(0));
    assert.deepEqual(tracker.consume({ document, reason, contentChanges: [edit(0)] }), []);
  }
  const { document, consume } = fixture(cursor(0));
  document.version++;
  assert.deepEqual(consume(edit(0)), []);
  const wrong = fixture(cursor(0)).consume;
  assert.deepEqual(wrong(edit(1)), []);
  assert.deepEqual(wrong(edit(0)), []);
  assert.deepEqual(fixture(cursor(0)).consume(edit(0, 3)), []);
});

test('a cancelled paste cannot stay armed and targets are per document', () => {
  const { tracker, document, consume } = fixture(cursor(0));
  assert.deepEqual(tracker.consume({ document: doc(), contentChanges: [edit(0)] }), []);
  tracker.forget(document);
  assert.deepEqual(consume(edit(0)), []);
  const stale = fixture(cursor(0));
  const now = Date.now;
  try {
    Date.now = () => now() + 10000;
    assert.deepEqual(stale.consume(edit(0)), []);
  } finally {
    Date.now = now;
  }
});
