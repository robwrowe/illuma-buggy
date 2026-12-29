import { useState } from 'react';
import {
  Checkbox,
  Group,
  Paper,
  SegmentedControl,
  SimpleGrid,
  Slider,
  Stack,
  Switch,
  Text,
  TextInput,
} from '@mantine/core';
import { SearchableSelect } from '../shared/SearchableSelect';
import { SwatchColorPicker } from '../shared/SwatchColorPicker';
import { AppButton } from '../shared/styles';
import {
  applyRuleEffectLookToAll,
  applySegmentOverrideToAll,
  createEmptyRuleEffect,
  createEmptySegmentOverride,
  extractDrivenKeysForSegment,
  getGlobalSegmentOverrideTemplate,
  normalizeSegmentOverrides,
  normalizeSegmentSourceMode,
  patchGlobalSegmentProp,
  RULE_EFFECT_LOOK_PROPS,
  segmentDisplayName,
  SEG_OVERRIDE_CUSTOM_BOOL,
  SEG_OVERRIDE_CUSTOM_NUM,
  SEG_OVERRIDE_FLIP_PROPS,
} from '../../lib/ble/mbMapping';
import { BLEND_MODE_SELECT_OPTS } from '../../lib/ble/mbConstants';

const MODE_OPTS = [
  { label: 'Default', value: 'default' },
  { label: 'Stored', value: 'stored' },
  { label: 'Custom', value: 'custom' },
];

const FLIP_OPTS = [
  { label: 'Inherit', value: 'inherit' },
  { label: 'On', value: 'on' },
  { label: 'Off', value: 'off' },
];

function flipUiValue(entry) {
  if (entry?.mode === 'custom' && entry.value === true) return 'on';
  if (entry?.mode === 'custom' && entry.value === false) return 'off';
  return 'inherit';
}

function flipEntryFromUi(ui) {
  if (ui === 'on') return { mode: 'custom', value: true };
  if (ui === 'off') return { mode: 'custom', value: false };
  return { mode: 'stored' };
}

const PROP_COLS = [
  { key: 'fx', label: 'Effect' },
  { key: 'pal', label: 'Palette' },
  { key: 'sx', label: 'Speed' },
  { key: 'ix', label: 'Intensity' },
  { key: 'c1', label: 'Custom 1' },
  { key: 'c2', label: 'Custom 2' },
  { key: 'c3', label: 'Custom 3' },
  { key: 'o1', label: 'Option 1' },
  { key: 'o2', label: 'Option 2' },
  { key: 'o3', label: 'Option 3' },
  { key: 'blend', label: 'Blend' },
  { key: 'colors.0', label: 'Color 1', colorSlot: 0 },
  { key: 'colors.1', label: 'Color 2', colorSlot: 1 },
  { key: 'colors.2', label: 'Color 3', colorSlot: 2 },
];

function getPropEntry(ov, key) {
  if (key.startsWith('colors.')) {
    const slot = Number(key.slice(7));
    return ov?.colors?.[slot] || { mode: 'stored' };
  }
  return ov?.[key] || { mode: 'stored' };
}

function setPropEntry(ov, key, entry) {
  const next = { ...createEmptySegmentOverride(), ...ov };
  if (key.startsWith('colors.')) {
    const slot = Number(key.slice(7));
    const colors = [
      ...(next.colors || [{ mode: 'stored' }, { mode: 'stored' }, { mode: 'stored' }]),
    ];
    colors[slot] = entry;
    next.colors = colors;
  } else {
    next[key] = entry;
  }
  return next;
}

function lookPropEqual(a, b) {
  const am = a?.mode || 'stored';
  const bm = b?.mode || 'stored';
  if (am !== bm) return false;
  if (am === 'custom') return JSON.stringify(a?.value ?? null) === JSON.stringify(b?.value ?? null);
  if (am === 'swatch') return (a?.swatchId || '') === (b?.swatchId || '');
  return true;
}

function segmentLooksLikeTemplate(ov, template) {
  const left = { ...createEmptySegmentOverride(), ...(ov || {}) };
  const right = { ...createEmptySegmentOverride(), ...(template || {}) };
  for (const col of PROP_COLS) {
    if (!lookPropEqual(getPropEntry(left, col.key), getPropEntry(right, col.key))) return false;
  }
  return true;
}

function customSeedValue(propKey, storedSeg, colorSlot) {
  if (propKey === 'fx') return storedSeg?.fx >= 0 ? storedSeg.fx : 0;
  if (propKey === 'pal') return storedSeg?.pal >= 0 ? storedSeg.pal : 0;
  if (propKey === 'sx') return storedSeg?.sx ?? 128;
  if (propKey === 'ix') return storedSeg?.ix ?? 128;
  if (propKey === 'blend') return storedSeg?.blend || 'top';
  if (SEG_OVERRIDE_CUSTOM_NUM[propKey]) {
    const meta = SEG_OVERRIDE_CUSTOM_NUM[propKey];
    const raw = storedSeg?.[propKey];
    return Number.isFinite(raw)
      ? Math.min(meta.max, Math.max(meta.min, Math.round(raw)))
      : meta.def;
  }
  if (SEG_OVERRIDE_CUSTOM_BOOL[propKey]) {
    return typeof storedSeg?.[propKey] === 'boolean'
      ? storedSeg[propKey]
      : SEG_OVERRIDE_CUSTOM_BOOL[propKey].def;
  }
  if (colorSlot !== undefined) return storedSeg?.colors?.[colorSlot] || '#ffffff';
  return 0;
}

function storedHint(propKey, storedSeg, colorSlot) {
  if (propKey === 'fx') return storedSeg?.fx >= 0 ? ` · fx ${storedSeg.fx}` : ' · Solid';
  if (propKey === 'pal') return storedSeg?.pal >= 0 ? ` · pal ${storedSeg.pal}` : ' · —';
  if (propKey === 'sx') return ` · ${storedSeg?.sx ?? 128}`;
  if (propKey === 'ix') return ` · ${storedSeg?.ix ?? 128}`;
  if (propKey === 'blend') return ` · ${storedSeg?.blend || 'top'}`;
  if (SEG_OVERRIDE_CUSTOM_NUM[propKey]) {
    return Number.isFinite(storedSeg?.[propKey]) ? ` · ${storedSeg[propKey]}` : ' · —';
  }
  if (SEG_OVERRIDE_CUSTOM_BOOL[propKey]) {
    return typeof storedSeg?.[propKey] === 'boolean'
      ? ` · ${storedSeg[propKey] ? 'on' : 'off'}`
      : ' · —';
  }
  if (colorSlot !== undefined) {
    return storedSeg?.colors?.[colorSlot] ? ` · ${storedSeg.colors[colorSlot]}` : ' · —';
  }
  return '';
}

function PropValueWidgets({
  propKey,
  colorSlot,
  entry,
  effectOptions,
  paletteOptions,
  colorLibrary,
  onSaveToLibrary,
  onChange,
}) {
  const fxOpts = (effectOptions || []).map((e) => ({
    value: String(e.id),
    label: e.name,
    searchText: `${e.id} ${e.name}`,
  }));
  const palOpts = (paletteOptions || []).map((p) => ({
    value: String(p.id),
    label: p.name,
    searchText: `${p.id} ${p.name}`,
  }));
  const swatchValue = (() => {
    if (entry?.mode === 'swatch') return { mode: 'swatch', swatchId: entry.swatchId };
    if (entry?.mode === 'custom') return { mode: 'custom', value: entry?.value || '#ffffff' };
    return null;
  })();

  return (
    <>
      {propKey === 'fx' && (
        <SearchableSelect
          size="xs"
          value={entry?.value !== undefined && entry.value !== null ? String(entry.value) : ''}
          onChange={(v) =>
            onChange({ mode: 'custom', value: v === '' ? 0 : parseInt(String(v), 10) })
          }
          options={fxOpts}
          placeholder="Effect"
          allowEmpty
        />
      )}
      {propKey === 'pal' && (
        <SearchableSelect
          size="xs"
          value={entry?.value !== undefined && entry.value !== null ? String(entry.value) : ''}
          onChange={(v) =>
            onChange({ mode: 'custom', value: v === '' ? 0 : parseInt(String(v), 10) })
          }
          options={palOpts}
          placeholder="Palette"
          allowEmpty
        />
      )}
      {(propKey === 'sx' || propKey === 'ix') && (
        <Slider
          size="xs"
          min={0}
          max={255}
          value={Number.isFinite(entry?.value) ? entry.value : 128}
          onChange={(v) => onChange({ mode: 'custom', value: v })}
        />
      )}
      {SEG_OVERRIDE_CUSTOM_NUM[propKey] && (
        <Stack gap={2}>
          <Slider
            size="xs"
            min={SEG_OVERRIDE_CUSTOM_NUM[propKey].min}
            max={SEG_OVERRIDE_CUSTOM_NUM[propKey].max}
            value={
              Number.isFinite(entry?.value) ? entry.value : SEG_OVERRIDE_CUSTOM_NUM[propKey].def
            }
            onChange={(v) => onChange({ mode: 'custom', value: v })}
          />
          <Text size="xs" c="dimmed" ff="monospace">
            {Number.isFinite(entry?.value) ? entry.value : SEG_OVERRIDE_CUSTOM_NUM[propKey].def}
            {propKey === 'c3' ? ' / 31' : ' / 255'}
          </Text>
        </Stack>
      )}
      {SEG_OVERRIDE_CUSTOM_BOOL[propKey] && (
        <Checkbox
          size="xs"
          label={entry?.value ? 'on' : 'off'}
          checked={!!entry?.value}
          onChange={(e) => onChange({ mode: 'custom', value: e.target.checked })}
        />
      )}
      {propKey === 'blend' && (
        <SearchableSelect
          size="xs"
          value={entry?.value || 'top'}
          onChange={(blend) => onChange({ mode: 'custom', value: blend })}
          options={BLEND_MODE_SELECT_OPTS}
          allowEmpty={false}
        />
      )}
      {colorSlot !== undefined && colorLibrary != null && (
        <SwatchColorPicker
          value={swatchValue}
          colorLibrary={colorLibrary}
          onSaveToLibrary={onSaveToLibrary}
          onChange={(ref) => {
            if (!ref) {
              onChange({ mode: 'custom', value: '' });
            } else if (ref.mode === 'swatch') {
              onChange({ mode: 'swatch', swatchId: ref.swatchId });
            } else {
              onChange({ mode: 'custom', value: ref.value });
            }
          }}
        />
      )}
      {colorSlot !== undefined && colorLibrary == null && (
        <Group gap={4} wrap="nowrap">
          <div
            style={{
              width: 18,
              height: 18,
              borderRadius: 3,
              flexShrink: 0,
              background: entry?.value || 'transparent',
              border: '1px solid var(--border)',
            }}
          />
          <TextInput
            size="xs"
            value={entry?.value || ''}
            placeholder="#rrggbb"
            onChange={(e) => {
              const raw = e.target.value.trim();
              if (!raw) {
                onChange({ mode: 'custom', value: '' });
              } else if (/^#?[0-9a-fA-F]{6}$/.test(raw)) {
                const hex = `#${raw.replace(/^#/, '').toLowerCase()}`;
                onChange({ mode: 'custom', value: hex });
              }
            }}
            styles={{ input: { fontFamily: 'monospace', fontSize: 11 } }}
          />
        </Group>
      )}
    </>
  );
}

function PropCell({
  propKey,
  label,
  colorSlot = undefined,
  entry,
  extracted,
  storedSeg,
  effectOptions,
  paletteOptions,
  colorLibrary,
  onSaveToLibrary,
  onChange,
}) {
  const mode = extracted ? 'extract' : entry?.mode || 'stored';
  const displayMode = mode === 'swatch' ? 'custom' : mode;

  if (extracted) {
    return (
      <Stack gap={2}>
        <Text size="xs" fw={600} c="dimmed">
          {label}
        </Text>
        <Text size="xs" c="violet">
          Extracted
        </Text>
        <Text size="xs" c="dimmed">
          set via extract target
        </Text>
      </Stack>
    );
  }

  const setMode = (nextMode) => {
    if (nextMode === 'custom') {
      onChange({ mode: 'custom', value: customSeedValue(propKey, storedSeg, colorSlot) });
    } else {
      onChange({ mode: nextMode });
    }
  };

  return (
    <Stack gap={4}>
      <Text size="xs" fw={600} c="dimmed">
        {label}
      </Text>
      <SegmentedControl
        size="xs"
        fullWidth
        value={displayMode === 'extract' ? 'stored' : displayMode}
        onChange={setMode}
        data={MODE_OPTS}
        styles={{ root: { flexWrap: 'wrap' }, label: { fontSize: 10, paddingInline: 4 } }}
      />
      {displayMode === 'custom' && (
        <PropValueWidgets
          propKey={propKey}
          colorSlot={colorSlot}
          entry={entry}
          effectOptions={effectOptions}
          paletteOptions={paletteOptions}
          colorLibrary={colorLibrary}
          onSaveToLibrary={onSaveToLibrary}
          onChange={onChange}
        />
      )}
      {mode === 'stored' && (
        <Text size="xs" c="dimmed">
          map
          {storedHint(propKey, storedSeg, colorSlot)}
        </Text>
      )}
      {mode === 'default' && (
        <Text size="xs" c="dimmed">
          {SEG_OVERRIDE_CUSTOM_NUM[propKey]
            ? `default ${SEG_OVERRIDE_CUSTOM_NUM[propKey].def}`
            : SEG_OVERRIDE_CUSTOM_BOOL[propKey]
              ? 'default off'
              : 'rule.effect / Solid'}
        </Text>
      )}
    </Stack>
  );
}

function GlobalPropCell({
  propKey,
  label,
  colorSlot = undefined,
  entry,
  extracted,
  storedSeg,
  defaultLabel,
  allowDefault,
  effectOptions,
  paletteOptions,
  colorLibrary,
  onSaveToLibrary,
  onChange,
}) {
  const mode = extracted ? 'extract' : entry?.mode || 'stored';
  const displayMode = mode === 'swatch' ? 'custom' : mode;
  const sourceOpts = [
    { value: 'stored', label: 'Map stored', searchText: 'stored map' },
    ...(allowDefault
      ? [{ value: 'default', label: defaultLabel, searchText: `default ${defaultLabel}` }]
      : []),
    { value: 'custom', label: 'Custom', searchText: 'custom' },
  ];

  if (extracted) {
    return (
      <Stack gap={2}>
        <Text size="xs" fw={600} c="dimmed">
          {label}
        </Text>
        <Text size="xs" c="violet">
          Extracted
        </Text>
        <Text size="xs" c="dimmed">
          set via extract target
        </Text>
      </Stack>
    );
  }

  const setSource = (nextMode) => {
    if (nextMode === 'custom') {
      onChange({ mode: 'custom', value: customSeedValue(propKey, storedSeg, colorSlot) });
    } else {
      onChange({ mode: nextMode });
    }
  };

  return (
    <Stack gap={4}>
      <Text size="xs" fw={600} c="dimmed">
        {label}
      </Text>
      <SearchableSelect
        size="xs"
        value={displayMode === 'extract' ? 'stored' : displayMode}
        onChange={setSource}
        options={sourceOpts}
        allowEmpty={false}
      />
      {displayMode === 'custom' && (
        <PropValueWidgets
          propKey={propKey}
          colorSlot={colorSlot}
          entry={entry}
          effectOptions={effectOptions}
          paletteOptions={paletteOptions}
          colorLibrary={colorLibrary}
          onSaveToLibrary={onSaveToLibrary}
          onChange={onChange}
        />
      )}
      {mode === 'stored' && (
        <Text size="xs" c="dimmed">
          map
          {storedHint(propKey, storedSeg, colorSlot)}
        </Text>
      )}
      {mode === 'default' && (
        <Text size="xs" c="dimmed">
          {RULE_EFFECT_LOOK_PROPS.includes(propKey)
            ? defaultLabel
            : SEG_OVERRIDE_CUSTOM_NUM[propKey]
              ? `default ${SEG_OVERRIDE_CUSTOM_NUM[propKey].def}`
              : SEG_OVERRIDE_CUSTOM_BOOL[propKey]
                ? 'default off'
                : defaultLabel}
        </Text>
      )}
    </Stack>
  );
}

function effectSelectValue(effect, magicband) {
  const offset = Number(effect?.mbFxOffset);
  const firstFx = Number(magicband?.firstFx);
  if (Number.isFinite(offset) && offset >= 0 && Number.isFinite(firstFx) && firstFx >= 0) {
    return String(Math.round(firstFx) + Math.round(offset));
  }
  return effect?.fx >= 0 ? String(effect.fx) : '';
}

function nextEffectFromFx(effect, raw, magicband) {
  const id = raw === '' ? -1 : parseInt(String(raw), 10);
  const firstFx = Number(magicband?.firstFx);
  const offset = Number.isFinite(firstFx) && id >= firstFx && id <= firstFx + 10
    ? id - firstFx
    : -1;
  const next = { ...effect, fx: offset >= 0 ? -1 : id };
  if (offset >= 0) next.mbFxOffset = offset;
  else delete next.mbFxOffset;
  return next;
}

function nextEffectFromPal(effect, raw, magicband) {
  const id = raw === '' ? -1 : parseInt(String(raw), 10);
  const mbPal = Number(magicband?.pal);
  const next = { ...effect, pal: id };
  if (Number.isFinite(mbPal) && id === mbPal) next.mbPalette = true;
  else delete next.mbPalette;
  return next;
}

/** Shared fx/pal/sx/ix editor bound to `rule.effect`. */
export function RuleEffectLookEditor({
  effect,
  effectOptions = [],
  paletteOptions = [],
  magicband = null,
  onChange,
  showEnable = true,
}) {
  const look = effect || createEmptyRuleEffect();
  const fxOpts = (effectOptions || []).map((e) => ({
    value: String(e.id),
    label: e.name,
    searchText: `${e.id} ${e.name}`,
  }));
  const palOpts = (paletteOptions || []).map((p) => ({
    value: String(p.id),
    label: p.name,
    searchText: `${p.id} ${p.name}`,
  }));

  return (
    <Stack gap="xs">
      {showEnable && (
        <Checkbox
          label="Set a rule effect"
          checked={!!look.enabled}
          onChange={(e) => onChange({ ...look, enabled: e.target.checked })}
        />
      )}
      {look.enabled && (
        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xs">
          <SearchableSelect
            label="Effect"
            size="xs"
            flex={1}
            value={effectSelectValue(look, magicband)}
            onChange={(v) => onChange(nextEffectFromFx(look, v, magicband))}
            options={fxOpts}
            placeholder="(Solid)"
            allowEmpty
          />
          <SearchableSelect
            label="Palette"
            size="xs"
            flex={1}
            value={look.mbPalette && Number(magicband?.pal) >= 0
              ? String(magicband.pal)
              : (look.pal >= 0 ? String(look.pal) : '')}
            onChange={(v) => onChange(nextEffectFromPal(look, v, magicband))}
            options={palOpts}
            placeholder="(none)"
            allowEmpty
          />
          <Slider
            label={(val) => `Speed (${val})`}
            size="md"
            flex={1}
            min={0}
            max={255}
            value={look.sx ?? 128}
            onChange={(v) => onChange({ ...look, sx: v })}
          />
          <Slider
            label={(val) => `Intensity (${val})`}
            size="md"
            flex={1}
            min={0}
            max={255}
            value={look.ix ?? 128}
            onChange={(v) => onChange({ ...look, ix: v })}
          />
        </SimpleGrid>
      )}
    </Stack>
  );
}

function SegmentOverrideRow({
  seg,
  ov,
  driven,
  template,
  otherSegments,
  effectOptions,
  paletteOptions,
  colorLibrary,
  onSaveToLibrary,
  onChangeOv,
}) {
  const matches = segmentLooksLikeTemplate(ov, template);
  const [open, setOpen] = useState(!matches);
  const copyOpts = (otherSegments || []).map((s) => ({
    value: s.id,
    label: segmentDisplayName(s),
    searchText: `${s.name || ''} ${s.id}`,
  }));

  return (
    <Paper p="xs" withBorder bg="var(--bg)">
      <Group justify="space-between" mb={open ? 'xs' : 0} wrap="wrap" gap="xs">
        <Group gap="xs">
          <AppButton size="compact-xs" variant="default" onClick={() => setOpen((v) => !v)}>
            {open ? '▾' : '▸'}
          </AppButton>
          <Text size="xs" fw={700} ff={seg.name?.trim() ? undefined : 'monospace'}>
            {segmentDisplayName(seg)}
            <Text span size="xs" c="dimmed" ff="monospace">
              {' '}
              · {seg.start}-{seg.stop}
            </Text>
          </Text>
          {!open && (
            <Text size="xs" c="dimmed">
              {matches ? 'same as all-segments look' : 'differs from all-segments look'}
            </Text>
          )}
        </Group>
      </Group>
      {open && (
        <Stack gap="sm">
          <Group gap="xs" wrap="wrap">
            <AppButton
              size="compact-xs"
              variant="default"
              onClick={() => {
                const next = { ...createEmptySegmentOverride(), ...template };
                SEG_OVERRIDE_FLIP_PROPS.forEach((key) => {
                  next[key] = ov?.[key] ? { ...ov[key] } : { mode: 'stored' };
                });
                onChangeOv(next);
              }}
            >
              Reset to all-segments look
            </AppButton>
            {copyOpts.length > 0 && (
              <SearchableSelect
                size="xs"
                w={180}
                value=""
                placeholder="Copy from segment"
                options={copyOpts}
                allowEmpty
                onChange={(id) => {
                  const src = otherSegments.find((s) => s.id === id);
                  if (!src) return;
                  onChangeOv({
                    ...createEmptySegmentOverride(),
                    ...(src._ov || {}),
                  });
                }}
              />
            )}
          </Group>
          <SimpleGrid cols={{ base: 1, sm: 2, md: 4 }} spacing="sm">
            {PROP_COLS.map((col) => {
              const extracted = driven.has(col.key);
              const entry = getPropEntry(ov, col.key);
              return (
                <PropCell
                  key={col.key}
                  propKey={col.key}
                  label={col.label}
                  colorSlot={(col as any).colorSlot}
                  entry={entry}
                  extracted={extracted}
                  storedSeg={seg}
                  effectOptions={effectOptions}
                  paletteOptions={paletteOptions}
                  colorLibrary={colorLibrary}
                  onSaveToLibrary={onSaveToLibrary}
                  onChange={(nextEntry) => {
                    if (extracted) return;
                    onChangeOv(setPropEntry(ov, col.key, nextEntry));
                  }}
                />
              );
            })}
            {SEG_OVERRIDE_FLIP_PROPS.map((key) => {
              const label = key === 'rev' ? 'Reverse' : 'Mirror';
              const inherited = !!seg?.[key];
              return (
                <Stack key={key} gap={4}>
                  <Text size="xs" fw={600} c="dimmed">
                    {label}
                  </Text>
                  <SegmentedControl
                    size="xs"
                    fullWidth
                    value={flipUiValue(ov?.[key])}
                    onChange={(ui) => onChangeOv(setPropEntry(ov, key, flipEntryFromUi(ui)))}
                    data={FLIP_OPTS}
                    styles={{ label: { fontSize: 10, paddingInline: 4 } }}
                  />
                  <Text size="xs" c="dimmed">
                    map: {inherited ? 'on' : 'off'}
                  </Text>
                </Stack>
              );
            })}
          </SimpleGrid>
        </Stack>
      )}
    </Paper>
  );
}

/**
 * Segment property sources for a rule or preset.
 * Same look on all segments: one compact grid replicated to every map segment.
 * Per-segment overrides: expandable row per segment.
 */
export function SegmentOverrideTable({
  segments = [],
  segmentOverrides = {},
  segmentSourceMode = 'global',
  extracts = [],
  effectOptions = [],
  paletteOptions = [],
  colorLibrary = undefined,
  onSaveToLibrary = undefined,
  onChange,
  headerActions = null,
  ruleEffect = undefined,
  magicband = null,
  onRuleEffectChange = undefined,
  hideLookFields = false,
}) {
  const [open, setOpen] = useState(true);
  const overrides = normalizeSegmentOverrides(segmentOverrides);
  const sourceMode = normalizeSegmentSourceMode(segmentSourceMode);
  const isPresetLook = !onRuleEffectChange;
  const defaultLabel = isPresetLook ? 'Preset look' : 'Rule effect';

  if (!segments.length) return null;

  const emit = (patch) => {
    onChange({
      segmentSourceMode: sourceMode,
      segmentOverrides: overrides,
      ...patch,
    });
  };

  const setSegOverride = (segId, nextOv) => {
    emit({
      segmentOverrides: normalizeSegmentOverrides({ ...overrides, [segId]: nextOv }),
    });
  };

  const setPerSegment = (on) => {
    if (!on) {
      const template = getGlobalSegmentOverrideTemplate(segments, overrides);
      emit({
        segmentSourceMode: 'global',
        segmentOverrides: applySegmentOverrideToAll(segments, template, overrides),
      });
      return;
    }
    emit({ segmentSourceMode: 'perSegment' });
  };

  const template = getGlobalSegmentOverrideTemplate(segments, overrides);
  const storedHint = segments[0];
  const globalDriven = (() => {
    const keys = new Set();
    segments.forEach((seg) => {
      extractDrivenKeysForSegment(extracts, seg.id, seg.maskAssignment || '').forEach((k) =>
        keys.add(k),
      );
    });
    return keys;
  })();

  const bindRuleEffect = !!onRuleEffectChange && !hideLookFields;
  const lookCols = hideLookFields
    ? PROP_COLS.filter((col) => !RULE_EFFECT_LOOK_PROPS.includes(col.key))
    : PROP_COLS;

  const applyRuleEffect = (nextEffect) => {
    const wasEnabled = !!ruleEffect?.enabled;
    const patch: Record<string, unknown> = { effect: nextEffect };
    if (nextEffect?.enabled && !wasEnabled) {
      patch.segmentOverrides = applyRuleEffectLookToAll(segments, overrides);
    }
    emit(patch);
  };

  return (
    <Paper p="sm" withBorder bg="var(--surface2)">
      <Group justify="space-between" mb={open ? 'xs' : 0} wrap="wrap" gap="xs">
        <Group gap="xs">
          <AppButton size="compact-xs" variant="default" onClick={() => setOpen((v) => !v)}>
            {open ? '▾' : '▸'}
          </AppButton>
          <Text size="sm" fw={700}>
            Segment look
          </Text>
          {!open && (
            <Text size="xs" c="dimmed">
              {sourceMode === 'global' ? 'all segments' : 'overrides'}
              {' · '}
              {segments.length} segment{segments.length === 1 ? '' : 's'}
            </Text>
          )}
        </Group>
        <Group gap="xs" wrap="wrap">
          {headerActions}
          <Switch
            size="sm"
            label="Per-segment overrides"
            checked={sourceMode === 'perSegment'}
            onChange={(e) => setPerSegment(e.currentTarget.checked)}
          />
        </Group>
      </Group>
      {open && (
        <>
          {bindRuleEffect && (
            <Stack gap="xs" mb="sm">
              <RuleEffectLookEditor
                effect={ruleEffect}
                effectOptions={effectOptions}
                paletteOptions={paletteOptions}
                magicband={magicband}
                onChange={applyRuleEffect}
              />
            </Stack>
          )}
          {sourceMode === 'global' ? (
            <>
              <Text size="xs" c="dimmed" mb="sm">
                One look applies to every segment in this map. Turn on Per-segment overrides to
                change a single strip. Extract targets still win per field. Reverse and Mirror stay
                per segment — turn on overrides to change them. MagicBand roles (outer, inner, LED
                0–4) live on the Segment Map.
              </Text>
              <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
                {lookCols.map((col) => {
                  const extracted = globalDriven.has(col.key);
                  const entry = getPropEntry(template, col.key);
                  const allowDefault = true;
                  return (
                    <GlobalPropCell
                      key={col.key}
                      propKey={col.key}
                      label={col.label}
                      colorSlot={(col as any).colorSlot}
                      entry={entry}
                      extracted={extracted}
                      storedSeg={storedHint}
                      defaultLabel={
                        RULE_EFFECT_LOOK_PROPS.includes(col.key) ? defaultLabel : 'Default'
                      }
                      allowDefault={allowDefault}
                      effectOptions={effectOptions}
                      paletteOptions={paletteOptions}
                      colorLibrary={colorLibrary}
                      onSaveToLibrary={onSaveToLibrary}
                      onChange={(nextEntry) => {
                        if (extracted) return;
                        const patch: Record<string, unknown> = {
                          segmentOverrides: patchGlobalSegmentProp(
                            segments,
                            overrides,
                            col.key,
                            nextEntry,
                          ),
                        };
                        if (
                          nextEntry?.mode === 'default'
                          && RULE_EFFECT_LOOK_PROPS.includes(col.key)
                          && onRuleEffectChange
                          && !ruleEffect?.enabled
                        ) {
                          patch.effect = {
                            ...(ruleEffect || createEmptyRuleEffect()),
                            enabled: true,
                          };
                        }
                        emit(patch);
                      }}
                    />
                  );
                })}
              </SimpleGrid>
              {!hideLookFields && (
                <Group gap="xs" mt="sm">
                  <AppButton
                    size="compact-xs"
                    variant="default"
                    onClick={() => {
                      const patch: Record<string, unknown> = {
                        segmentOverrides: applyRuleEffectLookToAll(segments, overrides),
                      };
                      if (onRuleEffectChange && !ruleEffect?.enabled) {
                        patch.effect = {
                          ...(ruleEffect || createEmptyRuleEffect()),
                          enabled: true,
                        };
                      }
                      emit(patch);
                    }}
                  >
                    {isPresetLook ? 'Use preset look for effect, palette, speed, intensity' : 'Use rule effect for all four'}
                  </AppButton>
                  <AppButton
                    size="compact-xs"
                    variant="default"
                    onClick={() => {
                      const next = {
                        ...createEmptySegmentOverride(),
                        ...template,
                        fx: { mode: 'stored' },
                        pal: { mode: 'stored' },
                        sx: { mode: 'stored' },
                        ix: { mode: 'stored' },
                      };
                      emit({ segmentOverrides: applySegmentOverrideToAll(segments, next, overrides) });
                    }}
                  >
                    Use map stored for all four
                  </AppButton>
                </Group>
              )}
            </>
          ) : (
            <>
              <Text size="xs" c="dimmed" mb="sm">
                Choose where each property comes from for this rule only. Custom values stay here —
                they do not edit the shared segment map. Extracted fields are set via extract
                targets below.
              </Text>
              <Stack gap="sm">
                {segments.map((seg) => {
                  const driven = extractDrivenKeysForSegment(
                    extracts,
                    seg.id,
                    seg.maskAssignment || '',
                  );
                  const ov = overrides[seg.id] || createEmptySegmentOverride();
                  const others = segments
                    .filter((s) => s.id !== seg.id)
                    .map((s) => ({
                      ...s,
                      _ov: overrides[s.id] || createEmptySegmentOverride(),
                    }));
                  return (
                    <SegmentOverrideRow
                      key={seg.id}
                      seg={seg}
                      ov={ov}
                      driven={driven}
                      template={template}
                      otherSegments={others}
                      effectOptions={effectOptions}
                      paletteOptions={paletteOptions}
                      colorLibrary={colorLibrary}
                      onSaveToLibrary={onSaveToLibrary}
                      onChangeOv={(nextOv) => setSegOverride(seg.id, nextOv)}
                    />
                  );
                })}
              </Stack>
            </>
          )}
        </>
      )}
    </Paper>
  );
}
