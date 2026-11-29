# Routing

The board of everything the proxy can route a request to, ordered into priority tiers, with the gateway policy beside it.

## Sub-features

- Tiers by priority, highest first ("Preferred" is tier 1), ending in "All unavailable · Returns an error".
- Member cards for API keys, compat providers and credentials, each with its traffic share. Runtime-only credentials show a lock and cannot be dragged.
- Quota-only credentials (the Antigravity CLI login) never appear on the board, because the proxy never routes to them.
- Model picker ("All models (type a model to preview its route)") previews one model's route.
- Gateway policy: Round-robin, Weighted round-robin, Fill first, Session affinity, Retry rounds, Credentials per round.
- Dragging a member or editing a weight opens a save bar with a change review.

## How to get to it (user POV)

- Sidebar "Routing".
- `#/routing`.

## Driving it with drive.mjs

```bash
node $V/drive.mjs click 'text=Routing'
node $V/drive.mjs wait 'text=All unavailable' 20000
node $V/drive.mjs eval '[...document.querySelectorAll("[draggable]")].map(e=>e.innerText)'
node $V/drive.mjs shot "$EVIDENCE/routing.png"
```

Proof: one card per routable member, and none for the quota-only account the Auth Files page tags "From Antigravity CLI". Under round-robin and weighted round-robin, the serving tier's shares add up to about 100% (each is rounded to one decimal). Fill first shows no shares.

## Gotchas

- Saving the board writes priorities, weights and the routing config to the live proxy. Read-only proofs only, unless the user agreed.
- `eval` output prints account emails unmasked. Mask them before saving it as evidence.
