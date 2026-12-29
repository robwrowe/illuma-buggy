# WLED MagicBand rules handoff

How Illuma rules and segment maps should post looks on the MagicBand WLED build after Twinkle, Dot, Gradient, and stepped Color Mix clock every pixel. Roles are in [wled-magicband-led-roles.md](./wled-magicband-led-roles.md). Duration is in [wled-magicband-duration-handoff.md](./wled-magicband-duration-handoff.md). Solid is in [wled-magicband-solid-handoff.md](./wled-magicband-solid-handoff.md).

This document follows the MagicBand usermod in WLED-mb (`usermods/magicband/magicband.cpp`: `strobeLed`, `mode_mb_twinkle`, `mode_mb_dot`, `mode_mb_gradient`, `mode_mb_mix`) and the rule snapshot in `illuma-buggy-export-2026-12-29 (2).json` (`exportedAt` `2026-12-29T05:00:01.850Z`). Where that export and a later mapping disagree, the mapping that is actually loaded is the one to edit.

The controller must be running this MagicBand usermod. Read `magicband.firstFx` and `magicband.pal` from `GET /json/info` before posting. On the current Gledopto those values are 223 and 255.

## What WLED paints

The band has five LEDs: center, top right, bottom right, bottom left, top left.

| Look | Five-pixel strip | Longer strip, role `all` | Bound LED `0` to `4` | Role `outer` or `inner` |
|------|------------------|--------------------------|----------------------|-------------------------|
| Chase, MB Solid | Five band LEDs | Repeats the five colors | Fills with that LED | Chase walks five colors. Solid fills ring or center |
| Twinkle, Candle, Wand | Five band LEDs | Each pixel clocks itself and uses band LED `i % 5` | Every pixel uses that one LED | Twinkle and Wand use LED 1 for `outer` and LED 0 for `inner` |
| Dot, Gradient with offset, stepped Color Mix | Five band LEDs | Each pixel clocks itself and uses band LED `i % 5` | Every pixel uses that LED's step | Every pixel uses LED 1 or LED 0 |
| Ring Color Mix, Heartbeat, Pulse, Alternate | Center against ring | Center range against the rest | Fills with that LED | Ring or center fill |

A ring Color Mix is Move off and offset at most 5. A larger offset, or Move, is stepped Color Mix.

`outer` and `inner` keep all five colors only on Chase. On Twinkle they keep two colors: the ring LED and the center LED.

## Five-color strobe

`e9-0d/0e_five-color_strobe_slow` in the export uses map `circle-animation`: segment 0 `outer` on pixels 0-48, segments 1 and 2 `inner` on the center range. That map is a ring layout. Twinkle then paints only LED 1 and LED 0.

Packet `E100E90E00070FA4B5B3B9B259190248AEB8` carries palette numbers 4, 21, 19, 25, 18: blue, red, dark orange, green, yellow. Rules-mode fire posts those five numbers on every segment, then posts roles `outer`, `inner`, `inner`. The strip can show red and blue. Dark orange, green, and yellow never appear.

Put that rule back on map `five-color`:

| Segment | Spacing | Offset | Role |
|---------|--------:|-------:|------|
| C | 4 | 0 | `0` |
| TR | 4 | 1 | `1` |
| BR | 4 | 2 | `2` |
| BL | 4 | 3 | `3` |
| TL | 4 | 4 | `4` |

Retarget the five `0F` color extracts, and the `59` speed, decay, and band-frame extracts, at those five segment ids. The earlier export `illuma-buggy-export-2026-12-29.json` already had this rule on `five-color` with those targets.

`e9-0d/0e_five-color_strobe_tight-sync` is on map `all`. Role `all` walks `i % 5`, so all five colors can show. `five-color` is the map that keeps each color on its own pixels.

After the slow strobe fires, `GET /json/state` should show five segments, `fx` = `firstFx + 2`, `pal` = `magicband.pal`, `spc` 4, and roles `0` through `4`. `col` should still hold the five palette numbers.

## Other rules in this export

These maps fight the current WLED roles. Change the map, and retarget that rule's extracts at the new segment ids.

| Rule | Export map | Why it drops colors or positions | Map to use |
|------|------------|----------------------------------|------------|
| `e9-0d/0e_five-color_strobe_slow` | `circle-animation` | Twinkle `outer`/`inner` keep LED 1 and LED 0 | `five-color` |
| `e9_gradient_led_chase` | `circle-animation` | Gradient `outer`/`inner` pin every pixel to LED 1 or LED 0 | `all`, or `five-color` if each color should stay on its own pixels |
| `chase_down_2_color` | `circle-animation` | Color Mix with Move from instruction `30` is stepped. `outer`/`inner` then pin the mix to LED 1 or LED 0 | `all`, or `chase` if the four zones should each walk the band |
| `e9-11/12_5-zone_sawtooth` | `two-color` | Both segments cover the strip. Stepped Color Mix with `inner`/`outer` keeps LED 0 and LED 1, and the later segment paints over the first | `five-color` when the packet has five colors, otherwise `all` |

Leave these as they are:

| Rule | Map | Why |
|------|-----|-----|
| `cross_fade_2_color`, `cross_saw_2_color` | `inner-outer` | Ring Color Mix. Offset stays at most 5 and Move stays off |
| `chase_flash_2_color` | `all` | Dot walks `i % 5` and clocks every pixel |
| `colorloop` | `all` | Gradient offset 0 paints one shared color |
| `e9_rainbow_cycle` | `all` | Same Gradient walk. `colorloop` has priority 170 and `e9_rainbow_cycle` has priority 330, so a packet that matches both fires `colorloop` |
| `e9-11/12_color_cycle (imported)` | `five-color` | Each spaced segment is bound to one band LED |
| `e9-0f/10_crosscut`, `e9-0f/10_pulse_dual` | `inner-outer` | Alternate is a ring look |

`shimmer_2_color`, `flicker_sawtooth_2_color`, and `chase_ping-pong_2_color` are Color Mix. They stay ring looks while the posted offset is at most 5 and Move is off. If a packet turns Move on or raises the offset above 5, use `all` or `five-color` so the stepped mix can walk five LEDs.

## Alternate off side

`e9-0f/10_crosscut` matches `D1460701`. That instruction has mode and period and no low byte. The extract `ix-d146` reads `D146` offset 4 with fallback 0. The effect default `ix` is 128. WLED treats 128 as a live source, so the off side never reaches black.

Rules-mode fire keeps that extract when `D146` is present but short, and posts `ix: 0` for MagicBand offset 6. The board rule engine does the same only after it is flashed with the current `MbRuleEngine.cpp`. Until that flash, a board fire can still post `ix: 128`.

## Gradient offset

MB Gradient offset 0 is a color loop, and the whole strip shows one shifting color. An offset above 0 gives each pixel its own clock.

`E100E91200A329040E160F044897D00EFFD1460625B0` has no `D04E` offset instruction. When a Gradient rule fires a program without `D04E` and `ix` is still the default 128, Rules-mode fire posts `ix: 0`. Any other `ix` set on the rule is kept. The board rule engine does the same after it is flashed with the current `MbRuleEngine.cpp`.

## Check

1. Load the mapping, set `e9-0d/0e_five-color_strobe_slow` to `five-color`, and confirm the color extracts target the five `five-color` segments.
2. Fire `E100E90E00070FA4B5B3B9B259190248AEB8` in Rules mapping.
3. `GET /json/state` should list roles `0`, `1`, `2`, `3`, and `4`, and `col` `[[4, 21, 19], [25, 18, 255], ...]`.
4. The strip should show blue, red, dark orange, green, and yellow. Two colors means the rule is still on `circle-animation` or another `outer`/`inner` map.
5. Fire `E100E90F00CF0F524D488FD1412AC8D1460701`. Alternate `ix` should be 0, and the off side should go black.
