import { Group, Text } from '@mantine/core';
import { SearchableSelect } from '../shared/SearchableSelect';
import { gradientPickerOptions, gradientSwatchCss } from '../../lib/ble/mbGradients';

export function GradientSwatch({ id, width = 42 }: { id: number; width?: number }) {
  return (
    <span
      aria-hidden
      style={{
        display: 'inline-block',
        width,
        height: 12,
        borderRadius: 3,
        border: '1px solid var(--border)',
        background: gradientSwatchCss(id),
        flex: '0 0 auto',
      }}
    />
  );
}

export function GradientSelect({
  value,
  onChange,
}: {
  value: number;
  onChange: (id: number) => void;
}) {
  return (
    <Group gap="xs" wrap="nowrap" align="center">
      <GradientSwatch id={value} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <SearchableSelect
          value={String(value)}
          allowEmpty={false}
          onChange={(v) => onChange(Number(v))}
          options={gradientPickerOptions()}
          renderOption={({ option }) => (
            <Group gap="xs" wrap="nowrap">
              <GradientSwatch id={Number(option.value)} />
              <Text size="sm">{option.label}</Text>
            </Group>
          )}
        />
      </div>
    </Group>
  );
}
