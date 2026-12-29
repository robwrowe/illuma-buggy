# WLED MagicBand usermod — packet QA handoff

Web/Wand Lab plans every look below through the direct `mb_*` table, collapses `89 83` and `D0 4D 83` splits for a single test band unit, posts `magicband.roles` for inner/outer twinkle, and sets `magicband.reduceAnimation` (default **on**). Packet `ix` and `c1` stay as extracted. The usermod applies the softer peak, twinkle chance, and saturation when the flag is on.

Companion: [wled-magicband-led-roles.md](./wled-magicband-led-roles.md) (roles). Effect semantics: WLED repo `usermods/magicband/readme.md`.

## Planner contract (sent on Test MB fire)

```jsonc
{
  "on": true,
  "transition": 0,
  "seg": [ /* one or two segments; col uses palette indices 0–31 */ ],
  "magicband": {
    "roles": [ { "id": 0, "role": "outer" }, { "id": 1, "role": "inner" } ],
    "reduceAnimation": true,
    "frame": 0,
    "plays": 0,
    "builtin": 149
  }
}
```

- `roles: []` or an omitted segment list clears stale roles. Illuma always sends `roles` when posting `seg`.
- `reduceAnimation: true` keeps the matched effect id. The usermod lowers peak brightness, twinkle chance, and saturation. Chase is unchanged.
- `frame` is the packet frame period. `plays: 0` leaves the look up so the bench can watch the repeat. The band show still ends dark; this bench post does not.
- `builtin: 149` (`0x95`) is sent only for `4895`.

---

## Packet-by-packet

### Gradient + pulse — `4896` + `D0 4D 83` (+ `D1 3D` pulse)

Examples (unit 0 → first gradient stop):

- `E100E91200114896D00E8BD04D83D037F0D13D0504B0`
- `E100E91200184896D00E86D04D83D037F0D13D050AB0`

**Web:** Resolves gradient to solid `0E`, matches `mb_pulse`, D13D timing extracts when present.

**WLED:** Pulse already repeats. With `plays: 0` the look stays up until the next packet. The collapsed post carries one palette stop, so the strip shows that stop. Re-expanding the gradient walk is still open, and only when `reduceAnimation` is off.

### Inner/outer twinkle — `488F`, dual `0F` (no chase)

Example: `E100E90F00CF0F524D488FD1412AC8D1460701`

**Web:** `mb_alternate`, two segments, `roles` outer+inner, centre/ring palette indices on `col`. Intensity is 0 so the off side stays dark. On a five-pixel strip, pixel 0 is inner and pixels 1-4 are outer. A longer strip still uses about 35–65% for the inner segment.

**WLED:** Outer purple on and inner yellow off, then outer off and inner yellow on. The packet uses 500 ms frames and a 200 ms square wave, so the swap lands on each frame. `reduceAnimation` lowers peak brightness and saturation. A five-pixel strip paints those five band LEDs in place, even if both segments cover the whole strip.

### Color mix — intense twinkle/flash

Example: `E100E91400680F404358F44882D0653FD1462AF6307BA1B0`

**Web:** `mb_color_mix`. The packet `ix` and `c1` are posted unchanged.

**WLED:** The look holds each 100 ms band frame. The random period is read once for that frame, so the flash stays on the band frame instead of changing on every WLED frame. When `magicband.reduceAnimation` is true, Color Mix peak brightness and saturation are lowered. The effect id stays Color Mix.

### Heartbeat / dim pulse — `4895`

Examples:

- `E100E90C00EF0F4F4F5BF0FB14374895` — cuts on, cuts off, repeats
- `8301E200E90C00040F5C5C5BF000FC374895` — cuts on, fades out, cuts back on

**Web:** Direct table maps signature `5B` to `mb_heartbeat`. A program that contains `48 95` also posts `magicband.builtin: 149`.

**Logic board:** A Heartbeat rule (`mbFxOffset: 4`) posts the same `magicband.builtin: 149` for a program that contains `48 95`.

**WLED:** Builtin 149 draws those two shapes instead of the heartbeat window. The fade packet is the one with intensity below 128 and custom 1 at 128 or above. The other packet cuts on for one 500 ms frame and cuts off for the next three frames.

### Cross-fade colour mix — `4882` + `D0 65`

Example: `E100E910000F0F515558F44882D1460214D06505`

**Web:** `mb_color_mix` (no `30 7B` chase). This packet posts wave `2`, offset `5`, and Move off.

**WLED:** Offset 0–5 keeps the four ring LEDs together, so the center and the ring trade colors and the ring stays put. Wave `2` is a sine cross-fade. The period byte is 4 s, and the 1.5 s loop cuts that unfinished fade back to the start.

### Oversaturated mix — `4882`

Example: `E100E91100080F505D58F44882D1460204D06500B0`

**Web:** Same match as above. Palette indices come from packet `0F`.

**WLED:** When `reduceAnimation` is on, strip colors are pulled toward their own luminance. There is no per-palette correction table. The earlier firmware green table was not applied, because it crushed mixed colors. The period byte is 0.8 s, and this look runs about 150 ms slower, at 0.95 s. The sine fade is sampled on 50 ms frames. The 1.5 s loop cuts the unfinished cycle, because 0.95 s does not divide 1.5 s.

---

## `reduceAnimation` usermod checklist

| Area | When `reduceAnimation: true` |
|------|------------------------------|
| Twinkle / Sparkle / Color Mix flash | Lower peak brightness and saturation. Twinkle chance is lower. |
| Pulse / 4895 | Lower peak brightness and saturation. The 4895 shape stays. |
| Chase | No change |
| Color Mix offset 0–5 | Sine cross-fade, ring stays put |
| Saturation | Pull each channel toward that pixel's luminance |

When `reduceAnimation: false`, the usermod uses the posted effect fields and palette indices, and still respects roles.

---

## Verification

1. Wand Lab → **Also send to WLED**, mode **Test MB**, set **MB mapping unit number** to exercise `89 83` / `D0 4D 83` branches.
2. Packet sequence shows **Unit split** / **Gradient by ID** badges when a packet is ID-specific.
3. `GET /json/info` must expose `magicband.firstFx` and `magicband.pal`.
4. After usermod changes, re-run `cd web && npm run test:show-wled` (planner) plus bench replay of the hex strings above on hardware.
5. `GET /json/state` should echo `magicband.reduceAnimation`, and `magicband.builtin` on a `4895` look.
