import { useEffect, useState } from 'react';
import {
  Button,
  Checkbox,
  Group,
  Select,
  SimpleGrid,
  Stack,
  Text,
} from '@mantine/core';
import { MB_SEGMENT_SIM_COMMAND, mbPaletteOptions } from '../../lib/ble/mbConstants';
import { getStatus, sendHex, sendLine, stopShow } from '../../lib/ble/wandSimClient';
import { useWandLabUiState } from '../../lib/ble/wandLabUiState';
import { CC_MODES, buildWakePacket, bytesToSpacedHex, type CcMode } from '../../lib/ble/mbShowProgram';

const SW_FX_NAMES = [
  'rainbow', 'flash', 'sparkle', 'pulse', 'circle', 'fade', 'fade2', 'blink', 'palette5',
];

const TEST_SEGMENTS = Object.keys(MB_SEGMENT_SIM_COMMAND);

const MB_COLOR_SHORT = [
  'red', 'green', 'blue', 'cyan', 'purple', 'pink', 'yellow', 'lime', 'orange', 'white',
];

export function WandLabQuickCommands({ simIp, onStatus, sending, setSending }) {
  const [mbColor, setMbColor] = useWandLabUiState('quick.mbColor', 'red');
  const [mbLoopColor, setMbLoopColor] = useWandLabUiState('quick.mbLoopColor', 'red');
  const [swFx, setSwFx] = useWandLabUiState('quick.swFx', 'rainbow');
  const [testSeg, setTestSeg] = useWandLabUiState('quick.testSeg', 'all');
  const [five, setFive] = useWandLabUiState('quick.five', () => ({ tl: '0', bl: '2', br: '21', tr: '8', c: '19' }));
  const [wakeMode, setWakeMode] = useWandLabUiState('quick.wakeMode', 'bench');
  const [wakeMarker, setWakeMarker] = useWandLabUiState('quick.wakeMarker', 0xe0);
  const [heartbeat, setHeartbeat] = useState(true);

  const palOpts = mbPaletteOptions();

  useEffect(() => {
    const ip = (simIp || '').trim();
    if (!ip) return;
    let cancelled = false;
    getStatus(ip).then((st) => {
      if (!cancelled && typeof st?.wakeHeartbeat === 'boolean') setHeartbeat(st.wakeHeartbeat);
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [simIp]);
  const runLine = async (line) => {
    const ip = (simIp || '').trim();
    if (!ip) { onStatus?.('Set simulator IP first'); return; }
    setSending?.(true);
    onStatus?.('');
    try {
      await sendLine(ip, line);
      onStatus?.(`Sent: ${line}`);
    } catch (e) {
      onStatus?.(e.message || 'Send failed');
    } finally {
      setSending?.(false);
    }
  };

  const sendWake = async () => {
    const ip = (simIp || '').trim();
    if (!ip) { onStatus?.('Set simulator IP first'); return; }
    const bytes = buildWakePacket(wakeMarker, (wakeMode || 'bench') as CcMode);
    setSending?.(true);
    onStatus?.('');
    try {
      await sendHex(ip, bytes);
      setWakeMarker((wakeMarker + 1) > 0xe3 ? 0xe0 : wakeMarker + 1);
      onStatus?.(`Sent wake ${bytesToSpacedHex(bytes)}`);
    } catch (e) {
      onStatus?.(e.message || 'Wake send failed');
    } finally {
      setSending?.(false);
    }
  };

  const setHeartbeatEnabled = async (on: boolean) => {
    setHeartbeat(on);
    await runLine(on ? 'wake on' : 'wake off');
  };

  const stopAll = async () => {
    const ip = (simIp || '').trim();
    if (!ip) return;
    try {
      await stopShow(ip);
      onStatus?.('Stopped loops / show');
    } catch (e) {
      onStatus?.(e.message || 'Stop failed');
    }
  };

  return (
    <Stack gap="sm" mt="md">
      <Text size="xs" c="dimmed" fw={600} tt="uppercase">Quick commands (firmware /send line)</Text>
      <Group grow wrap="wrap" align="flex-end">
        <Select
          label="Wake"
          size="xs"
          data={CC_MODES.filter((m) => m.id !== 'off').map((m) => ({ value: m.id, label: m.label }))}
          value={wakeMode === 'off' ? 'bench' : wakeMode}
          onChange={(v) => setWakeMode(v || 'bench')}
        />
        <Button size="xs" disabled={sending} onClick={sendWake}>
          Send wake
        </Button>
      </Group>
      <Checkbox
        label="WandSimulator heartbeat wake (default on)"
        checked={heartbeat}
        onChange={(e) => setHeartbeatEnabled(e.currentTarget.checked)}
      />
      <Group grow wrap="wrap" align="flex-end">
        <Select
          label="mb color"
          size="xs"
          data={[...MB_COLOR_SHORT.map((c) => ({ value: c, label: c })), ...palOpts.slice(0, 8)]}
          value={mbColor}
          onChange={(v) => setMbColor(v || 'red')}
          searchable
        />
        <Button size="xs" disabled={sending} onClick={() => runLine(`mb ${mbColor}`)}>
          mb {mbColor}
        </Button>
      </Group>
      <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xs">
        {[
          ['tl', 'Top-left'], ['bl', 'Bottom-left'], ['br', 'Bottom-right'],
          ['tr', 'Top-right'], ['c', 'Center'],
        ].map(([key, label]) => (
          <Select
            key={key}
            label={label}
            size="xs"
            data={palOpts}
            value={five[key]}
            onChange={(v) => setFive((prev) => ({ ...prev, [key]: v || '0' }))}
            searchable
          />
        ))}
      </SimpleGrid>
      <Button
        size="xs"
        variant="light"
        disabled={sending}
        onClick={() => runLine(`mb five ${five.tl} ${five.bl} ${five.br} ${five.tr} ${five.c}`)}
      >
        mb five (corners)
      </Button>
      <Group gap="xs" wrap="wrap">
        <Button size="xs" variant="default" disabled={sending} onClick={() => runLine('mbsweep')}>mbsweep</Button>
        <Button size="xs" variant="default" disabled={sending} onClick={() => runLine(`mbloop ${mbLoopColor}`)}>mbloop</Button>
        <Select
          size="xs"
          w="100%"
          maw={120}
          data={MB_COLOR_SHORT.map((c) => ({ value: c, label: c }))}
          value={mbLoopColor}
          onChange={(v) => setMbLoopColor(v || 'red')}
        />
        <Button size="xs" variant="default" disabled={sending} onClick={() => runLine('swfxloop')}>swfxloop</Button>
        <Button size="xs" color="red" variant="light" onClick={stopAll}>Stop</Button>
      </Group>
      <Group grow align="flex-end">
        <Select
          label="sw fx"
          size="xs"
          data={SW_FX_NAMES.map((n) => ({ value: n, label: n }))}
          value={swFx}
          onChange={(v) => setSwFx(v || 'rainbow')}
        />
        <Button size="xs" disabled={sending} onClick={() => runLine(`sw fx ${swFx}`)}>
          Send sw fx
        </Button>
      </Group>
      <Group grow align="flex-end">
        <Select
          label="test segment"
          size="xs"
          data={TEST_SEGMENTS.map((s) => ({ value: s, label: s }))}
          value={testSeg}
          onChange={(v) => setTestSeg(v || 'all')}
        />
        <Button size="xs" disabled={sending} onClick={() => runLine(`test ${testSeg}`)}>
          test highlight
        </Button>
      </Group>
    </Stack>
  );
}
