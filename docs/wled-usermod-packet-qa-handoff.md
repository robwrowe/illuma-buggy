# WLED MagicBand usermod — packet QA handoff

Web/Wand Lab now plans every look below through the direct `mb_*` table, collapses `89 83` and `D0 4D 83` splits for a single test band unit, posts `magicband.roles` for inner/outer twinkle, and sets `magicband.reduceAnimation` (default **on**) while lightly scaling `ix` / `c1` on the strip. **Behaviour that still differs from the physical band needs changes in the MagicBand usermod**, not in the planner.

Companion: [wled-magicband-led-roles.md](./wled-magicband-led-roles.md) (roles). Effect semantics: WLED repo `usermods/magicband/readme.md`.

## Planner contract (already sent on Test MB fire)

```jsonc
{
  "on": true,
  "transition": 0,
  "seg": [ /* one or two segments; col uses palette indices 0–31 */ ],
  "magicband": {
    "roles": [ { "id": 0, "role": "outer" }, { "id": 1, "role": "inner" } ],
    "reduceAnimation": true
  }
}
```

- `roles: []` or omitted segment list clears stale roles; Illuma always sends `roles` when posting `seg`.
- `reduceAnimation: true` means **keep the matched effect id** but tune timing/brightness in usermod code (see below). Web also pre-scales `ix`/`c1` as a stopgap.

---

## Packet-by-packet

### Gradient + pulse — `4896` + `D0 4D 83` (+ `D0 4D 83` … `D1 3D` pulse)

Examples (unit 0 → first gradient stop):

- `E100E91200114896D00E8BD04D83D037F0D13D0504B0`
- `E100E91200184896D00E86D04D83D037F0D13D050AB0`

**Web:** Resolves gradient to solid `0E`, matches `mb_pulse`, D13D timing extracts when present.

**WLED:**

1. **Pulse loop** — Band runs one pulse cycle from packet timing (`D13D` / fade bytes). Stroller strip should repeat a band-faithful pulse until the next show, not a one-shot WLED effect fade.
2. **Gradient fidelity** — On-band, colour comes from walking the gradient table by unit ID. After collapse we send one stop’s palette index; usermod may optionally re-expand gradient motion on a long strip when `reduceAnimation` is off.

### Inner/outer twinkle — `488F`, dual `0F` (no chase)

Example: `E100E90F00CF0F524D488FD1412AC8D1460701`

**Web:** `mb_twinkle`, two segments (~35–65% inner), `roles` outer+inner, centre/ring palette indices on `col`.

**WLED:**

1. **Do not** treat this as a walking “outside ring” chase. Outer segment should stay ring palette; inner stays centre palette, with per-pixel twinkle clocks tied to band LEDs (see roles doc).
2. Honour `reduceAnimation` by lowering twinkle density / peak brightness, not by switching to a different stock effect.

### Color mix — intense twinkle/flash

Example: `E100E91400680F404358F44882D0653FD1462AF6307BA1B0`

**Web:** `mb_color_mix`; `reduceAnimation` scales `ix`/`c1` before POST.

**WLED:** When `magicband.reduceAnimation === true`, cap flash rate and contrast for Color Mix / Twinkle-family ids so the stroller read matches band *intent* without windshield distraction.

### Heartbeat / dim pulse — `4895`

Example: `E100E90C00EF0F4F4F5BF0FB14374895`

**Web:** Direct table maps signature `4895` to `mb_heartbeat`.

**WLED:** Band appearance is **dim-to-black / breathe**, not a continuous heartbeat loop. Implement 4895 as a timed dim pulse (or dedicated sub-mode) driven by show timing bytes (`0F` block + trailing `D1 41` / related), not the default Heartbeat effect loop.

### Cross-saw colour mix — `4882` + `D0 65`

Example: `E100E910000F0F515558F44882D1460214D06505`

**Web:** `mb_color_mix` (no `30 7B` chase).

**WLED:** **Cross-saw** — slow blend toward the second colour, then **hard cut** back to the first (asymmetric saw), not a symmetric WLED blend or a moving chase. `D0 65` should select this mode inside Color Mix (or a dedicated usermod mode).

### Oversaturated mix — `4882`

Example: `E100E91100080F505D58F44882D1460204D06500B0`

**Web:** Same match as above; palette indices come from packet `0F`.

**WLED:** Apply **desaturation / luminance curve** toward band-reported RGB when `reduceAnimation` is on (physical band LEDs are less saturated than full-index palette on a long strip). Optional: per-palette-index correction table in usermod.

---

## `reduceAnimation` usermod checklist

| Area | When `reduceAnimation: true` |
|------|------------------------------|
| Twinkle / Sparkle / Color Mix flash | Lower peak brightness, fewer simultaneous flashes |
| Pulse / 4895 dim | Gentler depth, band-like attack/release from packet timing |
| Chase | **No change** to effect id; optional slightly slower step (only if still distracting) |
| Cross-saw (`D065`) | Keep saw shape; lengthen fade segment slightly if needed |
| Saturation | Pull strip colours toward band palette luminance |

When `reduceAnimation: false`, usermod should use packet timing and palette indices with minimal extra tuning (still respect roles).

---

## Verification

1. Wand Lab → **Also send to WLED**, mode **Test MB**, set **MB mapping unit number** to exercise `89 83` / `D0 4D 83` branches.
2. Packet sequence shows **Unit split** / **Gradient by ID** badges when a packet is ID-specific.
3. `GET /json/info` must expose `magicband.firstFx` and `magicband.pal`.
4. After usermod changes, re-run `cd web && npm run test:show-wled` (planner) plus bench replay of the hex strings above on hardware.