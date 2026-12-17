// Keep the browser edition portable. Only src/engine.js should be edited.
const { readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');

const root = join(__dirname, '..');
const page = join(root, 'index.html');
const html = readFileSync(page, 'utf8').replace(/\r\n?/g, '\n');
const source = readFileSync(join(root, 'src', 'engine.js'), 'utf8').replace(/\r\n?/g, '\n');
const footer = /\nmodule\.exports = Squint;\s*$/;
const tag = /<script id="engine">[\s\S]*?<\/script>/;
if (!tag.test(html) || !footer.test(source) || /<\/script/i.test(source)) {
  throw new Error('Expected an inline engine tag and a browser-safe module ending in module.exports = Squint;');
}

const body = source.replace(footer, '').trimEnd();
const updated = html.replace(tag, () => '<script id="engine">\n' + body + '\n</script>');
if (process.argv.includes('--check')) {
  if (updated !== html) {
    console.error('The offline scanner is stale. Run node scripts/sync-engine.cjs.');
    process.exitCode = 1;
  }
} else {
  writeFileSync(page, updated);
}
