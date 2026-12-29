import { useState } from 'react';
import {
  Accordion,
  Button,
  Checkbox,
  Group,
  SimpleGrid,
  Stack,
  Text,
  Textarea,
  TextInput,
} from '@mantine/core';
import { Field } from '../shared/Field';
import { SearchableSelect } from '../shared/SearchableSelect';
import { generateId } from '../../lib/utils';
import { bytesToHex, parseHexToBytes, startShow } from '../../lib/ble/wandSimClient';
import { useWandLabUiState } from '../../lib/ble/wandLabUiState';
import { decodeShowPaste, type DecodedShowPacket } from '../../lib/ble/mbShowDecode';
import { splitShowInstructions } from '../../lib/ble/mbInstructions';
import {
  bandGroupForUnit,
  findBandColorSplit,
} from '../../lib/ble/mbBandGroups';
import { WandLabShowEffectFields } from './WandLabShowEffectFields';
import { WandLabWledFirePanel } from './WandLabWledFirePanel';
import {
  CC_MODES,
  DEFAULT_SHOW_INPUT,
  SHOW_RECIPES,
  SHOW_TYPES,
  TARGET_MODES,
  V1_PRESETS,
  assignGroupPacket,
  bandTargetId,
  buildShowProgramsFromSteps,
  buildWakePacket,
  bytesToSpacedHex,
  clearPartyPacket,
  closeEnoughWled,
  decodeShowTiming,
  defaultColorMode,
  encodeV0,
  nextMarker,
  normalizeMagicBand,
  normalizeMagicBands,
  packetBudget,
  parseHexBytes,
  showProgramTooLong,
  resetGroupsPacket,
  setPartyPacket,
  showStepInput,
  wrapShowPacket,
  type CcMode,
  type MagicBandPoolEntry,
  type ShowBuildInput,
  type TargetMode,
} from '../../lib/ble/mbShowProgram';
import type { AppData, AppDataUpdate } from '../../types/app';

type ShowStepState = ShowBuildInput & { id: string; customHex: string };

function nextMarkerN(prev: number, steps: number) {
  let marker = prev;
  for (let i = 0; i < steps; i += 1) marker = nextMarker(marker);
  return marker;
}

function makeShowStep(partial: Partial<ShowBuildInput> & { id?: string; customHex?: string } = {}): ShowStepState {
  const input = showStepInput(partial);
  return {
    ...input,
    id: partial.id || generateId(),
    customHex: partial.customHex || (input.customProgram?.length ? bytesToHex(input.customProgram) : ''),
  };
}

function normalizeShowSteps(raw: unknown, fallback: ShowStepState): ShowStepState[] {
  if (!Array.isArray(raw) || !raw.length) return [fallback];
  return raw.map((row, index) => {
    const partial = row && typeof row === 'object' ? row as Partial<ShowBuildInput> & { id?: string; customHex?: string } : {};
    return makeShowStep({ ...partial, id: partial.id || `step-${index + 1}` });
  });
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
  const [showTypeRaw, setShowType] = useWandLabUiState('show.type', 'solid');
  const legacyShowType = SHOW_TYPES.some((t) => t.id === showTypeRaw) ? showTypeRaw : 'solid';
  const [form, setForm] = useWandLabUiState('show.form', () => ({ ...DEFAULT_SHOW_INPUT }));
  const [stepsRaw, setStepsRaw] = useWandLabUiState('show.steps', null);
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
  const [decodePaste, setDecodePaste] = useState('');
  const [decodeNotes, setDecodeNotes] = useState<string[]>([]);
  const [decodedPackets, setDecodedPackets] = useState<DecodedShowPacket[]>([]);
  const [bandUnit, setBandUnit] = useState(0);
  const [draftName, setDraftName] = useState('');
  const [draftLong, setDraftLong] = useState('');
  const [draftAdv, setDraftAdv] = useState('');
  const [importPaste, setImportPaste] = useState('');

  const fallbackStep = makeShowStep({
    id: 'legacy-step',
    ...form,
    showType: legacyShowType,
    vibration: vibe === '' ? null : Number(vibe),
    customHex,
    customProgram: legacyShowType === 'custom' ? parseHexToBytes(customHex) : (form.customProgram || []),
  });
  const steps = normalizeShowSteps(stepsRaw, fallbackStep);

  const setSteps = (next: ShowStepState[]) => {
    const safe = next.length ? next : [makeShowStep()];
    setStepsRaw(safe);
    setShowType(safe[0].showType);
    setForm(safe[0]);
    setCustomHex(safe[0].customHex || '');
    setVibe(safe[0].vibration == null ? '' : String(safe[0].vibration));
    setRecipeId('');
  };

  const patchStep = (id: string, patch: Partial<ShowBuildInput> & { customHex?: string }) => {
    setSteps(steps.map((step) => {
      if (step.id !== id) return step;
      const colorEdited = ['palette', 'mask', 'dualCenter', 'dualRing', 'five', 'fiveCount', 'twinkleColor', 'twinkleAltColor', 'twinkleAlternate']
        .some((key) => key in patch);
      const next = makeShowStep({
        ...step,
        ...patch,
        fiveRaw: colorEdited ? [] : (patch.fiveRaw ?? step.fiveRaw),
        twinkleRaw: colorEdited ? [] : (patch.twinkleRaw ?? step.twinkleRaw),
        customHex: patch.customHex ?? step.customHex,
      });
      return { ...next, id: step.id };
    }));
  };

  const v0 = encodeV0(Number(v0Hold), Number(v0Delay));
  const v1 = parseInt(v1Hex, 16) & 0xff;
  const timing = decodeShowTiming(v0, v1);

  const selectedBand = bands.find((b) => b.id === targetBandId) || null;
  const targetId = bandTargetId(selectedBand);

  const partyHex = targetParty || selectedBand?.party || '';
  const stepInputs = steps.map((step) => showStepInput({
    ...step,
    customProgram: (step.showType === 'custom' || step.showType === 'instructions')
      ? parseHexToBytes(step.customHex)
      : (step.customProgram || []),
    partyHex,
  }));
  const programs = buildShowProgramsFromSteps(stepInputs, {
    programLimit: 18,
    partyProgramPrefix: partyPrefix && targetMode === 'party',
    partyHex,
  });
  const tooLong = showProgramTooLong(programs);
  const program = programs[programs.length - 1] || [];
  const showType = steps[steps.length - 1]?.showType || 'solid';
  const target = {
    mode: targetMode,
    bandId: targetId,
    group: parseInt(targetGroup, 16) || Number(targetGroup) || 0,
    partyHex: targetParty || selectedBand?.party || '',
    e4IdHex: targetE4,
  };
  const packets = programs.map((prog, i) => wrapShowPacket({
    marker: programs.length > 1 ? nextMarkerN(marker, i) : marker,
    cc: 'off',
    target,
    v0,
    v1,
    program: prog,
  }));
  const payload = packets[packets.length - 1] || [];
  const budgets = packets.map((pkt, i) => packetBudget(pkt, programs[i].length, false));
  const wled = closeEnoughWled(showType, program);
  const fullHex = packets.map((pkt) => `83 01 ${bytesToSpacedHex(pkt)}`).join('\n');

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
    if (tooLong) { onStatus('Too long, remove a step'); return; }
    if (!packets.length) { onStatus('No bytes to send'); return; }
    try {
      const burstPackets = cc !== 'off' ? [buildWakePacket(marker, cc), ...packets] : packets;
      const body = burstPackets.map((pkt, i) => {
        const hold = i === burstPackets.length - 1 ? 2000 : 1500;
        return `${hold} 8301${bytesToHex(pkt)}`;
      }).join('\n');
      await startShow(ip, body);
      onStatus(packets.length > 1
        ? `Show burst ${packets.length} packets`
        : `Show burst ${payload.length} bytes`);
      if (autoRotate) setMarker(nextMarkerN(marker, packets.length));
    } catch (e) {
      onStatus(e.message || 'Show failed — is WandSim on WiFi?');
    }
  };

  const sendShowPackets = async () => {
    if (tooLong) { onStatus('Too long, remove a step'); return; }
    if (cc !== 'off') {
      const woke = await onSend(buildWakePacket(marker, cc));
      if (!woke) return;
    }
    for (let i = 0; i < packets.length; i += 1) {
      const ok = await onSend(packets[i]);
      if (!ok) return;
    }
    if (autoRotate) setMarker(nextMarkerN(marker, packets.length + (cc !== 'off' ? 1 : 0)));
  };

  const applyRecipe = (id: string) => {
    const recipe = SHOW_RECIPES.find((r) => r.id === id);
    if (!recipe) return;
    setTargetMode('everyone');
    setCc('off');
    if (recipe.form) {
      const nextType = recipe.form.showType || 'solid';
      setSteps([makeShowStep({
        ...recipe.form,
        showType: nextType,
        colorMode: recipe.form.colorMode || defaultColorMode(nextType),
        customHex: recipe.form.customProgram ? bytesToHex(recipe.form.customProgram) : '',
      })]);
      setRecipeId(id);
      if (recipe.form.v0 != null) {
        const hold = [0, 0.5, 1, 2][(recipe.form.v0 >> 6) & 3];
        setV0Hold(String(hold));
        setV0Delay(String((recipe.form.v0 & 0x3f) * 20));
      }
      if (recipe.form.v1 != null) setV1Hex(recipe.form.v1.toString(16).toUpperCase().padStart(2, '0'));
    }
    onStatus(`Loaded recipe ${recipe.label}`);
  };

  const applyDecodedPaste = () => {
    const decoded = decodeShowPaste(decodePaste);
    if (decoded.error) {
      setDecodeNotes([decoded.error]);
      setDecodedPackets([]);
      onStatus(decoded.error);
      return;
    }
    setDecodedPackets(decoded.packets);
    const first = decoded.packets[0];
    if (first?.marker != null) setMarker(first.marker);
    if (first) {
      setCc(first.cc);
      setTargetMode(first.targetMode);
      if (first.group) setTargetGroup(String(first.group));
      if (first.partyHex) setTargetParty(first.partyHex);
      if (first.e4IdHex) setTargetE4(first.e4IdHex);
      setPartyPrefix(first.partyProgramPrefix);
      const hold = [0, 0.5, 1, 2][(first.v0 >> 6) & 3];
      setV0Hold(String(hold));
      setV0Delay(String((first.v0 & 0x3f) * 20));
      setV1Hex(first.v1.toString(16).toUpperCase().padStart(2, '0'));
    }
    setSteps(decoded.steps.map((s) => makeShowStep(s)));
    setDecodeNotes(decoded.notes);
    onStatus(`Decoded ${decoded.steps.length} effect${decoded.steps.length === 1 ? '' : 's'}`);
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
        Wake with CC, send a show for about 2 s, then return to CC so a held show does not replay every 5 s.
        Send the black stop once.
      </Text>

      <Accordion multiple defaultValue={['decode', 'packet', 'show', 'bands']}>
        <Accordion.Item value="decode">
          <Accordion.Control>Decode</Accordion.Control>
          <Accordion.Panel>
            <Field label="Decode hex">
              <Textarea
                minRows={2}
                autosize
                value={decodePaste}
                onChange={(e) => setDecodePaste(e.currentTarget.value)}
                placeholder="Paste one or more packets, with or without 83 01"
              />
            </Field>
            <Button size="xs" variant="light" onClick={applyDecodedPaste} mb="sm">
              Decode into builder
            </Button>
            {decodeNotes.length > 0 && (
              <Stack gap={2} mb="sm">
                {decodeNotes.map((note) => (
                  <Text key={note} size="xs" c="dimmed">{note}</Text>
                ))}
              </Stack>
            )}
            {decodedPackets.map((pkt, pktIndex) => {
              const split = findBandColorSplit(pkt.program);
              const chosen = bandGroupForUnit(split, bandUnit);
              return (
              <Stack key={`decoded-${pktIndex}`} gap={4} mb="sm">
                {split && (
                  <Field label="Band group">
                    <SearchableSelect
                      value={String(chosen?.index ?? 0)}
                      allowEmpty={false}
                      onChange={(v) => {
                        const group = split.groups[Number(v)] || split.groups[0];
                        if (group) setBandUnit(group.from);
                      }}
                      options={split.groups.map((g) => ({
                        value: String(g.index),
                        label: `Group ${g.index}: ${g.name} (unit ${g.from}–${g.to})`,
                        searchText: `${g.name} ${g.from} ${g.to}`,
                      }))}
                    />
                  </Field>
                )}
                {pkt.sentence && <Text size="sm">{pkt.sentence}{chosen ? ` Band group ${chosen.index}: ${chosen.name}.` : ''}</Text>}
                <Text size="xs" c="dimmed">
                  Timing v0 {pkt.v0.toString(16).toUpperCase().padStart(2, '0')} · v1 {pkt.v1.toString(16).toUpperCase().padStart(2, '0')}
                  {` · ${(decodeShowTiming(pkt.v0, pkt.v1).durationMs / 1000).toFixed(1)} s`}
                </Text>
                {pkt.instructions.map((ins) => (
                  <Text key={`${pktIndex}-${ins.offset}`} size="xs" ff="monospace">
                    {ins.hex} · {ins.kind} · {ins.label}
                  </Text>
                ))}
              </Stack>
              );
            })}
          </Accordion.Panel>
        </Accordion.Item>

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
                  options={[
                    ...V1_PRESETS.map((p) => ({ value: p.value, label: p.label, searchText: p.label })),
                    ...(V1_PRESETS.some((p) => p.value === v1Hex) ? [] : [{ value: v1Hex, label: `${v1Hex} captured`, searchText: v1Hex }]),
                  ]}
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
            {steps.some((s) => s.showType === 'instructions') && steps.map((step) => (
              step.showType === 'instructions' ? (
                <Stack key={`ins-${step.id}`} gap={2} mb="sm">
                  {splitShowInstructions(parseHexToBytes(step.customHex)).map((ins) => (
                    <Text key={`${step.id}-${ins.offset}`} size="xs" ff="monospace">
                      {ins.hex} · {ins.label}
                    </Text>
                  ))}
                </Stack>
              ) : null
            ))}
            <Field label="Recipe">
              <SearchableSelect
                value={recipeId}
                allowEmpty
                onChange={(v) => v && applyRecipe(v)}
                placeholder="Load a hardware recipe…"
                options={SHOW_RECIPES.map((r) => ({ value: r.id, label: r.label, searchText: r.label }))}
              />
            </Field>
            <Text size="xs" c="dimmed" mb="sm">
              Effects run in order inside one program. A later effect waits 1.0 s so it does not overwrite the one before it. If the program is longer than 18 bytes, Send stays blocked.
            </Text>
            {steps.map((step, index) => (
              <Stack key={step.id} gap="sm" p="sm" mb="sm" style={{ border: '1px solid var(--border)', borderRadius: 6 }}>
                <Group justify="space-between">
                  <Text size="sm" fw={600}>Effect {index + 1}</Text>
                  <Group gap={4}>
                    <Button size="compact-xs" variant="default" disabled={index === 0} onClick={() => {
                      const next = [...steps];
                      [next[index - 1], next[index]] = [next[index], next[index - 1]];
                      setSteps(next);
                    }}>Up</Button>
                    <Button size="compact-xs" variant="default" disabled={index === steps.length - 1} onClick={() => {
                      const next = [...steps];
                      [next[index + 1], next[index]] = [next[index], next[index + 1]];
                      setSteps(next);
                    }}>Down</Button>
                    <Button size="compact-xs" variant="subtle" color="red" disabled={steps.length === 1} onClick={() => setSteps(steps.filter((s) => s.id !== step.id))}>
                      Remove
                    </Button>
                  </Group>
                </Group>
                <WandLabShowEffectFields
                  form={step}
                  customHex={step.customHex}
                  onChange={(patch) => patchStep(step.id, patch)}
                  onCustomHex={(hex) => patchStep(step.id, { customHex: hex, customProgram: parseHexToBytes(hex) })}
                />
              </Stack>
            ))}
            <Button size="xs" variant="default" onClick={() => setSteps([...steps, makeShowStep({ showType: 'solid', waitBeforeMs: 1000 })])}>
              Add effect
            </Button>
            {(() => {
              const split = findBandColorSplit(program);
              const chosen = bandGroupForUnit(split, bandUnit);
              if (!split) return null;
              return (
                <Stack gap={4} mt="sm">
                  <Field label="Band group">
                    <SearchableSelect
                      value={String(chosen?.index ?? 0)}
                      allowEmpty={false}
                      onChange={(v) => {
                        const group = split.groups[Number(v)] || split.groups[0];
                        if (group) setBandUnit(group.from);
                      }}
                      options={split.groups.map((g) => ({
                        value: String(g.index),
                        label: `Group ${g.index}: ${g.name} (unit ${g.from}–${g.to})`,
                        searchText: `${g.name} ${g.from} ${g.to}`,
                      }))}
                    />
                  </Field>
                  <Text size="sm">{split.sentence}{chosen ? ` Band group ${chosen.index}: ${chosen.name}.` : ''}</Text>
                </Stack>
              );
            })()}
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
        <Text size="xs" ff="monospace" style={{ wordBreak: 'break-all', whiteSpace: 'pre-wrap' }}>{fullHex}</Text>
        {budgets.map((b, i) => (
          <Text key={i} size="xs" c={b.overProgram || b.overMfr ? 'red' : 'dimmed'}>
            {budgets.length > 1 ? `${programs[i]?.[0] === 0x28 ? 'Setup' : `Packet ${i + 1}`} · ` : ''}
            Program {b.programLen}/{b.programLimit} bytes
            {` · manufacturer ${b.mfrLen}/${b.mfrLimitFlags} with Flags`}
            {i === budgets.length - 1 ? ` · close-enough WLED: ${wled}` : ''}
          </Text>
        ))}
      </Stack>

      <WandLabWledFirePanel
        packetHex={fullHex}
        mapping={data.mbMapping}
        presets={data.presets}
      />

      <Group gap="xs" wrap="wrap">
        <Button variant="default" onClick={() => onLoadBytes(payload, `show:${showType}`)} style={{ flex: '1 1 140px' }}>
          Load into editor
        </Button>
        {tooLong && (
          <Text size="xs" c="red">Too long, remove a step</Text>
        )}
        <Button onClick={() => sendShowPackets()} loading={sending} disabled={tooLong} style={{ flex: '1 1 140px' }}>
          Send (/send)
        </Button>
        <Button variant="light" onClick={sendShowBurst} disabled={tooLong} style={{ flex: '1 1 140px' }}>
          Burst (/show 2s)
        </Button>
      </Group>
    </Stack>
  );
}
