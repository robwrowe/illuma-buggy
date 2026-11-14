import { useState } from 'react';
import { Button, Checkbox, Divider, Stack, Text, TextInput } from '@mantine/core';
import { makeBlankData } from '../../lib/config';
import { SECTION_LABEL, type SectionId } from '../../lib/configImport/catalog';
import type { AppData } from '../../types/app';

const KEEP_SECTIONS: SectionId[] = [
  'brightness',
  'colorCalibration',
  'recall',
  'behavior',
  'showSettings',
  'mbSettings',
  'wandLab',
];

function stamp() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function counts(data: AppData) {
  return [
    ['presets', data.presets?.length || 0],
    ['zones', data.zones?.length || 0],
    ['indoor zones', data.indoorZones?.length || 0],
    ['parks', data.parks?.length || 0],
    ['shows', data.showBindings?.length || 0],
    ['cues', data.cues?.length || 0],
    ['rules', data.mbMapping?.rules?.length || 0],
    ['segment maps', data.mbMapping?.segmentMaps?.length || 0],
    ['timing models', data.mbMapping?.timingModels?.length || 0],
    ['saved colors', data.savedColors?.length || 0],
  ] as const;
}

export function BlankProfilePanel({
  data,
  profileName,
  onCreate,
}: {
  data: AppData;
  profileName: string;
  onCreate: (blank: AppData, meta: { saveBackup: boolean; backupName: string; blankProfileName: string }) => void;
}) {
  const [saveBackup, setSaveBackup] = useState(true);
  const [backupName, setBackupName] = useState(`Backup ${stamp()}`);
  const [keep, setKeep] = useState<Set<SectionId>>(() => new Set());
  const [keepColors, setKeepColors] = useState(false);

  const create = () => {
    const kept = [...keep];
    const lines = counts(data)
      .filter(([label, n]) => !(label === 'saved colors' && keepColors) && n > 0)
      .map(([label, n]) => `${n} ${label}`);
    const keptLabels = [
      ...kept.map((id) => SECTION_LABEL[id]),
      ...(keepColors ? ['saved colors'] : []),
    ];
    const backup = backupName.trim() || `Backup ${stamp()}`;
    const message = [
      'Start a blank profile?',
      '',
      lines.length ? `This discards:\n${lines.map((l) => `• ${l}`).join('\n')}` : 'The current config is already empty of presets, zones, and rules.',
      keptLabels.length ? `\nKept: ${keptLabels.join(', ')}.` : '',
      saveBackup ? `\nCurrent config will be saved as "${backup}".` : '',
      profileName.trim() ? `\nThe blank profile will also be saved as "${profileName.trim()}".` : '',
    ].join('\n');
    if (!confirm(message)) return;
    const blank = makeBlankData({
      source: data,
      keepSections: kept,
      keepSavedColors: keepColors,
    });
    onCreate(blank, {
      saveBackup,
      backupName: backup,
      blankProfileName: profileName.trim(),
    });
  };

  return (
    <Stack gap="xs">
      <Divider />
      <Text size="sm" fw={600}>New blank profile</Text>
      <Text size="xs" c="dimmed">
        Starts from the built-in defaults (including default timing models) with no presets, zones, or rules.
        Maps API key and Wand Lab connection settings stay in the browser.
      </Text>
      <Checkbox
        size="xs"
        checked={saveBackup}
        label="Save current config as a profile first"
        onChange={(e) => setSaveBackup(e.currentTarget.checked)}
      />
      {saveBackup && (
        <TextInput
          size="xs"
          label="Backup name"
          value={backupName}
          onChange={(e) => setBackupName(e.currentTarget.value)}
        />
      )}
      <Text size="xs" fw={600}>Keep these settings</Text>
      {KEEP_SECTIONS.map((id) => (
        <Checkbox
          key={id}
          size="xs"
          checked={keep.has(id)}
          label={SECTION_LABEL[id]}
          onChange={(e) => {
            const on = e.currentTarget.checked;
            setKeep((prev) => {
              const next = new Set(prev);
              if (on) next.add(id);
              else next.delete(id);
              return next;
            });
          }}
        />
      ))}
      <Checkbox
        size="xs"
        checked={keepColors}
        label="Keep saved colors"
        onChange={(e) => setKeepColors(e.currentTarget.checked)}
      />
      <Button size="xs" variant="default" onClick={create}>
        Start blank
      </Button>
    </Stack>
  );
}
