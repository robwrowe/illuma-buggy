import { useState } from 'react';
import {
  Button,
  Checkbox,
  Collapse,
  Group,
  SegmentedControl,
  SimpleGrid,
  Slider,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { Field } from '../shared/Field';
import { SearchableSelect } from '../shared/SearchableSelect';
import { GradientSelect } from './GradientSelect';
import {
  BUILTIN_EFFECTS,
  COLOR_MODES,
  COLOR_OFFSET_PRESETS,
  LED_MASKS,
  SHOW_TYPES,
  VIBRATION_PATTERNS,
  buildRampTail,
  builtinNeedsColors,
  builtinNeedsGradient,
  isCustomGradientId,
  colorOffsetFromPercent,
  colorOffsetIsLinked,
  colorOffsetLabel,
  colorOffsetPercent,
  colorOffsetPresetId,
  cycleTimeFromSeconds,
  cycleTimeIsLinked,
  cycleTimeLabel,
  cycleTimeSeconds,
  cycleTimeUsesMs,
  defaultColorMode,
  firmwarePaletteOptions,
  hexByte,
  mixFloorIsLinked,
  mixFloorLabel,
  movementIsFlicker,
  movementOptions,
  parseRampTail,
  resolveColorMode,
  showTypeHasColorMode,
  type ColorMode,
  type LedMaskId,
  type ParsedRampTail,
  type Rgb7,
  type ShowBuildInput,
  type ShowTypeId,
} from '../../lib/ble/mbShowProgram';

const PAL_OPTS = firmwarePaletteOptions();

function palValue(n: number) {
  return String(n & 0x1f);
}

function ColorModeToggle({
  value,
  onChange,
}: {
  value: ColorMode;
  onChange: (next: ColorMode) => void;
}) {
  return (
    <Field label="Colors">
      <SegmentedControl
        fullWidth
        value={value}
        onChange={(v) => onChange(v as ColorMode)}
        data={COLOR_MODES.map((m) => ({ value: m.id, label: m.label }))}
      />
    </Field>
  );
}

function RgbFields({
  label,
  value,
  onChange,
  allowFlicker = false,
  max = 127,
}: {
  label: string;
  value: Rgb7;
  onChange: (next: Rgb7) => void;
  allowFlicker?: boolean;
  max?: number;
}) {
  return (
    <Stack gap={4}>
      <Text size="xs" fw={600}>{label}</Text>
      <SimpleGrid cols={{ base: 3, sm: 3 }}>
        {(['r', 'g', 'b'] as const).map((ch) => (
          <Field key={ch} label={`${ch.toUpperCase()} 0–${max}`}>
            <TextInput
              type="number"
              min={0}
              max={max}
              value={value[ch]}
              onChange={(e) => onChange({
                ...value,
                [ch]: Math.max(0, Math.min(max, parseInt(e.target.value, 10) || 0)),
              })}
            />
          </Field>
        ))}
      </SimpleGrid>
      {allowFlicker && (
        <Group gap="sm">
          <Checkbox
            label="R flicker"
            checked={!!value.flicker}
            onChange={(e) => onChange({ ...value, flicker: e.currentTarget.checked })}
          />
          <Checkbox
            label="G flicker"
            checked={!!value.flickerG}
            onChange={(e) => onChange({ ...value, flickerG: e.currentTarget.checked })}
          />
          <Checkbox
            label="B flicker"
            checked={!!value.flickerB}
            onChange={(e) => onChange({ ...value, flickerB: e.currentTarget.checked })}
          />
        </Group>
      )}
    </Stack>
  );
}

function HexByteInput({
  value,
  onChange,
}: {
  value: number;
  onChange: (next: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <TextInput
      value={draft ?? hexByte(value)}
      maxLength={2}
      onFocus={() => setDraft(hexByte(value))}
      onChange={(e) => {
        const next = e.currentTarget.value.replace(/[^0-9a-fA-F]/g, '').slice(0, 2).toUpperCase();
        setDraft(next);
        if (next.length === 2) onChange(parseInt(next, 16) & 0xff);
      }}
      onBlur={() => setDraft(null)}
    />
  );
}

function ColorOffsetFields({
  value,
  onChange,
}: {
  value: number;
  onChange: (next: number) => void;
}) {
  const preset = colorOffsetPresetId(value);
  const [wantCustom, setWantCustom] = useState(preset === 'custom');

  if (colorOffsetIsLinked(value)) {
    return (
      <Field label="Color offset">
        <Text size="sm">{colorOffsetLabel(value)}</Text>
      </Field>
    );
  }

  const selectValue = wantCustom || preset === 'custom' ? 'custom' : preset;
  return (
    <Stack gap="xs">
      <Field label="Color offset">
        <SearchableSelect
          value={selectValue}
          allowEmpty={false}
          onChange={(v) => {
            if (v === 'custom') {
              setWantCustom(true);
              return;
            }
            setWantCustom(false);
            const next = COLOR_OFFSET_PRESETS.find((p) => p.id === v);
            if (next) onChange(next.byte);
          }}
          options={[
            ...COLOR_OFFSET_PRESETS.map((p) => ({ value: p.id, label: p.label, searchText: p.label })),
            { value: 'custom', label: 'Custom', searchText: 'Custom' },
          ]}
        />
      </Field>
      {selectValue === 'custom' && (
        <Field label={`Custom ${colorOffsetPercent(value)}%`}>
          <Slider
            min={0}
            max={99}
            step={1}
            value={Math.min(99, colorOffsetPercent(value))}
            onChange={(pct) => onChange(colorOffsetFromPercent(pct))}
            label={(pct) => `${pct}%`}
          />
        </Field>
      )}
    </Stack>
  );
}

function MovementFields({
  value,
  chase = false,
  onChange,
}: {
  value: number;
  chase?: boolean;
  onChange: (next: number) => void;
}) {
  return (
    <Field label="Movement">
      <SearchableSelect
        value={String(value & 0xff)}
        allowEmpty={false}
        onChange={(v) => onChange(Number(v) & 0xff)}
        options={movementOptions(value, chase)}
      />
    </Field>
  );
}

function CycleTimeFields({
  mode,
  period,
  onChange,
}: {
  mode: number;
  period: number;
  onChange: (next: number) => void;
}) {
  if (movementIsFlicker(mode)) return null;
  const pp = period & 0xff;
  const linked = cycleTimeIsLinked(pp);
  const invalid = pp === 0x00;
  const constant = pp === 0xff;
  const ms = cycleTimeUsesMs(mode);
  const seconds = cycleTimeSeconds(mode, pp);

  if (linked || invalid || constant) {
    return (
      <Field label="Cycle time">
        <Text size="sm">{cycleTimeLabel(mode, pp)}</Text>
      </Field>
    );
  }

  if (ms) {
    return (
      <Field label="Cycle time (ms)">
        <TextInput
          type="number"
          min={2}
          max={254}
          step={2}
          value={pp * 2}
          onChange={(e) => {
            const nextMs = parseInt(e.currentTarget.value, 10);
            if (!Number.isFinite(nextMs)) return;
            onChange(Math.max(1, Math.min(0x7f, Math.round(nextMs / 2))));
          }}
        />
      </Field>
    );
  }

  return (
    <Field label="Cycle time (s)">
      <TextInput
        type="number"
        min={0.2}
        max={25.4}
        step={0.2}
        value={seconds == null ? '' : seconds.toFixed(1)}
        onChange={(e) => {
          const next = parseFloat(e.currentTarget.value);
          if (!Number.isFinite(next)) return;
          onChange(cycleTimeFromSeconds(next));
        }}
      />
    </Field>
  );
}

function MixFloorFields({
  value,
  onChange,
}: {
  value: number;
  onChange: (next: number) => void;
}) {
  if (mixFloorIsLinked(value)) {
    return (
      <Field label="Mix floor">
        <Text size="sm">{mixFloorLabel(value)}</Text>
      </Field>
    );
  }
  return (
    <Field label="Mix floor">
      <TextInput
        type="number"
        min={0}
        max={127}
        value={value & 0x7f}
        onChange={(e) => {
          const next = parseInt(e.currentTarget.value, 10);
          if (!Number.isFinite(next)) return;
          onChange(Math.max(0, Math.min(0x7f, next)));
        }}
      />
    </Field>
  );
}

function OscAdvancedBits() {
  return (
    <Text size="xs" c="dimmed">
      Movement bits: 0–3 waveform, 10 skew, 20 period in 1 ms steps, 40 reverse, 80 run once.
    </Text>
  );
}

function RampTailFields({
  tail,
  onChange,
}: {
  tail: number[];
  onChange: (tail: number[]) => void;
}) {
  const parsed = parseRampTail(tail);
  const hex = tail.map((b) => hexByte(b)).join(' ');
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const patch = (next: Partial<ParsedRampTail>) => {
    if (!parsed) return;
    onChange(buildRampTail({ ...parsed, ...next }));
  };

  if (!parsed) {
    return (
      <Field label="Ramp tail after 48 82">
        <TextInput
          value={hex}
          onChange={(e) => onChange(
            e.currentTarget.value
              .replace(/[^0-9a-fA-F]/g, '')
              .match(/.{1,2}/g)
              ?.map((h) => parseInt(h, 16) & 0xff) || [],
          )}
          placeholder="D0 65 00 D1 46 57 FF"
        />
      </Field>
    );
  }

  return (
    <Stack gap="sm">
      <SimpleGrid cols={{ base: 1, sm: movementIsFlicker(parsed.oscMode) ? 2 : 3 }}>
        <ColorOffsetFields key={parsed.colorOffset} value={parsed.colorOffset} onChange={(colorOffset) => patch({ colorOffset })} />
        <MovementFields value={parsed.oscMode} onChange={(oscMode) => patch({ oscMode })} />
        <CycleTimeFields
          mode={parsed.oscMode}
          period={parsed.oscPeriod}
          onChange={(oscPeriod) => patch({ oscPeriod })}
        />
      </SimpleGrid>
      <Text size="xs" c="dimmed">
        Color offset shifts two of the outer LEDs. Movement and cycle time set how the two colors mix.
      </Text>
      <Button size="compact-xs" variant="default" onClick={() => setAdvancedOpen((v) => !v)}>
        {advancedOpen ? 'Hide advanced' : 'Advanced'}
      </Button>
      <Collapse expanded={advancedOpen}>
        <Stack gap="sm">
          <SimpleGrid cols={{ base: 1, sm: 3 }}>
            <Field label="Color offset byte">
              <HexByteInput value={parsed.colorOffset} onChange={(colorOffset) => patch({ colorOffset })} />
            </Field>
            <Field label="Movement byte">
              <HexByteInput value={parsed.oscMode} onChange={(oscMode) => patch({ oscMode })} />
            </Field>
            <Field label="Cycle time byte">
              <HexByteInput value={parsed.oscPeriod} onChange={(oscPeriod) => patch({ oscPeriod })} />
            </Field>
          </SimpleGrid>
          <Text size="xs" c="dimmed">
            {hex}
            {parsed.order === 'd1-d0' ? ' · captured order D1 then D0' : ' · captured order D0 then D1'}
          </Text>
          <OscAdvancedBits />
        </Stack>
      </Collapse>
    </Stack>
  );
}

function ChaseOscFields({
  mode,
  period,
  min,
  onChange,
}: {
  mode: number;
  period: number;
  min: number;
  onChange: (patch: { chaseOscMode?: number; chaseOscPeriod?: number; chaseOscMin?: number }) => void;
}) {
  const [advancedOpen, setAdvancedOpen] = useState(false);
  return (
    <Stack gap="sm">
      <SimpleGrid cols={{ base: 1, sm: movementIsFlicker(mode) ? 2 : 3 }}>
        <MovementFields chase value={mode} onChange={(chaseOscMode) => onChange({ chaseOscMode })} />
        <CycleTimeFields
          mode={mode}
          period={period}
          onChange={(chaseOscPeriod) => onChange({ chaseOscPeriod })}
        />
        <MixFloorFields value={min} onChange={(chaseOscMin) => onChange({ chaseOscMin })} />
      </SimpleGrid>
      <Button size="compact-xs" variant="default" onClick={() => setAdvancedOpen((v) => !v)}>
        {advancedOpen ? 'Hide advanced' : 'Advanced'}
      </Button>
      <Collapse expanded={advancedOpen}>
        <Stack gap="sm">
          <SimpleGrid cols={{ base: 1, sm: 3 }}>
            <Field label="Movement byte">
              <HexByteInput value={mode} onChange={(chaseOscMode) => onChange({ chaseOscMode })} />
            </Field>
            <Field label="Cycle time byte">
              <HexByteInput value={period} onChange={(chaseOscPeriod) => onChange({ chaseOscPeriod })} />
            </Field>
            <Field label="Mix floor byte">
              <HexByteInput value={min} onChange={(chaseOscMin) => onChange({ chaseOscMin })} />
            </Field>
          </SimpleGrid>
          <Text size="xs" c="dimmed">
            {`D2 46 ${hexByte(mode)} ${hexByte(period)} ${hexByte(min)}`}
          </Text>
          <OscAdvancedBits />
        </Stack>
      </Collapse>
    </Stack>
  );
}

export function WandLabShowEffectFields({
  form,
  customHex,
  onChange,
  onCustomHex,
}: {
  form: ShowBuildInput;
  customHex: string;
  onChange: (patch: Partial<ShowBuildInput>) => void;
  onCustomHex: (hex: string) => void;
}) {
  const showType = form.showType;
  const colorMode = resolveColorMode(form);

  return (
    <Stack gap="sm">
      <Field label="Show type">
        <SearchableSelect
          value={showType}
          allowEmpty={false}
          onChange={(v) => {
            const next = v as ShowTypeId;
            onChange({ showType: next, colorMode: defaultColorMode(next) });
          }}
          options={SHOW_TYPES.map((t) => ({ value: t.id, label: t.label, searchText: t.label }))}
        />
      </Field>

      {showTypeHasColorMode(showType, form.builtinId) && (
        <ColorModeToggle value={colorMode} onChange={(next) => onChange({ colorMode: next })} />
      )}

      {(showType === 'solid' || showType === 'rgb') && colorMode === 'palette' && (
        <SimpleGrid cols={{ base: 1, sm: 2 }}>
          <Field label="Palette">
            <SearchableSelect value={palValue(form.palette)} allowEmpty={false} onChange={(v) => onChange({ palette: Number(v) })} options={PAL_OPTS} />
          </Field>
          <Field label="LED mask">
            <SearchableSelect
              value={form.mask}
              allowEmpty={false}
              onChange={(v) => onChange({ mask: v as LedMaskId })}
              options={LED_MASKS.map((m) => ({ value: m.id, label: m.label, searchText: m.label }))}
            />
          </Field>
        </SimpleGrid>
      )}

      {(showType === 'solid' || showType === 'rgb') && colorMode === 'rgb' && (
        <RgbFields label="RGB" value={form.rgb} onChange={(rgb) => onChange({ rgb })} allowFlicker />
      )}

      {showType === 'dual' && colorMode === 'palette' && (
        <SimpleGrid cols={{ base: 1, sm: 2 }}>
          <Field label="Center">
            <SearchableSelect value={palValue(form.dualCenter)} allowEmpty={false} onChange={(v) => onChange({ dualCenter: Number(v) })} options={PAL_OPTS} />
          </Field>
          <Field label="Ring">
            <SearchableSelect value={palValue(form.dualRing)} allowEmpty={false} onChange={(v) => onChange({ dualRing: Number(v) })} options={PAL_OPTS} />
          </Field>
        </SimpleGrid>
      )}

      {showType === 'dual' && colorMode === 'rgb' && (
        <>
          <RgbFields label="Center" value={form.fadeA} onChange={(fadeA) => onChange({ fadeA })} />
          <RgbFields label="Ring" value={form.fadeB} onChange={(fadeB) => onChange({ fadeB })} />
        </>
      )}

      {(showType === 'five' || showType === 'fiveRgb' || showType === 'chase' || showType === 'ramp') && (showType === 'chase' || showType === 'ramp' || colorMode === 'palette') && (
        <SimpleGrid cols={{ base: 1, sm: 2 }}>
          <Field label="Color count">
            <SearchableSelect
              value={String(form.fiveCount || 5)}
              allowEmpty={false}
              onChange={(v) => {
                const fiveCount = Math.max(1, Math.min(5, Number(v) || 5)) as 1 | 2 | 3 | 4 | 5;
                if (showType !== 'ramp') {
                  onChange({ fiveCount });
                  return;
                }
                const pals = [form.five.c, form.five.tr, form.five.br, form.five.bl, form.five.tl];
                const rampColors = [
                  (((fiveCount & 0x07) << 5) | (form.five.c & 0x1f)) & 0xff,
                  ...pals.slice(1, fiveCount).map((pal, idx) => {
                    const prev = form.rampColors?.[idx + 1];
                    return (((prev != null && prev > 0x1f ? prev & 0xe0 : 0) | (pal & 0x1f)) & 0xff);
                  }),
                ];
                onChange({ fiveCount, rampColors });
              }}
              options={['1', '2', '3', '4', '5'].map((n) => ({ value: n, label: `${n} color${n === '1' ? '' : 's'}`, searchText: n }))}
            />
          </Field>
          {([
            ['c', 'Center'],
            ['tr', 'Top right'],
            ['br', 'Bottom right'],
            ['bl', 'Bottom left'],
            ['tl', 'Top left'],
          ] as const).filter(([key]) => {
            const count = form.fiveCount || 5;
            if (key === 'c') return true;
            if (key === 'tr') return count >= 2;
            if (key === 'br') return count >= 3;
            if (key === 'bl') return count >= 4;
            return count >= 5;
          }).map(([key, label]) => (
            <Field key={key} label={label}>
              <SearchableSelect
                value={palValue(form.five[key])}
                allowEmpty={false}
                onChange={(v) => {
                  const pal = Number(v) & 0x1f;
                  const five = { ...form.five, [key]: pal };
                  if (showType !== 'ramp') {
                    onChange({ five });
                    return;
                  }
                  const count = form.fiveCount || 5;
                  const order = ['c', 'tr', 'br', 'bl', 'tl'] as const;
                  const idx = order.indexOf(key);
                  const rampColors = [...(form.rampColors || [])];
                  while (rampColors.length < count) rampColors.push(0);
                  if (idx === 0) rampColors[0] = (((count & 0x07) << 5) | pal) & 0xff;
                  else {
                    const prev = rampColors[idx] ?? 0;
                    rampColors[idx] = (((prev > 0x1f ? prev & 0xe0 : 0) | pal) & 0xff);
                  }
                  onChange({ five, rampColors: rampColors.slice(0, count) });
                }}
                options={PAL_OPTS}
              />
            </Field>
          ))}
        </SimpleGrid>
      )}

      {showType === 'ramp' && (
        <Stack gap="sm">
          <RampTailFields tail={form.rampTail || []} onChange={(rampTail) => onChange({ rampTail })} />
          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            <Field label="Rotate picture">
              <SearchableSelect
                value={form.rampRotate ? '1' : '0'}
                allowEmpty={false}
                onChange={(v) => onChange({ rampRotate: v === '1' })}
                options={[
                  { value: '0', label: 'Off — fade in place', searchText: 'fade' },
                  { value: '1', label: 'On — 30 / 31 + 7B', searchText: 'rotate circle' },
                ]}
              />
            </Field>
            {form.rampRotate && (
              <Field label="Direction">
                <SearchableSelect
                  value={String(form.chaseDir || 0x30)}
                  allowEmpty={false}
                  onChange={(v) => onChange({ chaseDir: Number(v) as 0x30 | 0x31 })}
                  options={[
                    { value: '48', label: '30 — rotate picture', searchText: '30 rotate' },
                    { value: '49', label: '31 — rotate the other way', searchText: '31 reverse' },
                  ]}
                />
              </Field>
            )}
          </SimpleGrid>
          {form.rampRotate && (
            <Field label="Step time (7B, blank = omit)">
              <TextInput
                type="number"
                min={0}
                max={255}
                value={form.chaseStepTime == null ? '' : form.chaseStepTime}
                onChange={(e) => onChange({
                  chaseStepTime: e.target.value === '' ? null : Math.max(0, Math.min(255, parseInt(e.target.value, 10) || 0)),
                })}
              />
            </Field>
          )}
          <Text size="xs" c="dimmed">
            Palette colors, then 58 F4 48 82, then color offset, movement, and cycle time. Add 30 7B when the picture walks around the band.
          </Text>
        </Stack>
      )}

      {showType === 'chase' && (
        <Stack gap="sm">
          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            <Field label="Direction">
              <SearchableSelect
                value={String(form.chaseDir || 0x30)}
                allowEmpty={false}
                onChange={(v) => onChange({ chaseDir: Number(v) as 0x30 | 0x31 })}
                options={[
                  { value: '48', label: '30 — rotate picture', searchText: '30 rotate' },
                  { value: '49', label: '31 — rotate the other way', searchText: '31 reverse' },
                ]}
              />
            </Field>
            <Field label="Step time (7B, blank = omit)">
              <TextInput
                type="number"
                min={0}
                max={255}
                value={form.chaseStepTime == null ? '' : form.chaseStepTime}
                onChange={(e) => onChange({
                  chaseStepTime: e.target.value === '' ? null : Math.max(0, Math.min(255, parseInt(e.target.value, 10) || 0)),
                })}
              />
            </Field>
          </SimpleGrid>
          <Field label="Brightness">
            <SearchableSelect
              value={form.chaseBrightness || 'full'}
              allowEmpty={false}
              onChange={(v) => onChange({ chaseBrightness: (v as ShowBuildInput['chaseBrightness']) || 'full' })}
              options={[
                { value: 'full', label: 'Full — no oscillator', searchText: 'full' },
                { value: 'breathe', label: 'Breathe — D0 37 F4 only', searchText: 'breathe' },
                { value: 'hold', label: 'Hold — D0 37 F4 + D2 46', searchText: 'hold half' },
              ]}
            />
          </Field>
          {form.chaseBrightness === 'hold' && (
            <ChaseOscFields
              mode={form.chaseOscMode}
              period={form.chaseOscPeriod}
              min={form.chaseOscMin}
              onChange={onChange}
            />
          )}
          <Text size="xs" c="dimmed">
            30 rotates all five LEDs, including the center. D0 37 F4 alone breathes; adding D2 46 holds brightness.
          </Text>
        </Stack>
      )}

      {showType === 'breathe' && colorMode === 'palette' && (
        <Field label="Palette">
          <SearchableSelect value={palValue(form.palette)} allowEmpty={false} onChange={(v) => onChange({ palette: Number(v) })} options={PAL_OPTS} />
        </Field>
      )}

      {showType === 'breathe' && colorMode === 'rgb' && (
        <RgbFields label="RGB" value={form.rgb} onChange={(rgb) => onChange({ rgb })} />
      )}

      {(showType === 'five' || showType === 'fiveRgb') && colorMode === 'rgb' && (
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
              onChange={(rgb) => onChange({ fiveRgb: { ...form.fiveRgb, [key]: rgb } })}
            />
          ))}
        </Stack>
      )}

      {showType === 'bandPulse' && (
        <Stack gap="sm">
          <Field label="Gradient">
            <GradientSelect
              value={form.builtinGradient}
              onChange={(builtinGradient) => onChange({ builtinGradient })}
            />
          </Field>
          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            <Field label="Oscillator mode">
              <TextInput type="number" min={0} max={255} value={form.bandPulseOscMode} onChange={(e) => onChange({ bandPulseOscMode: parseInt(e.target.value, 10) || 0 })} />
            </Field>
            <Field label="Oscillator period">
              <TextInput type="number" min={0} max={255} value={form.bandPulseOscPeriod} onChange={(e) => onChange({ bandPulseOscPeriod: parseInt(e.target.value, 10) || 0 })} />
            </Field>
          </SimpleGrid>
          <Text size="xs" c="dimmed">
            Band number selects the gradient position, so different bands land on different colours of this table.
          </Text>
        </Stack>
      )}

      {showType === 'builtin' && (
        <Stack gap="sm">
          <Field label="Built-in">
            <SearchableSelect
              value={String(form.builtinId)}
              allowEmpty={false}
              onChange={(v) => {
                const builtinId = Number(v);
                onChange({
                  builtinId,
                  builtinTailExplicit: true,
                  builtinHasOsc: true,
                  builtinRotate: true,
                  builtinOscMode: builtinId === 0x97 ? 0x05 : 0x06,
                  builtinOscPeriod: builtinId === 0x97 ? 0x20 : 0x37,
                  builtinStep: builtinId === 0x97 ? 0x00 : 0x25,
                  builtinSpread: 0x40,
                  builtinPeriod: 0x03,
                  builtinColorRaw: [],
                  inlineGradientSetup: [],
                });
              }}
              options={BUILTIN_EFFECTS.map((e) => ({ value: String(e.id), label: e.label, searchText: e.label }))}
            />
          </Field>
          {builtinNeedsGradient(form.builtinId) && (
            <>
              <Field label="Gradient">
                <GradientSelect
                  value={form.builtinGradient}
                  onChange={(builtinGradient) => onChange({ builtinGradient })}
                />
              </Field>
              {isCustomGradientId(form.builtinGradient) && !form.inlineGradientSetup?.length && (
                <>
                  <RgbFields label="Custom color A" value={form.spinColorA} onChange={(spinColorA) => onChange({ spinColorA })} max={255} />
                  <RgbFields label="Custom color B" value={form.spinColorB} onChange={(spinColorB) => onChange({ spinColorB })} max={255} />
                  <Text size="xs" c="dimmed">
                    Custom gradient RGB is sent first as its own packet, then the built-in. The band keeps those colors until it reboots.
                  </Text>
                </>
              )}
              {!!form.inlineGradientSetup?.length && (
                <SimpleGrid cols={{ base: 1, sm: 2 }}>
                  <Field label="Custom color A">
                    <SearchableSelect value={palValue(form.builtinColorA)} allowEmpty={false} onChange={(v) => onChange({ builtinColorA: Number(v), inlineGradientSetup: [] })} options={PAL_OPTS} />
                  </Field>
                  <Field label="Custom color B">
                    <SearchableSelect value={palValue(form.builtinColorB)} allowEmpty={false} onChange={(v) => onChange({ builtinColorB: Number(v), inlineGradientSetup: [] })} options={PAL_OPTS} />
                  </Field>
                </SimpleGrid>
              )}
              {(form.builtinId === 0x96 || form.builtinId === 0x97) && (
                <SimpleGrid cols={{ base: 1, sm: 2 }}>
                  <Field label="Oscillator mode">
                    <TextInput type="number" min={0} max={255} value={form.builtinOscMode} onChange={(e) => onChange({ builtinTailExplicit: true, builtinHasOsc: true, builtinOscMode: parseInt(e.target.value, 10) || 0 })} />
                  </Field>
                  <Field label="Oscillator period">
                    <TextInput type="number" min={0} max={255} value={form.builtinOscPeriod} onChange={(e) => onChange({ builtinTailExplicit: true, builtinHasOsc: true, builtinOscPeriod: parseInt(e.target.value, 10) || 0 })} />
                  </Field>
                  <Field label="Gradient step">
                    <TextInput type="number" min={0} max={255} value={form.builtinStep ?? ''} onChange={(e) => onChange({ builtinTailExplicit: true, builtinStep: e.target.value === '' ? null : (parseInt(e.target.value, 10) || 0) })} />
                  </Field>
                  <Checkbox
                    mt="lg"
                    label="Rotate picture"
                    checked={form.builtinRotate !== false}
                    onChange={(e) => onChange({ builtinTailExplicit: true, builtinRotate: e.currentTarget.checked })}
                  />
                </SimpleGrid>
              )}
            </>
          )}
          {form.builtinId === 0xa5 && (
            <SimpleGrid cols={{ base: 1, sm: 2 }}>
              <Field label="Spread">
                <TextInput type="number" min={0} max={255} value={form.builtinSpread} onChange={(e) => onChange({ builtinSpread: parseInt(e.target.value, 10) || 0 })} />
              </Field>
              <Field label="Period">
                <TextInput type="number" min={0} max={255} value={form.builtinPeriod} onChange={(e) => onChange({ builtinPeriod: parseInt(e.target.value, 10) || 0 })} />
              </Field>
            </SimpleGrid>
          )}
          {builtinNeedsColors(form.builtinId) && form.builtinId !== 0xae && colorMode === 'palette' && (
            <SimpleGrid cols={{ base: 1, sm: 2 }}>
              <Field label={form.builtinId === 0x95 || form.builtinId === 0xab ? 'Color' : 'Color A'}>
                <SearchableSelect value={palValue(form.builtinColorA)} allowEmpty={false} onChange={(v) => onChange({ builtinColorA: Number(v), builtinColorRaw: [] })} options={PAL_OPTS} />
              </Field>
              {form.builtinId !== 0x95 && form.builtinId !== 0xab && (
                <Field label="Color B">
                  <SearchableSelect value={palValue(form.builtinColorB)} allowEmpty={false} onChange={(v) => onChange({ builtinColorB: Number(v), builtinColorRaw: [] })} options={PAL_OPTS} />
                </Field>
              )}
            </SimpleGrid>
          )}
          {builtinNeedsColors(form.builtinId) && form.builtinId !== 0xae && colorMode === 'rgb' && (
            <>
              <RgbFields
                label={form.builtinId === 0x95 || form.builtinId === 0xab ? 'RGB' : 'Color A'}
                value={form.builtinRgbA}
                onChange={(builtinRgbA) => onChange({ builtinRgbA })}
              />
              {form.builtinId !== 0x95 && form.builtinId !== 0xab && (
                <RgbFields label="Color B" value={form.builtinRgbB} onChange={(builtinRgbB) => onChange({ builtinRgbB })} />
              )}
            </>
          )}
          {form.builtinId === 0xae && (
            <SimpleGrid cols={{ base: 1, sm: 2 }}>
              {colorMode === 'palette' && (
                <>
                  <Field label="Twinkle color">
                    <SearchableSelect value={palValue(form.twinkleColor)} allowEmpty={false} onChange={(v) => onChange({ twinkleColor: Number(v) })} options={PAL_OPTS} />
                  </Field>
                  <Field label="Alternate color">
                    <SearchableSelect value={palValue(form.twinkleAltColor)} allowEmpty={false} onChange={(v) => onChange({ twinkleAltColor: Number(v), twinkleAlternate: true })} options={PAL_OPTS} />
                  </Field>
                </>
              )}
              <Field label="Chance">
                <TextInput type="number" min={0} max={255} value={form.twinkleChance} onChange={(e) => onChange({ twinkleChance: parseInt(e.target.value, 10) || 0 })} />
              </Field>
              <Field label="Fade speed">
                <TextInput type="number" min={0} max={255} value={form.twinkleFade} onChange={(e) => onChange({ twinkleFade: parseInt(e.target.value, 10) || 0 })} />
              </Field>
            </SimpleGrid>
          )}
          {form.builtinId === 0xae && colorMode === 'rgb' && (
            <RgbFields label="Twinkle RGB" value={form.twinkleRgb} onChange={(twinkleRgb) => onChange({ twinkleRgb })} />
          )}
        </Stack>
      )}

      {(showType === 'breathe' || showType === 'crossfade' || showType === 'spin') && (
        <Field label="Cycle (0.2 s steps)">
          <TextInput
            type="number"
            min={1}
            max={255}
            value={form.periodSteps}
            onChange={(e) => onChange({ periodSteps: Math.max(1, Math.min(255, parseInt(e.target.value, 10) || 1)) })}
          />
        </Field>
      )}

      {showType === 'crossfade' && colorMode === 'rgb' && (
        <>
          <RgbFields label="Color A" value={form.fadeA} onChange={(fadeA) => onChange({ fadeA })} />
          <RgbFields label="Color B" value={form.fadeB} onChange={(fadeB) => onChange({ fadeB })} />
        </>
      )}

      {showType === 'crossfade' && colorMode === 'palette' && (
        <SimpleGrid cols={{ base: 1, sm: 2 }}>
          <Field label="Color A">
            <SearchableSelect value={palValue(form.fadePalA)} allowEmpty={false} onChange={(v) => onChange({ fadePalA: Number(v) })} options={PAL_OPTS} />
          </Field>
          <Field label="Color B">
            <SearchableSelect value={palValue(form.fadePalB)} allowEmpty={false} onChange={(v) => onChange({ fadePalB: Number(v) })} options={PAL_OPTS} />
          </Field>
        </SimpleGrid>
      )}

      {showType === 'spin' && (
        <Stack gap="sm">
          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            <Field label="Gradient">
              <GradientSelect
                value={form.gradientId}
                onChange={(gradientId) => onChange({ gradientId })}
              />
            </Field>
            <Field label="Direction">
              <SearchableSelect
                value={String(form.spinDir)}
                allowEmpty={false}
                onChange={(v) => onChange({ spinDir: Number(v) as 0x20 | 0x60 })}
                options={[
                  { value: '32', label: '20 — counter-clockwise', searchText: 'ccw' },
                  { value: '96', label: '60 — clockwise', searchText: 'cw' },
                ]}
              />
            </Field>
          </SimpleGrid>
          {isCustomGradientId(form.gradientId) && (
            <>
              <RgbFields label="Custom color A" value={form.spinColorA} onChange={(spinColorA) => onChange({ spinColorA })} max={255} />
              <RgbFields label="Custom color B" value={form.spinColorB} onChange={(spinColorB) => onChange({ spinColorB })} max={255} />
              <Text size="xs" c="dimmed">
                Custom gradient RGB is sent first as its own packet, then the spin. The band keeps those colors until it reboots.
              </Text>
            </>
          )}
        </Stack>
      )}

      {showType === 'twinkle' && (
        <Stack gap="sm">
          {colorMode === 'palette' ? (
            <SimpleGrid cols={{ base: 1, sm: 2 }}>
              <Field label="Color">
                <SearchableSelect value={palValue(form.twinkleColor)} allowEmpty={false} onChange={(v) => onChange({ twinkleColor: Number(v) })} options={PAL_OPTS} />
              </Field>
              <Field label="Alternate color">
                <SearchableSelect
                  value={palValue(form.twinkleAltColor)}
                  allowEmpty={false}
                  onChange={(v) => onChange({ twinkleAltColor: Number(v), twinkleAlternate: true })}
                  options={PAL_OPTS}
                />
              </Field>
              <Field label="Chance">
                <TextInput type="number" min={0} max={255} value={form.twinkleChance} onChange={(e) => onChange({ twinkleChance: parseInt(e.target.value, 10) || 0 })} />
              </Field>
              <Field label="Fade speed">
                <TextInput type="number" min={0} max={255} value={form.twinkleFade} onChange={(e) => onChange({ twinkleFade: parseInt(e.target.value, 10) || 0 })} />
              </Field>
            </SimpleGrid>
          ) : (
            <>
              <RgbFields label="Twinkle RGB" value={form.twinkleRgb} onChange={(twinkleRgb) => onChange({ twinkleRgb })} />
              <SimpleGrid cols={{ base: 1, sm: 2 }}>
                <Field label="Chance">
                  <TextInput type="number" min={0} max={255} value={form.twinkleChance} onChange={(e) => onChange({ twinkleChance: parseInt(e.target.value, 10) || 0 })} />
                </Field>
                <Field label="Fade speed">
                  <TextInput type="number" min={0} max={255} value={form.twinkleFade} onChange={(e) => onChange({ twinkleFade: parseInt(e.target.value, 10) || 0 })} />
                </Field>
              </SimpleGrid>
            </>
          )}
          {colorMode === 'palette' && (
            <Checkbox
              label="Alternate the second color on neighboring LEDs"
              checked={!!form.twinkleAlternate}
              onChange={(e) => onChange({ twinkleAlternate: e.currentTarget.checked })}
            />
          )}
        </Stack>
      )}

      {showType === 'blink' && colorMode === 'palette' && (
        <SimpleGrid cols={{ base: 1, sm: 2 }}>
          <Field label="Color A">
            <SearchableSelect value={palValue(form.blinkA)} allowEmpty={false} onChange={(v) => onChange({ blinkA: Number(v) })} options={PAL_OPTS} />
          </Field>
          <Field label="Color B">
            <SearchableSelect value={palValue(form.blinkB)} allowEmpty={false} onChange={(v) => onChange({ blinkB: Number(v) })} options={PAL_OPTS} />
          </Field>
        </SimpleGrid>
      )}

      {showType === 'blink' && colorMode === 'rgb' && (
        <>
          <RgbFields label="Color A" value={form.blinkRgbA} onChange={(blinkRgbA) => onChange({ blinkRgbA })} />
          <RgbFields label="Color B" value={form.blinkRgbB} onChange={(blinkRgbB) => onChange({ blinkRgbB })} />
        </>
      )}

      {(showType === 'custom' || showType === 'instructions') && (
        <Field label={showType === 'instructions' ? 'Instruction bytes' : 'Program hex'}>
          <TextInput value={customHex} onChange={(e) => onCustomHex(e.target.value)} placeholder="0E F5" />
        </Field>
      )}

      {showType !== 'stop' && !((showType === 'five' || showType === 'fiveRgb') && colorMode === 'rgb') && (
        <Field label="Vibration">
          <SearchableSelect
            value={form.vibration == null ? '' : String(form.vibration)}
            allowEmpty
            onChange={(v) => onChange({ vibration: v === '' ? null : Number(v) })}
            placeholder="None"
            options={VIBRATION_PATTERNS.map((p) => ({ value: String(p.id), label: p.label, searchText: p.label }))}
          />
        </Field>
      )}
    </Stack>
  );
}
