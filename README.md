# Squint

**Find the bit you forgot to change.**

You copied the shipping address, renamed the field and left the value alone. Both cities are strings. The compiler is delighted.

Select a block of similar lines in VS Code and press **Ctrl+Alt+S** on Windows or Linux, or **Control+Option+S** on macOS. Squint underlines the suspect token and adds a suggestion at the end of the line.

```text
firstName:    row.first_name,
lastName:     row.last_name,
shippingCity: row.shipping_city,
billingCity:  row.shipping_city,    Squint → billing_city?
```

The suggestion is an editor annotation. Your file stays put.

## Install

1. Download the `.vsix` from the [latest release](https://github.com/brok3nby-design/squint/releases/latest).
2. In VS Code, open the Command Palette and run **Extensions: Install from VSIX…**. Choose the file you downloaded.

Requires desktop VS Code 1.85 or newer. No account, API key or project configuration is needed to run Squint.

## Check on paste

Automatic checks are **off by default**. Run **Squint: Toggle Check on Paste** from the Command Palette, or search Settings for `squint.checkOnPaste`. Use the same command to turn it off. The command respects an existing workspace override and otherwise updates your user setting.

Paste at least three similar lines with your usual Paste command. Squint checks only the inserted text and shows the same inline suggestions and Quick Fixes as a manual check. Each cursor gets its own check. A clean paste stays quiet. Nothing is fixed automatically.

This option uses the [VS Code paste provider API](https://code.visualstudio.com/api/references/vscode-api#DocumentPasteEditProvider) in VS Code 1.97 or newer. Keep `editor.pasteAs.enabled` on so the editor sends paste events. Special **Paste As** commands, tools that bypass native paste, and older editors can use the selection shortcut instead.

## Review a block

- **Check** with the shortcut, or right-click a selection and choose **Squint: Check Selection**. Multiple selections are checked independently.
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

[MIT](LICENSE) · brok3nby-design
