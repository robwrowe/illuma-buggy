import { useMemo, useState } from 'react';
import {
  Alert,
  Badge,
  Box,
  Button,
  Checkbox,
  Group,
  Modal,
  Radio,
  ScrollArea,
  Select,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { MbPayloadCapacityGauge } from '../ble/MbPayloadCapacityGauge';
import { TagFilterBar } from '../shared/TagFilterBar';
import {
  IMPORT_GROUPS,
  ITEM_KIND_LABEL,
  SECTION_HINT,
  SECTION_LABEL,
  SETTINGS_SECTION_IDS,
  computeClosure,
  entityKey,
  entityLabel,
  getEntities,
  offeredFromRaw,
  type ItemKind,
  type SectionId,
} from '../../lib/configImport/catalog';
import {
  applyImportPlan,
  classifyItem,
  countImport,
  exportSelection,
  planImport,
  type ConflictPolicy,
} from '../../lib/configImport/plan';
import { itemMatchesTagFilter } from '../../lib/tags';
import type { AppData } from '../../types/app';

const POLICY_OPTIONS: { value: ConflictPolicy; label: string }[] = [
  { value: 'duplicate', label: 'Keep both (new copy)' },
  { value: 'skip', label: 'Skip existing' },
  { value: 'overwrite', label: 'Overwrite existing' },
];

const STATUS_COLOR = { new: 'teal', identical: 'gray', differs: 'yellow' } as const;

function downloadJson(filename: string, value: unknown) {
  const blob = new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

function toggleInSet(set: Set<string>, key: string, on: boolean) {
  const next = new Set(set);
  if (on) next.add(key);
  else next.delete(key);
  return next;
}

export function ImportConfigModal({
  fileName,
  raw,
  incoming,
  current,
  onClose,
  onApply,
}: {
  fileName: string;
  raw: unknown;
  incoming: AppData;
  current: AppData;
  onClose: () => void;
  onApply: (next: AppData) => void;
}) {
  const offered = useMemo(() => offeredFromRaw(raw), [raw]);
  const offeredKinds = useMemo(() => new Set(offered.kinds), [offered]);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [sections, setSections] = useState<Set<SectionId>>(() => new Set());
  const [policy, setPolicy] = useState<ConflictPolicy>('duplicate');
  const [perItem, setPerItem] = useState<Record<string, ConflictPolicy>>({});
  const [overwriteDeps, setOverwriteDeps] = useState<Set<string>>(() => new Set());
  const [budgetAck, setBudgetAck] = useState(false);
  const [search, setSearch] = useState<Record<string, string>>({});
  const [tag, setTag] = useState<Record<string, string | null>>({});

  const selection = useMemo(
    () => ({ items: [...selected], sections: [...sections] }),
    [selected, sections],
  );

  const plan = useMemo(
    () => planImport(current, incoming, selection, {
      defaultConflict: policy,
      perItem,
      overwriteDependencies: overwriteDeps,
    }),
    [current, incoming, selection, policy, perItem, overwriteDeps],
  );

  const projected = useMemo(() => applyImportPlan(current, plan), [current, plan]);
  const closure = useMemo(() => computeClosure(incoming, selection), [incoming, selection]);
  const counts = countImport(plan);
  const nothingSelected = selected.size === 0 && sections.size === 0;
  const blocked = plan.overBudget && !budgetAck;

  const rawObj = raw && typeof raw === 'object' ? (raw as any) : {};
  const summary = IMPORT_GROUPS.map((group) => {
    const n = group.kinds
      .filter((kind) => offeredKinds.has(kind))
      .reduce((sum, kind) => sum + getEntities(incoming, kind).length, 0);
    return n ? `${n} ${group.label.toLowerCase()}` : '';
  }).filter(Boolean).join(' · ');

  const setGroup = (keys: string[], on: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      keys.forEach((key) => (on ? next.add(key) : next.delete(key)));
      return next;
    });
  };

  const apply = () => {
    if (nothingSelected || blocked) return;
    onApply(projected);
  };

  const replaceAll = () => {
    if (!confirm('Replace the entire current config with this file? Undo is available afterward.')) return;
    onApply(incoming);
  };

  const exportSelected = () => {
    const exported = exportSelection(incoming, selection);
    const stamp = new Date().toISOString().slice(0, 10);
    downloadJson(`illuma-buggy-selection-${stamp}.json`, exported);
  };

  const buttonLabel = nothingSelected
    ? 'Import'
    : counts.items || counts.deps
      ? `Import ${counts.items} item${counts.items === 1 ? '' : 's'}${counts.deps ? ` (+${counts.deps} dependencies)` : ''}`
      : `Import ${sections.size} setting${sections.size === 1 ? '' : 's'}`;

  return (
    <Modal opened onClose={onClose} title="Import config" size="xl" zIndex={1000}>
      <Stack gap="sm">
        <div>
          <Text fw={600} size="sm">{fileName || 'config.json'}</Text>
          <Text size="xs" c="dimmed">
            version {rawObj.version || 'unknown'}
            {rawObj.exportedAt ? ` · exported ${rawObj.exportedAt}` : ''}
            {summary ? ` · ${summary}` : ''}
          </Text>
        </div>

        <Radio.Group
          label="When an item already exists and differs"
          size="xs"
          value={policy}
          onChange={(value) => setPolicy((value as ConflictPolicy) || 'duplicate')}
        >
          <Group gap="md" mt={4}>
            {POLICY_OPTIONS.map((opt) => (
              <Radio key={opt.value} value={opt.value} label={opt.label} size="xs" />
            ))}
          </Group>
        </Radio.Group>
        <Text size="xs" c="dimmed">Identical items are skipped. Per-item choices below override this.</Text>

        <Box style={{ display: 'flex', gap: 16, alignItems: 'flex-start', flexWrap: 'wrap' }}>
          <ScrollArea h={420} style={{ flex: '1 1 440px' }} type="auto">
            <Stack gap="sm">
              {IMPORT_GROUPS.map((group) => {
                const kinds = group.kinds.filter((kind) => offeredKinds.has(kind));
                if (!kinds.length) return null;
                return (
                  <ItemGroup
                    key={group.id}
                    label={group.label}
                    kinds={kinds}
                    incoming={incoming}
                    current={current}
                    selected={selected}
                    search={search[group.id] || ''}
                    activeTag={tag[group.id] || null}
                    policy={policy}
                    perItem={perItem}
                    onSearch={(value) => setSearch((prev) => ({ ...prev, [group.id]: value }))}
                    onTag={(value) => setTag((prev) => ({ ...prev, [group.id]: value }))}
                    onToggle={setGroup}
                    onItem={(key, on) => setSelected((prev) => toggleInSet(prev, key, on))}
                    onPolicy={(key, value) => setPerItem((prev) => {
                      const next = { ...prev };
                      if (!value || value === policy) delete next[key];
                      else next[key] = value;
                      return next;
                    })}
                  />
                );
              })}

              <Stack gap={6}>
                <Text size="xs" fw={700}>Settings</Text>
                {SETTINGS_SECTION_IDS.filter((id) => offered.sections.includes(id)).map((id) => (
                  <Checkbox
                    key={id}
                    size="xs"
                    checked={sections.has(id)}
                    label={SECTION_LABEL[id]}
                    description={SECTION_HINT[id]}
                    onChange={(e) => {
                      const on = e.currentTarget.checked;
                      setSections((prev) => {
                        const next = new Set(prev);
                        if (on) next.add(id);
                        else next.delete(id);
                        return next;
                      });
                    }}
                  />
                ))}
              </Stack>
            </Stack>
          </ScrollArea>

          <ScrollArea h={420} style={{ flex: '1 1 280px' }} type="auto">
            <Stack gap="xs">
              <Text size="xs" fw={700}>Will also import</Text>
              {closure.required.size === 0 && (
                <Text size="xs" c="dimmed">Dependencies of the selection show up here.</Text>
              )}
              {[...closure.required.entries()].map(([key, requiredBy]) => {
                const row = plan.entries.find((e) => e.key === key);
                if (!row) return null;
                const by = requiredBy.map((from) => {
                  if (from.startsWith('section:')) {
                    const id = from.slice('section:'.length) as SectionId;
                    return SECTION_LABEL[id] || id;
                  }
                  const sep = from.indexOf(':');
                  const kind = from.slice(0, sep) as ItemKind;
                  const id = from.slice(sep + 1);
                  const entity = getEntities(incoming, kind).find((e) => e?.id === id);
                  return `${ITEM_KIND_LABEL[kind]} "${entityLabel(kind, entity)}"`;
                }).join(', ');
                const willAdd = row.action === 'dep-add';
                const willOverwrite = row.action === 'overwrite';
                return (
                  <Box key={key} p={6} style={{ border: '1px solid var(--border)', borderRadius: 6 }}>
                    <Text size="xs">
                      {ITEM_KIND_LABEL[row.kind]} "{row.name}"
                    </Text>
                    <Text size="xs" c="dimmed">required by {by || 'selection'}</Text>
                    <Group gap={6} mt={4}>
                      <Badge size="xs" variant="light" color={willAdd ? 'teal' : willOverwrite ? 'orange' : 'gray'}>
                        {willAdd ? 'will add' : willOverwrite ? 'will overwrite' : 'already exists — reuse'}
                      </Badge>
                    </Group>
                    {row.differs && (row.action === 'dep-reuse-existing' || willOverwrite) && (
                      <Checkbox
                        mt={6}
                        size="xs"
                        checked={overwriteDeps.has(key)}
                        label="Overwrite local copy with file version"
                        onChange={(e) => {
                          const on = e.currentTarget.checked;
                          setOverwriteDeps((prev) => toggleInSet(prev, key, on));
                        }}
                      />
                    )}
                  </Box>
                );
              })}
            </Stack>
          </ScrollArea>
        </Box>

        {plan.warnings.length > 0 && (
          <Stack gap={6}>
            {plan.warnings.map((w, i) => (
              <Alert key={`${w.code}-${i}`} color={w.blocking ? 'red' : 'yellow'} variant="light" p="xs">
                <Text size="xs">{w.message}</Text>
              </Alert>
            ))}
          </Stack>
        )}

        {projected.mbMapping && <MbPayloadCapacityGauge mbMapping={projected.mbMapping} />}

        {plan.overBudget && (
          <Checkbox
            size="xs"
            checked={budgetAck}
            label="Import anyway, even though the rules payload is over the board budget"
            onChange={(e) => setBudgetAck(e.currentTarget.checked)}
          />
        )}

        <Group justify="space-between" wrap="wrap">
          <Button size="xs" variant="default" color="red" onClick={replaceAll}>
            Replace everything
          </Button>
          <Group gap="xs">
            <Button size="xs" variant="default" onClick={onClose}>Cancel</Button>
            <Button size="xs" variant="default" disabled={nothingSelected} onClick={exportSelected}>
              Export selection
            </Button>
            <Button size="xs" disabled={nothingSelected || blocked} onClick={apply}>
              {buttonLabel}
            </Button>
          </Group>
        </Group>
      </Stack>
    </Modal>
  );
}

function ItemGroup({
  label,
  kinds,
  incoming,
  current,
  selected,
  search,
  activeTag,
  policy,
  perItem,
  onSearch,
  onTag,
  onToggle,
  onItem,
  onPolicy,
}: {
  label: string;
  kinds: ItemKind[];
  incoming: AppData;
  current: AppData;
  selected: Set<string>;
  search: string;
  activeTag: string | null;
  policy: ConflictPolicy;
  perItem: Record<string, ConflictPolicy>;
  onSearch: (value: string) => void;
  onTag: (value: string | null) => void;
  onToggle: (keys: string[], on: boolean) => void;
  onItem: (key: string, on: boolean) => void;
  onPolicy: (key: string, value: ConflictPolicy | null) => void;
}) {
  const rows = kinds.flatMap((kind) => getEntities(incoming, kind).map((entity) => ({
    kind,
    entity,
    key: entityKey(kind, entity.id),
  }))).filter((row) => itemMatchesTagFilter(
    { ...row.entity, name: entityLabel(row.kind, row.entity) },
    search,
    activeTag,
  ));
  const allKeys = kinds.flatMap((kind) => getEntities(incoming, kind).map((entity) => entityKey(kind, entity.id)));
  const selectedCount = allKeys.filter((key) => selected.has(key)).length;
  const useTags = kinds.some((kind) => kind === 'preset' || kind === 'zone' || kind === 'indoorZone');
  const tagItems = kinds.flatMap((kind) => getEntities(incoming, kind));

  return (
    <Stack gap={4}>
      <Checkbox
        size="xs"
        label={<Text size="xs" fw={700}>{label}</Text>}
        checked={allKeys.length > 0 && selectedCount === allKeys.length}
        indeterminate={selectedCount > 0 && selectedCount < allKeys.length}
        disabled={allKeys.length === 0}
        onChange={(e) => onToggle(allKeys, e.currentTarget.checked)}
      />
      {useTags ? (
        <TagFilterBar
          items={tagItems}
          search={search}
          onSearchChange={onSearch}
          activeTag={activeTag}
          onActiveTagChange={onTag}
          placeholder={`Search ${label.toLowerCase()}`}
        />
      ) : (
        <TextInput
          size="xs"
          value={search}
          onChange={(e) => onSearch(e.currentTarget.value)}
          placeholder={`Search ${label.toLowerCase()}`}
        />
      )}
      {rows.length === 0 && (
        <Text size="xs" c="dimmed" pl={24}>None in this file.</Text>
      )}
      {rows.map((row) => {
        const status = classifyItem(current, incoming, row.kind, row.entity.id);
        return (
          <Group key={row.key} gap="xs" wrap="nowrap" pl={24} align="center">
            <Checkbox
              size="xs"
              style={{ flex: 1 }}
              checked={selected.has(row.key)}
              label={`${kinds.length > 1 ? `${ITEM_KIND_LABEL[row.kind]}: ` : ''}${entityLabel(row.kind, row.entity)}`}
              onChange={(e) => onItem(row.key, e.currentTarget.checked)}
            />
            <Badge size="xs" variant="light" color={STATUS_COLOR[status]}>{status}</Badge>
            {status === 'differs' && (
              <Select
                size="xs"
                w={130}
                value={perItem[row.key] || policy}
                data={POLICY_OPTIONS}
                onChange={(value) => onPolicy(row.key, (value as ConflictPolicy) || null)}
                aria-label={`Conflict policy for ${entityLabel(row.kind, row.entity)}`}
              />
            )}
          </Group>
        );
      })}
    </Stack>
  );
}
