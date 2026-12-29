import { useMemo, useState } from 'react';
import { Checkbox, Group, Paper, SegmentedControl, Stack, Text, Textarea, TextInput } from '@mantine/core';
import { AppButton } from '../shared/styles';
import { fireShowOnWled, type ShowWledFireMode } from '../../lib/ble/showWledFire';
import { readSendShowDuration, writeSendShowDuration } from '../../lib/ble/mbShowDuration';

export function WandLabWledFirePanel({
  packetHex = '',
  mapping = null,
  presets = [],
}: {
  packetHex?: string;
  mapping?: object | null;
  presets?: unknown[];
}) {
  const storedIp = typeof localStorage === 'undefined' ? '4.3.2.1' : (localStorage.getItem('wled-ip') || '4.3.2.1');
  const [hex, setHex] = useState('');
  const [mode, setMode] = useState<ShowWledFireMode>('direct');
  const [wledIp, setWledIp] = useState(storedIp);
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState('');
  const [statusOk, setStatusOk] = useState(false);
  const [resultJson, setResultJson] = useState('');
  const [sendShowDuration, setSendShowDuration] = useState(() => readSendShowDuration());

  const fireHex = useMemo(() => (hex.trim() || packetHex).trim(), [hex, packetHex]);

  const fire = async () => {
    const host = wledIp.trim();
    if (host) localStorage.setItem('wled-ip', host);
    setSending(true);
    setStatus('');
    setResultJson('');
    try {
      const planned = await fireShowOnWled({
        hex: fireHex,
        mode,
        mapping,
        presets,
        wledIp: host,
        sendShowDuration,
      });
      setStatusOk(true);
      setStatus(`Sent ${planned.match.name} to ${host}.`);
      setResultJson(JSON.stringify({
        match: planned.match,
        wrapped: planned.wrapped,
        extracts: planned.extracts,
        payload: planned.payload,
      }, null, 2));
    } catch (err) {
      setStatusOk(false);
      setStatus(err?.message || 'Could not fire on WLED');
    } finally {
      setSending(false);
    }
  };

  return (
    <Paper p="sm" withBorder bg="var(--surface2)">
      <Stack gap="sm">
        <Group justify="space-between" wrap="wrap" gap="xs">
          <Text size="sm" fw={700}>Fire on WLED</Text>
          <SegmentedControl
            size="xs"
            value={mode}
            onChange={(value) => setMode(value === 'rules' ? 'rules' : 'direct')}
            data={[
              { value: 'direct', label: 'Test MB' },
              { value: 'rules', label: 'Rules mapping' },
            ]}
          />
        </Group>
        <Text size="xs" c="dimmed" lh={1.45}>
          Paste a show instruction or packet, or leave this blank to use the packet built above.
          Test MB uses the built-in MagicBand looks. Rules mapping uses the rules currently loaded in this browser.
          Send show duration posts the packet on-time so the look ends after that window.
        </Text>
        <Textarea
          label="Instruction or packet hex"
          minRows={2}
          value={hex}
          onChange={(e) => setHex(e.target.value)}
          placeholder={packetHex || 'D2 41 20 7F'}
          styles={{ input: { fontFamily: 'monospace' } }}
        />
        <Group gap="sm" align="flex-end" wrap="wrap">
          <TextInput
            label="WLED IP"
            size="xs"
            value={wledIp}
            placeholder="4.3.2.1"
            onChange={(e) => setWledIp(e.target.value)}
            styles={{ input: { fontFamily: 'monospace' } }}
            w={180}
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
          <AppButton size="compact-sm" variant="primary" loading={sending} onClick={fire}>
            Fire
          </AppButton>
        </Group>
        {status && (
          <Text size="xs" c={statusOk ? 'teal' : 'red'}>{status}</Text>
        )}
        {resultJson && (
          <Text size="xs" ff="monospace" style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>
            {resultJson}
          </Text>
        )}
      </Stack>
    </Paper>
  );
}
