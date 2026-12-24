import { useState } from 'react';
import {
  Accordion,
  Button,
  Checkbox,
  Group,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { Field } from '../shared/Field';
import { SearchableSelect } from '../shared/SearchableSelect';
import { generateId } from '../../lib/utils';
import { bytesToHex, parseHexToBytes, startShow } from '../../lib/ble/wandSimClient';
import { useWandLabUiState } from '../../lib/ble/wandLabUiState';
import {
  BUILTIN_EFFECTS,
  CC_MODES,
  DEFAULT_SHOW_INPUT,
  GRADIENTS,
  LED_MASKS,
  SHOW_RECIPES,
  SHOW_TYPES,
  TARGET_MODES,
  V1_PRESETS,
  VIBRATION_PATTERNS,
  assignGroupPacket,
  bandTargetId,
  buildShowProgram,
  buildWakePacket,
  bytesToSpacedHex,
  clearPartyPacket,
  closeEnoughWled,
  decodeShowTiming,
  encodeV0,
  firmwarePaletteOptions,
  nextMarker,
  normalizeMagicBand,
  normalizeMagicBands,
  packetBudget,
  parseHexBytes,
  resetGroupsPacket,
  setPartyPacket,
  wrapShowPacket,
  type CcMode,
  type LedMaskId,
  type MagicBandPoolEntry,
  type Rgb7,
  type ShowBuildInput,
  type ShowTypeId,
  type TargetMode,
} from '../../lib/ble/mbShowProgram';
import type { AppData, AppDataUpdate } from '../../types/app';

const PAL_OPTS = firmwarePaletteOptions();

function palValue(n: number) {
  return String(n & 0x1f);
}

function RgbFields({
  label,
  value,
  onChange,
  allowFlicker = false,
}: {
  label: string;
  value: Rgb7;
  onChange: (next: Rgb7) => void;
  allowFlicker?: boolean;
}) {
  return (
    <Stack gap={4}>
      <Text size="xs" fw={600}>{label}</Text>
      <SimpleGrid cols={{ base: 3, sm: 3 }}>
        {(['r', 'g', 'b'] as const).map((ch) => (
          <Field key={ch} label={`${ch.toUpperCase()} 0–127`}>
            <TextInput
              type="number"
              min={0}
              max={127}
              value={value[ch]}
              onChange={(e) => onChange({
                ...value,
                [ch]: Math.max(0, Math.min(127, parseInt(e.target.value, 10) || 0)),
              })}
            />
          </Field>
        ))}
      </SimpleGrid>
      {allowFlicker && (
        <Checkbox
          label="Red channel flicker (F6)"
          checked={!!value.flicker}
          onChange={(e) => onChange({ ...value, flicker: e.currentTarget.checked })}
        />
      )}
    </Stack>
  );
}

export function WandLabShowBuilderTab({
  data,
  update,
  simIp,
  sending,
  onSend,
  onLoadBytes,
  onStatus,
}: {
  data: AppData;
  update: AppDataUpdate;
  simIp: string;
  sending: boolean;
  onSend: (payload: number[]) => Promise<boolean>;
  onLoadBytes: (payload: number[], key: string) => void;
  onStatus: (msg: string) => void;
}) {
  const bands = normalizeMagicBands(data.magicBands);
  const [marker, setMarker] = useWandLabUiState('show.marker', 0xe0);
  const [autoRotate, setAutoRotate] = useWandLabUiState('show.autoRotate', true);
  const [cc, setCc] = useWandLabUiState('show.cc', 'bench');
  const [showType, setShowType] = useWandLabUiState('show.type', 'solid');
  const [form, setForm] = useWandLabUiState('show.form', () => ({ ...DEFAULT_SHOW_INPUT }));
  const [v0Hold, setV0Hold] = useWandLabUiState('show.v0Hold', '0');
  const [v0Delay, setV0Delay] = useWandLabUiState('show.v0Delay', '0');
  const [v1Hex, setV1Hex] = useWandLabUiState('show.v1', '09');
  const [vibe, setVibe] = useWandLabUiState('show.vibe', '');
  const [targetMode, setTargetMode] = useWandLabUiState('show.target', 'everyone');
  const [targetBandId, setTargetBandId] = useWandLabUiState('show.bandId', '');
  const [targetGroup, setTargetGroup] = useWandLabUiState('show.group', '10');
  const [targetParty, setTargetParty] = useWandLabUiState('show.party', '');
  const [targetE4, setTargetE4] = useWandLabUiState('show.e4', '');
  const [partyPrefix, setPartyPrefix] = useWandLabUiState('show.partyPrefix', false);
  const [recipeId, setRecipeId] = useWandLabUiState('show.recipe', '');
  const [customHex, setCustomHex] = useWandLabUiState('show.customHex', '');
  const [draftName, setDraftName] = useState('');
  const [draftLong, setDraftLong] = useState('');
  const [draftAdv, setDraftAdv] = useState('');
  const [importPaste, setImportPaste] = useState('');

  const patchForm = (patch: Partial<ShowBuildInput>) => {
    setForm((prev) => ({ ...prev, ...patch }));
    setRecipeId('');
  };

  const v0 = encodeV0(Number(v0Hold), Number(v0Delay));
  const v1 = parseInt(v1Hex, 16) & 0xff;
  const timing = decodeShowTiming(v0, v1);

  const selectedBand = bands.find((b) => b.id === targetBandId) || null;
  const targetId = bandTargetId(selectedBand);

  const input: ShowBuildInput = {
    ...DEFAULT_SHOW_INPUT,
    ...form,
    showType,
    vibration: vibe === '' ? null : Number(vibe),
    partyProgramPrefix: partyPrefix && targetMode === 'party',
    partyHex: targetParty || selectedBand?.party || '',
    customProgram: showType === 'custom' ? parseHexToBytes(customHex) : (form.customProgram || []),
  };

  const program = buildShowProgram(input);
  const payload = wrapShowPacket({
    marker: autoRotate ? marker : marker,
    cc,
    target: {
      mode: targetMode,
      bandId: targetId,
      group: parseInt(targetGroup, 16) || Number(targetGroup) || 0,
      partyHex: targetParty || selectedBand?.party || '',
      e4IdHex: targetE4,
    },
    v0,
    v1,
    program,
  });

  const budget = packetBudget(payload, program.length, cc !== 'off');
  const wled = closeEnoughWled(showType, program);
  const liveHex = bytesToSpacedHex(payload);
  const fullHex = `83 01 ${liveHex}`;

  const rotateAfterSend = () => {
    if (autoRotate) setMarker(nextMarker(marker));
  };

  const sendPayload = async (bytes: number[], rotate = true) => {
    const ok = await onSend(bytes);
    if (ok && rotate) rotateAfterSend();
    return ok;
  };

  const sendWake = async () => {
    const bytes = buildWakePacket(marker, cc);
    const ok = await sendPayload(bytes);
    if (ok) onStatus(`Sent wake ${bytesToSpacedHex(bytes)}`);
  };

  const sendShowBurst = async () => {
    const ip = (simIp || '').trim();
    if (!ip) { onStatus('Set simulator IP first'); return; }
    if (!payload.length) { onStatus('No bytes to send'); return; }
    try {
      const hex = bytesToHex(payload);
      await startShow(ip, `2000 8301${hex}`);
      onStatus(`Show burst ${payload.length} bytes`);
      rotateAfterSend();
    } catch (e) {
      onStatus(e.message || 'Show failed — is WandSim on WiFi?');
    }
  };

  const applyRecipe = (id: string) => {
    const recipe = SHOW_RECIPES.find((r) => r.id === id);
    if (!recipe) return;
    setRecipeId(id);
    setTargetMode('everyone');
    setCc('off');
    if (recipe.form) {
      const nextType = recipe.form.showType || 'solid';
      setShowType(nextType);
      setForm((prev) => ({ ...prev, ...recipe.form, showType: nextType }));
      if (recipe.form.v0 != null) {
        const hold = [0, 0.5, 1, 2][(recipe.form.v0 >> 6) & 3];
        setV0Hold(String(hold));
        setV0Delay(String((recipe.form.v0 & 0x3f) * 20));
      }
      if (recipe.form.v1 != null) setV1Hex(recipe.form.v1.toString(16).toUpperCase().padStart(2, '0'));
      if (recipe.form.vibration != null) setVibe(String(recipe.form.vibration));
      else setVibe('');
      if (recipe.form.customProgram) setCustomHex(bytesToHex(recipe.form.customProgram));
    }
    onStatus(`Loaded recipe ${recipe.label}`);
  };

  const saveBands = (next: MagicBandPoolEntry[]) => update({ magicBands: next });

  const addBand = () => {
    const longRangeId = parseHexBytes(draftLong, 8);
    const advertisedId = parseHexBytes(draftAdv, 8);
    if (!draftName.trim() && !longRangeId.length && !advertisedId.length) {
      onStatus('Name or an 8-byte ID is required');
      return;
    }
    const entry = normalizeMagicBand({
      id: generateId(),
      name: draftName.trim() || 'Band',
      longRangeId: draftLong,
      advertisedId: draftAdv,
    }, generateId());
    if (!entry) return;
    saveBands([...bands, entry]);
    setDraftName('');
    setDraftLong('');
    setDraftAdv('');
    onStatus(`Added ${entry.name}`);
  };

  const importPool = () => {
    try {
      const parsed = JSON.parse(importPaste);
      const list = Array.isArray(parsed) ? parsed : parsed?.magicBands;
      const next = normalizeMagicBands(list);
      if (!next.length) {
        onStatus('No magicBands found in paste');
        return;
      }
      const byId = new Map(bands.map((b) => [b.id, b]));
      for (const row of next) byId.set(row.id, row);
      saveBands([...byId.values()]);
      setImportPaste('');
      onStatus(`Imported ${next.length} band(s)`);
    } catch {
      onStatus('Import JSON is invalid');
    }
  };

  const sendBandAdmin = async (kind: 'assign' | 'reset' | 'party' | 'clearParty') => {
    let bytes: number[] = [];
    if (kind === 'assign') {
      if (targetId.length !== 8) { onStatus('Pick a pool band with an 8-byte ID'); return; }
      bytes = assignGroupPacket(marker, targetId, parseInt(targetGroup, 16) || Number(targetGroup) || 0);
    } else if (kind === 'reset') {
      bytes = resetGroupsPacket(marker);
    } else if (kind === 'party') {
      const party = targetParty || selectedBand?.party || '';
      bytes = setPartyPacket(marker, targetId.length === 8 ? targetId : null, party);
      if (!bytes.length) { onStatus('Party must be 4 hex bytes'); return; }
    } else {
      bytes = clearPartyPacket(marker, targetId.length === 8 ? targetId : null);
    }
    await sendPayload(bytes);
  };

  let targetHint = '';
  if (targetMode === 'band' && targetId.length !== 8) targetHint = 'Selected band needs longRangeId or advertisedId.';
  else if (targetMode === 'party' && parseHexBytes(targetParty || selectedBand?.party || '', 4).length !== 4) {
    targetHint = 'Party needs 4 bytes. Firmware 40 ignores E6.';
  } else if (targetMode === 'e4' && parseHexBytes(targetE4, 4).length !== 4) {
    targetHint = 'E4 ID must be 4 hex bytes.';
  }

  return (
    <Stack gap="md">
      <Text size="xs" c="dimmed">
        Build MagicBand+ TLV shows from the firmware findings. Marker rotates E0→E3 on each send.
        Load into the byte editor or send through WandSimulator.
      </Text>

      <Accordion multiple defaultValue={['packet', 'show', 'bands']}>
        <Accordion.Item value="packet">
          <Accordion.Control>Packet</Accordion.Control>
          <Accordion.Panel>
            <SimpleGrid cols={{ base: 1, sm: 2 }}>
              <Field label="Marker">
                <SearchableSelect
                  value={marker.toString(16).toUpperCase()}
                  allowEmpty={false}
                  onChange={(v) => setMarker(parseInt(v, 16))}
                  options={['E0', 'E1', 'E2', 'E3'].map((m) => ({ value: m, label: m, searchText: m }))}
                />
              </Field>
              <Field label="Wake">
                <SearchableSelect
                  value={cc}
                  allowEmpty={false}
                  onChange={(v) => setCc(v as CcMode)}
                  options={CC_MODES.map((m) => ({ value: m.id, label: m.label, searchText: m.label }))}
                />
              </Field>
            </SimpleGrid>
            <Checkbox
              label="Auto-rotate marker after each send"
              checked={autoRotate}
              onChange={(e) => setAutoRotate(e.currentTarget.checked)}
              mb="sm"
            />
            <Button size="xs" variant="light" disabled={sending} onClick={sendWake} mb="sm">
              Send wake
            </Button>
            <SimpleGrid cols={{ base: 1, sm: 3 }}>
              <Field label="Hold before fade">
                <SearchableSelect
                  value={v0Hold}
                  allowEmpty={false}
                  onChange={setV0Hold}
                  options={['0', '0.5', '1', '2'].map((v) => ({ value: v, label: `${v} s`, searchText: v }))}
                />
              </Field>
              <Field label="Start delay (ms)">
                <TextInput type="number" min={0} max={1260} step={20} value={v0Delay} onChange={(e) => setV0Delay(e.target.value)} />
              </Field>
              <Field label="v1 timing">
                <SearchableSelect
                  value={v1Hex}
                  allowEmpty={false}
                  onChange={setV1Hex}
                  options={V1_PRESETS.map((p) => ({ value: p.value, label: p.label, searchText: p.label }))}
                />
              </Field>
            </SimpleGrid>
            <Text size="xs" c="dimmed">
              Duration {(timing.durationMs / 1000).toFixed(2)} s
              {timing.special ? ' (v1=00 special)' : ''}
              {` · frame ${timing.frameMs} ms · ${timing.plays} play(s) · fade ${timing.fadeSec} s`}
            </Text>
          </Accordion.Panel>
        </Accordion.Item>

        <Accordion.Item value="show">
          <Accordion.Control>Show</Accordion.Control>
          <Accordion.Panel>
            <Field label="Recipe">
              <SearchableSelect
                value={recipeId}
                allowEmpty
                onChange={(v) => v && applyRecipe(v)}
                placeholder="Load a hardware recipe…"
                options={SHOW_RECIPES.map((r) => ({ value: r.id, label: r.label, searchText: r.label }))}
              />
            </Field>
            <Field label="Show type">
              <SearchableSelect
                value={showType}
                allowEmpty={false}
                onChange={(v) => { setShowType(v as ShowTypeId); setRecipeId(''); }}
                options={SHOW_TYPES.map((t) => ({ value: t.id, label: t.label, searchText: t.label }))}
              />
            </Field>

            {showType === 'solid' && (
              <SimpleGrid cols={{ base: 1, sm: 2 }}>
                <Field label="Palette">
                  <SearchableSelect value={palValue(form.palette)} allowEmpty={false} onChange={(v) => patchForm({ palette: Number(v) })} options={PAL_OPTS} />
                </Field>
                <Field label="LED mask">
                  <SearchableSelect
                    value={form.mask}
                    allowEmpty={false}
                    onChange={(v) => patchForm({ mask: v as LedMaskId })}
                    options={LED_MASKS.map((m) => ({ value: m.id, label: m.label, searchText: m.label }))}
                  />
                </Field>
              </SimpleGrid>
            )}

            {showType === 'dual' && (
              <SimpleGrid cols={{ base: 1, sm: 2 }}>
                <Field label="Center">
                  <SearchableSelect value={palValue(form.dualCenter)} allowEmpty={false} onChange={(v) => patchForm({ dualCenter: Number(v) })} options={PAL_OPTS} />
                </Field>
                <Field label="Ring">
                  <SearchableSelect value={palValue(form.dualRing)} allowEmpty={false} onChange={(v) => patchForm({ dualRing: Number(v) })} options={PAL_OPTS} />
                </Field>
              </SimpleGrid>
            )}

            {showType === 'five' && (
              <SimpleGrid cols={{ base: 1, sm: 2 }}>
                {([
                  ['c', 'Center'],
                  ['tr', 'Top right'],
                  ['br', 'Bottom right'],
                  ['bl', 'Bottom left'],
                  ['tl', 'Top left'],
                ] as const).map(([key, label]) => (
                  <Field key={key} label={label}>
                    <SearchableSelect
                      value={palValue(form.five[key])}
                      allowEmpty={false}
                      onChange={(v) => patchForm({ five: { ...form.five, [key]: Number(v) } })}
                      options={PAL_OPTS}
                    />
                  </Field>
                ))}
              </SimpleGrid>
            )}

            {(showType === 'rgb' || showType === 'breathe') && (
              <RgbFields label="RGB" value={form.rgb} onChange={(rgb) => patchForm({ rgb })} allowFlicker={showType === 'rgb'} />
            )}

            {showType === 'fiveRgb' && (
              <Stack gap="sm">
                {([
                  ['c', 'Center'],
                  ['tr', 'Top right'],
                  ['br', 'Bottom right'],
                  ['bl', 'Bottom left'],
                  ['tl', 'Top left'],
                ] as const).map(([key, label]) => (
                  <RgbFields
                    key={key}
                    label={label}
                    value={form.fiveRgb[key]}
                    onChange={(rgb) => patchForm({ fiveRgb: { ...form.fiveRgb, [key]: rgb } })}
                  />
                ))}
              </Stack>
            )}

            {showType === 'builtin' && (
              <Field label="Built-in">
                <SearchableSelect
                  value={String(form.builtinId)}
                  allowEmpty={false}
                  onChange={(v) => patchForm({ builtinId: Number(v) })}
                  options={BUILTIN_EFFECTS.map((e) => ({ value: String(e.id), label: e.label, searchText: e.label }))}
                />
              </Field>
            )}

            {(showType === 'breathe' || showType === 'crossfade' || showType === 'spin') && (
              <Field label="Cycle (0.2 s steps)">
                <TextInput
                  type="number"
                  min={1}
                  max={255}
                  value={form.periodSteps}
                  onChange={(e) => patchForm({ periodSteps: Math.max(1, Math.min(255, parseInt(e.target.value, 10) || 1)) })}
                />
              </Field>
            )}

            {showType === 'crossfade' && (
              <>
                <RgbFields label="Color A" value={form.fadeA} onChange={(fadeA) => patchForm({ fadeA })} />
                <RgbFields label="Color B" value={form.fadeB} onChange={(fadeB) => patchForm({ fadeB })} />
              </>
            )}

            {showType === 'spin' && (
              <SimpleGrid cols={{ base: 1, sm: 2 }}>
                <Field label="Gradient">
                  <SearchableSelect
                    value={String(form.gradientId)}
                    allowEmpty={false}
                    onChange={(v) => patchForm({ gradientId: Number(v) })}
                    options={GRADIENTS.map((g) => ({ value: String(g.id), label: g.label, searchText: g.label }))}
                  />
                </Field>
                <Field label="Direction">
                  <SearchableSelect
                    value={String(form.spinDir)}
                    allowEmpty={false}
                    onChange={(v) => patchForm({ spinDir: Number(v) as 0x20 | 0x60 })}
                    options={[
                      { value: '32', label: '20 — counter-clockwise', searchText: 'ccw' },
                      { value: '96', label: '60 — clockwise', searchText: 'cw' },
                    ]}
                  />
                </Field>
              </SimpleGrid>
            )}

            {showType === 'twinkle' && (
              <SimpleGrid cols={{ base: 1, sm: 2 }}>
                <Field label="Chance">
                  <TextInput type="number" min={0} max={255} value={form.twinkleChance} onChange={(e) => patchForm({ twinkleChance: parseInt(e.target.value, 10) || 0 })} />
                </Field>
                <Field label="Fade speed">
                  <TextInput type="number" min={0} max={255} value={form.twinkleFade} onChange={(e) => patchForm({ twinkleFade: parseInt(e.target.value, 10) || 0 })} />
                </Field>
              </SimpleGrid>
            )}

            {showType === 'blink' && (
              <SimpleGrid cols={{ base: 1, sm: 2 }}>
                <Field label="Color A">
                  <SearchableSelect value={palValue(form.blinkA)} allowEmpty={false} onChange={(v) => patchForm({ blinkA: Number(v) })} options={PAL_OPTS} />
                </Field>
                <Field label="Color B">
                  <SearchableSelect value={palValue(form.blinkB)} allowEmpty={false} onChange={(v) => patchForm({ blinkB: Number(v) })} options={PAL_OPTS} />
                </Field>
              </SimpleGrid>
            )}

            {showType === 'custom' && (
              <Field label="Program hex">
                <TextInput value={customHex} onChange={(e) => { setCustomHex(e.target.value); setRecipeId(''); }} placeholder="0E F5" />
              </Field>
            )}

            {showType !== 'stop' && showType !== 'fiveRgb' && (
              <Field label="Vibration">
                <SearchableSelect
                  value={vibe}
                  allowEmpty
                  onChange={setVibe}
                  placeholder="None"
                  options={VIBRATION_PATTERNS.map((p) => ({ value: String(p.id), label: p.label, searchText: p.label }))}
                />
              </Field>
            )}
          </Accordion.Panel>
        </Accordion.Item>

        <Accordion.Item value="target">
          <Accordion.Control>Target</Accordion.Control>
          <Accordion.Panel>
            <Field label="Who hears this show">
              <SearchableSelect
                value={targetMode}
                allowEmpty={false}
                onChange={(v) => setTargetMode(v as TargetMode)}
                options={TARGET_MODES.map((t) => ({ value: t.id, label: t.label, searchText: t.label }))}
              />
            </Field>
            {(targetMode === 'band' || targetMode === 'group' || targetMode === 'party') && (
              <Field label="Pool band">
                <SearchableSelect
                  value={targetBandId}
                  allowEmpty
                  onChange={setTargetBandId}
                  placeholder="Pick a band…"
                  options={bands.map((b) => ({
                    value: b.id,
                    label: `${b.name}${b.longRangeId ? ` · ${b.longRangeId}` : b.advertisedId ? ` · ${b.advertisedId}` : ''}`,
                    searchText: `${b.name} ${b.longRangeId} ${b.advertisedId}`,
                  }))}
                />
              </Field>
            )}
            {targetMode === 'group' && (
              <Field label="Group (hex or decimal)">
                <TextInput value={targetGroup} onChange={(e) => setTargetGroup(e.target.value)} />
              </Field>
            )}
            {targetMode === 'party' && (
              <>
                <Field label="Party (4 bytes)">
                  <TextInput value={targetParty} onChange={(e) => setTargetParty(e.target.value)} placeholder="AABBCCDD" />
                </Field>
                <Checkbox
                  label="Address party with E9 op 32 instead of C1 FFFFFFFF"
                  checked={partyPrefix}
                  onChange={(e) => setPartyPrefix(e.currentTarget.checked)}
                  mb="sm"
                />
                <Text size="xs" c="dimmed">Firmware 40 ignores E6 party writes.</Text>
              </>
            )}
            {targetMode === 'e4' && (
              <Field label="E4 ID (4 bytes)">
                <TextInput value={targetE4} onChange={(e) => setTargetE4(e.target.value)} placeholder="AABBCCDD" />
              </Field>
            )}
            {targetHint && <Text size="xs" c="yellow">{targetHint}</Text>}
            <Group gap="xs" wrap="wrap" mt="sm">
              <Button size="compact-sm" variant="default" onClick={() => sendBandAdmin('assign')}>Assign group</Button>
              <Button size="compact-sm" variant="default" onClick={() => sendBandAdmin('reset')}>Reset groups</Button>
              <Button size="compact-sm" variant="default" onClick={() => sendBandAdmin('party')}>Set party</Button>
              <Button size="compact-sm" variant="default" onClick={() => sendBandAdmin('clearParty')}>Clear party</Button>
            </Group>
          </Accordion.Panel>
        </Accordion.Item>

        <Accordion.Item value="bands">
          <Accordion.Control>Bands ({bands.length})</Accordion.Control>
          <Accordion.Panel>
            <Stack gap="sm">
              <SimpleGrid cols={{ base: 1, sm: 3 }}>
                <Field label="Name">
                  <TextInput value={draftName} onChange={(e) => setDraftName(e.target.value)} />
                </Field>
                <Field label="longRangeId (16 hex)">
                  <TextInput value={draftLong} onChange={(e) => setDraftLong(e.target.value)} />
                </Field>
                <Field label="advertisedId (16 hex)">
                  <TextInput value={draftAdv} onChange={(e) => setDraftAdv(e.target.value)} />
                </Field>
              </SimpleGrid>
              <Button variant="default" onClick={addBand}>Add band</Button>
              {bands.map((band) => (
                <Stack key={band.id} gap={4} p="xs" style={{ border: '1px solid var(--border)', borderRadius: 6 }}>
                  <Group justify="space-between">
                    <Text size="sm" fw={600}>{band.name}</Text>
                    <Button size="compact-xs" variant="subtle" color="red" onClick={() => saveBands(bands.filter((b) => b.id !== band.id))}>
                      Forget
                    </Button>
                  </Group>
                  <SimpleGrid cols={{ base: 1, sm: 2 }}>
                    <TextInput
                      label="Name"
                      value={band.name}
                      onChange={(e) => saveBands(bands.map((b) => (b.id === band.id ? { ...b, name: e.target.value } : b)))}
                    />
                    <TextInput
                      label="Group"
                      value={String(band.group)}
                      onChange={(e) => saveBands(bands.map((b) => (b.id === band.id ? { ...b, group: Number(e.target.value) || 0 } : b)))}
                    />
                    <TextInput
                      label="longRangeId"
                      value={band.longRangeId}
                      onChange={(e) => saveBands(bands.map((b) => (b.id === band.id ? { ...b, longRangeId: e.target.value } : b)))}
                    />
                    <TextInput
                      label="advertisedId"
                      value={band.advertisedId}
                      onChange={(e) => saveBands(bands.map((b) => (b.id === band.id ? { ...b, advertisedId: e.target.value } : b)))}
                    />
                    <TextInput
                      label="Party"
                      value={band.party}
                      onChange={(e) => saveBands(bands.map((b) => (b.id === band.id ? { ...b, party: e.target.value } : b)))}
                    />
                    <TextInput
                      label="Notes"
                      value={band.notes}
                      onChange={(e) => saveBands(bands.map((b) => (b.id === band.id ? { ...b, notes: e.target.value } : b)))}
                    />
                  </SimpleGrid>
                </Stack>
              ))}
              <Field label="Import pool JSON (app export or magicBands array)">
                <TextInput value={importPaste} onChange={(e) => setImportPaste(e.target.value)} placeholder='{"magicBands":[...]}' />
              </Field>
              <Button variant="default" onClick={importPool}>Import pool</Button>
            </Stack>
          </Accordion.Panel>
        </Accordion.Item>
      </Accordion>

      <Stack gap={4}>
        <Text size="xs" ff="monospace" style={{ wordBreak: 'break-all' }}>{fullHex}</Text>
        <Text size="xs" c={budget.overProgram || budget.overMfr ? 'red' : 'dimmed'}>
          Program {budget.programLen}/{budget.programLimit} bytes
          {` · manufacturer ${budget.mfrLen}/${budget.mfrLimitFlags} with Flags`}
          {` · close-enough WLED: ${wled}`}
        </Text>
      </Stack>

      <Group gap="xs" wrap="wrap">
        <Button variant="default" onClick={() => onLoadBytes(payload, `show:${showType}`)} style={{ flex: '1 1 140px' }}>
          Load into editor
        </Button>
        <Button onClick={() => sendPayload(payload)} loading={sending} style={{ flex: '1 1 140px' }}>
          Send (/send)
        </Button>
        <Button variant="light" onClick={sendShowBurst} style={{ flex: '1 1 140px' }}>
          Burst (/show 2s)
        </Button>
      </Group>
    </Stack>
  );
}
