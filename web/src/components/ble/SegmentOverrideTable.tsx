import { useState } from 'react';
import {
  Checkbox,
  Group,
  Paper,
  SegmentedControl,
  SimpleGrid,
  Slider,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { SearchableSelect } from '../shared/SearchableSelect';
import { SwatchColorPicker } from '../shared/SwatchColorPicker';
import { AppButton } from '../shared/styles';
import {
  applySegmentOverrideToAll,
  createEmptySegmentOverride,
  extractDrivenKeysForSegment,
  getGlobalSegmentOverrideTemplate,
  normalizeSegmentOverrides,
  normalizeSegmentSourceMode,
  patchGlobalSegmentProp,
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

const SOURCE_SCOPE_OPTS = [
  { label: 'Global', value: 'global' },
  { label: 'Per-segment', value: 'perSegment' },
];

/** Properties shown in the global editor (most common + WLED custom vars). */
const GLOBAL_PROP_COLS = [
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
];

const PROP_COLS = [
  ...GLOBAL_PROP_COLS,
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
      let value;
      if (propKey === 'fx') value = storedSeg?.fx >= 0 ? storedSeg.fx : 0;
      else if (propKey === 'pal') value = storedSeg?.pal >= 0 ? storedSeg.pal : 0;
      else if (propKey === 'sx') value = storedSeg?.sx ?? 128;
      else if (propKey === 'ix') value = storedSeg?.ix ?? 128;
      else if (propKey === 'blend') value = storedSeg?.blend || 'top';
      else if (SEG_OVERRIDE_CUSTOM_NUM[propKey]) {
        const meta = SEG_OVERRIDE_CUSTOM_NUM[propKey];
        const raw = storedSeg?.[propKey];
        value = Number.isFinite(raw)
          ? Math.min(meta.max, Math.max(meta.min, Math.round(raw)))
          : meta.def;
      } else if (SEG_OVERRIDE_CUSTOM_BOOL[propKey]) {
        value =
          typeof storedSeg?.[propKey] === 'boolean'
            ? storedSeg[propKey]
            : SEG_OVERRIDE_CUSTOM_BOOL[propKey].def;
      } else if (colorSlot !== undefined) value = storedSeg?.colors?.[colorSlot] || '#ffffff';
      onChange({ mode: 'custom', value });
    } else {
      onChange({ mode: nextMode });
    }
  };

  const swatchValue = (() => {
    if (mode === 'swatch') return { mode: 'swatch', swatchId: entry.swatchId };
    if (mode === 'custom') return { mode: 'custom', value: entry?.value || '#ffffff' };
    return null;
  })();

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
      {displayMode === 'custom' && propKey === 'fx' && (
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
      {displayMode === 'custom' && propKey === 'pal' && (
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
      {displayMode === 'custom' && (propKey === 'sx' || propKey === 'ix') && (
        <Slider
          size="xs"
          min={0}
          max={255}
          value={Number.isFinite(entry?.value) ? entry.value : 128}
          onChange={(v) => onChange({ mode: 'custom', value: v })}
        />
      )}
      {displayMode === 'custom' && SEG_OVERRIDE_CUSTOM_NUM[propKey] && (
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
      {displayMode === 'custom' && SEG_OVERRIDE_CUSTOM_BOOL[propKey] && (
        <Checkbox
          size="xs"
          label={entry?.value ? 'on' : 'off'}
          checked={!!entry?.value}
          onChange={(e) => onChange({ mode: 'custom', value: e.target.checked })}
        />
      )}
      {displayMode === 'custom' && propKey === 'blend' && (
        <SearchableSelect
          size="xs"
          value={entry?.value || 'top'}
          onChange={(blend) => onChange({ mode: 'custom', value: blend })}
          options={BLEND_MODE_SELECT_OPTS}
          allowEmpty={false}
        />
      )}
      {displayMode === 'custom' && colorSlot !== undefined && colorLibrary != null && (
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
      {displayMode === 'custom' && colorSlot !== undefined && colorLibrary == null && (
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
      {mode === 'stored' && (
        <Text size="xs" c="dimmed">
          map
          {propKey === 'fx' && (storedSeg?.fx >= 0 ? ` · fx ${storedSeg.fx}` : ' · Solid')}
          {propKey === 'pal' && (storedSeg?.pal >= 0 ? ` · pal ${storedSeg.pal}` : ' · —')}
          {propKey === 'sx' && ` · ${storedSeg?.sx ?? 128}`}
          {propKey === 'ix' && ` · ${storedSeg?.ix ?? 128}`}
          {propKey === 'blend' && ` · ${storedSeg?.blend || 'top'}`}
          {SEG_OVERRIDE_CUSTOM_NUM[propKey] &&
            (Number.isFinite(storedSeg?.[propKey]) ? ` · ${storedSeg[propKey]}` : ' · —')}
          {SEG_OVERRIDE_CUSTOM_BOOL[propKey] &&
            (typeof storedSeg?.[propKey] === 'boolean'
              ? ` · ${storedSeg[propKey] ? 'on' : 'off'}`
              : ' · —')}
          {colorSlot !== undefined &&
            (storedSeg?.colors?.[colorSlot] ? ` · ${storedSeg.colors[colorSlot]}` : ' · —')}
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

function SegmentOverrideRow({
  seg,
  ov,
  driven,
  effectOptions,
  paletteOptions,
  colorLibrary,
  onSaveToLibrary,
  onChangeOv,
}) {
  const [open, setOpen] = useState(false);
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
              {PROP_COLS.length} properties
            </Text>
          )}
        </Group>
      </Group>
      {open && (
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
      )}
    </Paper>
  );
}

/**
 * Segment property sources for a rule.
 * Global: one fx/pal/sx/ix editor replicated to every map segment.
 * Per-segment: expandable row per segment (full property set including blend/colors).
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
}) {
  const [open, setOpen] = useState(true);
  const overrides = normalizeSegmentOverrides(segmentOverrides);
  const sourceMode = normalizeSegmentSourceMode(segmentSourceMode);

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

  const setSourceMode = (nextMode) => {
    const mode = normalizeSegmentSourceMode(nextMode);
    if (mode === 'global') {
      // Replicate current template (or first segment) so firmware sees identical sources.
      const template = getGlobalSegmentOverrideTemplate(segments, overrides);
      emit({
        segmentSourceMode: mode,
        segmentOverrides: applySegmentOverrideToAll(segments, template, overrides),
      });
      return;
    }
    emit({ segmentSourceMode: mode });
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

  return (
    <Paper p="sm" withBorder bg="var(--surface2)">
      <Group justify="space-between" mb={open ? 'xs' : 0} wrap="wrap" gap="xs">
        <Group gap="xs">
          <AppButton size="compact-xs" variant="default" onClick={() => setOpen((v) => !v)}>
            {open ? '▾' : '▸'}
          </AppButton>
          <Text size="sm" fw={700}>
            {sourceMode === 'global' ? 'Segment sources' : 'Per-segment sources'}
          </Text>
          {!open && (
            <Text size="xs" c="dimmed">
              {sourceMode === 'global' ? 'global' : 'per-segment'}
              {' · '}
              {segments.length} segment{segments.length === 1 ? '' : 's'}
            </Text>
          )}
        </Group>
        <Group gap="xs" wrap="wrap">
          {headerActions}
          <SegmentedControl
            size="xs"
            value={sourceMode}
            onChange={setSourceMode}
            data={SOURCE_SCOPE_OPTS}
          />
        </Group>
      </Group>
      {open && (
        <>
          {sourceMode === 'global' ? (
            <>
              <Text size="xs" c="dimmed" mb="sm">
                Effect, palette, speed, intensity, and WLED custom vars (c1/c2 0–255, c3 0–31,
                o1–o3) apply to every segment in this map. Switch to Per-segment for blend/colors or
                different values per strip. Extract targets still win per field when set below.
                Reverse/Mirror are per-segment — switch to Per-segment to override.
              </Text>
              <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
                {GLOBAL_PROP_COLS.map((col) => {
                  const extracted = globalDriven.has(col.key);
                  const entry = getPropEntry(template, col.key);
                  return (
                    <PropCell
                      key={col.key}
                      propKey={col.key}
                      label={col.label}
                      entry={entry}
                      extracted={extracted}
                      storedSeg={storedHint}
                      effectOptions={effectOptions}
                      paletteOptions={paletteOptions}
                      colorLibrary={colorLibrary}
                      onSaveToLibrary={onSaveToLibrary}
                      onChange={(nextEntry) => {
                        if (extracted) return;
                        emit({
                          segmentOverrides: patchGlobalSegmentProp(
                            segments,
                            overrides,
                            col.key,
                            nextEntry,
                          ),
                        });
                      }}
                    />
                  );
                })}
              </SimpleGrid>
              <Group gap="xs" mt="sm">
                <AppButton
                  size="compact-xs"
                  variant="default"
                  onClick={() => {
                    const next = {
                      ...createEmptySegmentOverride(),
                      ...template,
                      fx: { mode: 'default' },
                      pal: { mode: 'default' },
                      sx: { mode: 'default' },
                      ix: { mode: 'default' },
                    };
                    emit({ segmentOverrides: applySegmentOverrideToAll(segments, next, overrides) });
                  }}
                >
                  Use rule.effect for all four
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
            </>
          ) : (
            <>
              <Text size="xs" c="dimmed" mb="sm">
                Choose where each property comes from for this rule only. Custom values stay on the
                rule — they do not edit the shared segment map. Extracted fields are set via extract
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
                  return (
                    <SegmentOverrideRow
                      key={seg.id}
                      seg={seg}
                      ov={ov}
                      driven={driven}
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
