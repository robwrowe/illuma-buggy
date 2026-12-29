# MagicBand LED roles on WLED

How Illuma tells this WLED build which band LED, or which zone, a segment should paint. The effect ids and palette are covered in the WLED repo at `usermods/magicband/readme.md`.

The controller must be running the MagicBand usermod. Stock WLED ignores `magicband.roles`.

## What a role does

The band has five LEDs:

| Index | Place |
|------:|-------|
| 0 | center |
| 1 | top right |
| 2 | bottom right |
| 3 | bottom left |
| 4 | top left |

A segment role picks what that segment shows.

| Role | Chase, Color Mix chase | Twinkle, Wand, Dot, Gradient with offset, stepped Color Mix | Ring look or MB Solid |
|------|-------|--------------------------------------------------|-----------|
| `all` | Walks the five colors along the segment | Each pixel uses band LED `i % 5` | Ring look uses the usermod center range. MB Solid repeats the five colors |
| `outer` | Walks the five colors along the segment | Uses LED 1 | Fills with the ring color |
| `inner` | Walks the five colors along the segment | Uses LED 0 | Fills with the center color |
| `0` to `4` | Fills the segment with that one band LED | Every pixel uses that one band LED | Fills the segment with that one band LED |

A ring look is Heartbeat, Pulse, or Alternate, and Color Mix when Move is off and the offset is at most 5, and the four ring colors match. MB Solid also fills `inner` with the center color and `outer` with the ring color. Chase is never a ring look, so `outer` and `inner` still walk all five chase colors. A Color Mix chase (Move on, offset at most 5) does the same.

Twinkle, Candle, Wand, Dot, Gradient with an offset above 0, and stepped Color Mix (offset above 5) give each pixel its own clock. A segment bound to one LED uses that LED's color, and each segment runs its own timing. Gradient offset 0 paints one shared color. A five-color Twinkle on `outer` and `inner` keeps only LED 1 and LED 0. Rule maps for those looks are in [wled-magicband-rules-handoff.md](./wled-magicband-rules-handoff.md).

`center` means the inner zone, the same as `inner`. It does not mean LED 0. LED 0 is `0` or `band0`.

## Where Illuma stores the role

Each segment map entry has `mbRole`, separate from `maskAssignment`.

The segment map editor shows **MagicBand role**. The stored values are `all`, `outer`, `inner`, `0`, `1`, `2`, `3`, and `4`.

Maps that already assign roles:

| Map | Roles |
|-----|-------|
| `circle-animation` | segment 0 `outer`, the two inner segments `inner` |
| `five-color` | segments 0 to 4 as LEDs `0` to `4` |
| `five-color-mirror` | segments 0 to 4 as LEDs `0` to `4` |

Any other map can set `mbRole` the same way. Several segments may share one role.

Web code normalizes aliases before sending: `band0` and `center` become `0` and `inner`, and the corner names become `1` to `4`. The board sends the stored `mbRole` string. WLED accepts both the short names and those aliases.

## What to POST

Send the roles in the same `/json/state` body as the look:

```json
{
  "on": true,
  "transition": 0,
  "seg": [{ "id": 0, "fx": 223, "pal": 255 }],
  "magicband": {
    "roles": [
      { "id": 0, "role": "outer" },
      { "id": 1, "role": "inner" },
      { "id": 2, "role": "inner" }
    ],
    "reduceAnimation": true
  }
}
```

`reduceAnimation` (default on from Wand Lab) asks the usermod to keep the matched effect but soften motion and peak brightness. See [wled-usermod-packet-qa-handoff.md](./wled-usermod-packet-qa-handoff.md).

`id` is the WLED segment id, `wledSegId` on the map. Leave out segments whose role is `all`.

A body that includes `seg` and leaves out `magicband.roles` clears every role. The next look then walks the band. Send the roles again on every MagicBand look, including a look where every segment is `all`. In that case send `"roles": []` or omit the segments and accept the clear.

Roles are runtime state. They are not saved across a reboot.

## Who attaches the roles

- Wand Lab and direct fire: `attachMbRoles` in `web/src/lib/ble/mbMapping.ts`, called from `directWledFire.ts` when the rule uses a MagicBand effect or the MagicBand palette.
- Preset fire: the same helper, from the preset's segment map.
- Board rules: `attachMbRoles` in `firmware/StrollerController/SegmentResolve.cpp`, called from the rule engine and from preset segment maps.

A new fire path has to call that helper. Building `seg` alone drops the roles.

## Check

After the look is posted:

```text
GET /json/state
```

`magicband.roles` lists every segment that is not walking the band. Role names come back as `outer`, `inner`, `0`, `1`, `2`, `3`, or `4`.

`GET /json/info` must include `magicband.firstFx` and `magicband.pal`. If that object is missing, the controller is not running this usermod.
