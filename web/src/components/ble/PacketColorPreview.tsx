import { Group } from '@mantine/core';
import { MB_LED_COUNT, MB_LED_OFF, previewShowCommand } from '../../lib/ble/mbFiveLeds';

export function PacketColorPreview({
  preview,
}: {
  preview: ReturnType<typeof previewShowCommand> | null;
}) {
  const leds = preview?.leds?.length === MB_LED_COUNT
    ? preview.leds
    : [MB_LED_OFF, MB_LED_OFF, MB_LED_OFF, MB_LED_OFF, MB_LED_OFF];
  return (
    <Group gap={4} wrap="nowrap" aria-label="MagicBand LEDs">
      {leds.map((hex, i) => (
        <div
          key={`mb-led-${i}`}
          title={`LED ${i}`}
          style={{
            width: 14,
            height: 14,
            borderRadius: 999,
            background: hex,
            border: '1px solid #ffffff33',
            boxShadow: hex === MB_LED_OFF ? 'none' : `0 0 6px ${hex}66`,
          }}
        />
      ))}
    </Group>
  );
}
