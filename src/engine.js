const Squint = (() => {
  // Use the original offsets throughout. Only the comparison ignores case and separators.
  function splitName(raw, start = 0) {
    const parts = [];
    const words = /\p{Lu}+(?!\p{Ll})|\p{Lu}?\p{Ll}+|[\p{Lo}\p{Lt}\p{Lm}]+|\p{N}+/gu;
    for (const match of raw.matchAll(words)) {
      parts.push({ word: match[0].toLowerCase(), at: match.index, end: match.index + match[0].length });
    }
    return { raw, start, end: start + raw.length, parts };
  }

  function rowAt(line, index) {
    const text = line.replace(/(?<=[,;)}\]\s])(?:\/\/|#).*$/, '').trimEnd().replace(/[,;]$/, '');
    const tokens = [];
    const shape = text.replace(/[\p{L}\p{N}_$]+/gu, (raw, start) => {
      tokens.push(splitName(raw, start));
      return '\0';
    }).replace(/\s+/g, '');
    return { shape, tokens, line: index + 1 };
  }

  // The matching part may sit inside a name, e.g. '/teams' and listTeams.
  // Learn both fixed wrappers from the same contiguous run of words.
  function* wrappers(a, b) {
    const x = a.parts, y = b.parts;
    for (let i = 0; i < x.length; i++) {
      for (let j = 0; j < y.length; j++) {
        if (x[i].word !== y[j].word) continue;
        if (i && j && x[i - 1].word === y[j - 1].word) continue;
        let n = 1;
        while (x[i+n] && y[j+n] && x[i+n].word === y[j+n].word) n++;
        yield [
          a.raw.slice(0, x[i].at), a.raw.slice(x[i+n-1].end),
          b.raw.slice(0, y[j].at), b.raw.slice(y[j+n-1].end)
        ];
      }
    }
  }

  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
  const styles = [
    s => s,
    s => cap(s),
    s => s.charAt(0).toLowerCase() + s.slice(1),
    (_, words) => words.join('_'),
    (_, words) => words.join('_').toUpperCase(),
    (_, words) => words[0] + words.slice(1).map(cap).join(''),
    (_, words) => words.map(cap).join(''),
    (_, words) => words.join(''),
    (_, words) => words.join('').toUpperCase()
  ];

  function variants(token, [head, tail, before, after]) {
    if (!token.raw.startsWith(head) || !token.raw.endsWith(tail)) return;
    const end = token.raw.length - tail.length;
    const body = token.raw.slice(head.length, end);
    const core = token.parts.filter(p => p.at >= head.length && p.end <= end);
    if (!core.length || core[0].at !== head.length || core.at(-1).end !== end) return;
    const words = core.map(p => p.word);
    return styles.map(format => before + format(body, words) + after);
  }

  function infer(rows, from, to) {
    const candidates = new Map();
    const minimum = Math.ceil(rows.length * 2 / 3);
    for (const {tokens} of rows) {
      const seen = new Set();
      for (const pattern of wrappers(tokens[from], tokens[to])) {
        const key = JSON.stringify(pattern);
        if (seen.has(key)) continue;
        seen.add(key);
        if (!candidates.has(key)) candidates.set(key, { pattern, votes: 0 });
        candidates.get(key).votes++;
      }
    }
    let best;
    for (const {pattern, votes} of candidates.values()) {
      if (votes < minimum) continue;
      const guesses = rows.map(r => variants(r.tokens[from], pattern));
      if (guesses.some(g => !g)) continue;
      for (let style = 0; style < styles.length; style++) {
        const examples = [], exceptions = [], names = new Set();
        rows.forEach((row, i) => {
          const a = row.tokens[from], b = row.tokens[to];
          const expected = guesses[i][style];
          if (b.raw === expected) {
            names.add(expected.toLowerCase());
            examples.push({ line: row.line, left: a.raw, right: b.raw, start: b.start, end: b.end });
          } else {
            exceptions.push({ line: row.line, start: b.start, end: b.end,
              actual: b.raw, expected, reference: a });
          }
        });
        if (names.size < 2 || examples.length < minimum) continue;
        if (!best || examples.length > best.examples.length) best = { examples, exceptions };
        if (!exceptions.length) return best;
      }
    }
    return best;
  }

  function inspect(rows, report) {
    if (rows.length < 3) return;
    report.groups++;
    const columns = rows[0].tokens.map((_, i) => i).filter(i =>
      rows.some(r => r.tokens[i].raw !== rows[0].tokens[i].raw)
    );
    const choices = new Map();
    function consider(rule, b) {
      for (const change of rule.exceptions) {
        const key = JSON.stringify([change.line, b, change.expected]);
        if (!choices.has(key)) choices.set(key, {
          ...change, support: rule.examples.length, total: rows.length,
          examples: rule.examples, votes: 0
        });
        choices.get(key).votes++;
      }
    }
    for (const a of columns) {
      for (const b of columns) {
        if (a >= b) continue;
        const forward = infer(rows, a, b);
        const reverse = infer(rows, b, a);
        const support = Math.max(forward?.examples.length || 0, reverse?.examples.length || 0);
        if (!support) continue;
        report.patterns++;
        // A transformation can lose information (userID -> user_id).
        // Don't call a consistent pair wrong just because it doesn't round-trip.
        if (support === rows.length) continue;
        if (forward?.examples.length === support) consider(forward, b);
        if (reverse?.examples.length === support) consider(reverse, a);
      }
    }
    // Two independent agreements beat one. For ties suggest changing the right
    // side. This is a review order, never permission to rewrite the source.
    const byLine = new Map();
    const originals = new Map(rows.map(r => [r.line, r.tokens]));
    const signatures = new Set(rows.map(r => r.tokens.map(t => t.raw).join('\0')));
    const ordered = [...choices.values()].sort((a, b) =>
      b.votes - a.votes || b.support - a.support || b.start - a.start);
    for (const hit of ordered) {
      if (byLine.has(hit.line)) continue;
      // Don't turn a line into a verbatim duplicate of a sibling.
      const changed = originals.get(hit.line).map(t => t.start === hit.start ? hit.expected : t.raw);
      if (!signatures.has(changed.join('\0'))) byLine.set(hit.line, hit);
    }
    report.findings.push(...byLine.values());
  }

  function scan(source) {
    const report = { findings: [], groups: 0, patterns: 0, skipped: 0 };
    const lines = source.split(/\r\n?|\n/);
    if (source.length > 100000 || lines.length > 1500) {
      report.error = 'Try a smaller block. The limit is 1,500 lines or 100,000 characters.';
      return report;
    }
    let group = [];
    function flush() {
      inspect(group, report);
      group = [];
    }
    lines.forEach((line, index) => {
      if (/^\s*(?:$|\/\/|#)/.test(line)) return;
      const row = rowAt(line, index);
      if (row.shape !== group[0]?.shape) flush();
      if (row.tokens.length > 16 || row.tokens.some(t => t.parts.length > 10 || t.raw.length > 100)) {
        flush();
        report.skipped++;
      } else if (row.tokens.length > 1) {
        group.push(row);
      }
    });
    flush();
    report.findings.sort((a, b) => a.line - b.line);
    return report;
  }
  return { scan };
})();

module.exports = Squint;
