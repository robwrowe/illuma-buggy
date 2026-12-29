import { useState, useEffect, useCallback } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { AppShell, Box, Button, Group, Modal, Paper, Stack, Text, TextInput } from '@mantine/core';
import { useDisclosure, useLocalStorage, useMediaQuery } from '@mantine/hooks';

import { BlankProfilePanel } from './components/board/BlankProfilePanel';
import { ImportConfigModal } from './components/board/ImportConfigModal';
import { HeaderTabs } from './components/header/Header';

import { WandLabTab } from './components/ble/WandLabTab';
import { BoardSyncModal } from './components/board/BoardSyncModal';
import { BrightnessTab } from './components/brightness/BrightnessTab';
import { MapZonesTab } from './components/map/MapZonesTab';
import { PalettesTab } from './components/palettes/PalettesTab';
import { PresetsTab } from './components/presets/PresetsTab';
import { ShotBoxPage } from './components/presets/ShotBoxPage';
import { SettingsTab } from './components/settings/SettingsTab';
import { ShowsTab } from './components/shows/ShowsTab';
import { LS_KEY, LS_PRE_IMPORT, LS_PROFILES, migrateConfig } from './lib/config';
import { setDualSendLiveConfig } from './lib/ble/wandLabDualSend';
import { loadGoogleMaps } from './lib/googleMaps';
import { tabFromPathname } from './lib/routes';
import type { AppData, AppDataUpdate } from './types/app';

type ProfileRecord = AppData & { savedAt?: string };

export function App() {
  const location = useLocation();
  const tab = tabFromPathname(location.pathname);
  const [mapsReady, setMapsReady] = useState(false);
  const isNarrow = useMediaQuery('(max-width: 48em)');
  const [data, setData] = useState<AppData>(() => {
    try {
      const s = localStorage.getItem(LS_KEY);
      return migrateConfig(s ? JSON.parse(s) : null);
    } catch {
      return migrateConfig(null);
    }
  });
  const [profiles, setProfiles] = useState<Record<string, ProfileRecord>>(() => {
    try {
      return JSON.parse(localStorage.getItem(LS_PROFILES) || '{}');
    } catch {
      return {};
    }
  });
  const [profilesOpened, { open: openProfiles, close: closeProfiles }] = useDisclosure(false);
  const [showBoardSync, setShowBoardSync] = useState(false);
  const [mapsKey, setMapsKey] = useLocalStorage({ key: 'maps-api-key', defaultValue: '' });
  const [sheetsEndpoint, setSheetsEndpoint] = useLocalStorage({
    key: 'wandlab-sheets-endpoint',
    defaultValue: '',
  });
  const [keyInput, setKeyInput] = useState(mapsKey);
  const [newProfileName, setNewProfileName] = useState('');
  const [importJob, setImportJob] = useState<{ fileName: string; raw: unknown; data: AppData } | null>(null);
  const [importUndo, setImportUndo] = useState<AppData | null>(null);
  // Prompt for Maps key only when visiting Map without a key configured.
  const keyModalOpened = tab === 'map' && !mapsKey;

  useEffect(() => {
    setDualSendLiveConfig(data);
  }, [data]);

  // Only load Maps JS when the Map tab is visited (not on every app start).
  useEffect(() => {
    if (!mapsKey || tab !== 'map' || mapsReady) return;
    loadGoogleMaps(mapsKey)
      .then(() => setMapsReady(true))
      .catch(() => {});
  }, [mapsKey, tab, mapsReady]);

  const replaceData = useCallback((next: AppData) => {
    setData(next);
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  }, []);

  const update = useCallback<AppDataUpdate>((patch) => {
    setData((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(LS_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  const saveMapsKey = () => {
    const k = keyInput.trim();
    if (!k) return;
    setMapsKey(k);
    loadGoogleMaps(k)
      .then(() => setMapsReady(true))
      .catch(() => {});
  };

  const saveProfile = () => {
    if (!newProfileName.trim()) return;
    const updated = {
      ...profiles,
      [newProfileName]: { ...data, savedAt: new Date().toISOString() },
    };
    setProfiles(updated);
    localStorage.setItem(LS_PROFILES, JSON.stringify(updated));
    setNewProfileName('');
  };

  const loadProfile = (name: string) => {
    if (!profiles[name]) return;
    const { savedAt: _savedAt, ...rest } = profiles[name];
    replaceData(migrateConfig(rest));
    closeProfiles();
  };

  const deleteProfile = (name: string) => {
    if (!confirm(`Delete profile "${name}"?`)) return;
    const updated = { ...profiles };
    delete updated[name];
    setProfiles(updated);
    localStorage.setItem(LS_PROFILES, JSON.stringify(updated));
  };

  const exportJSON = () => {
    const blob = new Blob(
      [JSON.stringify({ ...data, exportedAt: new Date().toISOString() }, null, 2)],
      { type: 'application/json' },
    );
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `illuma-buggy-${(newProfileName || 'export').replace(/\s+/g, '-')}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
  };

  const importJSON = (file?: File | null) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const raw = JSON.parse(String(ev.target?.result || ''));
        setImportJob({ fileName: file.name, raw, data: migrateConfig(raw) });
      } catch {
        alert('Invalid file');
      }
    };
    reader.readAsText(file);
  };

  const applyImport = (next: AppData) => {
    try {
      localStorage.setItem(LS_PRE_IMPORT, JSON.stringify(data));
    } catch {
      /* ignore quota */
    }
    setImportUndo(data);
    replaceData(next);
    setImportJob(null);
  };

  const undoLastImport = () => {
    if (!importUndo) return;
    replaceData(importUndo);
    setImportUndo(null);
    try {
      localStorage.removeItem(LS_PRE_IMPORT);
    } catch {
      /* ignore */
    }
  };

  const createBlankProfile = (
    blank: AppData,
    meta: { saveBackup: boolean; backupName: string; blankProfileName: string },
  ) => {
    let updated = { ...profiles };
    if (meta.saveBackup && meta.backupName) {
      updated = { ...updated, [meta.backupName]: { ...data, savedAt: new Date().toISOString() } };
    }
    if (meta.blankProfileName) {
      const blankName = meta.saveBackup && meta.blankProfileName === meta.backupName
        ? `${meta.blankProfileName} (blank)`
        : meta.blankProfileName;
      updated = { ...updated, [blankName]: { ...blank, savedAt: new Date().toISOString() } };
    }
    if (updated !== profiles) {
      setProfiles(updated);
      localStorage.setItem(LS_PROFILES, JSON.stringify(updated));
    }
    setNewProfileName('');
    replaceData(blank);
    closeProfiles();
  };

  return (
    <AppShell
      header={{ height: isNarrow ? 100 : 93 }}
      padding={0}
      styles={{
        main: { height: 'calc(100vh - var(--app-shell-header-height))', overflow: 'hidden' },
      }}
    >
      <AppShell.Header>
        <HeaderTabs
          openProfiles={openProfiles}
          exportJSON={exportJSON}
          importJSON={importJSON}
          setShowBoardSync={setShowBoardSync}
          profiles={profiles}
        />
      </AppShell.Header>

      <AppShell.Main>
        <Box h="100%">
          <Routes>
            <Route path="/" element={<Navigate to="/presets" replace />} />
            <Route
              path="/map"
              element={<MapZonesTab data={data} update={update} mapsReady={mapsReady} />}
            />
            <Route path="/presets" element={<PresetsTab data={data} update={update} />} />
            <Route path="/shotbox" element={<ShotBoxPage data={data} />} />
            <Route path="/palettes" element={<PalettesTab data={data} update={update} />} />
            <Route path="/shows" element={<ShowsTab data={data} update={update} />} />
            <Route path="/brightness" element={<BrightnessTab data={data} update={update} />} />
            <Route path="/wandlab" element={<Navigate to="/wandlab/quick" replace />} />
            <Route path="/wandlab/:section" element={<WandLabTab data={data} update={update} />} />
            <Route
              path="/settings"
              element={
                <SettingsTab
                  data={data}
                  update={update}
                  sheetsEndpoint={sheetsEndpoint}
                  setSheetsEndpoint={setSheetsEndpoint}
                />
              }
            />
            <Route path="*" element={<Navigate to="/presets" replace />} />
          </Routes>
        </Box>
      </AppShell.Main>

      <Modal
        opened={keyModalOpened}
        onClose={() => {}}
        withCloseButton={false}
        title="🔑 Google Maps API Key"
        size="md"
      >
        <Stack gap="md">
          <Text size="sm" c="dimmed">
            Stored only in your browser. Get a key at{' '}
            <Text
              component="a"
              href="https://console.cloud.google.com/google/maps-apis"
              target="_blank"
              rel="noreferrer"
              c="violet.4"
              inherit
            >
              Google Cloud Console
            </Text>{' '}
            — enable Maps JavaScript API and Geocoding API.
          </Text>
          <TextInput
            value={keyInput}
            onChange={(e) => setKeyInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && saveMapsKey()}
            placeholder="AIza..."
            styles={{ input: { fontFamily: 'monospace' } }}
            autoFocus
          />
          <Group>
            <Button onClick={saveMapsKey} disabled={!keyInput.trim()} style={{ flex: 1 }}>
              Save & Load Map
            </Button>
          </Group>
        </Stack>
      </Modal>

      {showBoardSync && <BoardSyncModal data={data} onClose={() => setShowBoardSync(false)} />}

      {importJob && (
        <ImportConfigModal
          fileName={importJob.fileName}
          raw={importJob.raw}
          incoming={importJob.data}
          current={data}
          onClose={() => setImportJob(null)}
          onApply={applyImport}
        />
      )}

      {importUndo && (
        <Paper
          shadow="md"
          p="xs"
          withBorder
          style={{ position: 'fixed', bottom: 16, right: 16, zIndex: 300 }}
        >
          <Group gap="xs">
            <Text size="sm">Imported.</Text>
            <Button size="xs" onClick={undoLastImport}>Undo</Button>
            <Button size="xs" variant="subtle" onClick={() => setImportUndo(null)}>Dismiss</Button>
          </Group>
        </Paper>
      )}

      <Modal opened={profilesOpened} onClose={closeProfiles} title="🗂 Profiles" size="lg">
        <Stack gap="md">
          <Text size="xs" c="dimmed">
            Profiles save your full config to a named slot in browser storage — load one before you
            leave the house.
          </Text>
          <Group>
            <TextInput
              style={{ flex: 1 }}
              value={newProfileName}
              onChange={(e) => setNewProfileName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && saveProfile()}
              placeholder="Profile name (e.g. Magic Kingdom)"
            />
            <Button onClick={saveProfile}>Save</Button>
          </Group>
          {Object.keys(profiles).length === 0 ? (
            <Text ta="center" c="dimmed" py="md" size="sm">
              No profiles saved yet
            </Text>
          ) : (
            Object.entries(profiles).map(([name, prof]) => (
              <Paper key={name} p="sm" withBorder>
                <Group justify="space-between" wrap="nowrap" align="flex-start">
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <Text fw={600} size="sm">
                      {name}
                    </Text>
                    <Text size="xs" c="dimmed">
                      {prof.presets?.length || 0} presets · {prof.zones?.length || 0} zones
                      {prof.savedAt && ` · ${new Date(prof.savedAt).toLocaleDateString()}`}
                    </Text>
                  </div>
                  <Group gap={4} wrap="nowrap">
                    <Button size="xs" onClick={() => loadProfile(name)}>
                      Load
                    </Button>
                    <Button
                      size="xs"
                      variant="default"
                      onClick={() => {
                        const updated = {
                          ...profiles,
                          [name]: { ...data, savedAt: new Date().toISOString() },
                        };
                        setProfiles(updated);
                        localStorage.setItem(LS_PROFILES, JSON.stringify(updated));
                      }}
                    >
                      Update
                    </Button>
                    <Button
                      size="xs"
                      color="red"
                      variant="light"
                      onClick={() => deleteProfile(name)}
                    >
                      ✕
                    </Button>
                  </Group>
                </Group>
              </Paper>
            ))
          )}
          <BlankProfilePanel data={data} profileName={newProfileName} onCreate={createBlankProfile} />
        </Stack>
      </Modal>
    </AppShell>
  );
}
