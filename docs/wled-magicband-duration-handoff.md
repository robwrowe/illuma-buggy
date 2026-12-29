# WLED MagicBand duration handoff

How Illuma posts a timed MagicBand look on the WLED fork that has duration support. Effect ids and the palette id come from the controller. Packet QA that still posts a look that stays up is covered in [wled-usermod-packet-qa-handoff.md](./wled-usermod-packet-qa-handoff.md). Roles are covered in [wled-magicband-led-roles.md](./wled-magicband-led-roles.md).

This document follows the MagicBand usermod in WLED-mb (`usermods/magicband/magicband.cpp`: `readShowTiming`, `showGain`, `readFromJsonState`, `addToJsonState`, `clearShow`). Where that code and `usermods/magicband/readme.md` disagree, the code is the contract. Those disagreements are listed at the end.

The controller must be running this MagicBand usermod. Stock WLED ignores `magicband.duration`.

## What WLED accepts

`POST /json/state` may include optional `magicband.duration`. The value is an on-time in milliseconds. WLED reads it only when the JSON value is an integer (`duration.is<int>()`).

| `duration` | Result |
|------------|--------|
| omitted, or `0` | No duration window. With `plays` also `0`, the look stays on until the next command. |
| greater than `0` | After any start delay, the look stays on for that many milliseconds, then fades or cuts to black. |

A value less than or equal to `0` is stored as `0`.

When `duration` is greater than `0`, that value is the on-time. `plays` and `hold` stay in the API for packet-style timing. For that command they are ignored when WLED computes the on-time:

```text
on-time = duration
```

When `duration` is `0`, the older window still applies if `plays` is 1–15:

```text
on-time = 30 × frame period × plays + hold
```

Frame periods are 50, 100, 250, and 500 ms for `frame` 0–3. Hold uses the same scale as fade.

`frame` still selects the band frame period of the MagicBand effect. A duration window does not change that.

### Delay, then on-time, then fade

The window is:

1. Start delay. `delay` is 0–63 steps of 20 ms. During the delay the MagicBand look is dark (`showGain` is 0).
2. On-time at full show gain for `duration` milliseconds.
3. Fade or cut to black.

`fade` keeps the existing scale:

| `fade` | After the on-time |
|-------:|-------------------|
| `0` | Cut to black |
| `1` | Fade over 0.5 s |
| `2` | Fade over 1 s |
| `3` | Fade over 2 s |

Values above 3 are clamped to 3. `quarterMs` uses `fade & 3`.

WLED stores `fade` and `delay` only when those fields are integers on the same post, or when they are decoded from `v1` / `v0`. A duration post that leaves `fade` out keeps the fade value already stored. Send `fade` on every timed look if the ending must be exact. After boot, or after a look that clears the whole show window, the stored fade is `0`, so a cut is the default.

### Packet timing fields stay available

These fields are unchanged:

| Field | Meaning |
|-------|---------|
| `v0` | Raw byte. Bits 7–6 are hold, bits 5–0 are start delay in 20 ms steps |
| `v1` | Raw byte. Bits 7–6 are the frame, bits 5–4 are the fade, bits 3–0 are plays. `0` means 100 ms frames, 1 play, no fade |
| `plays` | 1–15. `0` leaves the look up when `duration` is also `0` |
| `frame` | 0–3, the band frame period |
| `fade` | 0, 1, 2, or 3 |
| `hold` | Same scale as fade |
| `delay` | Start delay in 20 ms steps, 0–63 |

Decoded fields override the raw bytes. Illuma can keep sending `v0`, `v1`, `plays`, `frame`, `hold`, and `delay`. A timed look adds `duration`. Do not remove the packet fields.

### A later look restarts MagicBand effects

A post that includes `seg` marks every active MagicBand effect for reset (`mode` from `firstFx` through `firstFx + 10`). Stock WLED effects are left alone.

If that later post also sends `duration` as an integer greater than `0`, `readShowTiming` clears the armed flag. The next paint starts a new duration timer.

A `seg` post that omits `duration` (or whose `duration` is not an integer) sets the stored duration to `0`. A previous duration window does not carry forward.

A `seg` post that leaves out every timing field (`v0`, `v1`, `plays`, `frame`, `fade`, `hold`, `delay`, `duration`) calls `clearShow()`. That clears duration, plays, frame, fade, hold, and delay.

### `GET /json/state`

While a duration window is stored (`showDuration` is nonzero), `magicband` includes:

- `duration` — the stored on-time in milliseconds
- `fade`
- `delay`
- `frame`, when a frame has been set

`plays` and `hold` are omitted from that reply even if they were posted. After the look has faded or cut to black, `duration` is still returned until a later command clears the window.

While there is no duration window and `plays` is 1–15, the reply is the older set: `plays`, `frame`, `fade`, `hold`, `delay`.

`GET /json/info` must include `magicband.firstFx` and `magicband.pal`. If that object is missing, the controller is not running this usermod.

## Current Illuma behavior

`planShowWledFire` in `web/src/lib/ble/showWledFire.ts` builds the bench show post. When the payload has an E9 show record, it sets:

```ts
payload.magicband = {
  ...(payload.magicband || {}),
  frame: v1 === 0 ? 1 : (v1 >> 6) & 3,
  plays: 0,
};
```

It does not send `duration`. `plays: 0` leaves the look up so the bench can watch the repeat. `web/scripts/show-wled-fire-test.mjs` asserts that a `4895` look still posts `plays: 0`.

That bench post also includes `seg`. Because `duration` is omitted, WLED clears any previous duration window. The look stays up until the next command.

`decodeShowTiming` in `web/src/lib/ble/mbShowProgram.ts` already computes a packet `durationMs`. That number is the whole packet window:

```text
durationMs = delay + 30 × frame period × plays + hold + fade
```

`magicband.duration` is only the on-time after the delay and before the fade. Do not copy `durationMs` into `magicband.duration`. The on-time to send is `30 × frame period × plays + hold`, with `delay` and `fade` posted as their own fields. `v1` of `0` is the special case: 100 ms frames, 1 play, no fade, so that on-time is 3000 ms plus hold.

## What Illuma should send

Leave the bench path as it is unless the post is explicitly a timed look.

### Look that stays up

Keep posting `plays: 0`. Do not send `duration`, or send `duration: 0`. Keep sending the packet `frame` so the effect still uses the packet frame period. Roles, `reduceAnimation`, and `builtin` stay as they are today.

```json
{
  "on": true,
  "transition": 0,
  "seg": [{ "id": 0, "fx": 223, "pal": 255 }],
  "magicband": {
    "frame": 0,
    "plays": 0
  }
}
```

`fx` 223 and `pal` 255 are examples. Read `magicband.firstFx` and `magicband.pal` from `GET /json/info` and use those ids. Another usermod palette can move `pal`. `fx` for a look is `firstFx` plus that look's offset.

### Timed look

Send `magicband.duration` as the on-time in milliseconds. Send `fade` on the same post. Send `delay` when the look should wait before it lights. `plays` and `hold` may still be sent; WLED ignores them for this command's on-time.

Read `fx` and `pal` from the controller. The ids below are placeholders.

```json
{
  "on": true,
  "transition": 0,
  "seg": [{
    "id": 0,
    "fx": 223,
    "pal": 255,
    "sx": 64,
    "ix": 127,
    "col": [[21, 17, 4], [21, 18, 0]]
  }],
  "magicband": {
    "duration": 3000,
    "fade": 1,
    "delay": 0,
    "frame": 0,
    "plays": 0
  }
}
```

That body shows the look for 3000 ms after the start delay, then fades over 0.5 s, then stays black. `plays: 0` does not keep a timed look up, because `duration` is greater than `0`.

A later look that should stay up must omit `duration` or send `0`, and keep `plays: 0`. A later look that should be timed must send `duration` again. Each `seg` post restarts the MagicBand effect.

After a timed post, `GET /json/state` should show the same `duration`, `fade`, and `delay`.

## Out of scope

- Flashing a controller
- Changing WLED firmware
- Changing the bench `plays: 0` behavior, unless Illuma is explicitly posting a timed look

## Code and readme disagreements

The usermod readme is useful background. These lines do not match the code that was read for this handoff.

| Readme | Code |
|--------|------|
| Omit `duration`, or send `0`, to leave the look up. | The look stays up only when `duration` is `0` and `plays` is also `0`. If `plays` is 1–15 and `duration` is `0`, the plays window still runs. |
| `fade` `0` or omitted cuts to black. | `fade` `0` cuts. An omitted `fade` keeps the stored fade. It cuts only when that stored value is already `0`. |
| If `plays` is omitted, the look stays up until the next packet. | A `seg` post with no timing fields calls `clearShow()`, which sets `plays` to `0`. A timing post that omits `plays` leaves the previous `plays` value in place. |
| A later look command restarts the MagicBand effect and the duration timer. | The effect reset happens only when the post includes `seg`. The duration timer restarts only when a duration window is still stored. A later `seg` post that omits `duration` clears the duration window. |
| `GET /json/state` returns `duration` while a duration window is active. | The same reply also returns `fade` and `delay`, and `frame` when the frame is known. `duration` stays in the reply after the look has gone dark, until a later command clears the window. |

The readme also says a body that includes `seg` and leaves out the timing fields clears the window. The code does that with `clearShow()`. The code also clears only the duration when `seg` is present and `duration` is omitted, even if other timing fields are present.
