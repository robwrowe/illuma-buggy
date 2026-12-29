# `set_mb_rules` wire format (compact ↔ verbose)

The web Rule Editor and app store keep the **verbose** rule shape (explicit
`mode: "default" | "stored" | "custom"` on every `segmentOverrides` field, full
`extract[].targets[]` keys). Compaction happens **only** at the BLE send
boundary:

| Side | Function |
|------|----------|
| Web | `compactMbPayloadForBle()` in `web/src/lib/ble/mbMapping.js` (via `boardSync.js`) |
| App | `compactMbPayloadForBle()` in `app/src/utils/mbConfig.ts` (via `bleBoardSync.ts`) |
| Firmware | Dual-reads compact **and** verbose in `applySegmentOverridesOntoWled` / extract `dispatchTarget` (`MbRuleEngine.cpp`). Compact form is kept in `gRulesDoc` (no expand-to-verbose pass) so PSRAM savings persist after cache. |

Do **not** compact for editor preview, normalize, or export JSON — those stay verbose.

---

## 1. `segmentOverrides`

### Verbose (editor)

```json
{
  "segabc": {
    "fx": { "mode": "custom", "value": 28 },
    "pal": { "mode": "default" },
    "sx": { "mode": "stored" },
    "ix": { "mode": "stored" },
    "blend": { "mode": "stored" },
    "c1": { "mode": "custom", "value": 200 },
    "c2": { "mode": "stored" },
    "c3": { "mode": "custom", "value": 16 },
    "o1": { "mode": "custom", "value": true },
    "o2": { "mode": "stored" },
    "o3": { "mode": "default" },
    "colors": [
      { "mode": "stored" },
      { "mode": "custom", "value": "#ff0000" },
      { "mode": "stored" }
    ]
  }
}
```

Supported scalar override fields: `fx`, `pal`, `sx`, `ix`, `blend`, `c1`, `c2`
(0–255), `c3` (0–31), `o1`, `o2`, `o3` (bool), `rev`, `mi` (bool). `default` on `c*`/`o*` writes WLED
defaults (`c1`/`c2`=128, `c3`=16, `o*`=false); on `fx`/`pal`/`sx`/`ix` it uses
`rule.effect`.

`rev` (reverse) and `mi` (mirror) are per-segment. They have no `default` mode
(the global look has neither flag) and packet extracts cannot target them.

| Verbose `rev` / `mi` | Wire |
|---|---|
| `stored`, missing, or any other mode | **Omit** the key (inherit the segment map) |
| `custom` with boolean `value` | Bare boolean. `false` forces the flag off even when the map has it on |
| `"d"` | Not used. Firmware ignores it and keeps the map-seeded value |

### Compact (wire)

| Verbose mode | Wire encoding |
|--------------|---------------|
| `stored` / `extract` / missing | **Omit** the key (firmware = no-op / leave map value) |
| `default` | Bare sentinel string `"d"` (apply rule effect for that field). Not valid for `rev` / `mi` |
| `custom` | Bare value (number / bool / blend string) — no `{mode,value}` wrapper. `rev: false` and `mi: false` are kept |
| `colors` | Only custom slots: `[{ "i": slotIndex, "v": "#rrggbb" }, ...]` |

```json
{
  "segabc": {
    "fx": 28,
    "pal": "d",
    "colors": [{ "i": 1, "v": "#ff0000" }]
  }
}
```

**Important:** `default` is **not** a no-op. Omitting it would change behavior
(stored = leave segment map alone; default = copy rule `fx`/`pal`/`sx`/`ix`).

---

## 2. `extract[].targets[]`

### Verbose

```json
{ "kind": "segmentColor", "segmentId": "segqq2wflj", "colorSlot": 1 }
{ "kind": "maskColor", "mask": "all", "colorSlot": 0 }
```

### Compact

| Kind | Wire |
|------|------|
| `segmentColor` | `{ "s": "<segmentId>", "c": <colorSlot> }` — `kind` omitted (firmware defaults to `segmentColor`). Multi-seg: `"ss": ["id1","id2"]` instead of `s`. |
| `maskColor` | `{ "k": "maskColor", "m": "all" }` — optional `"c": <colorSlot>` when the slot is 1 or 2 |
| `ignore` | Dropped from wire |
| Other / future | Pass through verbose object |

Tuple encoding (`["segId", slot]`) is **not** used yet — defer until measured need.

---

## 3. Match conditions (`type` / `op`)

Compacted on the BLE / SPIFFS path only. Editor, preview, and export stay verbose.

| Verbose | Wire |
|---|---|
| Match `name` / `note` | Omitted |
| `mask: 255` | Omitted (firmware default) |
| `enabled: true`, ignore flags `false`, `reportAsUnmatched: false`, `priority: 100` | Omitted |
| Common anchor `{byte, occurrence:1, searchFrom:0, searchLen:0, deltaBytes}` | `"E9+5"` / `"E9"` |
| Other anchors | Verbose object |

New instruction leaves:

```json
{ "type": "containsInstruction", "value": "0F", "op": "eq" }
{ "type": "instructionCount", "op": "gte", "value": 1 }
{ "type": "instructionByte", "instruction": "0F", "offset": 1, "bitStart": 5, "bitCount": 3, "op": "eq", "value": 2 }
```

Extracts, color sources, and timing may set `"instruction": "0F"` plus a byte index inside that instruction. Show timing may set `"source": "e9Show"` to read the E9 record's `v1` byte (`v0` is the previous byte).

Band-dependent packets (`89 83 xx` or `D0 4D 83`) may set `rule.bandGroup`:

```json
{ "mode": "fixed", "group": 0 }
{ "mode": "random" }
{ "mode": "unit" }
```

`extract` / omitted keeps the packet colour extract. Mapping-level `unitNumber` (0–255) is the configured unit used by `"mode": "unit"`.

The chosen colour replaces RGB extract colours. On a rule with `effect.mbPalette`, its palette index is written to `mb0` of every segment and `mb1`–`mb4` are cleared, even when the packet has no `0E` instruction.

A packet extract may set `"gradientMap": true` with `bitCount` 8. The raw byte is a gradient id. Mapping-level `gradients` is keyed by decimal id (`"128"` for `0x80`, plus custom `127`, `254`, and `255`). Each entry stores a WLED palette index (`pal`, or `-1` to leave the palette) and up to three hex `colors`. On apply, a mapped id writes that palette and those colours onto the extract targets. An unmapped id leaves the segment look unchanged.

---

## 4. `segmentMaps[].ledmap`

Plain integer `0`–`9` on the segment map object (not a `segmentOverrides` field, not
mode-wrapped). `0`/absent = default (`ledmap.json`). Read by both the rules apply path
(`applyMatchedRule` in `MbRuleEngine.cpp`) and the preset apply path (`applyPreset` in
`PresetStore.cpp`) via `segmentMapId` lookup, injected into the outbound WLED payload
as `{"ledmap": N}` only when N > 0.

---

## 5. Measured impact (2026-07-23 export)

Config: 19 rules / 9 segment maps (`illuma-buggy-export-2026-07-23 (6).json`).

| Metric | Verbose | Compact | Δ |
|--------|---------|---------|---|
| Total mapping blob | 67,383 B | 50,120 B | **−17,263 (−25.6%)** |
| `rules[]` | 49,619 B | 32,356 B | −17,263 |
| `segmentOverrides` (sum) | 17,576 B | 4,481 B | −13,095 |
| `extract[]` (sum) | 14,819 B | 10,791 B | −4,028 |
| No-op leaf objects (`default`/`stored` only) | 597 | 0 mode wrappers | — |

`extract` target `kind` in this config: only `segmentColor` (safe to omit on wire).

After this change, re-calibrate `ARDUINOJSON_OVERHEAD_FACTOR` in
`estimateMbPayloadFootprint()` against live board PSRAM deltas — compact trees
have fewer string keys, so the provisional 1.55 factor may drift.
