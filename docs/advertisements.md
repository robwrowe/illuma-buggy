# MagicBand+ advertisements

How to control MagicBand+ bands with BLE advertisements: no pairing and no connection, and every band in range
can react. Everything here comes from the band firmware (version 53). Items marked HW were confirmed on
real bands; the test IDs point to [tests.md](tests.md). Band A and band B are the main test bands described
in its [setup](tests.md#setup).

A later firmware, version 61, has been read and compared against 53 ([section 16](#16-firmware-versions)).
Only those two images have been read, so a difference between them is written as "on some version after 53":
it could have arrived in any version from 54 to 61. Nothing on 61 has been tried on a band.

Items marked **SIM (61)** come from a later, closer reading of the 61 image: the band's own show engine was run in
a CPU emulator with the radio, LEDs, motor, clock and random generator stubbed. They are stronger than reading the
code alone and weaker than HW. Section 16 reports the interpreter as the same in 53 and 61, so they should hold
on 53 too, but they were not re-checked against that image.

## Contents

- [Contents](#contents)
- [1. Quick example](#1-quick-example)
- [2. Packet format](#2-packet-format)
  - [Manufacturer data](#manufacturer-data)
  - [Records](#records)
  - [Dedupe markers](#dedupe-markers)
  - [Size limits](#size-limits)
  - [Records as filters](#records-as-filters)
  - [Signal strength](#signal-strength)
- [3. When the band is listening](#3-when-the-band-is-listening)
  - [Repeats](#repeats)
- [4. Tag reference](#4-tag-reference)
- [5. `CC`: wake up and report](#5-cc-wake-up-and-report)
  - [In the parks](#in-the-parks)
- [6. `E9`: light and vibration shows](#6-e9-light-and-vibration-shows)
  - [Layout](#layout)
  - [Timing bytes](#timing-bytes)
  - [How a show runs](#how-a-show-runs)
  - [Stopping a show](#stopping-a-show)
- [7. Show programs](#7-show-programs)
  - [7.1 LED positions](#71-led-positions)
  - [7.2 Colors](#72-colors)
    - [One palette color: `0E <c>`](#one-palette-color-0e-c)
    - [A different palette color on each LED: `0F`](#a-different-palette-color-on-each-led-0f)
    - [One exact color: `D2 55 <RR> <GG> <BB>`](#one-exact-color-d2-55-rr-gg-bb)
    - [An exact color on each LED: `77 DE 55 <15 bytes>`](#an-exact-color-on-each-led-77-de-55-15-bytes)
    - [Flicker](#flicker)
  - [7.3 Palette](#73-palette)
  - [7.4 Vibration](#74-vibration)
  - [7.5 Waits and loops](#75-waits-and-loops)
  - [7.6 Animations](#76-animations)
  - [7.7 Built-in effects](#77-built-in-effects)
  - [7.8 Storing your own sub-programs](#78-storing-your-own-sub-programs)
  - [7.9 Values, registers and generators](#79-values-registers-and-generators)
  - [7.10 Conditions and crowd variation](#710-conditions-and-crowd-variation)
  - [7.11 Other opcodes](#711-other-opcodes)
  - [7.12 Effects seen in park captures](#712-effects-seen-in-park-captures)
- [8. `C1`: play an animation on one band](#8-c1-play-an-animation-on-one-band)
- [9. Stored animation files](#9-stored-animation-files)
- [10. Addressing specific bands](#10-addressing-specific-bands)
  - [By advertised 8-byte ID (recommended)](#by-advertised-8-byte-id-recommended)
  - [By longRangeID (permanent)](#by-longrangeid-permanent)
    - [Reading it from the NFC tag](#reading-it-from-the-nfc-tag)
    - [Reading it over Bluetooth](#reading-it-over-bluetooth)
  - [By E4 ID](#by-e4-id)
  - [By group (`E4` + `E5`)](#by-group-e4--e5)
  - [By party (`E6`)](#by-party-e6)
- [11. Experiences and gestures (`C3`/`C5`)](#11-experiences-and-gestures-c3c5)
- [12. Band replies (`C0`, `C4`)](#12-band-replies-c0-c4)
- [13. Other tags](#13-other-tags)
- [14. Recipes](#14-recipes)
- [15. Limits, gotchas and open questions](#15-limits-gotchas-and-open-questions)
- [16. Firmware versions](#16-firmware-versions)

---

## 1. Quick example

```
83 01  E0 00  CC 05 01 01 00 A6 00  E9 04 00 09 0E F5
└───┘  └───┘  └──────────────────┘  └───────────────┘
Disney marker  wake: keep listening  show: all LEDs red for 13.5 s
```

Advertise it for 30 s. That is enough for idle bands to catch it, though a show held on air that long blips
every 5 s; [section 3](#3-when-the-band-is-listening) shows how to avoid that.

---

## 2. Packet format

### Manufacturer data

Everything goes in a BLE manufacturer-specific data field (AD type `0xFF`) with company ID `0x0183`
(Disney), which is written little-endian as `83 01`. The band ignores other company IDs. The advertisement
usually also has a Flags field (`02 01 06`). Hex in these docs is the manufacturer data, starting at `83 01`.

Notation: plain hex (`CC 05`) is literal. A name in angle brackets (`<b0>`, `<8-byte ID>`) is a value you
fill in. `[...]` is optional. In one-byte opcodes like `B<x>`, `<x>` is the low hex digit. Tables refer to
fields by name, without the brackets.

### Records

After `83 01` comes a list of records:

```
<tag> <len> <value, len bytes>
```

- `len` uses only its low 5 bits, so a record carries at most 31 value bytes.
- The next record starts right after the value.
- A packet can hold several records. They are processed in order.

### Dedupe markers

Tags `E0`, `E1`, `E2` and `E3` (with length `00`) are markers:

- If a packet's marker equals the last marker the band saw, the rest of the packet is ignored.
- A marker is forgotten 5 s after the band first accepted it. Repeats of the same packet do not extend this window. So
  a packet that is held on air is processed again 5 s later, as soon as the band next hears it (HW-LISTEN-10,
  HW-BUILTIN-12, HW-BUILTIN-08). On a band in continuous listening that is about every 5 s; an idle band only replays
  it if a listening window comes up while the packet is still on air.
- Rule: use a different marker for every new packet. Rotating `E0` → `E1` → `E2` → `E3` is enough.
- A packet without a marker is not deduplicated by this mechanism.

### Size limits

| Item                                                     | Limit                           |
| -------------------------------------------------------- | ------------------------------- |
| Manufacturer data (from `83 01` to the end), with Flags  | 26 bytes                        |
| Manufacturer data without Flags                          | 29 bytes (HW-GRAD-02)           |
| `E9` program with marker, with Flags                     | 18 bytes                        |
| `E9` program with marker, without Flags                  | 21 bytes                        |
| `E9` program when a `CC` (7 bytes) is in the same packet | 11 bytes with Flags, 14 without |

The band accepts advertisements with or without the Flags field.

### Records as filters

The parser stops at the first record whose handler returns "no". Records that check something (an ID, a
group, a party) therefore act as filters for everything after them:

```
83 01 E1 00  E4 09 FFFFFFFF AABBCCDD 00  E9 04 00 09 0E E4
             └── only band AABBCCDD ──┘  └── blue show ──┘
```

A band whose E4 ID is not `AABBCCDD` fails the `E4` check and never reaches the `E9`. Allowed tags are
`C1`-`C3`, `C5`-`CA`, `CC`, `E4`, `E5`, `E6` and `E9`, plus the markers.

### Signal strength

`E9` shows are ignored below an RSSI threshold, which defaults to -90 dBm. A `CC` record can change it
(byte `b3`). `C3`/`C5` experiences have their own RSSI byte (`v8`), and `E6` uses its last byte as one. In
practice, keep the transmitter within a few meters.

A show exactly at the threshold is dropped on 53 and kept on some version after 53, which moved the gate
from "stronger than" to "at least as strong as". It is a difference of one dBm at the edge.

---

## 3. When the band is listening

The band does not listen all the time. The exact schedule is in the firmware:

| State                          | Listening pattern                                                    |
| ------------------------------ | -------------------------------------------------------------------- |
| Idle (normal)                  | Listens for 10 s out of every 60 s                                   |
| Idle, after any `CC` (for 2 h) | Listens for 10 s out of every 30 s                                   |
| After hearing a `CC`           | Listens continuously for 60 s (mode 1: 150 ms window every 500 ms)   |
| `CC` in every packet           | Stays in continuous listening for as long as the packets keep coming |

What this means in practice:

- Starting from idle, a band may not hear anything for up to a minute, so keep a packet on air for 30 s or more
  (60 s to be sure). Advertisements of 3-5 s are often missed (HW-BUILTIN-09, HW-LISTEN-07). A `CC` on its own is
  the best packet to hold this long (see below).
- To react quickly, wake the bands first. Send a `CC` (alone or together with a dark show) for about 25 s,
  then keep a `CC` in every packet.
- Do not hold a show on air. While its packet stays on air, the band restarts the show at every 5 s replay (see
  [Repeats](#repeats)), which shows as a short blip (HW-HOLD-06, HW-HOLD-07). So wake the bands with a `CC` on its
  own, send each show (with a `CC`) for about 2 s, then go back to the `CC` on its own until the next show. A held
  `CC` with no show has nothing to restart. For a show that must last longer than one show's length, send it again (as
  a new packet, with the next marker) before it ends.
- Use one transmitter at a time. A band only skips a packet whose marker matches the last one it heard, so two
  transmitters on different markers make every band process both packets again and again. A held show then
  restarts every second or two, even if the other transmitter is too weak for its own shows to play
  (HW-HOLD-01 to 04, where a second device was left advertising).
- Live streaming (a new packet every few seconds, `CC` in each one) worked on both test bands at once
  (HW-STREAM-01 to 03). How fast you can go is not a firmware limit we found. It is what one short series of tests
  showed, with two bands near one transmitter and only one or two runs per step size:

  | Step between changes | What we saw                                    |
  | -------------------- | ---------------------------------------------- |
  | 2 s                  | every change caught                            |
  | 1 s                  | every change caught                            |
  | 0.5 s                | a few misses; a 36-step rerun: 35/36 and 36/36 |
  | 0.25 s               | many changes missed                            |

  Treat about 1 s as a starting point, not a guarantee. Results will vary with distance, interference,
  the transmitter and the number of bands. In continuous listening the band scans 150 ms out of every 500 ms,
  so steps shorter than about 0.5 s can fall between scan windows.

- For smooth fast animation, do not stream. Put the animation inside one `E9` program instead; it runs on
  the band's own clock (see [section 7](#7-show-programs)).
- A `CC` can only keep a band listening; it cannot wake a band that is not listening at all. The first packet
  still has to land in a listening window.

### Repeats

- Marker replay: a packet held on air is processed again each time its marker expires, 5 s after it was
  accepted (about every 5 s on a band in continuous listening).
- `E9` repeat filter: a program identical to the one that started less than 1.2 s ago is not restarted.
- `C1` repeat filter: the same animation and vibration within 2 s is ignored.
- A new `E9` replaces the running show at once (HW-REPLACE-01). Shows do not queue and do not resume.
- Each replay restarts a held show, which shows as a short blip every 5 s, for `E9` and `C1` alike (HW-HOLD-06,
  HW-HOLD-07). Send shows for about 2 s, then switch to a packet without one (see [section
  3](#3-when-the-band-is-listening)).

---

## 4. Tag reference

| Tag       | Name                | Tested | Summary                                                                                                                   |
| --------- | ------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------- |
| `E0`-`E3` | Marker              | HW     | Dedupe marker, length 0. See [above](#dedupe-markers).                                                                    |
| `CC`      | Wake / report       | HW     | Keep listening; band advertises its ID and battery. [Section 5](#5-cc-wake-up-and-report).                                |
| `E9`      | Show                | HW     | Run a light/vibration program. [Section 6](#6-e9-light-and-vibration-shows).                                              |
| `C1`      | Play on one band    | HW     | Play a built-in or stored animation on the band with a given 8-byte ID. [Section 8](#8-c1-play-an-animation-on-one-band). |
| `C3`      | Experience          | HW     | Start a gesture "experience" on every band. [Section 11](#11-experiences-and-gestures-c3c5).                              |
| `C5`      | Targeted experience | HW     | Same as `C3`, for one 8-byte ID.                                                                                          |
| `E4`      | E4 ID filter        | HW     | Continue only if the band's 32-bit E4 ID matches; can also set a group. [Section 10](#10-addressing-specific-bands).      |
| `E5`      | Group filter        | HW     | Continue only if the band's group matches; `00` resets the group.                                                         |
| `E6`      | Set party           | HW     | Store a party ID (persistent). Firmware 40 ignores it. Always ends the packet.                                            |
| `C2`      | -                   | code   | Accepted, does nothing.                                                                                                   |
| `C6`-`CA` | Session tags        | code   | Proximity/session features, not tested. [Section 13](#13-other-tags).                                                     |

Most tags (`C1`, `C3`, `C5`, `E6`, ...) start with a byte `v0` whose bits 3-1 must be 0. Use `00`.

---

## 5. `CC`: wake up and report

```
CC 05 <b0> <b1> <b2> <b3> <b4>
```

Safe default: `CC 05 01 01 00 A6 00`.

| Byte      | Meaning                                                   | Values                                                                                    |
| --------- | --------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `b0` high | How often the band advertises its own `C0` reply          | 0 = 1 s, 1 = 50 ms, 2 = 100 ms, 3 = 1 s, 4 = 5 s, 5 = 200 ms, 6 = 500 ms                  |
| `b0` low  | How long the band advertises it                           | 0 = 30 min, 1 = 30 s, 2 = 60 s, 3 = 5 min, 4 = 10 min, 5 = 15 min, 6 = 20 min, 7 = 30 min |
| `b1` low  | Scan mode for the next 60 s                               | 0 = 200 ms every 1 s, 1 or 2 = 150 ms every 500 ms                                        |
| `b1` high | Extra hold timer                                          | 0 = none, 1 = 5 min, 2 = 10 min, 3 = 15 min, 4 = 30 min                                   |
| `b2`      | ID source (high nibble) and re-advertisement flag (bit 0) | high nibble 0 = random ID; 1 or 2 = use server tokens (needs app tokens)                  |
| `b3`      | RSSI threshold for `E9` shows (signed)                    | `A6` = -90 dBm (default). Valid -89 to -11; anything else means -90                       |
| `b4` high | Contents of the band's reply                              | 0 = normal; 1 = includes the party ID. Ignored on some version after 53                   |

Example, the safe default in a full packet:

```
┌───────────────────── 8301: Disney company ID
│   ┌───────────────── E0: tag, marker
│   │ ┌─────────────── 00: len, no value
│   │ │ ┌───────────── CC: tag, wake / report
│   │ │ │ ┌─────────── 05: len, 5 bytes follow
│   │ │ │ │ ┌───────── 0: b0 high nibble, reply every 1 s
│   │ │ │ │ │┌──────── 1: b0 low nibble, for 30 s
│   │ │ │ │ ││┌─────── 0: b1 high nibble, no extra hold
│   │ │ │ │ │││┌────── 1: b1 low nibble, fast scanning for 60 s
│   │ │ │ │ ││││┌───── 00: b2, random ID
│   │ │ │ │ │││││ ┌─── A6: b3, ignore shows weaker than -90 dBm
├┬┬┐├┐├┐├┐├┐││││├┐├┐┌┬ 00: b4, normal reply
8301E000CC05010100A600
```

Always send all 5 bytes; the firmware reads them even when `len` is shorter. On some version after 53, `b4`
is no longer read at all and the reply is always the normal one, so the party-ID reply looks to be gone.

What a `CC` does:

1. The band listens continuously for 60 s (and again with every new `CC`).
2. For the next 2 hours, idle listening bursts come every 30 s instead of every 60 s.
3. The band advertises a `C0` reply with its 8-byte ID, battery level and firmware version (see
   [section 12](#12-band-replies-c0-c4)). The very first `CC` after a reboot only creates the ID; later ones
   advertise it. Scan for advertisements with company ID `0x0183` for about 40 s to see it.

### In the parks

The parks send two short `CC` records, each alone in a packet with no marker:

| Packet           | When                              | `b1` scan mode for the next 60 s |
| ---------------- | --------------------------------- | -------------------------------- |
| `CC 03 00 00 00` | All day                           | 0: 200 ms every 1 s              |
| `CC 03 00 01 00` | Around shows that light the bands | 1: 150 ms every 500 ms           |

Both ask for a `C0` reply every 1 s for 30 min with a random ID; `b3` and `b4` are not sent.

`CC 03 00 01 00` is the show keep-alive:

- It comes from the same transmitters as the show's `E9` packets, about once a second each.
- It starts minutes before the first cue and can stop a few minutes before the last one.
- It keeps the bands in fast scanning so cues land quickly, like
  [waking the bands first](#3-when-the-band-is-listening). The safe default `CC 05 01 01 00 A6 00` uses the
  same scan mode.

---

## 6. `E9`: light and vibration shows

### Layout

```
E9 <len> <v0> <v1> <program...>
```

- `len` = 2 + program length.
- `v0` and `v1` set the timing.
- `program` is the bytecode described in [section 7](#7-show-programs).

Example, the [quick example](#1-quick-example) field by field:

```
┌─────────────────── 8301: Disney company ID
│   ┌─────────────── E1: tag, marker
│   │ ┌───────────── 00: len, no value
│   │ │ ┌─────────── E9: tag, show
│   │ │ │ ┌───────── 04: len, 4 bytes follow
│   │ │ │ │ ┌─────── 00: v0, no start delay, no hold
│   │ │ │ │ │ ┌───── 0: v1 high nibble, 50 ms frames, no fade-out
│   │ │ │ │ │ │┌──── 9: v1 low nibble, 9 plays = 13.5 s
│   │ │ │ │ │ ││┌─── 0E: one palette color
├┬┬┐├┐├┐├┐├┐├┐││├┐┌┬ F5: all LEDs (E0) + red (15)
8301E100E90400090EF5
```

### Timing bytes

| Byte | Bits | Meaning                                            |
| ---- | ---- | -------------------------------------------------- |
| `v0` | 7-6  | Hold before the fade-out: 0, 0.5, 1 or 2 s         |
| `v0` | 5-0  | Start delay, in steps of 20 ms (0-1.26 s)          |
| `v1` | 7-6  | Frame period: 50, 100, 250 or 500 ms               |
| `v1` | 5-4  | Fade-out: 0, 0.5, 1 or 2 s                         |
| `v1` | 3-0  | Number of plays (0 counts as 1)                    |
| `v1` | `00` | Special case: 100 ms frames, 1 play, no fade (3 s) |

Total duration = start delay + 30 × frame period × plays + hold + fade-out (HW-TIME-01 to 05).

Handy `v1` values (with `v0 = 00`):

| `v1` | Frame  | One play | Plays | Total            |
| ---- | ------ | -------- | ----- | ---------------- |
| `01` | 50 ms  | 1.5 s    | 1     | 1.5 s            |
| `04` | 50 ms  | 1.5 s    | 4     | 6 s              |
| `09` | 50 ms  | 1.5 s    | 9     | 13.5 s           |
| `0F` | 50 ms  | 1.5 s    | 15    | 22.5 s           |
| `41` | 100 ms | 3 s      | 1     | 3 s              |
| `47` | 100 ms | 3 s      | 7     | 21 s             |
| `4F` | 100 ms | 3 s      | 15    | 45 s             |
| `81` | 250 ms | 7.5 s    | 1     | 7.5 s            |
| `C1` | 500 ms | 15 s     | 1     | 15 s             |
| `CF` | 500 ms | 15 s     | 15    | 225 s            |
| `31` | 50 ms  | 1.5 s    | 1     | 3.5 s (2 s fade) |

### How a show runs

1. The band runs your program once at the start and then renders 30 frames on a simulated clock (one frame
   = one frame period). Waits and loops in the program advance with this clock.
2. Those 30 frames are played as a loop, `plays` times. Anything that would happen after frame 30 is cut off.
3. Optional hold and fade-out. The animation keeps moving while it fades.
4. Every show ends dark, never on its last frame.

SIM (61): the 30 frames are rendered before playback starts. The green channel of each rendered frame goes
through a correction curve (table at `0xBDACC`), so mixed colors show less green than their raw values suggest.

Consequences:

- An animation looks seamless only if its cycle fits the loop exactly. With 100 ms frames the loop is 3 s, so
  use periods of 3 s, 1.5 s, 1 s, 0.6 s and so on.
- "Random" effects (twinkle, random colors) repeat with every loop, because the loop is pre-rendered.
- The program cannot react to anything while the show plays.

### Stopping a show

A new `E9` replaces the running show. To go dark cleanly, send a single black show once:

```
83 01 E2 00 E9 04 00 04 0E FD      send for about 1.5 s, then stop advertising
```

Do not keep re-sending the black packet. Each repeat can briefly flash the previous color (HW-STREAM-04 vs
HW-STREAM-05).

---

## 7. Show programs

The program inside an `E9` is a short list of opcodes that the band reads in order. This section covers the
building blocks for your own shows; [section 14](#14-recipes) has complete packets to start from. Keep the
program within the [size limits](#size-limits) (18 bytes with a marker).

### 7.1 LED positions

A band has 5 RGB LEDs: one in the middle and four around it. Seen face up:

```
   4 TL      1 TR
        0 C
   3 BL      2 BR
```

| Index | Position     |
| ----- | ------------ |
| 0     | Center       |
| 1     | Top right    |
| 2     | Bottom right |
| 3     | Bottom left  |
| 4     | Top left     |

The ring is numbered clockwise starting from the top right (HW-COLOR-02, HW-RGB-04, HW-REG-05).

### 7.2 Colors

There are two ways to give the LEDs a color:

- By number, from the band's built-in [palette](#73-palette) of 30 colors (plus your personal color and
  random). This costs 1 byte per color.
- As an exact RGB value. This costs 3 bytes per color, so it fills the 18-byte program faster.

The program runs from left to right, and a later color replaces an earlier one: `0E F5 0E FD` ends black
(HW-COLOR-06).

#### One palette color: `0E <c>`

The byte `<c>` holds two things:

- The low 5 bits (`00`-`1F`) are the palette index: which color.
- The top 3 bits say which LEDs get it. `E0` = all LEDs. `20`, `40`, `60` or `80` = only ring LED 1, 2, 3
  or 4 (top right, bottom right, bottom left, top left); the other LEDs go dark.

SIM (61): top bits `00` or `A0` write color slot 0, which every LED shows unless a per-LED layout is on, so
`0E 15` is also all red.

Add the two together. Red is palette index `15`, so `0E F5` (`E0` + `15`) turns the whole band red, and
`0E 35` (`20` + `15`) lights only the top-right LED red (HW-DOC-01):

```
┌─────────────────── 8301: Disney company ID
│   ┌─────────────── E1: tag, marker
│   │ ┌───────────── 00: len, no value
│   │ │ ┌─────────── E9: tag, show
│   │ │ │ ┌───────── 04: len, 4 bytes follow
│   │ │ │ │ ┌─────── 00: v0, no start delay, no hold
│   │ │ │ │ │ ┌───── 0: v1 high nibble, 50 ms frames, no fade-out
│   │ │ │ │ │ │┌──── 9: v1 low nibble, 9 plays = 13.5 s
│   │ │ │ │ │ ││┌─── 0E: one palette color
├┬┬┐├┐├┐├┐├┐├┐││├┐┌┬ 35: only the top-right LED (20) + red (15)
8301E100E90400090E35
```

Whole-band values for common colors:

| `<c>` | Color | `<c>` | Color  | `<c>` | Color               |
| ----- | ----- | ----- | ------ | ----- | ------------------- |
| `F5`  | red   | `ED`  | pink   | `FC`  | white               |
| `F9`  | green | `F2`  | yellow | `FD`  | black (off)         |
| `E4`  | blue  | `E8`  | purple | `FE`  | your personal color |
| `F6`  | cyan  | `F4`  | orange | `FF`  | random              |

#### A different palette color on each LED: `0F`

`0F` sets several LEDs at once, each from the palette. The byte after `0F` holds two things:

- The top 3 bits are how many colors follow in total: `A0` = 5 colors, `40` = 2 colors.
- The low 5 bits are the palette index for the center LED.

Then comes one palette index per remaining color.

SIM (61): the count can be 1 to 5. With 3 (`0F 75 15 04`), only the center, top right and bottom right are set.

- 5 colors: `0F <A0 + center> <TR> <BR> <BL> <TL>` colors every LED separately (HW-COLOR-02).
- 2 colors: `0F <40 + center> <ring>` colors the center and the whole ring (HW-DOC-02).

```
┌─────────────────────────── 8301: Disney company ID
│   ┌─────────────────────── E2: tag, marker
│   │ ┌───────────────────── 00: len, no value
│   │ │ ┌─────────────────── E9: tag, show
│   │ │ │ ┌───────────────── 08: len, 8 bytes follow
│   │ │ │ │ ┌─────────────── 00: v0, no start delay, no hold
│   │ │ │ │ │ ┌───────────── 0: v1 high nibble, 50 ms frames, no fade-out
│   │ │ │ │ │ │┌──────────── 9: v1 low nibble, 9 plays = 13.5 s
│   │ │ │ │ │ ││┌─────────── 0F: a palette color per LED
│   │ │ │ │ │ │││ ┌───────── B5: 5 colors (A0) + center red (15)
│   │ │ │ │ │ │││ │ ┌─────── 19: top right green
│   │ │ │ │ │ │││ │ │ ┌───── 04: bottom right blue
│   │ │ │ │ │ │││ │ │ │ ┌─── 12: bottom left yellow
├┬┬┐├┐├┐├┐├┐├┐││├┐├┐├┐├┐├┐┌┬ 1C: top left white
8301E200E90800090FB51904121C
```

```
┌───────────────────── 8301: Disney company ID
│   ┌───────────────── E3: tag, marker
│   │ ┌─────────────── 00: len, no value
│   │ │ ┌───────────── E9: tag, show
│   │ │ │ ┌─────────── 05: len, 5 bytes follow
│   │ │ │ │ ┌───────── 00: v0, no start delay, no hold
│   │ │ │ │ │ ┌─────── 0: v1 high nibble, 50 ms frames, no fade-out
│   │ │ │ │ │ │┌────── 9: v1 low nibble, 9 plays = 13.5 s
│   │ │ │ │ │ ││┌───── 0F: a palette color per LED
│   │ │ │ │ │ │││ ┌─── 55: 2 colors (40) + center red (15)
├┬┬┐├┐├┐├┐├┐├┐││├┐├┐┌┬ 04: whole ring blue
8301E300E90500090F5504
```

#### One exact color: `D2 55 <RR> <GG> <BB>`

Sets the whole band to an exact RGB color. Each channel goes from `00` (off) to `7F` (full), not `FF`: the
band doubles every value. Halve your 8-bit values, so orange `FF 50 00` becomes `D2 55 7F 28 00` (HW-RGB-01):

```
┌───────────────────────── 8301: Disney company ID
│   ┌───────────────────── E0: tag, marker
│   │ ┌─────────────────── 00: len, no value
│   │ │ ┌───────────────── E9: tag, show
│   │ │ │ ┌─────────────── 07: len, 7 bytes follow
│   │ │ │ │ ┌───────────── 00: v0, no start delay, no hold
│   │ │ │ │ │ ┌─────────── 0: v1 high nibble, 50 ms frames, no fade-out
│   │ │ │ │ │ │┌────────── 9: v1 low nibble, 9 plays = 13.5 s
│   │ │ │ │ │ ││┌───────── D2: write the next 3 bytes
│   │ │ │ │ │ │││ ┌─────── 55: to color slot 0, which every LED shows
│   │ │ │ │ │ │││ │ ┌───── 7F: red, full
│   │ │ │ │ │ │││ │ │ ┌─── 28: green, 28 of 7F
├┬┬┐├┐├┐├┐├┐├┐││├┐├┐├┐├┐┌┬ 00: blue, off
8301E000E9070009D2557F2800
```

#### An exact color on each LED: `77 DE 55 <15 bytes>`

`77` switches the band from "every LED shows the same color" to "each LED has its own color". `DE 55` then
writes 5 colors of 3 bytes each, in LED order: center, top right, bottom right, bottom left, top left. Each
channel again goes from `00` to `7F` (HW-RGB-04). This takes 18 bytes, the whole program with a marker, so
nothing else fits in the same packet.

```
┌─────────────────────────────────────────────────── 8301: Disney company ID
│   ┌─────────────────────────────────────────────── E1: tag, marker
│   │ ┌───────────────────────────────────────────── 00: len, no value
│   │ │ ┌─────────────────────────────────────────── E9: tag, show
│   │ │ │ ┌───────────────────────────────────────── 14: len, 20 bytes follow
│   │ │ │ │ ┌─────────────────────────────────────── 00: v0, no start delay, no hold
│   │ │ │ │ │ ┌───────────────────────────────────── 0: v1 high nibble, 50 ms frames, no fade-out
│   │ │ │ │ │ │┌──────────────────────────────────── F: v1 low nibble, 15 plays = 22.5 s
│   │ │ │ │ │ ││┌─────────────────────────────────── 77: each LED shows its own color slot
│   │ │ │ │ │ │││ ┌───────────────────────────────── DE: write the next 15 bytes
│   │ │ │ │ │ │││ │ ┌─────────────────────────────── 55: starting at color slot 0
│   │ │ │ │ │ │││ │ │ ┌───────────────────────────── 7F7F7F: center white
│   │ │ │ │ │ │││ │ │ │     ┌─────────────────────── 7F0000: top right red
│   │ │ │ │ │ │││ │ │ │     │     ┌───────────────── 007F00: bottom right green
│   │ │ │ │ │ │││ │ │ │     │     │     ┌─────────── 00007F: bottom left blue
├┬┬┐├┐├┐├┐├┐├┐││├┐├┐├┐├┬┬┬┬┐├┬┬┬┬┐├┬┬┬┬┐├┬┬┬┬┐┌┬┬┬┬┬ 7F7F00: top left yellow
8301E100E914000F77DE557F7F7F7F0000007F0000007F7F7F00
```

#### Flicker

In `D2 55 <RR> <GG> <BB>`, a channel can be `F6` instead of a number. `F6` means "a new random level on every frame",
so that channel flickers. `D2 55 F6 00 00` keeps green and blue off and makes red flicker (HW-REG-04, HW-DOC-03):

```
┌───────────────────────── 8301: Disney company ID
│   ┌───────────────────── E2: tag, marker
│   │ ┌─────────────────── 00: len, no value
│   │ │ ┌───────────────── E9: tag, show
│   │ │ │ ┌─────────────── 07: len, 7 bytes follow
│   │ │ │ │ ┌───────────── 00: v0, no start delay, no hold
│   │ │ │ │ │ ┌─────────── 0: v1 high nibble, 50 ms frames, no fade-out
│   │ │ │ │ │ │┌────────── 9: v1 low nibble, 9 plays = 13.5 s
│   │ │ │ │ │ ││┌───────── D2: write the next 3 bytes
│   │ │ │ │ │ │││ ┌─────── 55: to color slot 0, which every LED shows
│   │ │ │ │ │ │││ │ ┌───── F6: red, a new random level every frame
│   │ │ │ │ │ │││ │ │ ┌─── 00: green, off
├┬┬┐├┐├┐├┐├┐├┐││├┐├┐├┐├┐┌┬ 00: blue, off
8301E200E9070009D255F60000
```

### 7.3 Palette

| Idx | RGB      | Color             | Idx | RGB      | Color        | Idx | RGB      | Color       |
| --- | -------- | ----------------- | --- | -------- | ------------ | --- | -------- | ----------- |
| 00  | `64C8FF` | sky blue          | 0A  | `C336C3` | orchid       | 14  | `FF3200` | orange      |
| 01  | `4489FF` | cornflower blue   | 0B  | `C10BC1` | magenta      | 15  | `FF0000` | red         |
| 02  | `1050FD` | royal blue        | 0C  | `FF00E8` | hot pink     | 16  | `00FFFF` | cyan        |
| 03  | `2800FF` | indigo            | 0D  | `FF00C8` | pink         | 17  | `32FFC8` | mint        |
| 04  | `0000FF` | blue              | 0E  | `FF000A` | crimson      | 18  | `00C878` | teal green  |
| 05  | `B74DFF` | lavender          | 0F  | `FF8205` | amber        | 19  | `00FF00` | green       |
| 06  | `D799FF` | light lavender    | 10  | `FFA020` | light orange | 1A  | `6EFF00` | lime        |
| 07  | `6009E3` | violet            | 11  | `FF8C05` | amber        | 1B  | `E6E6FF` | cool white  |
| 08  | `AF00FF` | purple            | 12  | `FFFF00` | yellow       | 1C  | `FFFFFF` | white       |
| 09  | `F361F3` | light pink-purple | 13  | `FF6400` | dark orange  | 1D  | `000000` | black (off) |

- `1E` = your personal color (the first of three colors set by the app with SetPersonalizedColor). If
  none is stored, `1E` changes nothing (HW-COLOR-03).
- `1F` = a random color from `00`-`1B`, picked once per show (HW-COLOR-04).
- Color names are approximate; the band's LEDs also shift some shades.

### 7.4 Vibration

`B<x>` plays vibration pattern `<x>` (1 byte). `B0` stops vibration. `BC`-`BF` are rejected. Vibration is skipped
if the band's haptics setting is off.

| x   | Pattern (ms)                                            | Feels like (HW-VIB-01 to 03, HW-BUILTIN-03) |
| --- | ------------------------------------------------------- | ------------------------------------------- |
| 1   | 85 on                                                   | one short buzz                              |
| 2   | 85 on, 250 off, 85 on                                   | two short buzzes                            |
| 3   | 3 × (85 on, 250 off)                                    | three short buzzes                          |
| 4   | 85 on, 100 off, 200 on, 100 off, 300 on                 | short, medium, long                         |
| 5   | 6 × (85 on, 100 off)                                    | six quick buzzes                            |
| 6   | 3 × 85, 3 × 170, 3 × 85                                 | SOS                                         |
| 7   | strength ramps up, down, up (0.56 s each)               | swelling wave                               |
| 8   | 10 pulses (85 on, 35 off), getting stronger then weaker | rumble                                      |
| 9   | 150 on                                                  | one ~150 ms buzz                            |
| 10  | 350 on                                                  | one ~350 ms buzz                            |
| 11  | 700 on                                                  | one long buzz                               |

Example (HW-VIB-01):

```
┌───────────────────── 8301: Disney company ID
│   ┌───────────────── E0: tag, marker
│   │ ┌─────────────── 00: len, no value
│   │ │ ┌───────────── E9: tag, show
│   │ │ │ ┌─────────── 05: len, 5 bytes follow
│   │ │ │ │ ┌───────── 00: v0, no start delay, no hold
│   │ │ │ │ │ ┌─────── 0: v1 high nibble, 50 ms frames, no fade-out
│   │ │ │ │ │ │┌────── 1: v1 low nibble, 1 play = 1.5 s
│   │ │ │ │ │ ││┌───── 0E: one palette color
│   │ │ │ │ │ │││ ┌─── ED: all LEDs (E0) + pink (0D)
│   │ │ │ │ │ │││ │ ┌─ B: vibrate
├┬┬┐├┐├┐├┐├┐├┐││├┐├┐│┌ B: pattern 11, one long buzz
8301E000E90500010EEDBB
```

### 7.5 Waits and loops

The program runs in ticks of 100 ms. Without waits, it sets its colors once and they hold for the whole show.

| Opcode   | What it does                                                |
| -------- | ----------------------------------------------------------- |
| `F<x>`   | Wait x ticks: `F1` = 0.1 s up to `FF` = 1.5 s               |
| `44 <v>` | Wait 2 × v ticks (0.2 × v seconds), then continue           |
| `45 <v>` | Wait 2 × v ticks, then start the program again from the top |
| `F0`     | Stop here; the current colors stay                          |
| `A0`     | Reset the tick clock. Put it first in a program that loops  |

Example: red/blue blink, one cycle per second (HW-LISTEN-10):

```
┌───────────────────────────────── 8301: Disney company ID
│   ┌───────────────────────────── E1: tag, marker
│   │ ┌─────────────────────────── 00: len, no value
│   │ │ ┌───────────────────────── E9: tag, show
│   │ │ │ ┌─────────────────────── 0B: len, 11 bytes follow
│   │ │ │ │ ┌───────────────────── 00: v0, no start delay, no hold
│   │ │ │ │ │ ┌─────────────────── 4: v1 high nibble, 100 ms frames, no fade-out
│   │ │ │ │ │ │┌────────────────── 1: v1 low nibble, 1 play = 3 s
│   │ │ │ │ │ ││┌───────────────── A: reset the tick clock
│   │ │ │ │ │ │││┌──────────────── 0: to tick 0
│   │ │ │ │ │ ││││┌─────────────── 0E: one palette color
│   │ │ │ │ │ │││││ ┌───────────── F5: all LEDs red
│   │ │ │ │ │ │││││ │ ┌─────────── F: wait
│   │ │ │ │ │ │││││ │ │┌────────── 3: 3 ticks (0.3 s)
│   │ │ │ │ │ │││││ │ ││┌───────── 0E: one palette color
│   │ │ │ │ │ │││││ │ │││ ┌─────── E4: all LEDs blue
│   │ │ │ │ │ │││││ │ │││ │ ┌───── F: wait
│   │ │ │ │ │ │││││ │ │││ │ │┌──── 3: 3 ticks (0.3 s)
│   │ │ │ │ │ │││││ │ │││ │ ││┌─── 45: wait, then start again
├┬┬┐├┐├┐├┐├┐├┐││││├┐├┐││├┐├┐││├┐┌┬ 02: 2 × 2 ticks (0.4 s)
8301E100E90B0041A00EF5F30EE4F34502
```

Make one cycle fit the show loop evenly (3 s with 100 ms frames, see [How a show runs](#how-a-show-runs)), or
the animation jumps each time the loop restarts.

### 7.6 Animations

The band has built-in wave generators, so smooth animations need no waits. In the patterns below, `<speed>`
is the length of one cycle in steps of 0.2 s: `0F` = 3 s, `05` = 1 s, `03` = 0.6 s. These fit the 3 s loop
of 100 ms frames; use `v1` = `47` (21 s) or `4F` (45 s) for a long show.

Breathing: the color fades in and out once per cycle (HW-ANIM-05).

```
D2 55 <RR GG BB> D0 47 <speed> D0 38 F4
```

```
┌───────────────────────────────────── 8301: Disney company ID
│   ┌───────────────────────────────── E2: tag, marker
│   │ ┌─────────────────────────────── 00: len, no value
│   │ │ ┌───────────────────────────── E9: tag, show
│   │ │ │ ┌─────────────────────────── 0D: len, 13 bytes follow
│   │ │ │ │ ┌───────────────────────── 00: v0, no start delay, no hold
│   │ │ │ │ │ ┌─────────────────────── 4: v1 high nibble, 100 ms frames, no fade-out
│   │ │ │ │ │ │┌────────────────────── 7: v1 low nibble, 7 plays = 21 s
│   │ │ │ │ │ ││┌───────────────────── D2: write the next 3 bytes
│   │ │ │ │ │ │││ ┌─────────────────── 55: to color slot 0
│   │ │ │ │ │ │││ │ ┌───────────────── 7F2800: orange
│   │ │ │ │ │ │││ │ │     ┌─────────── D0: write 1 byte
│   │ │ │ │ │ │││ │ │     │ ┌───────── 47: to oscillator 3's period
│   │ │ │ │ │ │││ │ │     │ │ ┌─────── 0F: 3 s (0F × 0.2 s)
│   │ │ │ │ │ │││ │ │     │ │ │ ┌───── D0: write 1 byte
│   │ │ │ │ │ │││ │ │     │ │ │ │ ┌─── 38: to the LED brightness
├┬┬┐├┐├┐├┐├┐├┐││├┐├┐├┬┬┬┬┐├┐├┐├┐├┐├┐┌┬ F4: follow oscillator 3 (a sine wave)
8301E200E90D0047D2557F2800D0470FD038F4
```

Cross-fade: the band fades between two colors (HW-ANIM-01).

```
D5 55 <RR GG BB> <RR GG BB> D0 47 <speed> D0 64 F4 58 0A 48 AD
```

```
┌─────────────────────────────────────────────────── 8301: Disney company ID
│   ┌─────────────────────────────────────────────── E3: tag, marker
│   │ ┌───────────────────────────────────────────── 00: len, no value
│   │ │ ┌─────────────────────────────────────────── E9: tag, show
│   │ │ │ ┌───────────────────────────────────────── 14: len, 20 bytes follow
│   │ │ │ │ ┌─────────────────────────────────────── 00: v0, no start delay, no hold
│   │ │ │ │ │ ┌───────────────────────────────────── 4: v1 high nibble, 100 ms frames, no fade-out
│   │ │ │ │ │ │┌──────────────────────────────────── 7: v1 low nibble, 7 plays = 21 s
│   │ │ │ │ │ ││┌─────────────────────────────────── D5: write the next 6 bytes
│   │ │ │ │ │ │││ ┌───────────────────────────────── 55: starting at color slot 0
│   │ │ │ │ │ │││ │ ┌─────────────────────────────── 006F66: slot 0 teal
│   │ │ │ │ │ │││ │ │     ┌───────────────────────── 7F0040: slot 1 magenta
│   │ │ │ │ │ │││ │ │     │     ┌─────────────────── D0: write 1 byte
│   │ │ │ │ │ │││ │ │     │     │ ┌───────────────── 47: to oscillator 3's period
│   │ │ │ │ │ │││ │ │     │     │ │ ┌─────────────── 0F: 3 s (0F × 0.2 s)
│   │ │ │ │ │ │││ │ │     │     │ │ │ ┌───────────── D0: write 1 byte
│   │ │ │ │ │ │││ │ │     │     │ │ │ │ ┌─────────── 64: to the blend amount
│   │ │ │ │ │ │││ │ │     │     │ │ │ │ │ ┌───────── F4: follow oscillator 3
│   │ │ │ │ │ │││ │ │     │     │ │ │ │ │ │ ┌─────── 58: set the argument
│   │ │ │ │ │ │││ │ │     │     │ │ │ │ │ │ │ ┌───── 0A: LED source 10, a blend of slots 0 and 1
│   │ │ │ │ │ │││ │ │     │     │ │ │ │ │ │ │ │ ┌─── 48: run a built-in
├┬┬┐├┐├┐├┐├┐├┐││├┐├┐├┬┬┬┬┐├┬┬┬┬┐├┐├┐├┐├┐├┐├┐├┐├┐├┐┌┬ AD: every LED uses the source in the argument
8301E300E9140047D555006F667F0040D0470FD064F4580A48AD
```

Spinning gradient: colors from a gradient travel around the ring, one full turn per cycle (HW-ANIM-02 to 04).
`<direction>` is `20` for counter-clockwise or `60` for clockwise.

```
D0 0E <gradient> D0 3E <speed> D1 4D F0 <direction> 58 0D 48 AD
```

```
┌─────────────────────────────────────────── 8301: Disney company ID
│   ┌─────────────────────────────────────── E0: tag, marker
│   │ ┌───────────────────────────────────── 00: len, no value
│   │ │ ┌─────────────────────────────────── E9: tag, show
│   │ │ │ ┌───────────────────────────────── 10: len, 16 bytes follow
│   │ │ │ │ ┌─────────────────────────────── 00: v0, no start delay, no hold
│   │ │ │ │ │ ┌───────────────────────────── 4: v1 high nibble, 100 ms frames, no fade-out
│   │ │ │ │ │ │┌──────────────────────────── 7: v1 low nibble, 7 plays = 21 s
│   │ │ │ │ │ ││┌─────────────────────────── D0: write 1 byte
│   │ │ │ │ │ │││ ┌───────────────────────── 0E: to the gradient choice
│   │ │ │ │ │ │││ │ ┌─────────────────────── 88: gradient 88, hot pink and mint
│   │ │ │ │ │ │││ │ │ ┌───────────────────── D0: write 1 byte
│   │ │ │ │ │ │││ │ │ │ ┌─────────────────── 3E: to oscillator 1's period
│   │ │ │ │ │ │││ │ │ │ │ ┌───────────────── 0F: 3 s (0F × 0.2 s)
│   │ │ │ │ │ │││ │ │ │ │ │ ┌─────────────── D1: write the next 2 bytes
│   │ │ │ │ │ │││ │ │ │ │ │ │ ┌───────────── 4D: to the gradient position and per-LED step
│   │ │ │ │ │ │││ │ │ │ │ │ │ │ ┌─────────── F0: position follows oscillator 1
│   │ │ │ │ │ │││ │ │ │ │ │ │ │ │ ┌───────── 20: step 20, spread around the ring counter-clockwise
│   │ │ │ │ │ │││ │ │ │ │ │ │ │ │ │ ┌─────── 58: set the argument
│   │ │ │ │ │ │││ │ │ │ │ │ │ │ │ │ │ ┌───── 0D: LED source 13, a smooth gradient
│   │ │ │ │ │ │││ │ │ │ │ │ │ │ │ │ │ │ ┌─── 48: run a built-in
├┬┬┐├┐├┐├┐├┐├┐││├┐├┐├┐├┐├┐├┐├┐├┐├┐├┐├┐├┐├┐┌┬ AD: every LED uses the source in the argument
8301E000E9100047D00E88D03E0FD14DF020580D48AD
```

Gradients:

| `<gradient>` | Colors                                                             |
| ------------ | ------------------------------------------------------------------ |
| `80`         | rainbow: red, orange, yellow, green, mint, blue, purple            |
| `81`         | orchid, lavender, light lavender, crimson                          |
| `82`         | blue, royal blue, orange                                           |
| `83`         | red, pink, blue, green, orange with black between each             |
| `84`         | amber, dark orange, light orange, amber                            |
| `85`         | red, orange, yellow, green, cyan, blue, pink                       |
| `86`         | red, white, blue                                                   |
| `87`         | green, white, red                                                  |
| `88`         | hot pink, mint                                                     |
| `89`         | purple, violet, light lavender, lavender                           |
| `8A`         | orange, pink, red                                                  |
| `8B`         | red, cyan, yellow                                                  |
| `8C`         | red, blue, off                                                     |
| `8D`         | white, cyan, off                                                   |
| `8E`         | pink, red, off                                                     |
| `8F`         | orange, blue, pink                                                 |
| `90`         | red, green, blue                                                   |
| `91`         | pink, cyan, blue                                                   |
| `92`         | pink, yellow, red                                                  |
| `93`         | pink, orange, yellow                                               |
| `94`         | pink, light lavender, dark orange                                  |
| `95`         | crimson, indigo, orange                                            |
| `96`         | yellow, orange, purple                                             |
| `97`         | indigo, cyan, light lavender                                       |
| `98`         | purple, pink, blue                                                 |
| `99`         | cyan, green, blue                                                  |
| `9A`         | blue, cornflower blue, light lavender                              |
| `9B`         | orange, pink                                                       |
| `9C`         | crimson, yellow                                                    |
| `9D`         | pink, yellow                                                       |
| `9E`         | orange, blue                                                       |
| `9F`         | red, pink                                                          |
| `A0`         | blue, cyan                                                         |
| `A1`         | purple, red                                                        |
| `A2`         | pink, indigo                                                       |
| `A3`         | mint, purple                                                       |
| `7F`         | your own colors (below)                                            |

Your own gradient: `28 <n> <RRGGBB...>` sets gradient `7F` to 1-3 colors, with `<n>` = 3, 6 or 9 bytes. These
are full 8-bit values: `28 06 FF0000 0000FF` gives red and blue. It stays set until the band reboots, so one
packet can set it and the next can spin it (HW-GRAD-01). [Section 14](#14-recipes) also has a one-packet version.

SIM (61): each built-in gradient holds its colors across a position range, 0-255. Three-color tables usually split
at 85 and 171, two-color tables at 127, and the rainbows in seven steps. `83` includes pink between red and blue.
`84` uses two amber palette entries, `0F` and `11`.

Park captures also build a custom gradient with `29` and then select `FF` ([section 7.11](#711-other-opcodes)):
`29 04 0E 16 0F 04` carries palette `16` cyan and palette `04` blue, and the same packet runs `48 97 D0 0E FF`.
The capture is `83 01 E1 00 E9 12 00 A3 29 04 0E 16 0F 04 48 97 D0 0E FF D1 46 06 25 B0`. Simulation of that packet
cycled through more colors than those two, so which table `FF` reads after `29` is still open.

Short rainbow spin: `D0 0E 80 D0 4E 1A 48 88` (HW-BUILTIN-13). Swap `80` for another gradient. It turns about once
every 3.2 s, so it suits a single play (`v1` = `41`) best.

Twinkle: LEDs light up at random and fade (HW-COLOR-01). `0F BB BB BB BB BB` sets every LED to cool white,
`<chance>` sets how often LEDs light up and `<fade>` how quickly they fade. The recipe uses `19` and `02`. The
random pattern repeats with every loop.

```
0F BB BB BB BB BB 59 <chance> <fade> 48 AE
```

```
┌─────────────────────────────────────── 8301: Disney company ID
│   ┌─────────────────────────────────── E1: tag, marker
│   │ ┌───────────────────────────────── 00: len, no value
│   │ │ ┌─────────────────────────────── E9: tag, show
│   │ │ │ ┌───────────────────────────── 0E: len, 14 bytes follow
│   │ │ │ │ ┌─────────────────────────── 00: v0, no start delay, no hold
│   │ │ │ │ │ ┌───────────────────────── 1: v1 high nibble, 50 ms frames, 0.5 s fade-out
│   │ │ │ │ │ │┌──────────────────────── 5: v1 low nibble, 5 plays = 8 s
│   │ │ │ │ │ ││┌─────────────────────── 0F: a palette color per LED
│   │ │ │ │ │ │││ ┌───────────────────── BB: 5 colors (A0) + center cool white (1B)
│   │ │ │ │ │ │││ │ ┌─────────────────── BBBBBBBB: ring LEDs cool white
│   │ │ │ │ │ │││ │ │       ┌─────────── 59: set 2 arguments
│   │ │ │ │ │ │││ │ │       │ ┌───────── 19: chance
│   │ │ │ │ │ │││ │ │       │ │ ┌─────── 02: fade speed
│   │ │ │ │ │ │││ │ │       │ │ │ ┌───── 48: run a built-in
│   │ │ │ │ │ │││ │ │       │ │ │ │ ┌─── AE: twinkle
│   │ │ │ │ │ │││ │ │       │ │ │ │ │ ┌─ B: vibrate
├┬┬┐├┐├┐├┐├┐├┐││├┐├┐├┬┬┬┬┬┬┐├┐├┐├┐├┐├┐│┌ 0: pattern 0, no vibration
8301E100E90E00150FBBBBBBBBBB59190248AEB0
```

Moving picture: add `30 7B 7F` after a per-LED color. With 100 ms frames, the whole picture moves one place
every 0.6 s: top right → center → top left → bottom left → bottom right → top right. One round takes one 3 s
loop (HW-MASK-02).

```
┌─────────────────────────── 8301: Disney company ID
│   ┌─────────────────────── E2: tag, marker
│   │ ┌───────────────────── 00: len, no value
│   │ │ ┌─────────────────── E9: tag, show
│   │ │ │ ┌───────────────── 08: len, 8 bytes follow
│   │ │ │ │ ┌─────────────── 00: v0, no start delay, no hold
│   │ │ │ │ │ ┌───────────── 4: v1 high nibble, 100 ms frames, no fade-out
│   │ │ │ │ │ │┌──────────── 7: v1 low nibble, 7 plays = 21 s
│   │ │ │ │ │ ││┌─────────── 0F: a palette color per LED
│   │ │ │ │ │ │││ ┌───────── 55: 2 colors (40) + center red (15)
│   │ │ │ │ │ │││ │ ┌─────── 04: whole ring blue
│   │ │ │ │ │ │││ │ │ ┌───── 30: move the picture around
│   │ │ │ │ │ │││ │ │ │ ┌─── 7B: set the step time
├┬┬┐├┐├┐├┐├┐├┐││├┐├┐├┐├┐├┐┌┬ 7F: 508 ms, so one step every 0.6 s
8301E200E90800470F5504307B7F
```

Turning LEDs off: `7A <mask>` keeps only the LEDs in the mask lit. Add up center `01`, top right `02`,
bottom right `04`, bottom left `08`, top left `10`. `1E` = ring only, `01` = center only, `1F` = all (HW-MASK-03).

```
┌─────────────────────── 8301: Disney company ID
│   ┌─────────────────── E3: tag, marker
│   │ ┌───────────────── 00: len, no value
│   │ │ ┌─────────────── E9: tag, show
│   │ │ │ ┌───────────── 06: len, 6 bytes follow
│   │ │ │ │ ┌─────────── 00: v0, no start delay, no hold
│   │ │ │ │ │ ┌───────── 4: v1 high nibble, 100 ms frames, no fade-out
│   │ │ │ │ │ │┌──────── 7: v1 low nibble, 7 plays = 21 s
│   │ │ │ │ │ ││┌─────── 0E: one palette color
│   │ │ │ │ │ │││ ┌───── F9: all LEDs (E0) + green (19)
│   │ │ │ │ │ │││ │ ┌─── 7A: LED mask
│   │ │ │ │ │ │││ │ │ ┌─ 1: top left on
├┬┬┐├┐├┐├┐├┐├┐││├┐├┐├┐│┌ E: top right, bottom right, bottom left on; center off
8301E300E90600470EF97A1E
```

### 7.7 Built-in effects

`48 <id>` runs one of the band's built-in effects. These work on their own:

| `<id>`    | Effect                                                                   |
| --------- | ------------------------------------------------------------------------ |
| `B1`-`B9` | Solid red, green, blue, cyan, pink, yellow, purple, orange or white (HW) |
| `90`      | Yellow chase (HW-BUILTIN-06, HW-DOC-04)                                  |
| `92`      | White flashes (HW-BUILTIN-07)                                            |
| `88`      | Quick color changes from a gradient, all LEDs the same (HW-BUILTIN-11)   |
| `AE`      | Twinkle (see [Animations](#76-animations))                               |

```
┌─────────────────── 8301: Disney company ID
│   ┌─────────────── E0: tag, marker
│   │ ┌───────────── 00: len, no value
│   │ │ ┌─────────── E9: tag, show
│   │ │ │ ┌───────── 04: len, 4 bytes follow
│   │ │ │ │ ┌─────── 00: v0, no start delay, no hold
│   │ │ │ │ │ ┌───── 4: v1 high nibble, 100 ms frames, no fade-out
│   │ │ │ │ │ │┌──── 7: v1 low nibble, 7 plays = 21 s
│   │ │ │ │ │ ││┌─── 48: run a built-in
├┬┬┐├┐├┐├┐├┐├┐││├┐┌┬ 90: yellow chase
8301E000E90400474890
```

The other IDs from `80` to `B0` are routines that expect colors or settings from the program around them, and
show little or nothing by themselves. [Section 7.12](#712-effects-seen-in-park-captures) lists the ones seen in the
parks with working settings. The same IDs can be
played on one band with `C1` ([section 8](#8-c1-play-an-animation-on-one-band)).

### 7.8 Storing your own sub-programs

```
14 <g> <id> <body...>
```

- Stores a program in band RAM under `<id>` (`20`-`7F`) in group `<g>` (`01` works).
- It lasts until reboot.
- The packet that stores it shows nothing. Run it later with a tiny show, `E9 04 00 47 48 <id>` (HW-GRAD-03).
- Each slot holds 17 body bytes. End the body with `03` (an end code): shorter bodies are padded with
  leftover bytes.
- There are 15 slots. Storing into a new group wipes the slots of every other group.
- This lets you chain programs longer than one packet: stored programs can call each other with `48`.

Example (HW-GRAD-03): store breathing orange as `20`, then play it.

```
┌───────────────────────────────────────────── 8301: Disney company ID
│   ┌───────────────────────────────────────── E1: tag, marker
│   │ ┌─────────────────────────────────────── 00: len, no value
│   │ │ ┌───────────────────────────────────── E9: tag, show
│   │ │ │ ┌─────────────────────────────────── 11: len, 17 bytes follow
│   │ │ │ │ ┌───────────────────────────────── 00: v0, no start delay, no hold
│   │ │ │ │ │ ┌─────────────────────────────── 4: v1 high nibble, 100 ms frames, no fade-out
│   │ │ │ │ │ │┌────────────────────────────── 7: v1 low nibble, 7 plays = 21 s
│   │ │ │ │ │ ││┌───────────────────────────── 14: store a sub-program
│   │ │ │ │ │ │││ ┌─────────────────────────── 01: in group 01
│   │ │ │ │ │ │││ │ ┌───────────────────────── 20: under ID 20
│   │ │ │ │ │ │││ │ │ ┌─────────────────────── D2: write the next 3 bytes
│   │ │ │ │ │ │││ │ │ │ ┌───────────────────── 55: to color slot 0
│   │ │ │ │ │ │││ │ │ │ │ ┌─────────────────── 7F3000: orange
│   │ │ │ │ │ │││ │ │ │ │ │     ┌───────────── D0: write 1 byte
│   │ │ │ │ │ │││ │ │ │ │ │     │ ┌─────────── 47: to oscillator 3's period
│   │ │ │ │ │ │││ │ │ │ │ │     │ │ ┌───────── 0F: 3 s (0F × 0.2 s)
│   │ │ │ │ │ │││ │ │ │ │ │     │ │ │ ┌─────── D0: write 1 byte
│   │ │ │ │ │ │││ │ │ │ │ │     │ │ │ │ ┌───── 38: to the LED brightness
│   │ │ │ │ │ │││ │ │ │ │ │     │ │ │ │ │ ┌─── F4: follow oscillator 3
├┬┬┐├┐├┐├┐├┐├┐││├┐├┐├┐├┐├┐├┬┬┬┬┐├┐├┐├┐├┐├┐├┐┌┬ 03: end of the sub-program
8301E100E9110047140120D2557F3000D0470FD038F403
```

```
┌─────────────────── 8301: Disney company ID
│   ┌─────────────── E2: tag, marker
│   │ ┌───────────── 00: len, no value
│   │ │ ┌─────────── E9: tag, show
│   │ │ │ ┌───────── 04: len, 4 bytes follow
│   │ │ │ │ ┌─────── 00: v0, no start delay, no hold
│   │ │ │ │ │ ┌───── 4: v1 high nibble, 100 ms frames, no fade-out
│   │ │ │ │ │ │┌──── 7: v1 low nibble, 7 plays = 21 s
│   │ │ │ │ │ ││┌─── 48: run a sub-program
├┬┬┐├┐├┐├┐├┐├┐││├┐┌┬ 20: ID 20
8301E200E90400474820
```

### 7.9 Values, registers and generators

SIM (61); the generator and register names come from reading the code. `D<n> <reg> <bytes...>` (and `C<n>`) writes `n + 1` bytes into registers starting at `<reg>`. A value byte
means one of two things:

- `00`-`7F`: twice that number.
- `80`-`FF`: "read register `<byte - 80>` every time it is used". Registers `68`-`7D` are generators, so this is how
  a setting becomes animated.

| Byte | Reads as |
| ---- | -------- |
| `E8`-`EF` | Ramp generators |
| `F0`, `F2`, `F4` | Oscillator 1, 2, 3 (`F1`, `F3`, `F5` are their on/off versions) |
| `F6` | Random |
| `F7`, `FD` / `F8` / `F9`, `FA` | Waveform / math on two registers / a chance test and its inverse |
| `FB`, `FC` | The constants 1 and 255 |

| Register | Holds |
| -------- | ----- |
| `03` | Unit number |
| `0E` | Gradient choice |
| `31` | LED mask |
| `36` | Step time for moving pictures |
| `38`, `39` | Center and ring brightness |
| `3D`-`40` | Oscillator 1: mode, period, minimum, maximum |
| `41`-`45` | Oscillator 2: mode, period, minimum, maximum, phase |
| `46`-`4A` | Oscillator 3: mode, period, minimum, maximum, phase |
| `4D`, `4E` | Gradient position and gradient step |
| `55`-`57`, `58`-`5A` | Color slot 0 and slot 1 |
| `64` | Blend amount |

`58`-`5F` load up to 8 parameter bytes, and `50`-`57` copy them into the registers listed after the opcode. This is
how one built-in serves many looks: the packet loads parameters, then the built-in copies them where it needs them.

### 7.10 Conditions and crowd variation

SIM (61). Each band holds a random unit number (0-255). Opcodes `80`-`8F` compare two values: `80`-`87` stop the
program if the test is true, `88`-`8F` continue only if it is true.

| Low 3 bits | Test | Operands |
| ---------- | ---- | -------- |
| 0 | a equals b | 2 |
| 1 | a is less than b | 2 |
| 2 | a AND b is not zero | 2 |
| 3 | a OR b is not zero | 2 |
| 4 | b is within a..c | 3 (a, b, c) |

`89 83 40` means "continue only if register `03` (the unit number) is below 128". This turns about half of the
bands blue and leaves the rest red:

```
83 01 <Ex> 00 E9 09 00 09 0E F5 89 83 40 0E E4
```

`01 <v>` (read from the code) sets the unit number: `00` rolls a new random one, `FF` seeds it from the party ID (so a party matches),
and any other value seeds it from that value.

`D0 4D 83` is the other way one packet splits a crowd. `83` reads register `03`, so each band sets the gradient
position to its own unit number and shows the stop that position falls in. `D0 4E` is the moving form: a step, so
the colors travel. The park `96` pulses in [section 7.12](#712-effects-seen-in-park-captures) use the unit number.

### 7.11 Other opcodes

SIM (61) for `78`, `12` and `29`; the rest are read from the code only.

| Bytes | Meaning |
| ----- | ------- |
| `02 <d> <s>`, `06 <r> <k>` | Copy a register; add to a register |
| `09`, `0B <n>`, `A<x>` | Set the show clock |
| `0D` | Random clock offset, so bands drift apart |
| `0A <reg> <mode> <values>` | Set a register to one of several values: at random, in turn, or by unit number |
| `10`, `13` | LED order; a coarse 2-bit color per LED |
| `12`, `29` | Build a gradient from palette indexes (`12` sets `7F`, `29` sets `FF` or `FE`) |
| `22`, `23` | Set a register to a random value in a range |
| `24`, `25`, `26` | Blank the LEDs; random LED mask; reset registers |
| `2A <n>`, `2B <n>` | Tempo sync from consecutive packets |
| `2C`, `2D` | Save and restore the LED colors |
| `2E`, `2F` | Add an offset to a register |
| `31` | Like `30`, in the other direction |
| `32 <4 bytes>`, `33 <2 bytes>` | Stop unless the party ID (or its low half) matches |
| `78` | Layout: center shows color slot 0, ring shows slot 1 |
| `79` | Another preset layout across the two slots and an effect source |

`11 <x>` sets a timer whose purpose was not worked out.

SIM (61): a two-color exact RGB write, `D5 55` plus six color bytes, leaves every LED on color slot 0 until `78`
follows. The same is true of built-in `8B` when its two colors are exact RGB.

### 7.12 Effects seen in park captures

SIM (61). Each packet below was captured in the parks and then run through the engine, so the settings are known to
drive the built-in. The descriptions are from the simulation, not from watching these exact replays on a band.
Lengths and fades come from each packet's own [timing bytes](#timing-bytes).

| Built-in | What it does with these settings | Manufacturer data |
| -------- | -------------------------------- | ----------------- |
| `82` | Configurable: the settings around it pick the look. Ramps offset on each LED | `83 01 <Ex> 00 E9 11 00 44 0F 47 55 58 F4 48 82 D1 46 06 07 D0 65 36 B0` |
| `82` | Same routine: center and ring trading colors | `83 01 <Ex> 00 E9 11 00 54 0F 53 4D 58 F4 48 82 D1 46 05 0F D0 65 00 B0` |
| `82` | Same routine: colors moving fast from LED to LED | `83 01 <Ex> 00 E9 11 00 2F 0F 44 4F 58 F4 48 82 D1 46 09 0D D0 65 19 B0` |
| `94` | Heartbeat: a double beat on the ring, center off | `83 01 <Ex> 00 E9 11 00 02 0F 5D 55 5B F0 31 34 37 48 94 D1 3D 05 07 B0` |
| `94` | Same routine: slow smooth pulse, blue center and purple ring | `83 01 <Ex> 00 E9 11 00 48 0F 43 48 5B F0 40 3F 37 48 94 D1 3D 05 1E B0` |
| `95` | White, slowly dimming | `83 01 <Ex> 00 E9 0C 00 01 0F 5C 5C 5B F0 00 FC 37 48 95` |
| `96` | Gradient colors moving from LED to LED | `83 01 <Ex> 00 E9 10 00 43 48 96 D0 0E 97 D1 46 06 37 30 D0 4E 25 B0` |
| `96` | Smooth pulse. `D0 4D 83` picks one stop of gradient `8B` from the unit number | `83 01 <Ex> 00 E9 12 00 11 48 96 D0 0E 8B D0 4D 83 D0 37 F0 D1 3D 05 04 B0` |
| `96` | Same pulse on gradient `86`: red, white, blue | `83 01 <Ex> 00 E9 12 00 18 48 96 D0 0E 86 D0 4D 83 D0 37 F0 D1 3D 05 0A B0` |
| `96` | Same pulse on gradient `91`: pink, cyan, blue | `83 01 <Ex> 00 E9 12 00 4A 48 96 D0 0E 91 D0 4D 83 D0 37 F0 D1 3D 04 0F B0` |
| `97` | All LEDs cycling together through a rainbow gradient | `83 01 <Ex> 00 E9 10 00 4C 48 97 D0 0E 80 D1 46 05 20 30 D0 4E 00 B0` |
| `8B` | Center and ring pulse in two colors | `83 01 <Ex> 00 E9 0C 00 03 0F 40 56 5A 94 07 40 48 8B B0` |
| `8D` | Center and ring cross-fade | `83 01 <Ex> 00 E9 0F 00 4F 0F 4F 41 58 0F 48 8D D2 46 02 0F 55 B0` |
| `8F` | Two-color random sparkle | `83 01 <Ex> 00 E9 0F 00 CF 0F 52 4D 48 8F D1 41 2A C8 D1 46 07 01` |
| `A5` | Red and white LEDs changing in turn | `83 01 <Ex> 00 E9 0C 00 15 0F 5B 55 48 A5 D1 65 40 03 B8` |
| `AB` | Shimmer: neighboring ring LEDs alternate, center off | `83 01 <Ex> 00 E9 0F 00 0F 0E EF 7A EC 5C 02 28 14 28 14 48 AB B0` |
| `AE` | Twinkle with a different color on alternate LEDs | `83 01 <Ex> 00 E9 0E 00 02 0F BC A0 BC A0 BC 59 17 FB 48 AE BA` |

The two `94` rows differ in the byte after `5B F0`: `31` is the heartbeat and `40` is the pulse. Bit 6 of that
byte (`0x40`) is the choice. HW: six park packets split on that bit, and a replay that changed only `40` to `18`
changed the playback from pulse to heartbeat. The other bits, and the byte after it, are still open. This check
was only made on the `5B F0` shape.

`95` dims the color already set. The row above is white. Other captures fade sky blue or orange to black.

On `AB`, the first `5C` byte is the step time in frames. `01`, `04`, `07` and `0F` stepped every 1, 4, 7 and 15
frames. The other four parameter bytes are not identified.

The three `96` pulses set the gradient position from the unit number, so the simulated band showed one color and
another unit number lands on another stop of the same gradient. Simulation reported red, red and magenta for those
three packets. Red is the first stop of `8B` and of `86`. The magenta report does not match the `91` name "pink".

---

## 8. `C1`: play an animation on one band

```
C1 0B 00 <8-byte ID> <anim> <nv>
```

| Field     | Meaning                                                                              |
| --------- | ------------------------------------------------------------------------------------ |
| 8-byte ID | The ID the band advertises in its `C0` reply, or `FF FF FF FF <party>`               |
| `anim`    | `80`-`B9` = built-in sub-program (1.5 s per play); `00`-`7F` = stored animation file |
| `nv` high | Number of plays (0 counts as 1)                                                      |
| `nv` low  | Vibration pattern 0-11                                                               |

Example: band A shows red once (HW-BUILTIN-01).

```
┌───────────────────────────────── 8301: Disney company ID
│   ┌───────────────────────────── E0: tag, marker
│   │ ┌─────────────────────────── 00: len, no value
│   │ │ ┌───────────────────────── C1: tag, play on one band
│   │ │ │ ┌─────────────────────── 0B: len, 11 bytes follow
│   │ │ │ │ ┌───────────────────── 00: v0
│   │ │ │ │ │ ┌─────────────────── 0123456789ABCDEF: the band's ID, from its C0 reply
│   │ │ │ │ │ │               ┌─── B1: built-in solid red
│   │ │ │ │ │ │               │ ┌─ 1: nv high nibble, 1 play
├┬┬┐├┐├┐├┐├┐├┐├┬┬┬┬┬┬┬┬┬┬┬┬┬┬┐├┐│┌ 0: nv low nibble, no vibration
8301E000C10B000123456789ABCDEFB110
```

- A band with a different ID stops reading the packet at `C1`. So `C1` also works as an ID filter in front of
  other records (HW-TARGET-02, HW-TARGET-03).
- The same `anim`/`nv` pair within 2 s is ignored.
- A file that does not exist plays nothing, but the vibration still runs. This makes the vibration a handy
  "was it received?" check (HW-FILE-01 to 05).

---

## 9. Stored animation files

Each band has a store of animation files with IDs `00`-`7F`, shared by `C1`, the end of experiences and the
GATT PlayAnimationById command. Both test bands held the same 14 files (HW-FILE-01 to 05):

| ID   | Looks like                                                    |
| ---- | ------------------------------------------------------------- |
| `01` | Red fade in, hold, fade out                                   |
| `02` | Blue "bounce" fade (also played when an experience times out) |
| `03` | Short white circle                                            |
| `04` | All purple, then all green                                    |
| `05` | Ocean-blue fade                                               |
| `06` | Pink/green "loading" animation                                |
| `07` | Purple wiggle back and forth                                  |
| `08` | Rotating colorful lights                                      |
| `09` | Multi-color fade (all LEDs)                                   |
| `0A` | Red sparkle (default gesture reward)                          |
| `0B` | Diagonal pink/green swapping                                  |
| `0C` | Like `08`, other colors                                       |
| `0D` | Multi-color blink                                             |
| `0E` | Like `08`, other colors                                       |

`00` and `0F`-`7F` were empty. You can write your own files over GATT (CustomizeAsset, see
[gatt.md](gatt.md#storing-animations-permanently)) and then play them with `C1`. Band B has a custom
animation at `7F` (HW-CUSTOM-02).

---

## 10. Addressing specific bands

| Method               | Record(s)                                   | Needs                                     | Persistent?        | Tested                                             |
| -------------------- | ------------------------------------------- | ----------------------------------------- | ------------------ | -------------------------------------------------- |
| Everyone             | (no filter)                                 | -                                         | -                  | HW                                                 |
| Advertised 8-byte ID | `C1` / `C5` with the ID                     | `CC` + scan to learn the ID               | until it changes   | HW-TARGET-02, HW-TARGET-03, HW-BUILTIN-14          |
| longRangeID          | `C1` / `C5` with the ID                     | an NFC read, or a readout (see below)     | permanent          | HW-LRID-05 to 08, HW-NFC-01                        |
| 32-bit E4 ID         | `E4 09 FFFFFFFF <E4 ID> 00`                 | the E4 ID (found by bit search)           | fixed              | HW-SEARCH-02 to 04                                 |
| E4 ID bits           | `E4 09 <mask> <value> 00`                   | -                                         | fixed              | HW-FILTER-03, HW-SEARCH-01                         |
| Group                | `E5 01 <g>`                                 | assign groups first with `E4`             | RAM (until reboot) | HW-GROUP-01 to 07                                  |
| Party                | `C1`/`C5` to `FFFFFFFF <party>`, or op `32` | set the party with `E6` (not firmware 40) | yes (flash)        | HW-PARTY-01, HW-PARTY-04, HW-PARTY-06, HW-PARTY-08 |

### By advertised 8-byte ID (recommended)

1. Discover: advertise `83 01 E1 00 CC 05 01 01 00 A6 00` for 30 s and scan for advertisements with company ID
   `0x0183` for about 40 s. Each band answers with
   `83 01 C0 0F 01 01 <battery> <8-byte ID> 00 <fw> 00`.
2. Target: `83 01 E2 00 C1 0B 00 <ID> <anim> <nv> [more records]`.

The ID stays the same for as long as the band stays on: repeated wake-ups give the same ID (HW-TARGET-07), and a band
still answered to it the next morning (HW-BUILTIN-01). Switching the band off and on gives it a new one
(HW-TARGET-06), but the new ID stays close to the old one: only about 10 of its 64 bits change (HW-TARGET-08), so a
restart does not make a band anonymous. So a discovered ID is good for a whole visit or experience, but not worth
saving for another day. If a targeted packet gets no reaction, rediscover first.

There is no known way to work out a band's address from the numbers printed on it: see
[section 15](#15-limits-gotchas-and-open-questions) for what was tried. The routes are discovery, a gesture
reply ([section 12](#12-band-replies-c0-c4)), or the band's permanent longRangeID (below), read from its NFC tag
or over Bluetooth.

To put an `E9` show on one band, use `C1` as a filter with animation `00` (an empty file, so nothing plays)
and no vibration, followed by the `E9`:

```
83 01 E2 00 C1 0B 00 0123456789ABCDEF 00 00 E9 04 00 09 0E E4     only that band: blue (HW-TARGET-02)
```

### By longRangeID (permanent)

Alongside the random ID, every band answers to a second 8-byte address, the longRangeID, that never changes.
It is set at the factory, survives a power cycle unchanged (HW-LRID-07) and stays addressable after the band has
been woken and has rolled a new random ID, even in a packet with no `CC` in it at all (HW-LRID-06).

Use it exactly like a discovered ID:

```
83 01 E2 00 CC 05 01 01 00 A6 00 C1 0B 00 <longRangeID> B7 11     that band only: purple + buzz (HW-LRID-05)
```

It cannot be computed from the markings. On both test bands the value came out as a nine-digit decimal that matches
neither the number printed on the band nor its DSN (a second serial number printed on it), in any base, and no common
hash of either produces it (HW-LRID-01 to 05, HW-LRID-08). It is just a number assigned at the factory. Disney's own
app knows it: the band details it fetches carry the same value, in decimal, under `publicId`, which is how the two
were tied together. That lookup needs a signed-in account and only covers bands registered to it, so it is worth
knowing as background rather than as a way to resolve a band you come across. Reading the value off the band is the
dependable route, either from its NFC tag or over Bluetooth.

#### Reading it from the NFC tag

Every band has a MIFARE DESFire EV3 tag behind the face, and one of its files holds the longRangeID. That file
has no read key and is not encrypted, so any reader that can send DESFire commands can read it, with no
account, no power cycle and nothing sent over Bluetooth (HW-NFC-01).

1. Select application `27 E1 78` (the three bytes in the order they are sent).
2. Read file 1 (24 bytes).
3. Bytes 0-7 are the longRangeID in reverse byte order. For example, a file starting
   `EF CD AB 89 00 00 00 00` belongs to the band at address `00 00 00 00 89 AB CD EF`.

The rest of the tag:

- Application `01 02 03` is a standard NFC tag holding one URL,
  `https://disneyparks.disney.go.com/magicbandplussetup?vid=<printed number>&dsn=<DSN>`. It needs no key
  either, and is what a phone opens when it is tapped on the band.
- Application `44 43 4C` holds three files of zeros.
- The second file in `27 E1 78`, and the only file in application `90 00 F7`, need keys and were not read.

#### Reading it over Bluetooth

Without an NFC reader it takes one power cycle, because a band only reports the longRangeID before the first
`CC` since boot; after that its replies carry the random ID instead.

1. Power the band off: hold the button until it buzzes twice, then let go straight away. A red animation plays
   as it shuts down. Press the button again to boot it.
2. Advertise a broadcast experience with no `CC` anywhere in the packet, for about 90 s, and scan company
   ID `0x0183` alongside it. An idle band can take a minute to come round to a listening window.

   ```
   83 01 E1 00 C3 0A 00 1342 0B B3 0A BB 60 80 21
   ```

3. Complete a gesture when the band reacts. Its `C4` reply ([section 12](#12-band-replies-c0-c4)) carries the
   longRangeID in the ID field.

Several bands can be read in one pass: each one that completes a gesture sends its own `C4` (HW-LRID-08).

### By E4 ID

```
E4 09 <mask 4 bytes> <value 4 bytes> <group>     32-bit form
E4 07 <mask 3 bytes> <value 3 bytes> <group>     24-bit form (low 24 bits)
```

The packet continues only if `(E4 ID & mask) == value`. The E4 ID is not printed on the band and not in its
advertisements.

Finding an unknown E4 ID by bit search (32 tests, 30 s each): for each bit k, send
`E4 09 <1 << k> 00000000 00` + a show. If the band lights, bit k is 0; if not, it is 1. Change colors between
tests so you can tell runs apart.

### By group (`E4` + `E5`)

- `E5 01 <g>` continues only if the band's group is `<g>`. `E5 01 00` resets the group to the default and always
  continues.
- The default group is bits 23-16 of the E4 ID: `85` on both test bands.
- A non-zero group byte in `E4` sets the group on every band that hears it, even bands that fail the `E4`
  check. To give one band a group, put an ID filter in front:

  ```
  83 01 E3 00 C1 0B 00 <ID of band 1> B6 10 E4 07 000000 000000 0A     band 1 → group 0A (and yellow)
  83 01 E1 00 E5 01 0A E9 04 00 09 0E E8                                 only group 0A: purple
  83 01 E2 00 E5 01 00 ...                                              reset everyone
  ```

Groups live in RAM and are cleared by a reboot.

### By party (`E6`)

```
E6 0D 00 <8-byte ID, or 8 × 00 for every band> <party, 4 bytes>
```

- Stores the party ID permanently.
- The last party byte is also an RSSI gate, so keep it `00`-`7F`.
- `E6` always ends the packet: put nothing after it.
- Then address the party with `C1 0B 00 FF FF FF FF <party> <anim> <nv>`, or start the `E9` program with
  `32 <party>`: bands in other parties stop there and show nothing.
- Party `00000000` means "no party" and is the reset value. To clear every band in range:
  `83 01 E1 00 E6 0D 00 000000000000000000000000`.
- Firmware 53 accepted `E6` (HW-PARTY-04, HW-PARTY-06). Firmware 40 ignored it every time (HW-PARTY-02, HW-PARTY-05,
  HW-PARTY-06).
- On some version after 53 the RSSI gate is a separate byte after the party, not the last party byte, so the
  record is a byte longer: `E6 0E 00 <8-byte ID> <party, 4 bytes> <gate>`. That version also reversed the
  comparison: 53 drops the packet when the signal is *stronger* than the gate, which looks like a bug, and
  the later one drops it when the signal is weaker, like every other RSSI gate. Sending a 13-byte `E6` to
  such a band leaves it reading whatever byte follows as the gate. Untested on a band.

---

## 11. Experiences and gestures (`C3`/`C5`)

An experience is a short session in which the band waits for a gesture and rewards it.

```
C3 0A 00 <2-byte exp ID> <v3> <v4> <v5> <v6> <v7> <v8> <v9>                every band in range
C5 12 00 <8-byte ID> <2-byte exp ID> <v3> <v4> <v5> <v6> <v7> <v8> <v9>    one band
```

| Byte     | Meaning                                                                                                       |
| -------- | ------------------------------------------------------------------------------------------------------------- |
| exp ID   | 16-bit experience ID. A finished ID goes into a cooldown, so use a new ID for each test                       |
| `v3` 7-5 | Start delay: 0, 1, 3, 6, 10, 30, 60, 120 s                                                                    |
| `v3` 4   | Clear this ID's "done" record                                                                                 |
| `v3` 3-0 | Gesture to wait for (table below); `0` = none, `B`-`F` = any gesture                                          |
| `v4`     | Start animation: built-in `80`-`B9`. Solid colors `B1`-`B9` work (`B3` = blue); `90` (chase) shows nothing    |
| `v5`     | Reward: stored animation file played when the gesture happens (`0A` = red sparkle; any file works)            |
| `v6`     | High nibble: start vibration; low nibble: reward vibration                                                    |
| `v7`     | High nibble: session length 5, 10, 15, 20, 25, 30, 60 s. Low nibble: cooldown 30 s, 1, 3, 5, 10, 30 min, 10 h |
| `v8`     | RSSI gate (signed): `80` = always; `7F` = never                                                               |
| `v9`     | Low nibble: reward play count (1-10). High nibble: mode                                                       |

Modes (`v9` high nibble):

- 0, one-shot: the first gesture ends the session with the reward. With no gesture, the session times out
  and plays file 2 (blue bounce fade).
- 1-6, keep-alive: every gesture gets a reward, and the session continues. It ends silently after 5, 10,
  15, 20, 30 or 5 s without a repeat of the same packet. Mode 6 skips the start animation.

While a session runs, the band ignores `E9` shows (HW-EXP-03). Firmware 40 buzzes at the start of a session but
shows no start animation, broadcast or targeted; its rewards play normally (HW-GEST-07 to 14, HW-GEST-16).

Gestures (`v3` low nibble):

| Value | Name                   | Gesture                                                                     | HW                           |
| ----- | ---------------------- | --------------------------------------------------------------------------- | ---------------------------- |
| 0     | `NO_GESTURE_DETECTED`  | None                                                                        | -                            |
| 1     | `SINGLE_TAP`           | One tap (on the face)                                                       | yes (HW-GEST-02)             |
| 2     | `DOUBLE_TAP`           | Two taps; a single side knock counts                                        | yes (HW-GEST-06, side tap)   |
| 3     | `TRIPLE_TAP`           | Three taps on the face                                                      | yes (HW-GEST-07)             |
| 4     | `QUICK_PUSH_PUNCH`     | Forward punch                                                               | yes (HW-GEST-08)             |
| 5     | `QUICK_BACKWARD_PULL`  | Pull back toward the shoulder (unreliable); a shake or a flip also counts   | yes (HW-GEST-04, HW-GEST-09) |
| 6     | `WAVE_WASHING`         | Side-to-side wave; a circular scrub sometimes counts                        | yes (HW-GEST-10)             |
| 7     | `CIRCLE_FRONT`         | Circle in the air in front                                                  | yes (HW-GEST-11)             |
| 8     | `PERFECT_CAST`         | Cast forward with the face pointing away from the body                      | yes (HW-GEST-12)             |
| 9     | `DIAGONAL_ACROSS_DOWN` | Diagonal swipe across and down, face pointing in the direction of the swipe | yes (HW-GEST-13)             |
| A     | `SLASH_Z`              | Z drawn in the air (a "7" sometimes counts); a wrist raise also counts      | yes (HW-GEST-04, HW-GEST-14) |
| B+    | -                      | Any gesture                                                                 | yes (HW-GEST-02, HW-GEST-04) |

Names are from a gesture enum (the values are its positions). With `v3` set to one gesture, only that gesture
is rewarded and other moves are ignored. The band reads its orientation as well as the motion, so hold the
face as described. Quick taps can merge into one tap. Covering the face did nothing in testing.

Example (HW-GEST-04): keep-alive session on one band, purple start, red sparkle per gesture:

```
┌─────────────────────────────────────────────── 8301: Disney company ID
│   ┌─────────────────────────────────────────── E0: tag, marker
│   │ ┌───────────────────────────────────────── 00: len, no value
│   │ │ ┌─────────────────────────────────────── C5: tag, targeted experience
│   │ │ │ ┌───────────────────────────────────── 12: len, 18 bytes follow
│   │ │ │ │ ┌─────────────────────────────────── 00: v0
│   │ │ │ │ │ ┌───────────────────────────────── 0123456789ABCDEF: the band's ID
│   │ │ │ │ │ │               ┌───────────────── 1253: experience ID
│   │ │ │ │ │ │               │   ┌───────────── 0: v3 high nibble, no start delay
│   │ │ │ │ │ │               │   │┌──────────── B: v3 low nibble, wait for any gesture
│   │ │ │ │ │ │               │   ││┌─────────── B7: v4, start animation purple
│   │ │ │ │ │ │               │   │││ ┌───────── 0A: v5, reward file 0A (red sparkle)
│   │ │ │ │ │ │               │   │││ │ ┌─────── B: v6 high nibble, start vibration 11 (long buzz)
│   │ │ │ │ │ │               │   │││ │ │┌────── B: v6 low nibble, reward vibration 11
│   │ │ │ │ │ │               │   │││ │ ││┌───── 6: v7 high nibble, 60 s session
│   │ │ │ │ │ │               │   │││ │ │││┌──── 0: v7 low nibble, 30 s cooldown
│   │ │ │ │ │ │               │   │││ │ ││││┌─── 80: v8, any signal strength
│   │ │ │ │ │ │               │   │││ │ │││││ ┌─ 5: v9 high nibble, keep-alive mode 5
├┬┬┐├┐├┐├┐├┐├┐├┬┬┬┬┬┬┬┬┬┬┬┬┬┬┐├┬┬┐││├┐├┐││││├┐│┌ 1: v9 low nibble, 1 reward play
8301E000C512000123456789ABCDEF12530BB70ABB608051
```

Each completed gesture (and each timeout) makes the band advertise a `C4` reply (next section).

---

## 12. Band replies (`C0`, `C4`)

Bands advertise these with the same company ID. Read them with any BLE scanner that shows manufacturer data.

`C0` (after a `CC`):

```
83 01 C0 0F 01 01 <battery %> <8-byte ID> 00 <firmware, 2 ASCII chars> 00
```

Example: `83 01 C0 0F 01 01 50 0123456789ABCDEF 00 35 33 00` = battery 80 %, ID `0123…CDEF`, firmware "53".
The two ASCII characters are whatever version the band runs, so a band on 61 sends `36 31` instead.
Sometimes no `C0` appears at all (HW-TARGET-05). The firmware may only re-advertise when something changed; this is
not confirmed.

`C4` (after an experience):

```
83 01 C4 15 01 01 <8-byte ID> <2-byte exp ID> <result> <firmware, 2 ASCII chars> 00 <gesture> <4 bytes>
```

`result` 1 = gesture done, 0 = timed out. `gesture` = the gesture number from the table above. The band
advertises it for about 5 s. A band on 53 sends `35 33` for the version, one on 61 sends `36 31`.

Which ID a reply carries depends on whether the band has heard a `CC` since it booted. After a `CC` it is the
random ID; before the first one it is the permanent longRangeID
([section 10](#10-addressing-specific-bands)), which is how that value can be read out at all.

Firmware 40 sends a shorter `C4` with no gesture number (HW-GEST-16):

```
83 01 C4 10 01 01 <8-byte ID> <2-byte exp ID> <result> 34 30 00
```

---

## 13. Other tags

Found in the firmware, not tested:

| Tag  | What the code does                                            |
| ---- | ------------------------------------------------------------- |
| `C2` | Accepted, no effect                                           |
| `C6` | ID match, then opens a proximity session (blocks `E9` shows)  |
| `C7` | During a `C6` session: records signal strength per slot       |
| `C8` | RSSI gate; ends the `C6` session                              |
| `C9` | Sends a report to a connected phone                           |
| `CA` | Session-matched: plays an animation with vibration, RSSI gate |

---

## 14. Recipes

All of these were confirmed on hardware. Send each one with a new marker. Wake idle bands first with
`83 01 <Ex> 00 CC 05 01 01 00 A6 00` for about 30 s, then send the recipe for about 2 s and go back to the `CC`
on its own, so the show does not blip every 5 s ([section 3](#3-when-the-band-is-listening)). Replace `<Ex>` with a
marker (`E0`-`E3`).

| Effect                         | Manufacturer data                                                                 | HW            |
| ------------------------------ | --------------------------------------------------------------------------------- | ------------- |
| Solid red, 13.5 s              | `83 01 <Ex> 00 E9 04 00 09 0E F5`                                                 | HW-FILTER-01  |
| Pink + long buzz               | `83 01 <Ex> 00 E9 05 00 01 0E ED BB`                                              | HW-VIB-01     |
| Exact RGB (orange)             | `83 01 <Ex> 00 E9 07 00 09 D2 55 7F 28 00`                                        | HW-RGB-01     |
| Five palette colors            | `83 01 <Ex> 00 E9 08 00 09 0F B5 19 04 12 1C`                                     | HW-COLOR-02   |
| Five exact colors              | `83 01 <Ex> 00 E9 14 00 0F 77 DE 55 7F7F7F 7F0000 007F00 00007F 7F7F00`           | HW-RGB-04     |
| Red/blue blink                 | `83 01 <Ex> 00 E9 0B 00 41 A0 0E F5 F3 0E E4 F3 45 02`                            | HW-LISTEN-10  |
| Breathing orange               | `83 01 <Ex> 00 E9 0D 00 47 D2 55 7F 28 00 D0 47 0F D0 38 F4`                      | HW-ANIM-05    |
| Teal/magenta cross-fade        | `83 01 <Ex> 00 E9 14 00 47 D5 55 00 6F 66 7F 00 40 D0 47 0F D0 64 F4 58 0A 48 AD` | HW-ANIM-01    |
| Rotating pink/mint, CCW        | `83 01 <Ex> 00 E9 10 00 47 D0 0E 88 D0 3E 0F D1 4D F0 20 58 0D 48 AD`             | HW-ANIM-02    |
| Same, clockwise                | `83 01 <Ex> 00 E9 10 00 47 D0 0E 88 D0 3E 0F D1 4D F0 60 58 0D 48 AD`             | HW-ANIM-03    |
| Fast blue/cyan spin (1 s/turn) | `83 01 <Ex> 00 E9 10 00 47 D0 0E A0 D0 3E 05 D1 4D F0 60 58 0D 48 AD`             | HW-ANIM-04    |
| Rainbow spin                   | `83 01 <Ex> 00 E9 0A 00 41 D0 0E 80 D0 4E 1A 48 88`                               | HW-BUILTIN-13 |
| White twinkle                  | `83 01 <Ex> 00 E9 0E 00 15 0F BB BB BB BB BB 59 19 02 48 AE B0`                   | HW-COLOR-01   |
| Red dot rotating around        | `83 01 <Ex> 00 E9 08 00 47 0F 55 04 30 7B 7F`                                     | HW-MASK-02    |
| Green ring, center off         | `83 01 <Ex> 00 E9 06 00 47 0E F9 7A 1E`                                           | HW-MASK-03    |
| Stop (go dark)                 | `83 01 <Ex> 00 E9 04 00 04 0E FD` (send once, ~1.5 s)                             | HW-STREAM-05  |

Own-color rotating gradient (two packets, HW-GRAD-01):

```
83 01 E2 00 E9 0A 00 47 28 06 FF0000 0000FF                        set gradient 7F = red, blue
83 01 E3 00 E9 10 00 47 D0 0E 7F D0 3E 0F D1 4D F0 60 58 0D 48 AD   rotate it clockwise
```

Same in one packet, advertised without the Flags field (HW-GRAD-02):

```
83 01 E2 00 E9 17 00 47 28 06 00FF00 8000FF D0 0E 7F D0 3E 0F D0 4E 60 58 0D 48 AD
```

Stored sub-program (HW-GRAD-03):

```
83 01 E2 00 E9 11 00 47 14 01 20 D2 55 7F 30 00 D0 47 0F D0 38 F4 03    store breathing orange as id 20
83 01 E3 00 E9 04 00 47 48 20                                            play it
```

Live color stream: wake for 25 s with `83 01 E0 00 CC 05 01 01 00 A6 00`, then send one packet per step
for 1 s or more, rotating the marker:

```
83 01 E1 00 CC 05 01 01 00 A6 00 E9 04 00 04 0E F5      red
83 01 E2 00 CC 05 01 01 00 A6 00 E9 04 00 04 0E F9      green
83 01 E3 00 CC 05 01 01 00 A6 00 E9 04 00 04 0E E4      blue
83 01 E0 00 E9 04 00 04 0E FD                           stop: black, once for about 1.5 s
```

Recipe notes: the animated recipes follow the patterns in [section 7.6](#76-animations), which also says which
bytes to change.

---

## 15. Limits, gotchas and open questions

Gotchas:

- Reusing a marker silently drops the packet.
- Short advertisements (< 30 s) to idle bands are often missed.
- A packet held on air replays every ~5 s on an awake band, and a replayed show restarts with a short blip. Wake
  with `CC` alone, send the show for about 2 s, then go back to `CC` alone. To play something once, stop the
  show packet before 5 s. The `C1` (2 s) and `E9` (1.2 s) repeat filters are too short to stop the replay.
- Two transmitters advertising at once (on different markers) make the bands re-run both packets constantly. A
  forgotten second device shows up as shows that flicker every second or two.
- Nothing runs after an `E6` in the same packet.
- An `E4` with a non-zero group byte regroups every band that hears it.
- Experiences block `E9` shows until they end.
- Exact RGB in advertisements is 7-bit (`7F` = full); custom gradients (`28`) are 8-bit.
- Re-sending a black "stop" packet can flash the previous color; send it once.

Open questions:

- The reliable motion for gesture 5 (`QUICK_BACKWARD_PULL`).
- Why covering the band's face did not trigger the cover gesture (bit 11).
- Whether anything other than switching the band off and on changes its advertised ID. Band B's changed
  after a long keep-alive session (HW-TARGET-04), and it is not known whether it restarted during it. Also the
  green light seen at the end of that session.
- Why a black packet that is re-sent briefly shows the previous color (HW-STREAM-04). Restarting any show seems to
  cause a short blip (HW-HOLD-07), so it may be the same effect.
- Why the `C0` reply sometimes does not appear (HW-TARGET-05).
- `E6` on firmware 40, and tags `C6`-`CA`.
- Hardware confirmation of everything marked SIM (61).
- What opcode `11`'s timer does.
- Which custom table `FF` reads after `29 04 0E 16 0F 04`. Simulation of that packet cycled more colors than cyan and blue.
- The other four parameter bytes of built-in `AB`.
- Bits other than bit 6 of the `94` style byte, and the role of the byte after it.
- Whether the parks' `CC 03 00 01 00` keep-alive behaves as decoded on real bands (not tested).
- How the factory picks a band's longRangeID. It is the same number the app knows as `publicId`
  ([section 10](#10-addressing-specific-bands)), but what determines it, and whether the values are dense
  enough to guess, is unknown. The two test bands sit about 83 million apart.
- Whether a band can be addressed from a `publicId` lookup alone, with no readout first. The one band
  available to try it on was flat.
- Reading the longRangeID from the NFC tag with a reader module. A Flipper Zero (HW-NFC-01) and an iPhone NFC app
  (HW-NFC-02) both work.
- What the 8 bytes after the longRangeID in that NFC file mean. Six are the same on both test bands; the
  other two differ.

---

## 16. Firmware versions

Two firmware images have been read: version 53, which everything above describes, and version 61. Bands
report their version in the `C0` and `C4` replies ([section 12](#12-band-replies-c0-c4)), and the app
fetches updates per band, so a band may be on anything in between. A change found between the two images
therefore arrived in some version after 53 and no later than 61; which one is unknown. None of the 61
behavior below has been tried on a band.

A third version, 40, has only been met on a band; its image has not been read. It ignores `E6`
([by party](#by-party-e6)), sends a shorter `C4` with no gesture number
([section 12](#12-band-replies-c0-c4)), and plays no start animation for an experience
([section 11](#11-experiences-and-gestures-c3c5)). Everything else tested on it matched 53. Where this file
says "firmware 40", that means the band tested on 40: the version that fixed any of it is unknown, and could
be anything from 41 to 53.

What is the same in 61:

- The record format, the dedupe markers and the record parser.
- The same 14 tags are handled: `C1`, `C2`, `C3`, `C5`, `C6`-`CA`, `CC`, `E4`, `E5`, `E6`, `E9`.
- The `E9` show program interpreter, so every opcode, color, animation and timing byte in
  [section 7](#7-show-programs) still applies.
- The `CC` timing tables: reply rate and duration, scan mode, hold timer and start delays.
- The handlers for `C1`, `C2`, `C3`, `C5`, `C6`, `C7`, `C8`, `C9`, `CA`, `E4` and `E5`.

What differs in 61:

| What                                                   | 53                                    | 61                                                                   |
| ------------------------------------------------------ | ------------------------------------- | -------------------------------------------------------------------- |
| `E9` RSSI gate ([signal strength](#signal-strength))   | Drops a show exactly at the threshold | Keeps it                                                             |
| `CC` byte `b4` ([section 5](#5-cc-wake-up-and-report)) | High nibble picks the reply contents  | Not read; the reply is always the normal one                         |
| `E6` RSSI gate ([by party](#by-party-e6))              | The last party byte, and reversed     | A separate byte after the party                                      |
| Charging behavior                                      | -                                     | Can be turned off over GATT ([gatt.md](gatt.md#directive-reference)) |

The firmware images are not in this repository. The app fetches a band's update URL when its MagicBand+ page
is opened; the URL is signed and expires after a few days.
