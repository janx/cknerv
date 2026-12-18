# cknerv CLI — Smoke Test

Manual + programmatic verification that `cknerv` correctly visualizes a
running CKB chain. Run before tagging a cknerv release or after any change
to `cknerv-adapter-ckb`, `cknerv-server`, or the SPA.

## Quick smoke

The short form, for any change that touches `cknerv-cli`, `cknerv-server`,
`cknerv-adapter-ckb`, persistence, or the SPA boot path:

```bash
cargo build --release -p cknerv-cli
./target/release/cknerv run --no-open --port 17001
```

Then verify:

- `GET /api/entities/chain/snapshot` returns
  `{revision, chain, chain_nodes, peers}`.
- `GET /api/projections/cells/snapshot` returns `{revision, snapshot}` with
  `snapshot.cells`.
- The chain tip advances when the node advances.
- Ctrl-C persists `<workdir>/data/cknerv-state.json` and releases the port.
- `<workdir>/logs/cknerv.log` holds every line the run logged. Read it for
  warnings and errors; it does not depend on stdout having been redirected.

The rest of this document is the longer manual checklist.

## Prerequisites

- A running CKB node with JSON-RPC enabled (default `http://localhost:8114`).
  Any of: local devnet, Nervos pudge testnet node, or mainnet node.
- `cknerv` binary built: `cargo build -p cknerv-cli --release`
- A browser (for the visual checklist).

## Quick start

```bash
# Against the default local node (:8114):
./target/release/cknerv

# Against an explicit RPC + port:
./target/release/cknerv run --rpc http://localhost:8114 --port 7001

# Headless (no browser auto-open):
./target/release/cknerv run --no-open
```

## Hosted mode

Use a separate workdir and the freshly built release binary. Configure
`[dashboard].hosted = "Little Otter"`, a free dashboard port, and the CKB
RPC endpoint. Start without `--no-open`: hosted mode must suppress browser
opening even if the file has `open = true`.

- Confirm `/runtime-config.js` contains the name and uses `Cache-Control:
  no-cache`. The chain snapshot's `ckb:local` row has the same `label`.
- Open the service through a same-machine HTTPS reverse proxy at the domain
  root, with normal public Host/Origin headers and WS upgrade forwarding.
  Check the [proxy example](../../docs/configuration.md#hosted-dashboards).
- The page title and node anchor preserve the name's case; inspect the node
  and a peer. `NODE`, `AT NODE HEAD`, and `NODE PING` refer to service-node
  observations. Also try a long Unicode name; the anchor is bounded and
  the card keeps the full name. Picking still selects `ckb:local`.
- Check chain, cells and (when enabled) semantics streams use WSS, show live
  data, and reconnect after a short interruption. Multiple browsers share
  the same source data and have independent presentation controls.
- Confirm configured proxy request/connection limits reject excess traffic.
  Simulated upstream failures show summaries, with details in server logs.
- Stop with SIGTERM, confirm state is saved and the port is released. Restart
  with a second name, then with `hosted = false`, refreshing the page each
  time. The restored node keeps its ID, metadata and tip; no purge is needed.
- Back in local mode, public Host/Origin requests must return 403 for both
  HTTP and WS, while loopback requests still work. Verify Ctrl-C also saves
  and releases the port.

## Endpoint shapes

cknerv-server exposes two chain-generic snapshot endpoints. Verify the JSON
shape before scripting against it — the grep/parse patterns below depend on
this structure.

`GET /api/entities/chain/snapshot` — envelope
`{revision, chain, chain_nodes, peers}`. `tip` is **nested under `chain`**, not
at the top level:

```json
{
  "revision": 87,
  "chain": {
    "tip": 19431450,
    "total_blocks": 19,
    "total_txs": 35,
    "reorgs": 0,
    "epoch": { "number": 14268, "index": 509, "length": 1800 },
    "mempool": { "pending": 4, "proposed": 0, "orphan": 0, "min_fee_rate": 1000 },
    "recent_blocks": [ { "number": 19431432, "hash": "0xbc65…" } ],
    "recent_tx_hashes": [ { "block": 19431432, "tx_hash": "0x8cf5…" } ],
    "chain_name": "ckb"
  },
  "chain_nodes": [ { "id": "ckb:local", "label": "ckb-local", "is_miner": false } ],
  "peers": [ { "node_id": "QmXxxx…", "addr": "/ip4/…/tcp/8115", "direction": "outbound", "version": "0.201.0", "latency_ms": 42, "best_known": 19431450, "connected_ms": 250000 } ]
}
```

`GET /api/projections/cells/snapshot` — envelope `{revision, snapshot}`.
The rows live under `snapshot.cells` and carry the *staged* set, not the whole
retained galaxy; whole-galaxy aggregates live under `snapshot.stats`, and
cumulative counters are `snapshot.total_births` / `snapshot.total_deaths`. The
reservoir this procedure hydrates (50,000 Cells) is larger than the
12,000-Cell stage, so counting rows counts the STAGE; the retained live set is
`snapshot.stats.in_view`:

```json
{
  "revision": 87,
  "snapshot": {
    "cells": [ { "id": 0, "born_at_ms": 0, "death_at_ms": null, "birth_block": 19431432, "tag": null, "out_point": { "...": "..." }, "capacity": 0, "data_hex": "0x", "content_hash": "0x…" } ],
    "total_births": 58,
    "total_deaths": 10,
    "last_pulse_at_ms": 0,
    "recent_links": [],
    "stats": { "in_view": 48, "data_bearing": 3, "capacity_shannons": 0, "by_kind": {}, "by_lock": {}, "by_asset": {}, "scripts": { "...": "..." } }
  }
}
```

(The projection name in the route path is literally `cells` — it is
`CellGalaxy::name()`.)

Verify both HTTP representations against one settled revision. Disable any
client auto-decompression when recording encoded bytes:

```bash
curl -sS -H 'Accept-Encoding: identity' -D /tmp/cknerv-raw.headers \
  -o /tmp/cknerv-cells.raw \
  http://localhost:17001/api/projections/cells/snapshot.bin
curl -sS --raw -H 'Accept-Encoding: gzip' -D /tmp/cknerv-gzip.headers \
  -o /tmp/cknerv-cells.gz \
  http://localhost:17001/api/projections/cells/snapshot.bin
gzip -dc /tmp/cknerv-cells.gz | cmp - /tmp/cknerv-cells.raw
grep -i '^vary:.*accept-encoding' /tmp/cknerv-raw.headers
grep -i '^content-encoding: gzip' /tmp/cknerv-gzip.headers
test "$(grep -i '^x-snapshot-revision:' /tmp/cknerv-raw.headers | tr -d '\r')" = \
     "$(grep -i '^x-snapshot-revision:' /tmp/cknerv-gzip.headers | tr -d '\r')"
test "$(curl -sS -o /dev/null -w '%{http_code}' \
  -H 'Accept-Encoding: identity;q=0, gzip;q=0' \
  http://localhost:17001/api/projections/cells/snapshot.bin)" = 406
test "$(curl -sS -o /dev/null -w '%{http_code}' \
  http://localhost:17001/api/projections/semantics/snapshot.bin)" = 404
```

In DevTools, confirm the two bootstrap requests start while the App and
ReactDOM chunks are still loading. Throttle or block one chunk: the static
shell must remain visible, name the module failure, and keep `RELOAD`
available. With a delayed App and an advancing chain, the mounted streams must
resume from the snapshot's own revision; a gap beyond ring coverage must take
the normal full-resync path. On `?dev=1`, the first Cell cache ingest must be
present in `window.__cellFieldStats()`; the ordinary page must expose no hook.

The corresponding required WebSocket routes are:

- `/api/entities/chain/stream?since=<revision>`
- `/api/projections/cells/stream?since=<revision>`

`GET /api/projections/semantics/snapshot` is always available when the CLI
registers its built-in optional projection. With no `[ckbadger]` section its
source status is `disabled`, and
`GET /api/enrichment/cells/:tx_hash/:output_index` returns
`404 enrichment_disabled`, as does
`GET /api/enrichment/transactions/:tx_hash`. Neither condition affects the
required routes.

When `[ckbadger]` is configured, the additional WebSocket route is
`/api/projections/semantics/stream?since=<revision>`. Its revision is independent
from chain/cells and source health should settle to `ready`, `syncing`, `stale`,
`incompatible`, or `error` without interrupting either required stream.
After selecting or copying a retained Cell outpoint, both lazy routes should
return anchored records. The transaction response should include its block,
fee/cycles when available, a `transaction_io` action, and a
`transaction_lifecycle` action when the ckbadger lifecycle endpoint is
available. A deterministically decoded UDT Cell should additionally include an
`asset` with the same type-script hash plus its exact raw amount and available
standard/name/symbol/decimals. The semantics snapshot should then contain both
records without changing the chain snapshot revision.
Once the source is ready, the semantics snapshot should also gain an
`asset_ecosystem` and a `dao_state`. The DAO record's `statistics_block` must
not exceed its `as_of.block`; capacities and optional signed 24-hour change are
exact shannon strings, while estimated APC is in basis points. Its
`active_deposits` is ckbadger's `liveCellsCount` (deposit plus
withdrawal-request Cells), never `depositCellsCount`. It refreshes
independently from every other aggregate.
The snapshot should also gain `fork_watch`. A clear source window has neither
`recent_reorg` nor `deep_fork`; otherwise every fork point and tip must be at or
below `as_of.block`, except that an old/indexed branch tip may be higher. An
active deep fork must match its persisted deep event, while its live-chain tip
and hash must equal `as_of`. This indexed history refreshes independently and
must not change the canonical chain revision or `reorgs` count.
The semantics snapshot should also gain an
`activity_feed` carrying exactly seven kind summaries — transfer, dao, token,
object, identity, protocol, script, in that order — each with an hour's count
of canonical, anchor-bounded events, a flag saying whether that count is a
floor, and the newest event of that kind at any age. It is refreshed
independently and must not contain participant addresses or arbitrary protocol
metadata.
It should also gain `transaction_horizon`, whose hourly/daily arrays contain at
most 24/14 non-negative counts and which contains no source bucket labels. Its
`as_of` is a compatibility anchor rather than a claim that the independently
cached summary was generated at that exact block. This summary refreshes
independently and must not change canonical chain state.
If ckbadger's network crawler is enabled and has completed a round, the snapshot
should additionally gain `network_atlas`. Its country and version bucket totals
must each equal `indexed_peers`; its round counts must close both ways
(`last_round_reachable + exhausted_candidates + foreign_peers` equals
`candidate_peers`, and `last_round_reachable + verified_unavailable_peers`
equals `verified_retained_peers`), the first of those being what the reach bar
is drawn as three widths of; and no peer ID or address should appear. With the crawler disabled, `network_atlas` stays
absent while all other configured enrichment capabilities continue normally.
The same crawler also supplies `network_roster`, the atlas's twin and the only
streamed record that names peers: at most 256 entries, each carrying a base58
`node_id` the peer lookup can be keyed by, ordered by that id so one known set
arrives as the same list round after round. `truncated` says the crawler knows
more nodes than the roster names, whether because a page said there was more
behind it or because the budget ran out before every rung of the gradient had
been asked after. A roster is published only when its `crawl_round` advances,
and it clears with the crawler.

Every entry carries a `state` of `reachable`, `verified_unavailable` or
`advertised_unverified` — never `foreign_network` or `no_completed_observation`,
which are counted on the reach bar and named by nobody.
`latest_positive_observed_ms` is on every entry, and it is the only clock that
is: `last_advertised_ms` joins `version`, `country`, `asn`, `last_reachable_ms`
and `rtt_ms` in being present only when the crawler has something to put there,
and ABSENT rather than `"Unknown"` when it does not — `"Unknown"` is the
crawler's own word for a peer it reached and could not place, and the two must
not read alike. `addr` is on every entry by construction: a peer upstream holds
no address for is one the adapter leaves off rather than naming `Unknown`. The
colony stages all three states.
The snapshot should also gain `galaxy_composition`. It is composed for the
CURATED FIELD — the 12,000-Cell stage less the 1,200 seats the tip window holds
for the newest live Cells — so with sufficient indexed candidates it contains
2,160 `dao`, 7,560 `typed`, and 1,080 `plain` Cells. Every entry must carry a real outpoint,
node-derived content hash, and matching asset taxonomy. Replacing this record
must not change the canonical cells projection revision or counters.

Each route emits a `{"kind":"heartbeat","revision":N}` frame after roughly
five seconds without a data frame, and one immediately when a subscriber
connects with nothing to replay. A heartbeat confirms browser transport
freshness; it does not imply that the CKB node tip advanced.

When `recent_links` is non-empty, each link must include
`endpoint_anchors: [{id, pos_seed, content_hash, resolved}, ...]` in
inputs-then-outputs order. The anchors remain available after the bounded full
Cell records age out. A `resolved: false` anchor was derived from a consumed
outpoint the projection never held, so it names an address but carries no
content and does not appear in `from_ids`.

## Programmatic smoke (no browser)

Boot cknerv pointed at a live node, then poll its HTTP API to confirm the
chain entity advances and cells accumulate. Note the `chain.tip` JSON path
(`tip` is nested under `chain`) and the `snapshot.cells` array path.

```bash
SMOKE_WORKDIR=$(mktemp -d /tmp/cknerv-smoke.XXXXXX)
./target/release/cknerv init -C "$SMOKE_WORKDIR"
# There is no quick-hydration knob any more: the reservoir target is the
# built-in 50,000 and a legacy `cell_cap` line is ignored. Boot hydration
# therefore runs for real — seconds on a short devnet chain, minutes against
# a mainnet node while it scans back for 50,000 outputs still live at the
# anchor. `--backfill-blocks N` bounds that scan, but a run stopped by the
# limit before the target never records the completion marker (it persists
# target 0, deliberately), and step 5 below needs that marker to resume — so
# do not use the flag here.
./target/release/cknerv run -C "$SMOKE_WORKDIR" \
  --rpc http://localhost:8114 --no-open --port 17001 \
  > /tmp/cknerv_smoke.log 2>&1 &
CKNERV_PID=$!
STATE_FILE="$SMOKE_WORKDIR/data/cknerv-state.json"
for _ in $(seq 1 600); do
  test -s "$STATE_FILE" && break
  sleep 1
done
test -s "$STATE_FILE"

# 1. Chain entity reflects the real chain. tip is nested under .chain
TIP1=$(curl -s http://localhost:17001/api/entities/chain/snapshot \
  | python3 -c "import sys,json; print(json.load(sys.stdin)['chain']['tip'])")
echo "tip after 5s: $TIP1"

# Cross-check: cknerv's tip should equal the node's get_tip_block_number
NODE_TIP=$(curl -s -X POST -H "content-type: application/json" \
  --data '{"jsonrpc":"2.0","method":"get_tip_block_number","params":[],"id":1}' \
  http://localhost:8114 | python3 -c "import sys,json; print(int(json.load(sys.stdin)['result'],16))")
echo "node tip: $NODE_TIP  (should be ≈ $TIP1; cknerv may trail by a block or two — async ingest)"

# 2. Wait for the chain to advance (devnet ~5s/block; testnet/mainnet ~10s)
sleep 30
TIP2=$(curl -s http://localhost:17001/api/entities/chain/snapshot \
  | python3 -c "import sys,json; print(json.load(sys.stdin)['chain']['tip'])")
echo "tip after 35s: $TIP2"
# Assert: TIP2 > TIP1 (chain advanced) — unless the chain itself is idle

# 3. Cells accumulated. The cell set is snapshot.cells (an array)
SNAP=$(curl -s http://localhost:17001/api/projections/cells/snapshot)
STAGED=$(echo "$SNAP" \
  | python3 -c "import sys,json; print(sum(c['death_at_ms'] is None for c in json.load(sys.stdin)['snapshot']['cells']))")
RETAINED=$(echo "$SNAP" \
  | python3 -c "import sys,json; print(json.load(sys.stdin)['snapshot']['stats']['in_view'])")
echo "live cells retained: $RETAINED  (target: 50000, or fewer only if genesis was reached)"
echo "live cells staged:   $STAGED  (the display budget, at most 12000)"

kill -INT $CKNERV_PID
wait $CKNERV_PID

# 4. Graceful shutdown persisted a valid derived-state file.
test -s "$STATE_FILE"
SAVED_TIP=$(python3 -c \
  "import json,sys; print(json.load(open(sys.argv[1]))['entities']['chain']['tip'])" \
  "$STATE_FILE")
HYDRATED_TARGET=$(python3 -c \
  "import json,sys; print(json.load(open(sys.argv[1]))['projections']['cells']['hydrated_cell_target'])" \
  "$STATE_FILE")
echo "persisted tip: $SAVED_TIP"
echo "persisted Cell target: $HYDRATED_TARGET  (must be 50000)"

# 5. Restart from the same workdir and confirm resume, not boot backfill.
./target/release/cknerv run -C "$SMOKE_WORKDIR" \
  --rpc http://localhost:8114 --no-open --port 17001 \
  > /tmp/cknerv_smoke_resume.log 2>&1 &
CKNERV_PID=$!
sleep 5
grep -F "restored state found (tip $SAVED_TIP)" /tmp/cknerv_smoke_resume.log
RESUMED_TIP=$(curl -s http://localhost:17001/api/entities/chain/snapshot \
  | python3 -c "import sys,json; print(json.load(sys.stdin)['chain']['tip'])")
echo "tip after resume: $RESUMED_TIP  (must be >= persisted tip)"

kill -INT $CKNERV_PID
wait $CKNERV_PID
```

Pass criteria:

- chain snapshot returns a `chain.tip` matching the node's `get_tip_block_number`
  (cknerv may trail by a block or two — it ingests blocks asynchronously)
- tip advances over the observation window (if the chain is producing blocks)
- `snapshot.stats.in_view` reaches the built-in 50,000-live-Cell reservoir
  target, unless the reverse scan reached genesis with fewer globally available
  Cells; `snapshot.cells` holds the staged subset, at most 12,000
- persisted `projections.cells.hydrated_cell_target` is `50000`
- after boot replay completes, `data/cknerv-state.json` exists before shutdown
- no panics in cknerv's stdout (`grep -iE "panic|error|fatal" /tmp/cknerv_smoke.log`)
- `logs/cknerv.log` in the workdir holds the same events as that stdout
  capture, without colour codes, and a second run appends to it
- clean SIGINT shutdown persists a non-empty state file, exits, frees the port,
  and leaves no orphan process
- restart logs the restored tip, skips boot backfill, and serves a tip greater
  than or equal to the persisted tip

## Visual checklist (browser)

Open `http://localhost:7001` (or whatever `--port` you used):

- [ ] Topology renders within ~5s of opening
- [ ] The chain panel shows tip > 0, epoch, mempool stats
- [ ] The CELL MESH panel shows a cell count
- [ ] Cells appear in the galaxy as the chain advances
- [ ] Clicking a cell selects it (selection ring appears)
- [ ] The wheel zooms the stage smoothly, over the stage and over a rail
      panel's values; over a panel that scrolls it scrolls the panel
- [ ] After orbiting, `H` or a double-click on empty stage flies the camera
      back to the fitted view (the PANELS menu's KEYS line names the key)
- [ ] No errors in browser DevTools console
- [ ] Tip advances steadily (watch the chain panel's tip readout)
- [ ] After ~30 min: chain entity tip matches `curl get_tip_block_number`
- [ ] No `CONNECTING DATA PLANE` band appears during boot over an open,
      current socket (a caught-up subscriber is told at once), and no
      transport band remains after both streams connect
- [ ] On an idle chain, transport remains nominal for more than 15 seconds
- [ ] DevTools Network → WS shows both streams receiving a heartbeat about
      every five seconds when there are no data frames, the first one
      immediately after a caught-up connect
- [ ] Stop cknerv while leaving the page open: the band reads
      `STREAM INTERRUPTED`, then `DATA FROZEN` after about 15 seconds, and the
      tab title leads with `FROZEN · ` once the chain stream is stale
- [ ] Restart cknerv on the same port: both streams reconnect without
      reloading the page, the band reads `DATA PLANE LIVE` over the channels
      the outage was about for a moment and then leaves, and the tab title
      drops `FROZEN · `
- [ ] CKB node sync/IBD state remains visually separate from transport health

On a phone, or a phone emulated at 393×659 and 852×393 (the contract and its
four geometries are in `ui-app/VISUAL_REVIEW.md` under "Phone Layout"):

- [ ] At rest the stage shows a 44 px bar with `MENU`, the galaxy whole
      between the bar and the tabs, and a row of module tabs, with no panel
      standing over the galaxy
- [ ] A tab opens its panel in one sheet — under the stage in portrait, to its
      right in landscape — and the galaxy moves into the band the sheet
      leaves; a second tab replaces the first, and a tap on the stage closes it
- [ ] `MENU` is whole and on screen, and opens `SND·06`, `STAGE·07`, and
      `GL·08` in that same sheet
- [ ] Tapping a Cell seats `CELL SCAN` and one reading plate inside the stage;
      the page tags turn the plate, and `FACTS` does not scroll
- [ ] Tapping a peer stands its card beside, above, or below the peer and
      inside the stage, never over the peer it points at

With a local ckbadger service configured (v1.0.0 or newer, the oldest cknerv
reads):

- [ ] The top strip shows `CKBADGER` with ready/syncing/stale state and lag
- [ ] Once ready, the semantics snapshot gains `asset_ecosystem` with exact
      shannon capacities, byte knowledge size, and basis-point shares
- [ ] The semantics snapshot gains `dao_state` with a statistics block no
      newer than its validated anchor, exact shannon values, and basis-point APC;
      its `active_deposits` equals `dao/statistics`' `liveCellsCount` at that
      block, not its `depositCellsCount`
- [ ] The semantics snapshot gains `fork_watch`; any recent/deep event is
      canonical-tip anchored, and a clear recent window replaces an older event
- [ ] The semantics snapshot gains an `activity_feed` of exactly seven kind
      summaries in the fixed order, none of whose events exceed its validated
      anchor, and whose `in_window` counts only what falls inside `window_ms`
- [ ] The semantics snapshot gains anchored `transaction_horizon` with at most
      24 hourly / 14 daily count buckets and no localized source labels
- [ ] With ckbadger's crawler enabled, the semantics snapshot gains a
      `network_atlas` whose two histograms each total `indexed_peers`, whose
      round counts close both ways, and which contains no peer identities
- [ ] `PEER MESH` shows every reach-bar cohort in the legend including the ones
      reading `0`, and no strip captions itself as a sample
- [ ] It also gains a `network_roster` of at most 256 entries at the atlas's
      round, every `node_id` base58 and the list ordered by it; a refresh at the
      same `crawl_round` publishes no second roster delta
- [ ] Every roster entry carries a `state` of `reachable`,
      `verified_unavailable` or `advertised_unverified`, and every
      `advertised_unverified` entry ABSENTS `version`, `country`, `asn`,
      `last_reachable_ms` and `rtt_ms` rather than spelling any of them
      `"Unknown"`
- [ ] The colony stages only the two verified states; an
      `advertised_unverified` peer rides the record without standing a mark
- [ ] The semantics snapshot gains an anchored `script_registry` naming only the
      identities the cells projection's census reports, each entry by the
      lookup's answer for its own `(code_hash, hash_type)` pair, with
      `unresolved` counting the rest; `STAGE SAMPLE` then spells its lock/asset
      bars with those names instead of the four pinned families
- [ ] The semantics snapshot gains an anchored `script_family_census` in which
      `m-NFT` and `Spore` are `object`, `.bit Account`, `.bit Cell`, `did:ckb`
      and `Cells Account` are `identity`, and the token registry's families
      (`xUDT`, `sUDT`, …) are `token`; the service log carries no warning that
      the catalogue lists no family with a pinned id
- [ ] With the crawler disabled, `network_atlas` and `network_roster` both
      remain absent while source health, Cell detail, ecosystem, DAO, and
      activity enrichment still work
- [ ] The semantics snapshot gains an anchored `galaxy_composition`; over the
      default curated field its DAO:typed:plain lengths are 2160:7560:1080
- [ ] `STAGE SAMPLE` shows a `TIP WINDOW` row reading 1,200 · NEWEST BIRTHS
      with a composition on stage, and 11,488 · WHOLE STAGE without one
- [ ] Newly mined Cells appear on stage within a block or two and stay there,
      with the stage's oldest members leaving to make room — the window
      follows the tip rather than freezing on what boot happened to reach
- [ ] The resting Cell points and passive fibres use that composition, while a
      new block still advances `last_pulse_at_ms`, emits its network pulse, and
      produces live nerve routes over canonical Cells; newest link endpoints
      remain visible inside their class quotas
- [ ] Delaying or failing one aggregate endpoint leaves the source probe and
      other due aggregate refreshes responsive; no capability overlaps its own
      in-flight request
- [ ] `COMMON KNOWLEDGE BASE` shows `INDEXED NERVOS DAO` with its statistics
      block, anchor, fixed DAO totals, APC, and available 24-hour deltas
- [ ] `COMMON KNOWLEDGE BASE` keeps only the canonical `Reorgs` count;
      `fork_watch` remains available through semantics without changing it
- [ ] `COMMON KNOWLEDGE BASE` shows a separately labeled
      `INDEXED ACTIVITY · LAST HOUR` with one row per kind —
      CKB · DAO · TOKEN · OBJECT · IDENTITY · PROTOCOL · SCRIPT — each reading
      an hour's count, the age of its newest event, and what that event was
- [ ] At 768px viewport height, `ACTIVITY` keeps all seven rows — the
      fingerprint bar it used to keep in their place is gone — and the
      transaction horizon folds into a header-only `TX HORIZON · H…/D…`
      section; `COMMON KNOWLEDGE BASE` does not overlap `PULSE`
- [ ] Below the rail-collapse width, `ACTIVITY` folds to a header-only
      `<total>/H` section, the `+` present only when a kind's count is a floor
- [ ] `COMMON KNOWLEDGE BASE` carries a `CELL CENSUS` section: live capacity,
      knowledge, the validated live-Cell count printed bare (no `CHAIN`, no
      `AS OF` of its own — `STALE` only when stale), one `TYPES` bar over the
      whole chain by ckbadger's menu (`CKB · TOKENS · OBJECTS · IDENTITIES ·
      DAO · SCRIPTS`, by live-Cell COUNT, never by capacity; absent until the
      roster has classified the index's families), no `LOCKS` bar and no
      top-asset list
- [ ] `PEER MESH` appends the reach bar and the country and client-version
      strips as plain rows of the panel — no `NETWORK ATLAS` heading, no strip
      captioned as a sample, the bar's own total in its caption rather than the
      strips', provenance in each bar's gloss (its caption under a pointer,
      the bar under keyboard focus) and each cohort's meaning in its segment's
      gloss, read in the legend's own line — while retaining
      direct peer count and head consensus and adding no crawler scene
      objects
- [ ] A same-height block hash mismatch shows `INCOMPATIBLE`; chain/cells keep moving
- [ ] A same-height replacement that occurs after an enrichment payload is
      fetched is rejected by the final anchor check and never appears in the
      semantics snapshot
- [ ] Clicking a Cell lazily adds address, script names, occupied-byte
      composition, and available DAO/code-cell/data facets
- [ ] The selected Cell gains one CAP/LOCK/TYPE/DATA composition orbit; it is
      absent before semantics resolve and visibly dimmer while ckbadger is stale
- [ ] Selecting a deterministically decoded UDT Cell shows its token
      name/symbol/amount and adds the outer asset notch without scanning other Cells
- [ ] Stopping ckbadger changes only the optional source state; the galaxy,
      chain stream, cells stream, and required bootstrap remain operational
- [ ] Removing `[ckbadger]` restores the original HUD with no source chip or
      indexed-context/ecosystem/fork-watch/DAO/activity/transaction-horizon/
      network-atlas section
      and requires no purge

## Canonical correction checklist (disposable devnet or mock only)

Do not manufacture a reorg against a public or valued node. Use a disposable
devnet or deterministic mock source that can replace a known suffix.

For a shallow reorg within the 48-block exact rollback window:

- [ ] The chain stream emits `chain_reorganized` before replacement
      `block_mined` mutations
- [ ] The cells stream emits `link_prune` before rollback `death`, `birth`,
      `gc`, or `stats` deltas
- [ ] The HUD enters the reorg presentation and the reorg counter increments
- [ ] Invalidated real Cell witnesses briefly fracture inward
- [ ] Only replacement-chain `birth` deltas produce Cell re-entry
- [ ] Orphaned causal links, selections, and queued pulses do not return
- [ ] After replay, both transport channels are live again and no band
      remains

For a correction deeper than the retained canonical-anchor window:

- [ ] The chain stream emits `chain_rebuild`
- [ ] The cells stream emits `link_prune` from block `0`, followed by reset
      deltas and a replay envelope with `phase: "rebuild"`
- [ ] The rebuild HUD clears when replay completes
- [ ] Cell totals and links describe only the rebuilt observation window

## Target chains

| Chain | RPC | Notes |
|---|---|---|
| Local devnet | http://localhost:8114 | Fastest; ~5s/block if miner running |
| Pudge testnet | (your pudge node) | Real tx traffic; ~10s/block |
| Mainnet | (your mainnet node) | Real production traffic |

## Persistence scope

- Derived state is persisted on any graceful stop — SIGINT (Ctrl-C) or the
  SIGTERM a service manager sends — and restored on the next boot. Abrupt
  termination, including SIGKILL, is not a persistence boundary.
- Corrupt or schema-mismatched state is discarded and rebuilt from the
  configured node. For an intentional incompatible schema change, run
  `cknerv purge --confirm` as documented in the repository README.

## Observed run (2026-05-27)

Programmatic smoke executed against the user's live local CKB node
(`http://localhost:8114`, a mainnet/testnet-cadence node, ~12s/block) using
a non-default port to avoid collisions:

```bash
./target/release/cknerv run --no-open --port 17031 > /tmp/cknerv_smoke.log 2>&1 &
```

Live node was reachable and actively producing blocks throughout. cknerv
connected read-only (the node was never touched). Observed timeline:

| Checkpoint | cknerv `chain.tip` | node `get_tip_block_number` | revision | total_blocks | total_txs | cells (alive) | total_births | total_deaths |
|---|---|---|---|---|---|---|---|---|
| boot + ~6s | 19431432 | 19431432 (exact match) | 5 | 1 | 1 | 1 | 1 | 0 |
| + ~60s | 19431437 | 19431437 (exact match) | 31 | 6 | 12 | 20 | 20 | 0 |
| + ~120s | 19431450 | 19431452 (trails by 2 blocks) | 87 | 19 | 35 | 48 | 58 | 10 |

Findings:

- **Tip advanced** steadily over the ~2-minute window
  (19431432 → 19431437 → 19431450), ~5 blocks per 60s — consistent with a
  ~12s block interval. No stall.
- **cknerv mirrored the node tip accurately.** At the first two checkpoints
  cknerv's `chain.tip` exactly equalled the node's `get_tip_block_number`.
  At the third it trailed by 2 blocks — expected, since the SPA-server
  ingests blocks asynchronously and the cross-check RPC was issued a beat
  after cknerv's snapshot was read. cknerv catches up; it does not drift.
- **Cells accumulated** with real birth/death dynamics: 1 → 20 → 48 alive,
  with cumulative `total_births` 1 → 20 → 58 and `total_deaths` 0 → 0 → 10.
  The death counter advancing confirms the projection is observing inputs
  consumed by landed txs, not just appending new outputs.
- **0 reorgs** observed; epoch held at number 14268 throughout.
- **No panics, errors, or warnings.** Full stdout/stderr log over the run
  contained only the two startup INFO lines plus the shutdown line — a
  `grep -iE "panic|error|fatal|warn"` matched nothing.
- **Clean SIGINT shutdown.** `kill -INT` produced
  `cknerv::server: Ctrl-C received, shutting down...` in the log; the
  process exited, port 17031 was released, and no orphan `cknerv` process
  remained (`pgrep -f target/release/cknerv` → empty).

Result: PASS. cknerv faithfully mirrors a live, advancing CKB chain
(tip + epoch + mempool + cell birth/death) and shuts down cleanly.
