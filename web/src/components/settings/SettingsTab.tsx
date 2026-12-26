import { useEffect, useState } from 'react';
import {
  Checkbox,
  Container,
  Divider,
  Group,
  NumberInput,
  Paper,
  ScrollArea,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { BleMappingTabBar } from '../ble/BleMappingTabBar';
import { DefaultPresetField } from '../ble/DefaultPresetField';
import { MbPayloadCapacityGauge } from '../ble/MbPayloadCapacityGauge';
import { RandomPoolEditor } from '../ble/RandomPoolEditor';
import { RuleEditor } from '../ble/RuleEditor';
import { SegmentMapEditor } from '../ble/SegmentMapEditor';
import { TimingModelEditor } from '../ble/TimingModelEditor';
import { ColorInput } from '../shared/ColorInput';
import { Field } from '../shared/Field';
import { SearchableSelect } from '../shared/SearchableSelect';
import { SectionHead } from '../shared/SectionHead';
import { AppButton, AppCard } from '../shared/styles';
import { MB_COLOR_NAMES, MB_PAL_RANDOM, mbPaletteLabel } from '../../lib/ble/mbConstants';
import { DEFAULT_MB_MAPPING, normalizeMbMapping } from '../../lib/ble/mbMapping';
import { GRADIENT_PAL_COLORS_ONLY, GRADIENT_TABLES, gradientMapKey, gradientSwatchCss } from '../../lib/ble/mbGradients';
import { DEFAULT_DATA, saveColorToLibrary, showModePresetOptions } from '../../lib/utils';
import { fetchWledCatalog, loadCachedWledCatalog } from '../../lib/wled/catalog';
import { currentBoard } from '../../lib/ble/boardTransport';
import { normalizeSheetsEndpoint } from '../../lib/sheets/config';

export function SettingsTab({ data, update, sheetsEndpoint = '', setSheetsEndpoint }) {
  const mb = data.mbMapping || DEFAULT_MB_MAPPING;
  const presets = data.presets || [];
  const savedColors = data.savedColors || [];
  const [bleTab, setBleTab] = useState('rules');
  const [wledIp, setWledIp] = useState(() => localStorage.getItem('wled-ip') || '4.3.2.1');
  const [segFxOptions, setSegFxOptions] = useState(() => loadCachedWledCatalog().effects);
  const [segPalOptions, setSegPalOptions] = useState(() => loadCachedWledCatalog().palettes);
  const [magicbandIds, setMagicbandIds] = useState(() => loadCachedWledCatalog().magicband);
  const saveColor = (hex) => saveColorToLibrary(data, update, hex);
  const setMb = (patch) => update({ mbMapping: normalizeMbMapping({ ...mb, ...patch }) });
  const setMbColor = (idx, hex) => {
    const colors = [...mb.colors];
    const v = hex.startsWith('#') ? hex : `#${hex}`;
    if (!/^#[0-9a-fA-F]{6}$/.test(v)) return;
    colors[idx] = v;
    setMb({ colors });
  };

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (bleTab === 'device' || bleTab === 'sw' || bleTab === 'mb') setBleTab('rules');
  }, [bleTab]);

  useEffect(() => {
    if (bleTab !== 'segmentMaps' && bleTab !== 'rules' && bleTab !== 'timingModels') return;
    const ip = wledIp.trim();
    if (!ip) return;
    fetchWledCatalog(ip)
      .then(({ effects, palettes, magicband }) => {
        setSegFxOptions(effects);
        setSegPalOptions(palettes);
        setMagicbandIds(magicband);
      })
      .catch(() => {
        /* keep cache / last known */
      });
  }, [bleTab, wledIp]);

  return (
    <ScrollArea h="100%">
      <Container size="xl">
        <Stack p="md" gap="xs">
          <Title order={3}>Settings</Title>
          <Text size="xs" c="dimmed" lh={1.6}>
            BLE Data packets are mapped with the <strong>Rules</strong> engine. Push rules + presets
            with <strong>📡 Board</strong>.
          </Text>

          <BleMappingTabBar active={bleTab} onChange={setBleTab} />
          <Divider />

          {(bleTab === 'rules' || bleTab === 'segmentMaps' || bleTab === 'timingModels') && (
            <MbPayloadCapacityGauge mbMapping={mb} />
          )}

          {bleTab === 'rules' && <DefaultPresetField mb={mb} presets={presets} onChange={setMb} />}

          {bleTab === 'rules' && (
            <RuleEditor
              mb={mb}
              presets={presets}
              effectOptions={segFxOptions}
              paletteOptions={segPalOptions}
              magicband={magicbandIds}
              onChange={(next) => update({ mbMapping: normalizeMbMapping(next) })}
              onEditMaps={() => setBleTab('segmentMaps')}
              onEditTimingModels={() => setBleTab('timingModels')}
              simIp={(data.wandLab || DEFAULT_DATA.wandLab).simIp || ''}
              wledIp={wledIp}
              onWledIpChange={(v) => {
                setWledIp(v);
                if (v.trim()) localStorage.setItem('wled-ip', v.trim());
              }}
            />
          )}

          {bleTab === 'segmentMaps' && (
            <>
              <Group gap="sm" mb="xs" wrap="wrap" align="center">
                <Text size="xs" fw={600} c="dimmed">
                  WLED IP
                </Text>
                <TextInput
                  value={wledIp}
                  onChange={(e) => {
                    const v = e.target.value;
                    setWledIp(v);
                    if (v.trim()) localStorage.setItem('wled-ip', v.trim());
                  }}
                  placeholder="4.3.2.1"
                  w={140}
                  styles={{ input: { fontFamily: 'monospace', fontSize: 12 } }}
                />
                <Text size="xs" c="dimmed">
                  Import + effect/palette names (same LAN / StrollerNet)
                </Text>
              </Group>
              <SegmentMapEditor
                mb={mb}
                presets={presets}
                wledIp={wledIp}
                effectOptions={segFxOptions}
                paletteOptions={segPalOptions}
                onChange={(next) => update({ mbMapping: normalizeMbMapping(next) })}
                onPresetsChange={(nextPresets) => update({ presets: nextPresets })}
              />
            </>
          )}

          {bleTab === 'timingModels' && (
            <TimingModelEditor
              mb={mb}
              effectOptions={segFxOptions}
              onChange={(next) => update({ mbMapping: normalizeMbMapping(next) })}
            />
          )}

          {bleTab === 'show' &&
            (() => {
              const sm = data.showModeConfig || DEFAULT_DATA.showModeConfig;
              const smOpts = showModePresetOptions(presets);
              const setShow = (patch) => update({ showModeConfig: { ...sm, ...patch } });
              const setParade = (patch) => setShow({ parade: { ...sm.parade, ...patch } });
              const setFireworks = (patch) => setShow({ fireworks: { ...sm.fireworks, ...patch } });
              return (
                <>
                  <Text size="xs" c="dimmed" lh={1.5}>
                    Parade and fireworks looks are pushed via <strong>📡 Board</strong>. Per-show live
                    fade time and an optional live preset are set on the Shows tab (they need firmware
                    that accepts fade_ms and look). Android show buttons send phase changes live over BLE.
                  </Text>
                  <AppCard style={{ borderColor: 'var(--primary)' }}>
                    <Text fw={700} size="sm" mb="sm" c="var(--primary)">
                      Parade
                    </Text>
                    <Field label="Pre-show look">
                      <SearchableSelect
                        value={sm.parade?.pre || ''}
                        onChange={(v) => setParade({ pre: v })}
                        placeholder="(none)"
                        options={smOpts}
                        allowEmpty={true}
                      />
                    </Field>
                    <Field label="Post-show look">
                      <SearchableSelect
                        value={sm.parade?.post || ''}
                        onChange={(v) => setParade({ post: v })}
                        placeholder="(none)"
                        options={smOpts}
                        allowEmpty={true}
                      />
                    </Field>
                  </AppCard>
                  <AppCard>
                    <Text fw={700} size="sm" mb="sm">
                      Fireworks
                    </Text>
                    <Field label="Pre-show look">
                      <SearchableSelect
                        value={sm.fireworks?.pre || ''}
                        onChange={(v) => setFireworks({ pre: v })}
                        placeholder="(none)"
                        options={smOpts}
                        allowEmpty={true}
                      />
                    </Field>
                    <Field label="Post-show look">
                      <SearchableSelect
                        value={sm.fireworks?.post || ''}
                        onChange={(v) => setFireworks({ post: v })}
                        placeholder="(none)"
                        options={smOpts}
                        allowEmpty={true}
                      />
                    </Field>
                  </AppCard>
                </>
              );
            })()}

          {bleTab === 'colors' && (
            <>
              <Text size="xs" c="dimmed">
                RGB used when no preset is mapped (solid BLE Data colors).
              </Text>
              <RandomPoolEditor
                randomPool={mb.randomPool}
                paletteColors={mb.colors}
                onChange={(randomPool) => setMb({ randomPool })}
              />
              <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xs">
                {MB_COLOR_NAMES.map((_, idx) => (
                  <Paper key={idx} p="xs" bg="var(--surface2)" radius="md">
                    <Group gap="xs" mb={6} wrap="nowrap">
                      <Paper
                        w={24}
                        h={24}
                        radius="sm"
                        style={{
                          background: mb.colors[idx],
                          border: '1px solid var(--border)',
                          flexShrink: 0,
                        }}
                      />
                      <Stack gap={2}>
                        <Text size="xs" fw={600}>
                          {mbPaletteLabel(idx)}
                        </Text>
                        {idx === MB_PAL_RANDOM && (
                          <Text size="xs" c="dimmed">
                            Resolved at runtime from random pool
                          </Text>
                        )}
                      </Stack>
                    </Group>
                    {idx === MB_PAL_RANDOM ? (
                      <Text size="xs" c="dimmed" ff="monospace">
                        —
                      </Text>
                    ) : (
                      <ColorInput
                        value={mb.colors[idx]}
                        onChange={(v) => setMbColor(idx, v)}
                        savedColors={savedColors}
                        onSaveColor={saveColor}
                      />
                    )}
                  </Paper>
                ))}
              </SimpleGrid>
            </>
          )}

          {bleTab === 'gradients' && (
            <>
              <Text size="xs" c="dimmed">
                WLED palette and up to three colours for each MagicBand gradient id. A gradient extract writes these onto the strip. Custom ids stay blank until you set colours.
              </Text>
              <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xs">
                {GRADIENT_TABLES.map((row) => {
                  const key = gradientMapKey(row.id);
                  const entry = mb.gradients?.[key] || { pal: -1, colors: [] };
                  const colors = [0, 1, 2].map((i) => entry.colors?.[i] || '');
                  const hasColors = colors.some(Boolean);
                  const selectedPal = entry.pal >= 0 ? entry.pal : (hasColors ? GRADIENT_PAL_COLORS_ONLY : null);
                  const setEntry = (patch) => {
                    const next = {
                      ...(mb.gradients || {}),
                      [key]: {
                        pal: patch.pal ?? selectedPal ?? -1,
                        colors: (patch.colors || colors).filter((hex) => /^#[0-9a-fA-F]{6}$/.test(hex)).slice(0, 3),
                      },
                    };
                    setMb({ gradients: next });
                  };
                  return (
                    <Paper key={key} p="xs" bg="var(--surface2)" radius="md">
                      <Group gap="xs" mb={6} wrap="nowrap">
                        <Paper
                          w={48}
                          h={24}
                          radius="sm"
                          style={{
                            background: gradientSwatchCss(row.id),
                            border: '1px solid var(--border)',
                            flexShrink: 0,
                          }}
                        />
                        <Text size="xs" fw={600}>
                          {row.label}
                        </Text>
                      </Group>
                      <SearchableSelect
                        label="WLED palette"
                        size="xs"
                        value={selectedPal == null ? '' : String(selectedPal)}
                        allowEmpty
                        placeholder="Leave palette unchanged"
                        onChange={(v) => setEntry({ pal: v === '' || v == null ? -1 : Number(v) })}
                        options={((segPalOptions || []).length
                          ? segPalOptions
                          : Array.from({ length: 256 }, (_, idx) => ({
                            id: idx,
                            name: idx === GRADIENT_PAL_COLORS_ONLY ? '* Colors Only' : `Palette ${idx}`,
                          }))
                        ).map((item, idx) => {
                          const id = item && typeof item === 'object' ? (item.id ?? idx) : idx;
                          const name = item && typeof item === 'object' ? item.name : item;
                          return {
                            value: String(id),
                            label: `${id} · ${name}`,
                            searchText: `${id} ${name}`,
                          };
                        })}
                      />
                      <Stack gap={4} mt="xs">
                        {colors.map((hex, idx) => (
                          <ColorInput
                            key={idx}
                            value={hex || '#000000'}
                            onChange={(v) => {
                              const nextColors = [...colors];
                              const norm = v.startsWith('#') ? v : `#${v}`;
                              nextColors[idx] = /^#[0-9a-fA-F]{6}$/.test(norm) ? norm : '';
                              setEntry({ colors: nextColors });
                            }}
                            savedColors={savedColors}
                            onSaveColor={saveColor}
                          />
                        ))}
                      </Stack>
                    </Paper>
                  );
                })}
              </SimpleGrid>
            </>
          )}

          {bleTab === 'general' && (
            <>
              <SectionHead>Quick Actions</SectionHead>
              <Field label="Fade to Black preset">
                <SearchableSelect
                  value={data.ftbPresetId || ''}
                  allowEmpty={true}
                  onChange={(v) => {
                    update({ ftbPresetId: v });
                    const board = currentBoard();
                    if (board.connected) {
                      board
                        .send({ type: 'mb_rule_config', ftbPresetId: v || '' })
                        .catch(() => {});
                    }
                  }}
                  placeholder="Pure black (no preset)"
                  options={presets.map((p) => ({ value: p.id, label: p.name, searchText: p.name }))}
                />
              </Field>
              <Field label="Effect fade (ms)">
                <NumberInput
                  min={0}
                  max={5000}
                  value={data.bleEffectTransitionMs ?? 700}
                  onChange={(v) =>
                    update({ bleEffectTransitionMs: Math.max(0, parseInt(v, 10) || 0) })
                  }
                  styles={{ input: { fontFamily: 'monospace' } }}
                />
              </Field>
              <SectionHead>Wand Lab Sheets</SectionHead>
              <Field label="Wand Lab Sheets endpoint">
                <TextInput
                  value={sheetsEndpoint}
                  onChange={(e) => setSheetsEndpoint?.(normalizeSheetsEndpoint(e.target.value))}
                  placeholder="https://script.google.com/macros/s/…/exec"
                  styles={{ input: { fontFamily: 'monospace', fontSize: 12 } }}
                />
                <Text size="xs" c="dimmed" mt={4}>
                  Apps Script Web App deployment URL (https://…/exec, no quotes) for findings /
                  raw_captures. Leave blank to keep logging local-only.
                </Text>
              </Field>
              <SectionHead>Recall State</SectionHead>
              <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm" mb="lg">
                {Object.keys(data.recallState || DEFAULT_DATA.recallState).map((k) => (
                  <Field key={k} label={k.charAt(0).toUpperCase() + k.slice(1)}>
                    <SearchableSelect
                      value={(data.recallState || DEFAULT_DATA.recallState)[k]}
                      allowEmpty={false}
                      onChange={(v) =>
                        update({
                          recallState: {
                            ...(data.recallState || DEFAULT_DATA.recallState),
                            [k]: v,
                          },
                        })
                      }
                      placeholder={k}
                      options={['always', 'never', 'memory'].map((v) => ({
                        value: v,
                        label: v,
                        searchText: v,
                      }))}
                    />
                  </Field>
                ))}
              </SimpleGrid>
              <Field label="Override kill on zone">
                <Checkbox
                  label="Clear manual/BLE Data override when entering a zone"
                  checked={!!data.overrideKillOnZone}
                  onChange={(e) => update({ overrideKillOnZone: e.target.checked })}
                />
              </Field>
              <Field label="Preset apply routing (experimental)">
                <SearchableSelect
                  value={data.presetApplyMode === 'board' ? 'board' : 'legacy'}
                  allowEmpty={false}
                  onChange={(v) => update({ presetApplyMode: v === 'board' ? 'board' : 'legacy' })}
                  options={[
                    {
                      value: 'legacy',
                      label: 'Legacy (phone resolves)',
                      searchText: 'legacy phone resolves wled_raw',
                    },
                    {
                      value: 'board',
                      label: 'Board (preset_apply)',
                      searchText: 'board preset_apply resolves',
                    },
                  ]}
                />
                <Text size="xs" c="dimmed" mt={4}>
                  Board mode sends the preset id for firmware to resolve (manual applies only).
                  Falls back to phone resolve if the board is not synced. Zone/GPS triggers always
                  resolve on the phone.
                </Text>
              </Field>
            </>
          )}

          <AppButton
            variant="default"
            size="sm"
            onClick={() => {
              const rules = mb.rules?.length || 0;
              const maps = mb.segmentMaps?.length || 0;
              const timing = mb.timingModels?.length || 0;
              const lines = [
                rules ? `${rules} rule${rules === 1 ? '' : 's'}` : '',
                maps ? `${maps} segment map${maps === 1 ? '' : 's'}` : '',
                timing ? `${timing} timing model${timing === 1 ? '' : 's'}` : '',
              ].filter(Boolean);
              const body = lines.length
                ? `This replaces:\n${lines.map((line) => `• ${line}`).join('\n')}\n• the color palette, random pool, and parade detection`
                : 'The mapping is already the built-in defaults.';
              if (!confirm(`Reset BLE mapping to the built-in defaults?\n\n${body}`)) return;
              update({ mbMapping: JSON.parse(JSON.stringify(DEFAULT_MB_MAPPING)) });
            }}
            mt="md"
          >
            Reset BLE mapping to defaults
          </AppButton>
        </Stack>
      </Container>
    </ScrollArea>
  );
}
