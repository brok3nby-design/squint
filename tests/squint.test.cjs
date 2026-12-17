const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { execFileSync } = require('node:child_process');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');
const Squint = require('../src/engine.js');

const html = readFileSync(join(__dirname, '..', 'index.html'), 'utf8');

test('the standalone browser scanner is in sync with the extension', () => {
  execFileSync(process.execPath, [join(__dirname, '..', 'scripts', 'sync-engine.cjs'), '--check']);
});

function checkFix(source, line, actual, expected, support = 2, total = 3) {
  const { findings } = Squint.scan(source);
  assert.equal(findings.length, 1, JSON.stringify(findings));
  const fix = findings[0];
  const rows = source.split('\n');
  const row = rows[line - 1];
  const start = row.lastIndexOf(actual);
  assert.notEqual(start, -1);
  assert.equal(fix.line, line);
  assert.equal(fix.start, start);
  assert.equal(fix.end, start + actual.length);
  assert.equal(fix.actual, actual);
  assert.equal(fix.expected, expected);
  assert.equal(fix.support, support);
  assert.equal(fix.total, total);

  rows[line - 1] = row.slice(0, fix.start) + fix.expected + row.slice(fix.end);
  assert.equal(Squint.scan(rows.join('\n')).findings.length, 0, 'Fix should resolve the finding');
}

test('a stale property points at the value, leaving the key alone', () => {
  checkFix('name: row.name,\nemail: row.email,\nrole: row.email,', 3, 'email', 'role');
});

test('a camelCase key suggests the complete snake_case value', () => {
  checkFix('userId: row.user_id,\nbillingId: row.shipping_id,\nshippingId: row.shipping_id,',
    2, 'shipping_id', 'billing_id');
});

test('a quoted route supplies the variable part of the handler', () => {
  checkFix("app.get('/users', listUsers);\napp.get('/posts', listPosts);\napp.get('/orders', listUsers);",
    3, 'listUsers', 'listOrders');
});

test('a setter name predicts its argument even when the first line is wrong', () => {
  checkFix('setRole(email);\nsetName(name);\nsetEmail(email);', 1, 'email', 'role');
});

test('an index mismatch suggests the right-hand index', () => {
  checkFix('slot[0] = data[0];\nslot[1] = data[1];\nslot[2] = data[1];', 3, '1', '2');
});

test('blank lines, CRLF and a missing final comma preserve the original position', () => {
  checkFix('\r\n  name: row.name,\r\n\r\n  email: row.email,\r\n  role: row.email\r\n',
    5, 'email', 'role');
});

test('all matching siblings count toward support', () => {
  checkFix('a: row.a,\nb: row.b,\nc: row.b,\nd: row.d,', 3, 'b', 'c', 3, 4);
});

test('consistent snake case does not require reversible acronym spelling', () => {
  const result = Squint.scan('userID: row.user_id,\nmovieUrl: row.movie_url,\nuserRole: row.user_role,');
  assert.equal(result.findings.length, 0);
  assert.equal(result.patterns, 1);
});

test('line comments after a comma and intervening comments do not shift the edit', () => {
  checkFix('name: row.name,\n// next\nemail: row.email, # account\nrole: row.email,// alias?',
    4, 'email', 'role');
});

test('a proposed key change cannot duplicate the whole preceding row', () => {
  const { findings } = Squint.scan('user: getUser(user),\nteam: getTeam(team),\nrole: getTeam(team),');
  assert.equal(findings.length, 1);
  assert.equal(findings[0].actual, 'team');
  assert.equal(findings[0].expected, 'role');
});

test('two independent mismatches in one run are reviewed in source order', () => {
  const source = 'a: r.a,\nb: r.a,\nc: r.c,\nd: r.d,\ne: r.e,\nf: r.d,';
  const { findings } = Squint.scan(source);
  assert.deepEqual(Array.from(findings, f => [f.line, f.actual, f.expected]), [[2, 'a', 'b'], [6, 'd', 'f']]);
});

test('separate blocks can have different conventions', () => {
  const source = 'name: row.name,\nemail: row.email,\nrole: row.email,\n};\na[1]=b[1];\na[2]=b[1];\na[3]=b[3];';
  const { findings } = Squint.scan(source);
  assert.deepEqual(Array.from(findings, f => [f.line, f.expected]), [[3, 'role'], [6, '2']]);
});

test('distinguishes no repeated pattern from a match and an input beyond the limit', () => {
  assert.equal(Squint.scan('a()\nx = 1\nreturn y').patterns, 0);
  assert.equal(Squint.scan('a: obj.a,\nb: obj.b,\nc: obj.c').patterns, 1);
  assert.match(Squint.scan('\n'.repeat(1500)).error, /1,500/);
  assert.match(Squint.scan('X'.repeat(100001)).error, /100,000/);
});

const samplesScript = html.match(/<script id="samples">([\s\S]*?)<\/script>/);
const samples = runInNewContext(samplesScript[1] + '\n;samples');
for (const [sample, line, actual, expected, support, total] of [
  ['fields', 6, 'shipping_city', 'billing_city', 6, 7],
  ['routes', 4, 'listEvents', 'listOrders', 5, 6],
  ['indices', 3, '1', '2', 4, 5],
]) {
  test('the built-in ' + sample + ' example has one reversible edit', () => {
    checkFix(samples[sample], line, actual, expected, support, total);
  });
}

for (const [name, source] of [
  ['consistent mapping', 'name: row.name,\nemail: row.email,\nrole: row.role,'],
  ['constant value', 'name: row.id,\nemail: row.id,\nrole: row.id,'],
  ['only two rows', 'name: row.name,\nrole: row.name,'],
  ['only one distinct matching name', 'name: row.name,\nname: row.name,\nrole: row.name,'],
  ['no strict majority', 'a: row.a,\nb: row.b,\nc: row.a,\nd: row.b,'],
  ['empty input', ''],
]) {
  test('no finding for ' + name, () => {
    const { findings } = Squint.scan(source);
    assert.equal(findings.length, 0, JSON.stringify(findings));
  });
}
