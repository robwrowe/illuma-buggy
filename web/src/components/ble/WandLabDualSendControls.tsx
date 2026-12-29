import { useState } from 'react';
import { Checkbox, Group, SegmentedControl, Text, TextInput } from '@mantine/core';
import {
  readDualSendEnabled,
  readDualSendMode,
  readDualSendWledIp,
  readReduceAnimation,
  writeDualSendEnabled,
  writeDualSendMode,
  writeReduceAnimation,
} from '../../lib/ble/wandLabDualSend';
import { readSendShowDuration, writeSendShowDuration } from '../../lib/ble/mbShowDuration';
import type { ShowWledFireMode } from '../../lib/ble/showWledFire';

export function WandLabDualSendControls() {
  const [enabled, setEnabled] = useState(() => readDualSendEnabled());
  const [mode, setMode] = useState<ShowWledFireMode>(() => readDualSendMode());
  const [wledIp, setWledIp] = useState(() => readDualSendWledIp());
  const [reduceAnimation, setReduceAnimation] = useState(() => readReduceAnimation());
  const [sendShowDuration, setSendShowDuration] = useState(() => readSendShowDuration());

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
          <Checkbox
            label="Reduce animation on WLED"
            checked={reduceAnimation}
            onChange={(e) => {
              const on = e.currentTarget.checked;
              writeReduceAnimation(on);
              setReduceAnimation(on);
            }}
          />
          <Checkbox
            label="Send show duration"
            checked={sendShowDuration}
            onChange={(e) => {
              const on = e.currentTarget.checked;
              writeSendShowDuration(on);
              setSendShowDuration(on);
            }}
          />
          <Text size="xs" c="dimmed" maw={420}>
            Packet sends go to the simulator and WLED together.
            Test MB uses the built-in MagicBand looks. Rules mapping uses the rules currently loaded in this browser.
            Reduce animation keeps the matched look but softens motion and brightness on the strip.
            Send show duration posts the packet on-time so the look ends after that window.
          </Text>
        </>
      )}
    </Group>
  );
}
