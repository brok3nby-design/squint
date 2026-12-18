# Squint

**You paste. Squint reads the fine print.**

Squint is a VS Code extension that spots names and numbers that break a pattern. Turn on **Check on Paste** once, then paste three or more similar lines as usual. Squint underlines the odd one out and suggests a fix. You decide whether to take it.

<p align="center">
  <a href="promo/Squint-voiced.mp4">
    <img src="promo/Squint-demo.gif" width="400" alt="A developer enables Check on Paste, pastes six mappings and accepts Squint's suggestion to replace shipping_city with billing_city on line 10. Both tests pass.">
  </a>
</p>

<p align="center">
  <a href="promo/Squint-voiced.mp4?raw=true">Watch the 22-second demo (MP4, with sound)</a> ·
  <a href="promo/toronto.cjs">Try the example</a> ·
  <a href="#install">Install Squint</a>
</p>

## Install

1. Download the `.vsix` from the [latest release](https://github.com/brok3nby-design/squint/releases/latest).
2. In VS Code, open the Command Palette and run **Extensions: Install from VSIX…**. Choose the file you downloaded.

Requires desktop VS Code 1.85 or newer. No account, API key or project configuration is needed to run Squint.

## Check on paste

Automatic checks are **off by default**. Run **Squint: Toggle Check on Paste** from the Command Palette, or search Settings for `squint.checkOnPaste`. Use the same command to turn it off. The command respects an existing workspace override and otherwise updates your user setting.

Paste at least three similar lines with your usual Paste command. Squint checks only the inserted text and shows the same inline suggestions and Quick Fixes as a manual check. Each cursor gets its own check. A clean paste stays quiet. Nothing is fixed automatically.

This option uses the [VS Code paste provider API](https://code.visualstudio.com/api/references/vscode-api#DocumentPasteEditProvider) in VS Code 1.97 or newer. Keep `editor.pasteAs.enabled` on so the editor sends paste events. Special **Paste As** commands, tools that bypass native paste, and older editors can use the selection shortcut instead.

## Try the demo

The first test ships to Toronto and bills to Toronto. You could swap the two cities and it would still pass.

With **Check on Paste** enabled, paste these six lines into VS Code.

```js
firstName:    row.first_name,
lastName:     row.last_name,
shippingCity: row.shipping_city,
billingCity:  row.shipping_city,
postalCode:   row.postal_code,
countryCode:  row.country_code,
```

Five mappings follow the same pattern. Squint underlines the second `shipping_city` and suggests `billing_city`.

Run `node promo/toronto.cjs` from the repo root. The second test bills to Montréal and gets Toronto. In [the example file](promo/toronto.cjs), cut lines 7–12 and paste them back. Accept the Quick Fix on line 10, save and rerun. Both tests pass.

## Review a block

- **Check** existing code by selecting similar lines and pressing **Ctrl+Alt+S** on Windows or Linux, or **Control+Option+S** on macOS. You can also right-click and choose **Squint: Check Selection**. Multiple selections are checked independently.
- **Inspect** the warning on hover to see how many lines agree and an example. Press **F8** to move to the next problem in VS Code.
- **Fix** a token by placing your cursor on it and choosing the Squint Quick Fix with **Ctrl+.** or **Cmd+.**. This changes only that token. Normal Undo works.
- **Dismiss** with **Squint: Clear Findings** in the Command Palette. A fresh check replaces the results for that file. Manual edits clear stale warnings. Accepting a suggested change rechecks the original blocks.

If the shortcut is already taken, search for `squint.checkSelection` in Keyboard Shortcuts to rebind it.

## What it spots

| Selected pattern | Suspicious line | Suggested replacement |
| --- | --- | --- |
| camelCase keys read snake_case fields | `billingCity: row.shipping_city` | `billing_city` |
| Routes call corresponding list handlers | `app.get('/orders', listEvents)` | `listOrders` |
| Assignments use matching indexes | `output[2] = input[1]` | `2` on the right |

## Where it gives up

Squint compares neighboring lines with similar punctuation. It looks for names or numbers that change together on at least two thirds of a group, with at least two distinct matching examples. It needs three or more similar lines. Manual checks report missing patterns in the status bar.

It can't tell which side you meant to change. Intentional aliases can trigger warnings. Consistent mistakes can go unnoticed. It shows one suggestion per affected line at a time. Each block is limited to 1,500 lines and 100,000 characters. Larger pastes are skipped silently. Unusually long or complex names and lines may be skipped.

The scanner runs locally on your selection or paste. It never polls the clipboard, executes code, reads other files, uploads snippets or writes a history.

## Browser edition

Open [index.html](index.html) from a local copy of the repository or download it from [Releases](https://github.com/brok3nby-design/squint/releases/latest). Paste anywhere to replace the example. Review each suggestion, then copy the block. The page works offline.

## Launch kit

[Download the complete kit (ZIP)](output/Squint-launch-kit.zip?raw=true) or browse the [originals](promo/). The kit includes both video formats, each with and without voiceover, the [four-slide carousel](output/pdf/Squint-carousel.pdf), social graphics, [launch copy and alt text](promo/launch-copy.md), and [studio notes](promo/studio-notes.md).

[Feed video (4∶5)](promo/Squint-voiced.mp4) · [Vertical video (9∶16)](promo/Squint-vertical-voiced.mp4) · [Social preview](promo/github-preview.png)

## Development

Use Node.js 22.22 or newer and npm. The extension has no runtime dependencies or compilation step.

| Command | Purpose |
| --- | --- |
| `npm test` | Run scanner and paste tests and check that the browser copy matches. |
| `npm run test:host` | Run integration tests in a separate VS Code window. Requires `code` on PATH or `VSCODE_EXECUTABLE` set to the desktop executable. |
| `npm run sync` | Refresh the embedded copy in `index.html` after editing `src/engine.js`. |
| `npm run package` | Build a VSIX with the pinned Microsoft packager. npm downloads it on first use. |

For native paste tests, copy a disposable plain-text string, then run `npm run test:host -- --paste`. This optional test temporarily replaces the system clipboard and restores its text if unchanged. Rich formatting is not preserved.

Open the repository in VS Code and press **F5** to try changes in a separate Extension Development Host.

## License

[MIT](LICENSE) · Brok3n by Design
