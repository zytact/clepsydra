# Config panel

The visual editor for the proxy's `config.yaml`: tabs of settings, a floating save bar, and a diff dialog before every write.

## Sub-features

- Tabs: Common, Access & Authentication, Network Configuration, Logging & Diagnostics, Streaming Configuration, Advanced & Experimental, Payload Configuration. Each setting renders inside `#cfg-field-<fieldId>`.
- Editing a setting shows the save bar ("Unsaved changes", "Save changes"). "Save changes" opens "Review Changes" with the YAML diff, and "Confirm Save" writes it.
- Advanced & Experimental > Antigravity holds "Use Antigravity Credits" (`oauth.providers.antigravity.antigravity-credits`) and "Keep the Antigravity CLI login's 5-hour windows rolling" (`oauth.providers.antigravity.cli-login-keep-five-hour-window-rolling`), both off by default.

## How to get to it (user POV)

- Sidebar "Config Panel", then a tab, then a collapsible section.

## Driving it with drive.mjs

Saving changes the proxy's config. Never save against the user's live proxy. Point the panel at the isolated proxy from the `verify-clepsydra-proxy` skill in `../clepsydra-proxy` instead:

```bash
source /tmp/verify-clepsydra-proxy/session.env
export VERIFY_BACKEND="$BASE" CLIPROXY_MANAGEMENT_KEY="$KEY"
$V/launch.sh
node $V/drive.mjs login
node $V/drive.mjs click 'text=Config Panel'
node $V/drive.mjs click 'text=Advanced & Experimental'
node $V/drive.mjs click 'text=Antigravity'
node $V/drive.mjs eval "document.querySelector('#cfg-field-antigravityCliLoginKeepFiveHourWindowRolling input').click()"
node $V/drive.mjs click 'text=Save changes'
node $V/drive.mjs shot "$EVIDENCE/config-diff.png"
node $V/drive.mjs click 'text=Confirm Save'
grep -n cli-login-keep "$RUN_DIR/config.yaml"
```

Proof: the diff adds `providers: antigravity: cli-login-keep-five-hour-window-rolling: true` under `oauth`, `config.yaml` holds it after "Confirm Save", and the proxy logs `config successfully reloaded`.

## Gotchas

- Switches render a hidden `<input>`, so `drive.mjs click` on it times out. Click it with `eval`, as above.
- Launch the isolated proxy and the panel from a shell that stays alive for the whole drive, such as one background command that ends in `sleep`. When the launching shell is cleaned up, Vite, the browser and the proxy can all go down with it.
