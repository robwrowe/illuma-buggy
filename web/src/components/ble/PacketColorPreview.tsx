import { Badge, Group, Stack, Text, Tooltip } from '@mantine/core';
import { MB_LED_OFF, previewShowCommand } from '../../lib/ble/mbFiveLeds';

export function PacketColorPreview({
  preview,
}: {
  preview: ReturnType<typeof previewShowCommand> | null;
}) {
  const kind = preview?.kind === 'gradient' ? 'gradient' : 'leds';
  const leds = preview?.leds || [];
  const stops = preview?.stops || [];
  const durationLabel = preview?.durationLabel || '';
  const audience = preview?.audience;
  const chips = kind === 'gradient' ? stops : leds;

  return (
    <Stack gap={4}>
    {audience ? (
      <Tooltip label={`${audience.detail}${audience.forUnit ? ` — This config: ${audience.forUnit}` : ''}`} multiline maw={280}>
        <Badge size="xs" variant="light" color={audience.kind === 'unit-condition' ? 'grape' : 'indigo'}>
          {audience.short}
        </Badge>
      </Tooltip>
    ) : null}
    <Group gap={6} wrap="nowrap" aria-label={kind === 'gradient' ? 'MagicBand gradient' : 'MagicBand LEDs'}>
      {chips.length ? chips.map((hex, i) => (
        <div
          key={`${kind}-${i}`}
          title={kind === 'gradient' ? `Stop ${i + 1}` : `LED ${i}`}
          style={{
            width: kind === 'gradient' ? 16 : 14,
            height: 14,
            borderRadius: kind === 'gradient' ? 2 : 999,
            background: hex,
            border: '1px solid #ffffff33',
            boxShadow: hex === MB_LED_OFF ? 'none' : `0 0 6px ${hex}66`,
          }}
        />
      )) : (
        <Text size="xs" c="dimmed">—</Text>
      )}
      {durationLabel ? (
        <Text size="xs" c="dimmed" ff="monospace">{durationLabel}</Text>
      ) : null}
    </Group>
    {audience?.forUnit ? (
      <Text size="xs" c="dimmed">Band unit {audience.forUnit}</Text>
    ) : null}
    </Stack>
  );
}
