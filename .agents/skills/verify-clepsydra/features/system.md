# System

The connection and version summary, the proxy's available models, and the quick links.

## Sub-features

- Header: "System Information", the connection status, the proxy URL and the deployment ID, each with a copy button, and "Check for updates".
- Summary card titled "Clepsydra" with Management UI Version, CLI Proxy API Version and Build Time.
- Available Models: a count, a search box ("Search models or aliases") that filters by model or alias and reads "No matching models" when nothing matches, and one copy button per model. A copied model flips its glyph to a check and announces "Copied" for about 1.4s.
- Quick Links: Main Repository (`github.com/router-for-me/CLIProxyAPI`), WebUI Repository (`github.com/zytact/clepsydra`), Documentation.
- Local Login Data: "Clear login data" signs out and forgets the saved key.

## How to get to it (user POV)

- Sidebar "System Information".
- `#/system`.

## Driving it with drive.mjs

```bash
node $V/drive.mjs click 'text=System Information'
node $V/drive.mjs wait 'text=Available Models' 20000
node $V/drive.mjs fill 'input[placeholder="Search models or aliases"]' 'opus'
node $V/drive.mjs click 'role=button:Copy claude-opus-4-8'
node $V/drive.mjs eval 'document.querySelector("button[aria-label=\"Copy claude-opus-4-8\"] [data-copied]").dataset.copied'
node $V/drive.mjs eval '[...document.querySelectorAll("a[href*=github]")].map(a => a.href)'
```

Proof: the summary card is titled "Clepsydra", the WebUI link points at `zytact/clepsydra`, the search narrows the model list and its empty state reads "No matching models", and `data-copied` reads `true` right after a copy. In dark theme "Check for updates" is off-white with black text, not blue.

## Gotchas

- Read `data-copied` in the same call chain as the click. It resets after 1.4s.
- Under the dev server on Windows, Management UI Version reads `""`. Upstream's `vite.config.ts` runs `git describe ... 2>/dev/null || echo ""` through `cmd`, which prints the quotes. Production builds set `VERSION`.
- "Clear login data" logs the browser out. A later `route` lands on `#/login`; run `login` again.
