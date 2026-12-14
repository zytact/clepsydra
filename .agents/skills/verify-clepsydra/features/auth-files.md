# Auth files

The proxy's OAuth credentials: list, status, enable or disable, weight, refresh, upload and delete.

## Sub-features

- Credential cards with provider, status and identity.
- Weight and priority editing.
- Manual refresh, disable, delete, upload.
- Batch delete from the toolbar sends only the selectable names in the confirmation snapshot.
- Sign-in prompt: when the backend reports `recovery.requires_sign_in` or `next_action: sign_in`, the card shows a status dot, the label and a "Sign in" button that opens the credential recovery dialog.
- Quota credit reset: a reset button in the card's quota section when the adapter reports reset credits (Codex).
- SIWC binding: Codex files with `siwc_bind_supported` are binding targets and show a SIWC status row.
- Quota-only entries (Antigravity CLI login): titled `antigravity-cli` with no email, a "From Antigravity CLI" tag whose `title` is the hint "Managed by Antigravity CLI. Quota comes from agy usage, which doesn't report the account email or plan.", the same hint as the card footer, the quota section, and no toggle, download, delete, prefix edit, cooldown reset, bulk selection, sign-in prompt, quota credit reset or SIWC binding. The only button is "Check quota". The backend answers 409 to those actions anyway. "Check quota" reads `GET /v8/management/antigravity-cli/usage`, never `api-call`, and shows the Gemini and Claude/GPT groups without a plan chip.

## How to get to it (user POV)

- Sidebar "Auth Files".
- `#/auth-files`.

## Driving it with drive.mjs

```bash
node $V/drive.mjs route /auth-files
node $V/drive.mjs wait 'text=claude' 15000
node $V/drive.mjs shot "$EVIDENCE/auth-files.png"
```

- Quota-only card: `eval` that the card with the tag has no `input[type=checkbox]`, no `[class*=signIn]`, and "Check quota" as its only button, and that `[class*=LoginSourceTag-module__tag]` has the hint as its `title`. Needs the quota-only backend described in quota.md.

```bash
node $V/drive.mjs eval '[...document.querySelectorAll("[class*=AuthFileCard-module__card]")].map(c => ({ quotaOnly: !!c.querySelector("[class*=LoginSourceTag-module__tag]"), checkbox: !!c.querySelector("input[type=checkbox]"), signIn: !!c.querySelector("[class*=signIn]"), buttons: [...c.querySelectorAll("button")].map(b => (b.getAttribute("aria-label") || b.innerText).trim()).filter(Boolean) }))'
```

Proof: one card per file the proxy reports at `GET /v8/management/credentials`.

## Gotchas

- Disable, delete and weight edits change the live proxy. Read-only proofs only, unless the user agreed.
- The live Windows proxy has no Codex account and no credential that needs sign-in, so the sign-in prompt, quota credit reset and SIWC binding cannot be shown live. `tests/siwcBinding.test.ts` and `tests/authFileBatchDelete.test.ts` cover their quota-only gating.
