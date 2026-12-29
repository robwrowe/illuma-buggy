# Illuma Buggy — Protocol & Reference Docs

| Document | Purpose |
|----------|---------|
| [disney-ble-protocol.md](./disney-ble-protocol.md) | **Canonical reference** — Disney `0x0183` BLE packets, palette table, E9 commands, Illuma firmware behavior |
| [e9-parser-and-effect-mapping.md](./e9-parser-and-effect-mapping.md) | E9 parser tiers, effect-class mapping, app-side WLED routing |
| [wled-magicband-led-roles.md](./wled-magicband-led-roles.md) | How Illuma sends MagicBand segment roles to this WLED build |
| [wled-magicband-duration-handoff.md](./wled-magicband-duration-handoff.md) | How Illuma posts MagicBand on-time as `magicband.duration` |
| [wled-magicband-solid-handoff.md](./wled-magicband-solid-handoff.md) | How Illuma posts a static MagicBand palette look on MB Solid |
| [wled-magicband-rules-handoff.md](./wled-magicband-rules-handoff.md) | Which Illuma rules and maps to change so five-color and per-pixel MagicBand looks keep every color |
| [wled-usermod-packet-qa-handoff.md](./wled-usermod-packet-qa-handoff.md) | Packet QA items that need MagicBand usermod work (web already plans the match) |
| [starlight-wand-codes.md](./starlight-wand-codes.md) | Starlight Bubble Wand packets, effects, testing |
| [magic-band-bluetooth-codes.md](./magic-band-bluetooth-codes.md) | Archived [emcot.world](https://emcot.world/Disney_MagicBand%2B_Bluetooth_Codes) community wiki (detailed byte breakdowns) |
| [c4-fab50-statue-flag.md](./c4-fab50-statue-flag.md) | **Hypothesis** — `0xC4` tagged `STATUE?` / `C4_STATUE_CANDIDATE` (Fab 50 statue candidate; no decode) |

## External references

- [Adafruit BLE Beacon NeoPixels guide](https://learn.adafruit.com/ble-beacon-neopixels) — tutorial
- [Adafruit `CLUE_BLE_Beacon_Remote`](https://github.com/adafruit/Adafruit_Learning_System_Guides/tree/main/CLUE_BLE_Beacon_Remote) — `magicband_protocol.py`, `command_library.py` (packet builders we port)
- [emcot MagicBand+ codes](https://emcot.world/Disney_MagicBand%2B_Bluetooth_Codes) — original reverse-engineering wiki

## Firmware docs

- [pcb-final-build-spec.md](./pcb-final-build-spec.md) — **authoritative** combined PCB + UART/OLED/SD + Parts 1–13 software build order
- [claude-memory-uart-dual-board.md](./claude-memory-uart-dual-board.md) — pasteable agent memory: UART dual-board, no ESP-NOW, pin maps (Jul 2026)
- [rules-psram-runbook.md](./rules-psram-runbook.md) — push or embed MB rules into the board (SPIFFS + PSRAM cache)
- [android-release-runbook.md](./android-release-runbook.md) — sideload APK release of the Android companion app (EAS preview/production)
- [rule-exclusivity-checklist.md](./rule-exclusivity-checklist.md) — bench matrix for ignore-lower / ignore-all rule flags
- [rule-engine-anchor-offsets.md](./rule-engine-anchor-offsets.md) — anchor-relative byte offsets in MB rules (schema + research notes)
- [mb-sw-test-checklist.md](./mb-sw-test-checklist.md) — MagicBand+ / Starlight bench & park checks
- [c4-fab50-statue-flag.md](./c4-fab50-statue-flag.md) — `0xC4` statue-candidate flag (unconfirmed; not a decode)
- [firmware/StrollerController/PROTOCOL.md](../firmware/StrollerController/PROTOCOL.md) — app ↔ board JSON over BLE
- [firmware/WandSimulator/README.md](../firmware/WandSimulator/README.md) — bench broadcaster serial commands
