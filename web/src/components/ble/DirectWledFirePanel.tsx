import { useState } from 'react';
import { Checkbox, ColorInput, Group, NumberInput, Paper, Stack, Switch, Text, TextInput } from '@mantine/core';
import { AppButton } from '../shared/styles';
import { mbPaletteLabel } from '../../lib/ble/mbConstants';
import { formatExtractTargetLabel } from '../../lib/ble/e9Decode';
import {
  buildDirectRuleWledPayload,
  colorStandInIndexes,
  defaultExtractChoice,
  directFireChoicesForRule,
  extractFireControls,
  saveDirectFireChoice,
} from '../../lib/ble/directWledFire';
import { readSendShowDuration, writeSendShowDuration } from '../../lib/ble/mbShowDuration';
import { postWledState } from '../../lib/wled/capture';
import { fetchMagicBandIds } from '../../lib/wled/catalog';

function choiceFor(ex, index, overrides, colorIndex, colorCount) {
  const base: any = defaultExtractChoice(ex, colorIndex, colorCount);
  if (!base) return null;
  const prev: any = overrides?.[index] || {};
  return {
    ...base,
    ...(base.color !== undefined && typeof prev.color === 'string' ? { color: prev.color } : {}),
    ...(base.number !== undefined && Number.isFinite(prev.number) ? { number: prev.number } : {}),
  };
}

/**
 * Send the rule's current look straight to a WLED controller.
 * Extract rows are stand-ins for packet bytes: a color, or the number written to a segment field.
 */
export function DirectWledFirePanel({
  rule,
  presets = [],
  segmentMaps = [],
  colors = [],
  wledIp = '',
  onWledIpChange,
}) {
  const [open, setOpen] = useState(false);
  const [overrides, setOverrides] = useState(() => directFireChoicesForRule(rule));
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState('');
  const [statusOk, setStatusOk] = useState(false);
  const [sendShowDuration, setSendShowDuration] = useState(() => readSendShowDuration());
  const needsMagicBand = Number(rule?.effect?.mbFxOffset) >= 0 || !!rule?.effect?.mbPalette;

  const extracts = Array.isArray(rule?.extract) ? rule.extract : [];
  const colorIndexes = colorStandInIndexes(extracts);
  const colorCount = colorIndexes.length;
  const segmentMap = (segmentMaps || []).find((m) => m.id === rule?.segmentMapId) || null;
  const rows = extracts
    .map((ex, index) => ({ ex, index, controls: extractFireControls(ex) }))
    .filter((row) => row.controls);
  const palette = (colors || []).filter((hex) => /^#[0-9a-fA-F]{6}$/.test(hex));

  const setChoice = (index, patch) => {
    setOverrides((prev) => {
      const nextEntry = { ...(prev[index] || {}), ...patch };
      saveDirectFireChoice(rule, index, nextEntry);
      return { ...prev, [index]: nextEntry };
    });
  };

  const fire = async () => {
    const host = (wledIp || '').trim();
    if (!host) {
      setStatusOk(false);
      setStatus('Enter a WLED IP');
      return;
    }
    const choices = {};
    extracts.forEach((ex, index) => {
      const colorIndex = colorIndexes.indexOf(index);
      const choice = choiceFor(ex, index, overrides, colorIndex < 0 ? 0 : colorIndex, colorCount);
      if (choice) choices[index] = choice;
    });
    setSending(true);
    setStatus('');
    try {
      const magicband = needsMagicBand ? await fetchMagicBandIds(host) : null;
      const payload = buildDirectRuleWledPayload({
        rule,
        segmentMaps,
        presets,
        choices,
        magicband,
      });
      // Rule fire has no packet v0/v1, so there is no computed on-time to post.
      await postWledState(host, payload);
      setStatusOk(true);
      setStatus(`Sent to ${host}. The strip holds this look.`);
    } catch (err) {
      setStatusOk(false);
      setStatus(err?.message || 'Could not reach WLED');
    } finally {
      setSending(false);
    }
  };

  return (
    <Paper p="sm" withBorder bg="var(--surface2)">
    <Stack gap="xs">
      <Group justify="space-between" wrap="wrap" gap="xs">
        <Group gap="xs">
          <AppButton size="compact-xs" variant="default" onClick={() => setOpen((v) => !v)}>
            {open ? '▾' : '▸'}
          </AppButton>
          <Text size="sm" fw={700}>
            Fire on WLED
          </Text>
          {!open && (
            <Text size="xs" c="dimmed">
              direct send
            </Text>
          )}
        </Group>
        <AppButton size="compact-sm" variant="primary" loading={sending} onClick={fire}>
          Fire
        </AppButton>
      </Group>

      {open && (
        <Stack gap="sm">
          <Text size="xs" c="dimmed" lh={1.45}>
            Posts this effect straight to the WLED controller. The strip holds the look until
            another command changes it. Each extract below takes the color or parameter you want
            on the strip, in place of a packet. A palette already on that segment stays; clear it
            when the chosen RGB should be the color source.
          </Text>
          <TextInput
            label="WLED IP"
            size="xs"
            value={wledIp}
            placeholder="4.3.2.1"
            onChange={(e) => onWledIpChange?.(e.target.value)}
            styles={{ input: { fontFamily: 'monospace' } }}
            w={180}
          />
          {needsMagicBand && (
            <Checkbox
              label="Send show duration"
              checked={sendShowDuration}
              onChange={(e) => {
                const on = e.currentTarget.checked;
                writeSendShowDuration(on);
                setSendShowDuration(on);
              }}
              description="This rule fire has no packet timing, so the look stays up. Wand Lab show posts use this same flag."
            />
          )}
          {!segmentMap && rows.length > 0 && (
            <Text size="xs" c="orange">
              Set a segment map so extract targets have a segment to land on.
            </Text>
          )}
          {rows.length === 0 && (
            <Text size="xs" c="dimmed">
              No extract targets on this rule. Fire still sends the effect, preset, and segment
              sources.
            </Text>
          )}
          {rows.map(({ ex, index, controls }) => {
            const colorIndex = colorIndexes.indexOf(index);
            const choice = choiceFor(ex, index, overrides, colorIndex < 0 ? 0 : colorIndex, colorCount);
            const labels = (ex.targets || [])
              .map((t) => formatExtractTargetLabel(t, segmentMap))
              .filter((l) => l && l !== 'ignore');
            return (
              <Stack key={`${rule?.id || 'rule'}-${index}`} gap={6}>
                <Text size="xs" fw={600}>
                  {ex.name?.trim() || `Extract ${index + 1}`}
                </Text>
                {labels.length > 0 && (
                  <Text size="xs" c="dimmed">
                    {labels.join(' · ')}
                  </Text>
                )}
                {controls.wantsColor && (
                  <Stack gap={6}>
                    {palette.length > 0 && (
                      <Group gap={4} wrap="wrap">
                        {palette.map((hex, i) => {
                          const selected = choice.color?.toLowerCase() === hex.toLowerCase();
                          return (
                            <button
                              key={`${hex}-${i}`}
                              type="button"
                              title={mbPaletteLabel(i)}
                              aria-label={mbPaletteLabel(i)}
                              onClick={() => setChoice(index, { color: hex.toLowerCase() })}
                              style={{
                                width: 18,
                                height: 18,
                                padding: 0,
                                borderRadius: 3,
                                background: hex,
                                cursor: 'pointer',
                                border: selected
                                  ? '2px solid var(--primary)'
                                  : '1px solid var(--border)',
                              }}
                            />
                          );
                        })}
                      </Group>
                    )}
                    <ColorInput
                      size="xs"
                      label="Color"
                      format="hex"
                      value={choice.color || '#ff0000'}
                      onChange={(v) => setChoice(index, { color: v })}
                      swatches={palette.slice(0, 12)}
                    />
                  </Stack>
                )}
                {controls.wantsNumber && controls.boolOnly && (
                  <Switch
                    size="sm"
                    label={controls.fields.join(', ')}
                    checked={Number(choice.number) !== 0}
                    onChange={(e) => setChoice(index, { number: e.currentTarget.checked ? 1 : 0 })}
                  />
                )}
                {controls.wantsNumber && !controls.boolOnly && (
                  <NumberInput
                    size="xs"
                    label={controls.fields.length ? controls.fields.join(', ') : 'Value'}
                    description="Written to the segment field"
                    min={0}
                    max={controls.fields.some((f) => f === 'fx' || f === 'pal') ? 1024 : 255}
                    value={choice.number ?? 128}
                    onChange={(v) => {
                      const n = typeof v === 'number' ? v : parseInt(String(v), 10);
                      if (Number.isFinite(n)) setChoice(index, { number: n });
                    }}
                  />
                )}
              </Stack>
            );
          })}
        </Stack>
      )}

      {status && (
        <Text size="xs" c={statusOk ? 'teal' : 'orange'}>
          {status}
        </Text>
      )}
    </Stack>
    </Paper>
  );
}
