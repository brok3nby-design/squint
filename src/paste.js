'use strict';

// The paste provider runs before VS Code actually inserts anything. Remember
// only the destination offsets. A cancelled paste must not arm arbitrary edits.
function createPasteTracker() {
  const pending = new WeakMap();

  function begin(document, ranges) {
    pending.set(document, {
      version: document.version,
      expires: Date.now() + 3000,
      targets: new Map(ranges.map(r => [document.offsetAt(r.start), document.offsetAt(r.end)]))
    });
  }

  function consume({ document, contentChanges, reason }) {
    const request = pending.get(document);
    if (!request || !contentChanges.length) return [];
    pending.delete(document);
    if (reason !== undefined || document.version !== request.version + 1 ||
        Date.now() > request.expires) return [];

    // VS Code reports offsets in the document *before* the paste. Earlier
    // replacements shift subsequent cursors, including skipped small inserts.
    const spans = [];
    let delta = 0;
    for (const change of [...contentChanges].sort((a, b) => a.rangeOffset - b.rangeOffset)) {
      const { rangeOffset, rangeLength, text } = change;
      const from = rangeOffset + delta;
      delta += text.length - rangeLength;
      if (request.targets.get(rangeOffset) !== rangeOffset + rangeLength) continue;
      if (text.length > 100000 || text.indexOf('\n') === text.lastIndexOf('\n')) continue;
      spans.push({ from, to: from + text.length });
    }
    return spans;
  }

  return { begin, consume, forget: document => pending.delete(document) };
}

module.exports = { createPasteTracker };
