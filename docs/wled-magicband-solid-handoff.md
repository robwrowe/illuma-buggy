# WLED MagicBand solid handoff

How Illuma posts a static MagicBand palette look. Stock WLED Solid cannot read MagicBand palette numbers. Packet QA for the animation looks is in [wled-usermod-packet-qa-handoff.md](./wled-usermod-packet-qa-handoff.md). Roles are in [wled-magicband-led-roles.md](./wled-magicband-led-roles.md). Duration is in [wled-magicband-duration-handoff.md](./wled-magicband-duration-handoff.md).

This document follows the MagicBand usermod in WLED-mb (`usermods/magicband/magicband.cpp`: `mode_mb_solid`, `readColors`, `paintBand`). Where that code and `usermods/magicband/readme.md` disagree, the code is the contract.

The controller must be running this MagicBand usermod. Stock WLED has no MB Solid effect.

## Why stock Solid fails

A MagicBand palette post puts palette numbers in `col`, not RGB:

```json
"col": [[21, 255, 255], [255, 255, 255], [255, 255, 255]]
```

Only MagicBand effects read those bytes as palette indices. Stock Solid paints `SEGCOLOR(0)` as RGB. Index 21 with the other slots left at 255 becomes RGB `(21, 255, 255)`, which is cyan, not red.

The same mismatch hits Blink and every other stock effect. This rule set only needs MB Solid: every enabled rule that still writes palette numbers without an `mbFxOffset` is a static Solid.

## What WLED accepts

`GET /json/info` still reports `magicband.firstFx` as MB Chase. MB Solid is `firstFx + 10`. On a build whose Chase id is 223, Solid is 233.

Set `pal` to `magicband.pal`. The five color bytes are the same as the other MagicBand looks:

| Number | Meaning |
|-------:|---------|
| 0-29 | Palette color |
| 31 | Random color, picked when the look starts |
| 32-255 | Not given. That LED repeats the previous one |

One number colors every LED. Two numbers set center and ring.

Post `"transition": 0`. A transition blends the palette numbers.

MB Solid does not move. `reduceAnimation` does not change it. `magicband.duration` ends it the same way as the other MagicBand looks.

## Roles

| Role | MB Solid |
|------|----------|
| `all` | Five-pixel strip paints the band in place. A longer strip repeats the five colors. |
| `0` to `4` | Fills the segment with that one band LED |
| `inner` or `center` | Fills with the center color |
| `outer` | Fills with the ring color |

Send `magicband.roles` on every look. `"roles": []` is enough when every segment walks or repeats the band.

## Example posts

Replace the host, and replace `fx` and `pal` with the values from `/json/info`.

One-color red, packet `E100E905006F0EF5B0` (`0E F5` = all LEDs, palette 21):

```json
{
  "on": true,
  "transition": 0,
  "seg": [{
    "id": 0,
    "fx": 233,
    "pal": 255,
    "col": [[21, 255, 255], [255, 255, 255], [255, 255, 255]]
  }],
  "magicband": { "roles": [], "duration": 45000, "fade": 2 }
}
```

Five-color frame `0F A7 A7 B1 A7 B1` (violet, violet, amber, violet, amber). Bind the five-color map segments to roles `0` through `4`, and write the same five palette numbers on every segment:

```json
{
  "on": true,
  "transition": 0,
  "seg": [{
    "id": 0,
    "start": 0,
    "stop": 100,
    "spc": 4,
    "fx": 233,
    "pal": 255,
    "col": [[7, 7, 17], [7, 17, 255], [255, 255, 255]]
  }],
  "magicband": { "roles": [{ "id": 0, "role": "0" }] }
}
```

## Illuma rules

Rules-mode fire and the board rule engine resolve `mbFxOffset: 10` plus `mbPalette: true`. Test MB still has no solid looks.

These rules use MB Solid:

- `solid_1_color` through `solid_5_color`
- `unhandled_op_code_1_color`, `unhandled_op_code_2_color`, `unhandled_op_code_5_color`

RGB rules can also use MB Solid. Set `mbFxOffset: 10` without `mbPalette` and keep `pal: 2` (`* Color 1`). Each segment then fills with its own first color, whatever its role, and gets the same gamma handling and duration fade as the other MagicBand looks. This covers `solid_rgb_*`, `e9_blank_leds`, and `unhandled_op_code`.

The band doubles each `D2 55` and `D2 58` channel, so those color sources read 7 bits with `scale: "times2"`.

Starlight stays on RGB or a preset.

## Check

1. Flash the WLED-mb build that includes MB Solid.
2. `GET /json/info` must expose `magicband.firstFx` and `magicband.pal`.
3. Fire the red packet in Rules mapping.
4. `GET /json/state` should show `fx` = `firstFx + 10`, `pal` = `magicband.pal`, and `col` holding palette numbers, not RGB.
5. The strip should be MagicBand red `#FF0000`. A five-color packet should show five colors, not one mixed fill.
