import { useState } from 'react';
import { Checkbox, Group, SegmentedControl, Text, TextInput } from '@mantine/core';
import {
  readDualSendEnabled,
  readDualSendMode,
  readDualSendWledIp,
  writeDualSendEnabled,
  writeDualSendMode,
} from '../../lib/ble/wandLabDualSend';
import type { ShowWledFireMode } from '../../lib/ble/showWledFire';

export function WandLabDualSendControls() {
  const [enabled, setEnabled] = useState(() => readDualSendEnabled());
  const [mode, setMode] = useState<ShowWledFireMode>(() => readDualSendMode());
  const [wledIp, setWledIp] = useState(() => readDualSendWledIp());

  return (
    <Group gap="sm" wrap="wrap" align="flex-end">
      <Checkbox
        label="Also send to WLED"
        checked={enabled}
        onChange={(e) => {
          const on = e.currentTarget.checked;
          writeDualSendEnabled(on);
          setEnabled(on);
        }}
      />
      <SegmentedControl
        size="xs"
        value={mode}
        onChange={(value) => {
          const next = value === 'direct' ? 'direct' : 'rules';
          writeDualSendMode(next);
          setMode(next);
        }}
        data={[
          { value: 'direct', label: 'Test MB' },
          { value: 'rules', label: 'Rules mapping' },
        ]}
      />
      {enabled && (
        <>
          <TextInput
            label="WLED IP"
            size="xs"
            value={wledIp}
            placeholder="4.3.2.1"
            onChange={(e) => {
              const next = e.target.value;
              setWledIp(next);
              if (next.trim()) localStorage.setItem('wled-ip', next.trim());
            }}
            styles={{ input: { fontFamily: 'monospace' } }}
            w={160}
          />
          <Text size="xs" c="dimmed" maw={420}>
            Packet sends go to the simulator and WLED together.
            Test MB uses the built-in MagicBand looks. Rules mapping uses the rules currently loaded in this browser.
          </Text>
        </>
      )}
    </Group>
  );
}
