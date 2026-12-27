/**
 * store.ts — v2.2
 * Adds: CustomPalette, PaletteSet (park-specific palettes), activeZoneIds
 */

import { normalizeTags } from '../utils/tags';
import { KNOWN_TRANSITION_STYLES } from '../utils/transitionStyles';
import type {
  PresetColorRefEntry,
  PresetColorSwatch,
  PresetCustomSegmentMap,
  PresetOverrideEntry,
  PresetSegmentOverride,
} from '../utils/segmentLayouts';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { normalizeMagicBands, type MagicBandPoolEntry } from '../utils/magicBandPool';

export type {
  PresetColorRefEntry,
  PresetColorSwatch,
  PresetCustomSegmentMap,
  PresetOverrideEntry,
  PresetSegmentOverride,
};

// ─────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────

export type RecallValue = 'always' | 'never' | 'memory';

export interface SheetsUploadItem {
  sessionId: string;
  enqueuedAt: number;
  attempts: number;
  lastAttemptAt: number | null;
  lastError: string | null;
}

export interface RecallState {
  effect:     RecallValue;
  palette:    RecallValue;
  parameters: RecallValue;
  color:      RecallValue;
  segments:   RecallValue;
}

export interface WledEffect  { id: number; name: string; metadata: string; }
export interface WledPalette { id: number; name: string; }

export interface CustomColor {
  r: number; g: number; b: number; // 0-255
}

export interface SavedColor {
  id: string;
  name: string;
  hex: string;
  tags?: string[];
}

export interface CustomPalette {
  id:     string;
  name:   string;
  colors: string[]; // hex strings e.g. "#ff0000"
  tags?:  string[];
  /** WLED /paletteN.json slot (0-based), assigned on sync */
  wledPdSlot?: number;
  /** WLED segment pal index (200 - wledPdSlot on v16+) */
  wledPalId?:  number;
}

/** A named collection of custom palettes for a specific context (e.g. "Magic Kingdom") */
export interface PaletteSet {
  id:         string;
  name:       string;            // e.g. "Magic Kingdom", "EPCOT", "Home"
  paletteIds: string[];          // ordered list of CustomPalette IDs to push to WLED
  tags?:      string[];
}

export interface PresetWled {
  on:      boolean;
  bri?:    number;
  fx?:     number;
  fxName?: string;
  pal?:    number;
  palName?: string;
  sx?:     number;
  ix?:     number;
  c1?:     number;
  c2?:     number;
  c3?:     number;
  o1?:     boolean;
  o2?:     boolean;
  o3?:     boolean;
  col?:    number[][];
  seg?:    object[];
  /**
   * WLED transition duration in ms for this preset's activation.
   * null/undefined = use WLED's current default (unchanged behavior).
   */
  transitionMs?: number | null;
  /**
   * Transition style — same set as rule-engine stopTransition / blendingStyleFromTypeString.
   * null/undefined = no style override.
   */
  transitionStyle?:
    | 'instant' | 'fairyDust' | 'swipeRight' | 'swipeLeft' | 'outsideIn' | 'insideOut'
    | 'swipeUp' | 'swipeDown' | 'openH' | 'openV' | 'swipeTL' | 'swipeTR' | 'swipeBR' | 'swipeBL'
    | 'circularOut' | 'circularIn' | 'pushRight' | 'pushLeft' | 'pushUp' | 'pushDown'
    | 'pushTL' | 'pushTR' | 'pushBR' | 'pushBL'
    | null;
}

export interface PresetMemory {
  effect:     boolean;
  palette:    boolean;
  parameters: boolean;
  color:      boolean;
  segments:   boolean;
}

export type PresetApplyMode = 'legacy' | 'board' | 'wledDirect';

export interface Preset {
  id:        string;
  name:      string;
  wled:      PresetWled;
  memory:    PresetMemory;
  tags?:     string[];
  /** Saved segment layout library item (legacy — used when segmentMapId is absent). */
  segmentLayoutId?: string;
  /** Shared map id, or '__custom__' for preset-local customSegmentMap. */
  segmentMapId?: string;
  segmentOverrides?: Record<string, PresetSegmentOverride>;
  segmentSourceMode?: 'global' | 'perSegment';
  /** null = inherit from segment map; 0–9 = explicit override. */
  ledmap?: number | null;
  colorLibrary?: PresetColorSwatch[];
  customSegmentMap?: PresetCustomSegmentMap | null;
  /** Global effect colors as swatch/custom refs (resolved to wled.col at apply time). */
  colorRefs?: PresetColorRefEntry[];
  createdAt: number;
}

export interface LatLng { latitude: number; longitude: number; }

export interface Zone {
  id:       string;
  name:     string;
  polygon:  LatLng[];
  presetId: string;
  enabled:  boolean;
  parkId?:  string;
}

export interface IndoorZone {
  id:      string;
  name:    string;
  polygon: LatLng[];
  enabled: boolean;
  parkId?: string;
}

export interface BrightnessConfig {
  daytime:           number;
  nighttime:         number;
  indoor:            number;
  transitionMinutes: number;
  solarThresholdDeg: number;
}

export type BoardRoleMode = 'standalone' | 'logic_board';

export interface MbUnmatchedEntry {
  boardTs: number;
  receivedAt: number;
  hex: string;
  len: number;
}

const MAX_MB_UNMATCHED_LOG = 200;

export interface DeviceStatus {
  override:           number;
  killOnZone:           boolean;
  brightness:           number;
  currentPreset:        string;
  wifiConnected:        boolean;
  starlightEnabled:     boolean;
  starlightTimeoutMs:   number;
  magicBandEnabled:     boolean;
  mbTimeoutMs:          number;
  rulesPaused?:         boolean;
  showType?:            string;
  showPhase?:           string;
  boardPresetCount?:    number;
  wledSsid?:            string;
  wledIp?:              string;
  wledPort?:            number;
  mbMappingLoaded?:     boolean;
  mbRulesFsDegraded?:   boolean;
  boardRole?:           BoardRoleMode;
  scannerMac?:          string;
  logicMac?:            string;
  scannerSeen?:         boolean;
  scannerAgeMs?:        number;
}

import {
  migrateConfig, CURRENT_CONFIG_VERSION,
  type ParkConfig, type ShowModeConfig, type WandLabConfig,
} from '../utils/configMigration';
import {
  createEmptyColorCalibration,
  normalizeColorCalibration,
  type ColorCalibrationConfig,
} from '../utils/colorCalibration';
import {
  MbMappingConfig, DEFAULT_MB_MAPPING, normalizeMbMapping, mbMappingToBlePayload,
} from '../utils/mbConfig';
import {
  BleCapturePacket, BleCaptureSession,
  MAX_CAPTURE_SESSIONS, MAX_PACKETS_PER_SESSION,
  shouldIgnoreBleCapturePacket,
} from '../utils/bleCapture';
import { bleService } from '../services/BLEService';
import {
  getBestAvailableFixSync,
  primeLocationRuntimeCache,
} from '../utils/locationRuntimeBridge';
import {
  CustomSegmentLayout, normalizeSegmentLayout, buildRecalledSegmentsFromPreset,
  finalizeWledSegmentPayload, asSharedSegmentMaps, resolvePresetLedmap,
} from '../utils/segmentLayouts';
import { normalizeZonePolygon } from '../utils/utils';
import { clearBoardPresetSyncCache } from '../utils/blePresetCache';
import { loadBoardSyncMeta, saveBoardSyncMeta } from '../utils/boardSyncState';
import {
  DEFAULT_SHOW_SETTINGS,
  normalizeShowBinding,
  buildLegacyShowModeConfig,
  type ParkShowBinding,
  type ShowSettings,
  type ShowInstanceOverride,
} from '../utils/showBindings';
import { normalizeShowCue, type ShowCue } from '../utils/showCues';
import {
  beginCaptureBuffer, captureBufferLength, captureSessionId, endCaptureBuffer,
  noteIgnoredCapture, pushCapturePacket, takeCapturePackets,
} from '../services/captureBuffer';
import { finalizeCaptureJournal, recoverOrphanCaptures, startCaptureJournal, writeSessionPackets } from '../services/captureJournal';

export type { CustomSegmentLayout, WledSegmentDef } from '../utils/segmentLayouts';
export {
  buildLayoutPayload, summarizeLayout,
  normalizeSegmentDef, parseWledStateSegments, buildRecalledSegmentsFromPreset,
  finalizeWledSegmentPayload,
} from '../utils/segmentLayouts';
export { fetchWledSegmentsFromDevice } from '../utils/bleBoardSync';

export type { ParkConfig, ShowModeConfig } from '../utils/configMigration';
export type { MbMappingConfig, MbSegmentId, WledSegRef } from '../utils/mbConfig';
export {
  DEFAULT_MB_MAPPING, MB_COLOR_NAMES, MB_SEGMENT_META,
  normalizeMbMapping, mbMappingToBlePayload,
} from '../utils/mbConfig';

// ─────────────────────────────────────────────
// Store interface
// ─────────────────────────────────────────────

interface AppState {
  // Presets
  presets: Preset[];
  setPresets: (presets: Preset[]) => void;
  addOrUpdatePreset: (preset: Preset) => void;
  removePreset: (id: string) => void;

  // WLED library cache
  wledEffects:     WledEffect[];
  wledPalettes:    WledPalette[];
  wledFxData:      string[];
  setWledEffects:  (effects: WledEffect[]) => void;
  setWledPalettes: (palettes: WledPalette[]) => void;
  setWledFxData:   (fxdata: string[]) => void;

  // Custom palettes
  customPalettes:      CustomPalette[];
  savedColors:         SavedColor[];
  addSavedColor:       (c: SavedColor) => void;
  updateSavedColor:    (id: string, patch: Partial<SavedColor>) => void;
  removeSavedColor:    (id: string) => void;
  addCustomPalette:    (p: CustomPalette) => void;
  updateCustomPalette: (id: string, p: Partial<CustomPalette>) => void;
  removeCustomPalette: (id: string) => void;

  // Palette sets (park profiles)
  paletteSets:       PaletteSet[];
  activePaletteSetId: string | null;
  addPaletteSet:     (s: PaletteSet) => void;
  updatePaletteSet:  (id: string, s: Partial<PaletteSet>) => void;
  removePaletteSet:  (id: string) => void;
  setActivePaletteSet: (id: string | null) => void;

  // Segment layouts (reusable WLED multi-segment configs)
  customSegmentLayouts:      CustomSegmentLayout[];
  addCustomSegmentLayout:    (layout: CustomSegmentLayout) => void;
  updateCustomSegmentLayout: (id: string, layout: Partial<CustomSegmentLayout>) => void;
  removeCustomSegmentLayout: (id: string) => void;

  // Recall state
  recallState:    RecallState;
  setRecallState: (state: Partial<RecallState>) => void;

  // Zones
  zones:             Zone[];
  setZones:          (zones: Zone[]) => void;
  addZone:           (zone: Zone) => void;
  updateZone:        (id: string, zone: Partial<Zone>) => void;
  removeZone:        (id: string) => void;
  indoorZones:       IndoorZone[];
  addIndoorZone:     (zone: IndoorZone) => void;
  updateIndoorZone:  (id: string, zone: Partial<IndoorZone>) => void;
  removeIndoorZone:  (id: string) => void;

  // Active zones + GPS (set by useZoneManager)
  activeZoneIds:    string[];
  setActiveZoneIds: (ids: string[]) => void;
  userLocation:     LatLng | null;
  setUserLocation:  (loc: LatLng | null) => void;

  // Brightness
  brightnessConfig:    BrightnessConfig;
  setBrightnessConfig: (config: Partial<BrightnessConfig>) => void;

  /** Per-channel RGB curves — authored on web; app persists/pushes/toggles enabled. */
  colorCalibration: ColorCalibrationConfig;
  setColorCalibration: (config: Partial<ColorCalibrationConfig> | ColorCalibrationConfig) => void;

  // Device status
  deviceStatus:    DeviceStatus | null;
  setDeviceStatus: (status: DeviceStatus) => void;
  overrideDetail:  string | null;
  setOverrideDetail: (detail: string | null) => void;

  // Settings
  overrideKillOnZone:    boolean;
  setOverrideKillOnZone: (val: boolean) => void;
  /** Experimental: 'legacy' phone-resolves wled_raw; 'board' uses preset_apply when synced; 'wledDirect' phone→WLED HTTP for zone GPS. */
  presetApplyMode:       PresetApplyMode;
  setPresetApplyMode:    (val: PresetApplyMode) => void;
  /** When true (default), zone GPS applies auto-use wledDirect if WLED is reachable (unless mode is 'board'). */
  autoWledDirect:        boolean;
  setAutoWledDirect:     (val: boolean) => void;
  /** When true, zone GPS applies always attempt wledDirect first (skips reachability
   * probe/SSID check) before falling back to BLE. Overrides autoWledDirect's gating. */
  alwaysAttemptWledDirect:        boolean;
  setAlwaysAttemptWledDirect:     (val: boolean) => void;
  starlightEnabled:      boolean;
  setStarlightEnabled:   (val: boolean) => void;
  starlightTimeoutSec:   number;
  setStarlightTimeoutSec:(val: number) => void;
  magicBandEnabled:      boolean;
  setMagicBandEnabled:   (val: boolean) => void;
  magicBandTimeoutSec:   number;
  setMagicBandTimeoutSec:(val: number) => void;
  rulesPaused:           boolean;
  setRulesPaused:        (val: boolean) => void;
  logMarkerSnippets:     { key: string; value: string }[];
  setLogMarkerSnippets:  (snippets: { key: string; value: string }[]) => void;
  /** Continuous unmatched BLE Data packet log (firmware → app). Persisted toggle. */
  mbUnmatchedLogEnabled: boolean;
  setMbUnmatchedLogEnabled: (val: boolean) => void;
  /** Runtime rolling buffer (most-recent-first). Not persisted. */
  mbUnmatchedLog: MbUnmatchedEntry[];
  appendMbUnmatched: (entry: Omit<MbUnmatchedEntry, 'receivedAt'>) => void;
  clearMbUnmatchedLog: () => void;
  bleEffectTransitionMs: number;
  setBleEffectTransitionMs:(val: number) => void;
  wledSsid:              string;
  setWledSsid:           (val: string) => void;
  wledPass:              string;
  setWledPass:           (val: string) => void;
  wledIp:                string;
  setWledIp:             (val: string) => void;
  wledPort:              number;
  setWledPort:           (val: number) => void;
  /**
   * Logic board HTTP address (`illuma-logic.local` or a resolved IP).
   * Discovery populates this; fetch uses whatever is stored.
   */
  boardIp:               string;
  setBoardIp:            (val: string) => void;
  /** Background GPS poll interval (seconds) while zones are enabled. */
  locationPollSec:       number;
  setLocationPollSec:    (val: number) => void;
  mbMapping:             MbMappingConfig;
  setMbMapping:          (config: MbMappingConfig) => void;
  updateMbMapping:       (patch: Partial<MbMappingConfig>) => void;
  zonesEnabled:          boolean;
  setZonesEnabled:       (val: boolean) => void;
  syncMode:              'auto' | 'manual';
  setSyncMode:           (v: 'auto' | 'manual') => void;
  /** When off, the app never scans for or connects to the IllumaBuggy board. */
  boardConnectEnabled:   boolean;
  setBoardConnectEnabled:(val: boolean) => void;
  /** Park Mode: minimize BLE traffic — skip config push on connect; hide setup tabs. */
  parkMode:              boolean;
  setParkMode:           (val: boolean) => void;
  /** Status LED brightness on the logic board: 0=normal, 1=dim(~30%), 2=off. */
  statusLedMode:         0 | 1 | 2;
  setStatusLedMode:      (val: 0 | 1 | 2) => void;
  /** When true, the status LED stays dark while healthy (no green). */
  statusLedHideOk:       boolean;
  setStatusLedHideOk:    (val: boolean) => void;
  boardRole:             BoardRoleMode;
  setBoardRole:          (role: BoardRoleMode) => void;
  scannerMac:            string;
  setScannerMac:         (mac: string) => void;

  // Persistence
  loadFromStorage: () => Promise<void>;
  saveToStorage:   () => Promise<void>;
  ingestWledEffectsRaw:  (raw: string) => void;
  ingestWledPalettesRaw: (raw: string) => void;
  ingestWledFxDataRaw:   (raw: string) => void;
  syncBoardPresets:      (raw: string) => void;

  // Export / Import
  exportData: () => object;
  importData: (data: object) => void;

  // Parks (v3.0 grouping)
  parks:             ParkConfig[];
  activePark:        ParkConfig | null;
  setParks:          (parks: ParkConfig[]) => void;
  addPark:           (park: ParkConfig) => void;
  updatePark:        (id: string, patch: Partial<ParkConfig>) => void;
  removePark:        (id: string) => void;
  setActivePark:     (park: ParkConfig | null) => void;

  // v3.0 config (migration defaults; full UI in later sections)
  showModeConfig: ShowModeConfig;
  setShowModeConfig: (config: Partial<ShowModeConfig>) => void;
  showBindings: ParkShowBinding[];
  showSettings: ShowSettings;
  showInstanceOverrides: Record<string, ShowInstanceOverride>;
  /** Runtime: in-scope show in pre/live — zone GPS must not preempt show automation. */
  showProtectsZones: boolean;
  setShowProtectsZones: (protect: boolean) => void;
  upsertShowBinding: (binding: ParkShowBinding) => void;
  removeShowBinding: (id: string) => void;
  setShowSettings: (patch: Partial<ShowSettings>) => void;
  setShowInstanceOverride: (instanceId: string, patch: Partial<ShowInstanceOverride>) => void;
  cues: ShowCue[];
  setCues: (cues: ShowCue[]) => void;
  activeCue: { id: string; label: string; endsAt: number; remainSec: number } | null;
  setActiveCue: (cue: { id: string; label: string; endsAt: number; remainSec: number } | null) => void;
  ftbPresetId: string;
  setFtbPresetId: (id: string) => void;
  wandLab: WandLabConfig;
  magicBands: MagicBandPoolEntry[];
  setMagicBands: (bands: MagicBandPoolEntry[]) => void;

  // BLE packet capture (parade / show recording)
  bleCaptureActive:       boolean;
  bleCaptureDurationSec:  number;
  bleCaptureStartedAt:    number | null;
  bleCaptureEndsAt:       number | null;
  /** 1-based segment index while recording; increments on packet-limit rollover */
  bleCaptureSegment:      number;
  bleCaptureLiveCount:    number;
  bleCaptureBuffer:       BleCapturePacket[];
  bleCaptureSessions:     BleCaptureSession[];
  bleCaptureDraftName:    string;
  /** Persisted noise tags to skip during capture (`PING`, `WAND_IDLE`). */
  bleCaptureIgnoreTags:   string[];
  setBleCaptureIgnoreTags:(tags: string[]) => void;
  /** Runtime count of packets skipped by ignore filters. Not persisted. */
  bleCaptureIgnoredCount: number;
  /** Runtime-only: capture is borrowing the background location pipeline. */
  captureForcedLocationTracking: boolean;
  captureSource:          'firmware' | 'phone';
  setCaptureSource:       (v: 'firmware' | 'phone') => void;
  setBleCaptureDurationSec: (sec: number) => void;
  setBleCaptureDraftName:   (name: string) => void;
  startBleCapture:          () => void;
  stopBleCapture:           (reason?: string) => void;
  rolloverBleCapture:       () => void;
  appendBleCapturePacket:   (pkt: Omit<BleCapturePacket, 'receivedAt'>) => void;
  updateBleCapturePacketNote: (boardTs: number, hex: string, note: string) => void;
  deleteBleCaptureSession:  (id: string) => void;
  renameBleCaptureSession:  (id: string, name: string) => void;

  /** Apps Script Web App URL for Wand Lab Sheets (user-supplied, like Maps key). */
  sheetsEndpoint:           string;
  setSheetsEndpoint:        (val: string) => void;
  sheetsUploadQueue:        SheetsUploadItem[];
  /** Runtime only — not persisted. */
  sheetsUploadInFlight:     boolean;
  enqueueSheetsUpload:      (item: SheetsUploadItem) => void;
  dequeueSheetsUpload:      (sessionId: string) => void;
}

// ─────────────────────────────────────────────
// Defaults
// ─────────────────────────────────────────────

const DEFAULT_BRIGHTNESS: BrightnessConfig = {
  daytime: 200, nighttime: 80, indoor: 120, transitionMinutes: 30, solarThresholdDeg: 6,
};

export const LOCATION_POLL_SEC_MIN = 5;
export const LOCATION_POLL_SEC_MAX = 300;
export const DEFAULT_LOCATION_POLL_SEC = __DEV__ ? 5 : 30;

const DEFAULT_RECALL: RecallState = {
  effect: 'always', palette: 'always', parameters: 'memory', color: 'memory', segments: 'never',
};

const DEFAULT_SHOW_MODE: ShowModeConfig = {
  parade: { pre: '', live: '', post: '' },
  fireworks: { pre: '', live: '', post: '' },
};

const DEFAULT_WAND_LAB: WandLabConfig = { simIp: '', log: [] };
export const DEFAULT_BOARD_IP = 'illuma-logic.local';

const DEFAULT_PRESET_MEMORY: PresetMemory = {
  effect: true, palette: true, parameters: true, color: false, segments: false,
};

function normalizeColorRefEntry(raw: unknown): PresetColorRefEntry | PresetOverrideEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (o.mode === 'swatch' && typeof o.swatchId === 'string' && o.swatchId) {
    return { mode: 'swatch', swatchId: o.swatchId };
  }
  if (o.mode === 'custom' || o.mode === 'stored' || o.mode === 'default') {
    const out: PresetOverrideEntry = { mode: o.mode };
    if (o.value !== undefined) out.value = o.value as string | number | boolean;
    if (typeof o.swatchId === 'string') out.swatchId = o.swatchId;
    return out;
  }
  if (typeof o.value === 'string' && /^#?[0-9a-fA-F]{6}$/.test(o.value.trim())) {
    const hex = `#${o.value.trim().replace(/^#/, '').toLowerCase()}`;
    return { mode: 'custom', value: hex };
  }
  return null;
}

function normalizeColorRefs(raw: unknown, col?: number[][]): PresetColorRefEntry[] {
  if (Array.isArray(raw) && raw.length) {
    return raw
      .map(normalizeColorRefEntry)
      .filter((c): c is PresetColorRefEntry => !!c && (c.mode === 'swatch' || c.mode === 'custom'))
      .map(c => (c.mode === 'swatch'
        ? { mode: 'swatch' as const, swatchId: c.swatchId }
        : { mode: 'custom' as const, value: String(c.value || '') }));
  }
  if (!Array.isArray(col) || !col.length) return [];
  const rows = typeof col[0] === 'number' ? [col as unknown as number[]] : col;
  return rows
    .filter(rgb => Array.isArray(rgb) && rgb.length >= 3)
    .map(rgb => ({
      mode: 'custom' as const,
      value: `#${[rgb[0], rgb[1], rgb[2]]
        .map(x => Math.max(0, Math.min(255, Math.round(Number(x) || 0))).toString(16).padStart(2, '0'))
        .join('')}`,
    }));
}

function normalizeSegmentOverridesForPreset(
  raw: unknown,
): Record<string, PresetSegmentOverride> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, PresetSegmentOverride> = {};
  Object.entries(raw as Record<string, unknown>).forEach(([segId, ov]) => {
    if (!segId || segId === '_meta' || !ov || typeof ov !== 'object') return;
    const src = ov as Record<string, unknown>;
    const n: PresetSegmentOverride = {};
    (['fx', 'pal', 'sx', 'ix', 'c1', 'c2', 'c3', 'o1', 'o2', 'o3', 'blend'] as const).forEach((k) => {
      const entry = normalizeColorRefEntry(src[k]);
      if (entry && (entry.mode === 'stored' || entry.mode === 'default' || entry.mode === 'custom')) {
        n[k] = entry as PresetOverrideEntry;
      }
    });
    // rev/mi: stored inherits the map; custom must be a real boolean. default is rejected.
    (['rev', 'mi'] as const).forEach((k) => {
      const entry = normalizeColorRefEntry(src[k]);
      if (!entry || entry.mode === 'swatch') return;
      if (entry.mode === 'custom' && typeof entry.value === 'boolean') {
        n[k] = { mode: 'custom', value: entry.value };
      } else if (entry.mode === 'stored') {
        n[k] = { mode: 'stored' };
      }
    });
    if (Array.isArray(src.colors)) {
      n.colors = [0, 1, 2].map((i) => {
        const entry = normalizeColorRefEntry(src.colors![i]);
        return (entry as PresetOverrideEntry) || { mode: 'stored' as const };
      });
    }
    out[segId] = n;
  });
  return out;
}

function normalizeCustomSegmentMap(raw: unknown): PresetCustomSegmentMap | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const ledmapN = Number(o.ledmap);
  return {
    id: typeof o.id === 'string' && o.id ? o.id : 'custom',
    name: typeof o.name === 'string' && o.name.trim() ? o.name.trim() : '(custom to this preset)',
    ledmap: Number.isFinite(ledmapN) ? Math.max(0, Math.min(9, Math.round(ledmapN))) : 0,
    segments: Array.isArray(o.segments) ? o.segments : [],
  };
}

function normalizeColorLibrary(raw: unknown): PresetColorSwatch[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((c): c is Record<string, unknown> => !!c && typeof c === 'object')
    .filter(c => typeof c.id === 'string' && typeof c.hex === 'string')
    .map(c => ({
      id: c.id as string,
      name: typeof c.name === 'string' ? c.name : '',
      hex: (c.hex as string).startsWith('#') ? (c.hex as string) : `#${c.hex}`,
    }));
}

/** Normalize preset from board sync or legacy/web imports (accepts `global` alias for `wled`). */
export function normalizePreset(
  p: Partial<Preset> & { id: string; name: string; global?: PresetWled },
): Preset {
  const rawLook = ((p as { global?: PresetWled }).global ?? p.wled ?? { on: true }) as PresetWled & {
    pd?: unknown;
    transition?: unknown;
    colorRefs?: unknown;
  };
  // Drop dead/unconfirmed `pd` and legacy raw WLED `transition` tenths field —
  // app authors use transitionMs / transitionStyle instead.
  const { pd: _pd, transition: _legacyTransition, colorRefs: rawColorRefs, ...wledRest } = rawLook;

  const transitionMs = Number.isFinite(rawLook.transitionMs)
    ? Number(rawLook.transitionMs)
    : (rawLook.transitionMs === null ? null : undefined);
  const transitionStyle = (
    typeof rawLook.transitionStyle === 'string'
    && KNOWN_TRANSITION_STYLES.has(rawLook.transitionStyle)
  )
    ? rawLook.transitionStyle
    : (rawLook.transitionStyle === null ? null : undefined);

  let segmentMapId = typeof p.segmentMapId === 'string' ? p.segmentMapId : undefined;
  let customSegmentMap = normalizeCustomSegmentMap(p.customSegmentMap);
  const colorRefs = normalizeColorRefs(
    p.colorRefs ?? rawColorRefs,
    Array.isArray(wledRest.col) ? wledRest.col as number[][] : undefined,
  );
  const wled: PresetWled = {
    ...wledRest,
    on: wledRest.on ?? true,
    ...(transitionMs !== undefined ? { transitionMs } : {}),
    ...(transitionStyle !== undefined ? { transitionStyle } : {}),
  };
  // Prefer colorRefs for editing; keep raw col only when no refs (legacy).
  if (colorRefs.length) delete wled.col;

  // Legacy inline wled.seg → custom map (same as web).
  const inlineSegs = Array.isArray(wled.seg) ? wled.seg : [];
  if (!segmentMapId && inlineSegs.length > 0) {
    segmentMapId = '__custom__';
    customSegmentMap = {
      id: 'custom',
      name: '(custom to this preset)',
      ledmap: 0,
      segments: inlineSegs,
    };
    delete wled.seg;
  } else if (segmentMapId === '__custom__' && !customSegmentMap) {
    customSegmentMap = {
      id: 'custom',
      name: '(custom to this preset)',
      ledmap: 0,
      segments: [],
    };
  }

  return {
    id:        p.id,
    name:      p.name,
    wled,
    memory:    p.memory ?? DEFAULT_PRESET_MEMORY,
    tags:      normalizeTags(p.tags),
    segmentLayoutId: p.segmentLayoutId,
    segmentMapId,
    segmentOverrides: normalizeSegmentOverridesForPreset(p.segmentOverrides),
    segmentSourceMode: (p.segmentSourceMode === 'global' || p.segmentSourceMode === 'perSegment')
      ? p.segmentSourceMode
      : 'global',
    ledmap: Number.isInteger(p.ledmap)
      ? Math.max(0, Math.min(9, p.ledmap as number))
      : null,
    colorLibrary: normalizeColorLibrary(p.colorLibrary),
    customSegmentMap,
    colorRefs,
    createdAt: p.createdAt ?? Date.now(),
  };
}

export function normalizeCustomPalette(p: CustomPalette): CustomPalette {
  return { ...p, tags: normalizeTags(p.tags) };
}

export function normalizePaletteSet(s: PaletteSet): PaletteSet {
  return { ...s, tags: normalizeTags(s.tags) };
}

// ─────────────────────────────────────────────
// Store
// ─────────────────────────────────────────────

/** Extract a JSON array from chunked BLE catalog payloads (may include noise). */
function parseWledJsonArrayValue(raw: string | undefined): unknown[] | null {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return null;
  const start = trimmed.indexOf('[');
  const end = trimmed.lastIndexOf(']');
  if (start === -1 || end <= start) return null;
  try {
    const parsed = JSON.parse(trimmed.slice(start, end + 1));
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/** Extract a JSON string array from chunked BLE catalog payloads (may include noise). */
function parseWledJsonArray(raw: string | undefined): string[] | null {
  const parsed = parseWledJsonArrayValue(raw);
  if (!parsed) return null;
  return parsed as string[];
}

/** Accept the legacy /json/pal name array or the S3 [{id,name}, ...] catalog. */
function parseWledPaletteCatalog(raw: string | undefined): WledPalette[] | null {
  const parsed = parseWledJsonArrayValue(raw);
  if (!parsed) return null;
  if (parsed.length === 0) return [];
  if (typeof parsed[0] === 'string') {
    return parsed.map((name, id) => ({ id, name: String(name ?? '') }));
  }
  const palettes: WledPalette[] = [];
  for (const item of parsed) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as { id?: unknown; name?: unknown };
    const id = Number(rec.id);
    const name = String(rec.name ?? '');
    if (!Number.isFinite(id) || id < 0 || !name) continue;
    palettes.push({ id: Math.round(id), name });
  }
  return palettes;
}

const failedLoadKeys = new Set<string>();
let storageWritable = false;

function buildCaptureSession(
  s: {
    bleCaptureBuffer: BleCapturePacket[];
    bleCaptureDraftName: string;
    bleCaptureStartedAt: number | null;
  },
  endedAt: number,
  segment: number,
  forcePartSuffix: boolean,
): BleCaptureSession {
  const startedAt = s.bleCaptureStartedAt ?? endedAt;
  const baseName = s.bleCaptureDraftName.trim() || `Capture ${new Date(startedAt).toLocaleString()}`;
  const name = forcePartSuffix || segment > 1 ? `${baseName} · ${segment}` : baseName;
  return {
    id: `cap_${endedAt}_p${segment}`,
    name,
    startedAt,
    endedAt,
    durationSec: Math.round((endedAt - startedAt) / 1000),
    packets: s.bleCaptureBuffer,
  };
}

function prependCaptureSession(
  sessions: BleCaptureSession[],
  session: BleCaptureSession,
): BleCaptureSession[] {
  const next = [session, ...sessions];
  return next.length > MAX_CAPTURE_SESSIONS ? next.slice(0, MAX_CAPTURE_SESSIONS) : next;
}

export const useAppStore = create<AppState>((set, get) => ({
  presets:             [],
  wledEffects:         [],
  wledPalettes:        [],
  wledFxData:          [],
  customPalettes:      [],
  savedColors:         [],
  paletteSets:         [],
  activePaletteSetId:  null,
  customSegmentLayouts: [],
  recallState:         DEFAULT_RECALL,
  zones:               [],
  indoorZones:         [],
  activeZoneIds:       [],
  userLocation:        null,
  deviceStatus:        null,
  overrideDetail:      null,
  overrideKillOnZone:  false,
  presetApplyMode:     'legacy' as PresetApplyMode,
  autoWledDirect:      true,
  alwaysAttemptWledDirect: false,
  starlightEnabled:    true,
  starlightTimeoutSec: 15,
  magicBandEnabled:    true,
  magicBandTimeoutSec: 15,
  rulesPaused:         false,
  logMarkerSnippets:   [],
  mbUnmatchedLogEnabled: false,
  mbUnmatchedLog:      [],
  bleEffectTransitionMs: 700,
  wledSsid:            '',
  wledPass:            '',
  wledIp:              '',
  wledPort:            80,
  boardIp:             DEFAULT_BOARD_IP,
  sheetsEndpoint:      '',
  sheetsUploadQueue:   [],
  sheetsUploadInFlight: false,
  locationPollSec:     DEFAULT_LOCATION_POLL_SEC,
  mbMapping:           DEFAULT_MB_MAPPING,
  zonesEnabled:        true,
  syncMode:            'auto',
  boardConnectEnabled: true,
  parkMode:            false,
  statusLedMode:       0,
  statusLedHideOk:     false,
  boardRole:           'standalone',
  scannerMac:          '',
  brightnessConfig:    DEFAULT_BRIGHTNESS,
  colorCalibration:    createEmptyColorCalibration(),
  bleCaptureActive:       false,
  bleCaptureDurationSec:  900,
  bleCaptureStartedAt:    null,
  bleCaptureEndsAt:       null,
  bleCaptureSegment:      1,
  bleCaptureLiveCount:    0,
  bleCaptureBuffer:       [],
  bleCaptureSessions:     [],
  bleCaptureDraftName:    'Parade capture',
  bleCaptureIgnoreTags:   [],
  bleCaptureIgnoredCount: 0,
  captureForcedLocationTracking: false,
  captureSource:          'firmware',
  parks:                  [],
  activePark:             null,
  showModeConfig:         DEFAULT_SHOW_MODE,
  showBindings:           [],
  showSettings:           { ...DEFAULT_SHOW_SETTINGS },
  showInstanceOverrides:  {},
  cues:                   [],
  activeCue:              null,
  showProtectsZones:      false,
  ftbPresetId:            '',
  wandLab:                DEFAULT_WAND_LAB,
  magicBands:             [],
  setMagicBands: (magicBands) => { set({ magicBands: normalizeMagicBands(magicBands) }); get().saveToStorage(); },

  // Presets
  setPresets: (presets) => set({ presets }),
  addOrUpdatePreset: (preset) => set(s => {
    const idx = s.presets.findIndex(p => p.id === preset.id);
    if (idx >= 0) { const u = [...s.presets]; u[idx] = preset; return { presets: u }; }
    return { presets: [...s.presets, preset] };
  }),
  removePreset: (id) => set(s => ({ presets: s.presets.filter(p => p.id !== id) })),

  // Parks
  setParks: (parks) => set({ parks }),
  addPark: (park) => set(s => ({ parks: [...s.parks, park] })),
  updatePark: (id, patch) => set(s => ({
    parks: s.parks.map(p => p.id === id ? { ...p, ...patch } : p),
  })),
  removePark: (id) => set(s => ({
    parks: s.parks.filter(p => p.id !== id),
    zones: s.zones.map(z => z.parkId === id ? { ...z, parkId: undefined } : z),
    indoorZones: s.indoorZones.map(z => z.parkId === id ? { ...z, parkId: undefined } : z),
  })),
  setActivePark: (activePark) => set(s => {
    if (s.activePark?.id === activePark?.id) return s;
    return {
      activePark,
      showModeConfig: buildLegacyShowModeConfig(s.showBindings, activePark?.id),
    };
  }),

  setShowModeConfig: (patch) => set(s => ({
    showModeConfig: {
      ...s.showModeConfig,
      ...patch,
      parade: { ...s.showModeConfig.parade, ...(patch.parade ?? {}) },
      fireworks: { ...s.showModeConfig.fireworks, ...(patch.fireworks ?? {}) },
    },
  })),

  upsertShowBinding: (binding) => set(s => {
    const next = s.showBindings.filter(b => b.id !== binding.id);
    next.push(binding);
    return {
      showBindings: next,
      showModeConfig: buildLegacyShowModeConfig(next, s.activePark?.id),
    };
  }),

  removeShowBinding: (id) => set(s => {
    const next = s.showBindings.filter(b => b.id !== id);
    return {
      showBindings: next,
      showModeConfig: buildLegacyShowModeConfig(next, s.activePark?.id),
    };
  }),

  setShowSettings: (patch) => set(s => ({
    showSettings: { ...s.showSettings, ...patch },
  })),

  setShowInstanceOverride: (instanceId, patch) => set(s => ({
    showInstanceOverrides: {
      ...s.showInstanceOverrides,
      [instanceId]: { ...s.showInstanceOverrides[instanceId], ...patch },
    },
  })),

  setShowProtectsZones: (showProtectsZones) => set({ showProtectsZones }),
  setCues: (cues) => set({ cues }),
  setActiveCue: (activeCue) => set({ activeCue }),

  setFtbPresetId: (ftbPresetId) => set({ ftbPresetId }),

  // WLED cache
  setWledEffects:  (wledEffects)  => set({ wledEffects }),
  setWledPalettes: (wledPalettes) => set({ wledPalettes }),
  setWledFxData:   (wledFxData)   => set({ wledFxData }),

  // Custom palettes
  addCustomPalette:    (p)     => set(s => ({ customPalettes: [...s.customPalettes, p] })),
  updateCustomPalette: (id, p) => set(s => ({ customPalettes: s.customPalettes.map(cp => cp.id === id ? { ...cp, ...p } : cp) })),
  removeCustomPalette: (id)    => set(s => ({ customPalettes: s.customPalettes.filter(cp => cp.id !== id) })),

  addSavedColor:    (c)     => set(s => ({ savedColors: [...s.savedColors, c] })),
  updateSavedColor: (id, p) => set(s => ({ savedColors: s.savedColors.map(c => c.id === id ? { ...c, ...p } : c) })),
  removeSavedColor: (id)    => set(s => ({ savedColors: s.savedColors.filter(c => c.id !== id) })),

  // Palette sets
  addPaletteSet:    (ps)    => set(s => ({ paletteSets: [...s.paletteSets, ps] })),
  updatePaletteSet: (id, s) => set(st => ({ paletteSets: st.paletteSets.map(ps => ps.id === id ? { ...ps, ...s } : ps) })),
  removePaletteSet: (id)    => set(s => ({ paletteSets: s.paletteSets.filter(ps => ps.id !== id) })),
  setActivePaletteSet: (id) => set({ activePaletteSetId: id }),

  addCustomSegmentLayout: (layout) => set(s => ({
    customSegmentLayouts: [...s.customSegmentLayouts, layout],
  })),
  updateCustomSegmentLayout: (id, patch) => set(s => ({
    customSegmentLayouts: s.customSegmentLayouts.map(l => l.id === id ? { ...l, ...patch } : l),
  })),
  removeCustomSegmentLayout: (id) => set(s => ({
    customSegmentLayouts: s.customSegmentLayouts.filter(l => l.id !== id),
    presets: s.presets.map(p => p.segmentLayoutId === id ? { ...p, segmentLayoutId: undefined } : p),
  })),

  // Recall
  setRecallState: (partial) => set(s => ({ recallState: { ...s.recallState, ...partial } })),

  // Zones
  setZones:         (zones)     => set({ zones }),
  addZone:          (zone)      => set(s => ({ zones: [...s.zones, zone] })),
  updateZone:       (id, zone)  => set(s => ({ zones: s.zones.map(z => z.id === id ? { ...z, ...zone } : z) })),
  removeZone:       (id)        => set(s => ({ zones: s.zones.filter(z => z.id !== id) })),
  addIndoorZone:    (zone)      => set(s => ({ indoorZones: [...s.indoorZones, zone] })),
  updateIndoorZone: (id, zone)  => set(s => ({ indoorZones: s.indoorZones.map(z => z.id === id ? { ...z, ...zone } : z) })),
  removeIndoorZone: (id)        => set(s => ({ indoorZones: s.indoorZones.filter(z => z.id !== id) })),
  setActiveZoneIds: (activeZoneIds) => set({ activeZoneIds }),
  setUserLocation:  (userLocation)  => set({ userLocation }),

  // Brightness
  setBrightnessConfig: (config) => set(s => ({ brightnessConfig: { ...s.brightnessConfig, ...config } })),
  setColorCalibration: (config) => set(s => ({
    colorCalibration: normalizeColorCalibration({ ...s.colorCalibration, ...config }),
  })),

  // Device
  setDeviceStatus:       (deviceStatus) => set({ deviceStatus }),
  setOverrideDetail:     (overrideDetail) => set({ overrideDetail }),
  setOverrideKillOnZone: (val)          => set({ overrideKillOnZone: val }),
  setPresetApplyMode:    (val)          => set({ presetApplyMode: val }),
  setAutoWledDirect:     (val)          => set({ autoWledDirect: val }),
  setAlwaysAttemptWledDirect: (val)     => set({ alwaysAttemptWledDirect: val }),
  setStarlightEnabled:   (val)          => set({ starlightEnabled: val }),
  setStarlightTimeoutSec:(val)          => set({ starlightTimeoutSec: val }),
  setMagicBandEnabled:   (val)          => set({ magicBandEnabled: val }),
  setMagicBandTimeoutSec:(val)          => set({ magicBandTimeoutSec: val }),
  setRulesPaused: (val) => {
    set({ rulesPaused: val });
    if (bleService.isConnected()) void bleService.sendRulesPaused(val);
    get().saveToStorage();
  },
  setLogMarkerSnippets: (snippets) => {
    set({ logMarkerSnippets: snippets });
    get().saveToStorage();
  },
  setMbUnmatchedLogEnabled: (val) => {
    set({ mbUnmatchedLogEnabled: val });
    // Enable only when session is ready; always send disable while connected.
    if (val ? bleService.isSessionReady() : bleService.isConnected()) {
      void bleService.sendMbUnmatchedLogConfig(val);
    }
    get().saveToStorage();
  },
  appendMbUnmatched: (entry) => {
    const next: MbUnmatchedEntry = { ...entry, receivedAt: Date.now() };
    set(s => ({
      mbUnmatchedLog: [next, ...s.mbUnmatchedLog].slice(0, MAX_MB_UNMATCHED_LOG),
    }));
  },
  clearMbUnmatchedLog: () => set({ mbUnmatchedLog: [] }),
  setBleEffectTransitionMs:(val)        => set({ bleEffectTransitionMs: val }),
  setWledSsid:           (val)          => set({ wledSsid: val }),
  setWledPass:           (val)          => set({ wledPass: val }),
  setWledIp: (val) => {
    set({ wledIp: val });
    // Dynamic import avoids a static cycle (wledDirect imports this store).
    void import('../utils/wledDirect').then(m => m.invalidateWledReachabilityCache());
  },
  setWledPort: (val) => {
    set({ wledPort: val });
    void import('../utils/wledDirect').then(m => m.invalidateWledReachabilityCache());
  },
  setBoardIp:            (val)          => set({ boardIp: val }),
  setSheetsEndpoint:     (val)          => { set({ sheetsEndpoint: val }); get().saveToStorage(); },
  enqueueSheetsUpload:   (item)         => set((s) => {
    if (s.sheetsUploadQueue.some((q) => q.sessionId === item.sessionId)) return s;
    return { sheetsUploadQueue: [...s.sheetsUploadQueue, item] };
  }),
  dequeueSheetsUpload:   (sessionId)    => {
    set((s) => ({
      sheetsUploadQueue: s.sheetsUploadQueue.filter((q) => q.sessionId !== sessionId),
    }));
    get().saveToStorage();
  },
  setLocationPollSec:    (val)          => set({
    locationPollSec: Math.min(LOCATION_POLL_SEC_MAX, Math.max(LOCATION_POLL_SEC_MIN, val)),
  }),
  setMbMapping:          (mbMapping)   => set({ mbMapping: normalizeMbMapping(mbMapping) }),
  updateMbMapping:       (patch)       => set(s => ({ mbMapping: normalizeMbMapping({ ...s.mbMapping, ...patch }) })),
  setZonesEnabled:       (val)          => set({ zonesEnabled: val }),
  setSyncMode:           (val)          => { set({ syncMode: val }); get().saveToStorage(); },
  setBoardConnectEnabled:(val)          => { set({ boardConnectEnabled: val }); get().saveToStorage(); },
  setParkMode:           (val)          => { set({ parkMode: val }); get().saveToStorage(); },
  setStatusLedMode:      (val)          => { set({ statusLedMode: val }); get().saveToStorage(); },
  setStatusLedHideOk:    (val)          => { set({ statusLedHideOk: val }); get().saveToStorage(); },
  setBoardRole:          (role)         => { set({ boardRole: role }); get().saveToStorage(); },
  setScannerMac:         (mac)          => set({ scannerMac: mac }),

  setCaptureSource:         (val) => set({ captureSource: val }),
  setBleCaptureDurationSec: (sec) => set({ bleCaptureDurationSec: sec }),
  setBleCaptureDraftName:   (name) => set({ bleCaptureDraftName: name }),
  setBleCaptureIgnoreTags:  (tags) => {
    set({ bleCaptureIgnoreTags: tags });
    get().saveToStorage();
  },

  startBleCapture: () => {
    const s = get();
    if (s.bleCaptureActive) return;
    const startedAt = Date.now();
    const durationSec = s.bleCaptureDurationSec;
    const sessionId = `cap_${startedAt}_p1`;
    set({
      bleCaptureActive: true,
      bleCaptureStartedAt: startedAt,
      bleCaptureEndsAt: durationSec > 0 ? startedAt + durationSec * 1000 : null,
      bleCaptureSegment: 1,
      bleCaptureLiveCount: 0,
      bleCaptureBuffer: [],
      bleCaptureIgnoredCount: 0,
      captureForcedLocationTracking: true,
    });
    beginCaptureBuffer(sessionId);
    void startCaptureJournal({
      id: sessionId,
      name: s.bleCaptureDraftName.trim() || `Capture ${new Date(startedAt).toLocaleString()}`,
      startedAt,
      segment: 1,
      draftName: s.bleCaptureDraftName,
      endsAt: durationSec > 0 ? startedAt + durationSec * 1000 : null,
    });
    void primeLocationRuntimeCache();
  },

  stopBleCapture: (reason = 'manual') => {
    const s = get();
    const packets = takeCapturePackets();
    if (!s.bleCaptureActive && packets.length === 0) {
      set({
        bleCaptureActive: false,
        bleCaptureStartedAt: null,
        bleCaptureEndsAt: null,
        bleCaptureSegment: 1,
        captureForcedLocationTracking: false,
      });
      return;
    }
    const endedAt = Date.now();
    const journalId = captureSessionId();
    const session = buildCaptureSession(
      { ...s, bleCaptureBuffer: packets },
      endedAt,
      s.bleCaptureSegment,
      false,
    );
    if (journalId) session.id = journalId;
    session.packetCount = packets.length;
    const stored = { ...session, packets: [] as BleCapturePacket[] };
    endCaptureBuffer();
    set({
      bleCaptureActive: false,
      bleCaptureStartedAt: null,
      bleCaptureEndsAt: null,
      bleCaptureSegment: 1,
      bleCaptureLiveCount: 0,
      bleCaptureBuffer: [],
      captureForcedLocationTracking: false,
      bleCaptureSessions: prependCaptureSession(s.bleCaptureSessions, stored),
    });
    void (async () => {
      if (journalId) await finalizeCaptureJournal(journalId);
      if (packets.length > 0) {
        get().enqueueSheetsUpload({
          sessionId: session.id,
          enqueuedAt: Date.now(),
          attempts: 0,
          lastAttemptAt: null,
          lastError: null,
        });
      }
      get().saveToStorage();
    })();
    console.log(`[Capture] Stopped (${reason}): ${packets.length} packets`);
  },

  rolloverBleCapture: () => {
    const s = get();
    const packets = takeCapturePackets();
    if (!s.bleCaptureActive || packets.length === 0) return;
    const endedAt = Date.now();
    const journalId = captureSessionId();
    const session = buildCaptureSession(
      { ...s, bleCaptureBuffer: packets },
      endedAt,
      s.bleCaptureSegment,
      true,
    );
    if (journalId) session.id = journalId;
    session.packetCount = packets.length;
    const stored = { ...session, packets: [] as BleCapturePacket[] };
    const nextSegment = s.bleCaptureSegment + 1;
    const nextId = `cap_${endedAt}_p${nextSegment}`;
    endCaptureBuffer();
    beginCaptureBuffer(nextId);
    void startCaptureJournal({
      id: nextId,
      name: s.bleCaptureDraftName,
      startedAt: endedAt,
      segment: nextSegment,
      draftName: s.bleCaptureDraftName,
      endsAt: null,
    });
    set({
      bleCaptureSessions: prependCaptureSession(s.bleCaptureSessions, stored),
      bleCaptureBuffer: [],
      bleCaptureLiveCount: 0,
      bleCaptureStartedAt: endedAt,
      bleCaptureSegment: nextSegment,
    });
    void finalizeCaptureJournal(journalId ?? session.id);
    get().enqueueSheetsUpload({
      sessionId: session.id,
      enqueuedAt: Date.now(),
      attempts: 0,
      lastAttemptAt: null,
      lastError: null,
    });
    get().saveToStorage();
    console.log(
      `[Capture] Rolled over part ${s.bleCaptureSegment} (${packets.length} packets) → part ${nextSegment}`,
    );
  },

  appendBleCapturePacket: (pkt) => {
    const s = get();
    if (!s.bleCaptureActive) return;
    if (shouldIgnoreBleCapturePacket(pkt.tag, pkt.hex, s.bleCaptureIgnoreTags)) {
      noteIgnoredCapture();
      return;
    }
    if (captureBufferLength() >= MAX_PACKETS_PER_SESSION) {
      get().rolloverBleCapture();
    }
    const active = get();
    if (!active.bleCaptureActive) return;
    const gps = getBestAvailableFixSync(active.userLocation);
    const entry: BleCapturePacket = {
      ...pkt,
      receivedAt: Date.now(),
      ...(gps ? {
        lat: gps.latitude,
        lng: gps.longitude,
        ...(gps.accuracyM != null ? { accuracyM: gps.accuracyM } : {}),
        gpsUpdatedAt: gps.updatedAt,
      } : {}),
    };
    pushCapturePacket(entry);
  },

  updateBleCapturePacketNote: (boardTs, hex, note) => {
    set(s => ({
      bleCaptureSessions: s.bleCaptureSessions.map(session => ({
        ...session,
        packets: session.packets.map(p =>
          p.boardTs === boardTs && p.hex === hex ? { ...p, note } : p,
        ),
      })),
    }));
    get().saveToStorage();
  },

  deleteBleCaptureSession: (id) => {
    set(s => ({ bleCaptureSessions: s.bleCaptureSessions.filter(x => x.id !== id) }));
    get().saveToStorage();
  },

  renameBleCaptureSession: (id, name) => {
    set(s => ({
      bleCaptureSessions: s.bleCaptureSessions.map(x =>
        x.id === id ? { ...x, name: name.trim() || x.name } : x,
      ),
    }));
    get().saveToStorage();
  },

  // Persistence
  loadFromStorage: async () => {
    try {
      const keys = ['presets','zones','indoorZones','brightnessConfig','colorCalibration','overrideKillOnZone',
                    'presetApplyMode','autoWledDirect','alwaysAttemptWledDirect',
                    'starlightEnabled','starlightTimeoutSec','magicBandEnabled',
                    'magicBandTimeoutSec','rulesPaused','logMarkerSnippets','mbUnmatchedLogEnabled',
                    'bleEffectTransitionMs',
                    'wledSsid','wledPass','wledIp','wledPort','boardIp','sheetsEndpoint','sheetsUploadQueue',
                    'zonesEnabled','syncMode','boardConnectEnabled','parkMode',
                    'statusLedMode','statusLedHideOk',
                    'boardRole','scannerMac','locationPollSec','mbMapping',
                    'recallState','bleCaptureSessions','bleCaptureDurationSec','bleCaptureDraftName',
                    'bleCaptureIgnoreTags',
                    'customPalettes','savedColors','paletteSets','activePaletteSetId',
                    'customSegmentLayouts','parks','showModeConfig','showBindings','showSettings',
                    'showInstanceOverrides','cues','ftbPresetId','wandLab','magicBands',
                    'wledEffects','wledPalettes','wledFxData'];
      const d: Record<string, any> = {};
      failedLoadKeys.clear();
      for (const key of keys) {
        try {
          const v = await AsyncStorage.getItem(key);
          if (!v) continue;
          try {
            d[key] = JSON.parse(v);
          } catch {
            if (key === 'ftbPresetId') d[key] = v;
            else {
              failedLoadKeys.add(key);
              console.warn(`[Store] Skipping corrupt storage key "${key}"`);
            }
          }
        } catch (e) {
          failedLoadKeys.add(key);
          console.warn(`[Store] Could not read "${key}"`, e);
        }
      }
      void AsyncStorage.multiRemove(['mbSegmentLayouts', 'mbActiveSegmentLayoutId']);
      const mbMapping = normalizeMbMapping(d.mbMapping);
      set({
        presets:            (d.presets ?? []).map((p: Preset) => normalizePreset(p)),
        zones:              (d.zones ?? []).map((z: Zone) => normalizeZonePolygon(z)),
        indoorZones:        (d.indoorZones ?? []).map((z: IndoorZone) => normalizeZonePolygon(z)),
        brightnessConfig:   d.brightnessConfig   ?? DEFAULT_BRIGHTNESS,
        colorCalibration:   normalizeColorCalibration(d.colorCalibration),
        overrideKillOnZone: d.overrideKillOnZone ?? false,
        presetApplyMode:    (d.presetApplyMode === 'board' || d.presetApplyMode === 'wledDirect'
          ? d.presetApplyMode : 'legacy') as PresetApplyMode,
        autoWledDirect:     d.autoWledDirect ?? true,
        alwaysAttemptWledDirect: d.alwaysAttemptWledDirect ?? false,
        starlightEnabled:   d.starlightEnabled   ?? true,
        starlightTimeoutSec:d.starlightTimeoutSec ?? 15,
        magicBandEnabled:   d.magicBandEnabled   ?? true,
                magicBandTimeoutSec:d.magicBandTimeoutSec ?? 15,
        rulesPaused:        !!d.rulesPaused,
        logMarkerSnippets:  Array.isArray(d.logMarkerSnippets) ? d.logMarkerSnippets : [],
        mbUnmatchedLogEnabled: d.mbUnmatchedLogEnabled ?? false,
        bleEffectTransitionMs: d.bleEffectTransitionMs ?? 700,
        wledSsid:           d.wledSsid           ?? '',
        wledPass:           d.wledPass           ?? '',
        wledIp:             d.wledIp             ?? '',
        wledPort:           d.wledPort           ?? 80,
        boardIp:            (typeof d.boardIp === 'string' && d.boardIp.trim()) ? d.boardIp : DEFAULT_BOARD_IP,
        sheetsEndpoint:     typeof d.sheetsEndpoint === 'string' ? d.sheetsEndpoint : '',
        sheetsUploadQueue:  Array.isArray(d.sheetsUploadQueue) ? d.sheetsUploadQueue : [],
        zonesEnabled:       d.zonesEnabled       ?? true,
        syncMode:           d.syncMode           ?? 'auto',
        boardConnectEnabled:d.boardConnectEnabled ?? true,
        parkMode:           d.parkMode ?? false,
        statusLedMode:      (d.statusLedMode as 0 | 1 | 2) ?? 0,
        statusLedHideOk:    !!d.statusLedHideOk,
        boardRole:          (d.boardRole as BoardRoleMode) ?? 'standalone',
        scannerMac:         (d.scannerMac as string) ?? '',
        locationPollSec:    d.locationPollSec ?? DEFAULT_LOCATION_POLL_SEC,
        mbMapping,
        recallState:        d.recallState        ?? DEFAULT_RECALL,
        customPalettes:     (d.customPalettes ?? []).map((p: CustomPalette) => normalizeCustomPalette(p)),
        savedColors:        d.savedColors ?? [],
        paletteSets:        (d.paletteSets ?? []).map((s: PaletteSet) => normalizePaletteSet(s)),
        activePaletteSetId: d.activePaletteSetId ?? null,
        customSegmentLayouts: (d.customSegmentLayouts ?? [])
          .map((l: CustomSegmentLayout) => normalizeSegmentLayout(l))
          .filter(Boolean) as CustomSegmentLayout[],
        wledEffects:        d.wledEffects        ?? [],
        wledPalettes:       d.wledPalettes       ?? [],
        wledFxData:         d.wledFxData         ?? [],
        bleCaptureSessions: d.bleCaptureSessions ?? [],
        bleCaptureDurationSec: d.bleCaptureDurationSec ?? 900,
        bleCaptureDraftName:   d.bleCaptureDraftName   ?? 'Parade capture',
        bleCaptureIgnoreTags:  Array.isArray(d.bleCaptureIgnoreTags) ? d.bleCaptureIgnoreTags : [],
        parks:              d.parks              ?? [],
        activePark:         null,
        showModeConfig:     d.showModeConfig     ?? DEFAULT_SHOW_MODE,
        showBindings:       Array.isArray(d.showBindings)
          ? d.showBindings.map((b: ParkShowBinding) => normalizeShowBinding(b, d.showSettings ?? DEFAULT_SHOW_SETTINGS)).filter(Boolean) as ParkShowBinding[]
          : [],
        showSettings:       { ...DEFAULT_SHOW_SETTINGS, ...(d.showSettings ?? {}) },
        showInstanceOverrides: d.showInstanceOverrides ?? {},
        cues: Array.isArray(d.cues)
          ? d.cues.map((c: unknown) => normalizeShowCue(c)).filter((c): c is ShowCue => !!c)
          : [],
        ftbPresetId:        d.ftbPresetId        ?? '',
        wandLab:            d.wandLab            ?? DEFAULT_WAND_LAB,
        magicBands:         normalizeMagicBands(d.magicBands),
      });

      // One-time: presets saved to board NVS via the old legacy-fallback shape (wled-keyed,
      // no top-level fx/pal/col) silently break board-resolved preset_apply. Force every
      // preset to re-sync once so ensurePresetOnBoard re-sends the new-shape doc.
      // Clear both in-memory and persisted synced ids — otherwise connectBootstrap's
      // restoreBoardPresetSyncCache would re-poison the cache from board sync meta.
      const MIGRATION_KEY = 'migratedBoardPresetLegacyFallback_v1';
      if (!(await AsyncStorage.getItem(MIGRATION_KEY))) {
        clearBoardPresetSyncCache();
        const meta = await loadBoardSyncMeta();
        if (meta) {
          await saveBoardSyncMeta({ ...meta, syncedPresetIds: [] });
        }
        await AsyncStorage.setItem(MIGRATION_KEY, '1');
      }
      const withPackets = (get().bleCaptureSessions || []).filter((sess) => sess.packets?.length);
      for (const sess of withPackets) {
        try { await writeSessionPackets(sess); } catch (e) { console.warn('[Capture] journal migrate failed', e); }
      }
      if (withPackets.length) {
        set({
          bleCaptureSessions: get().bleCaptureSessions.map((sess) => (
            sess.packets?.length ? { ...sess, packetCount: sess.packets.length, packets: [] } : sess
          )),
        });
      }
      try {
        const recovered = await recoverOrphanCaptures();
        if (recovered.length) {
          const known = new Set(get().bleCaptureSessions.map((sess) => sess.id));
          const extra = recovered
            .filter((sess) => !known.has(sess.id))
            .map((sess) => ({ ...sess, packets: [] as BleCapturePacket[] }));
          if (extra.length) {
            set({ bleCaptureSessions: [...extra, ...get().bleCaptureSessions].slice(0, 20) });
            for (const sess of extra) {
              get().enqueueSheetsUpload({
                sessionId: sess.id,
                enqueuedAt: Date.now(),
                attempts: 0,
                lastAttemptAt: null,
                lastError: null,
              });
            }
          }
        }
      } catch (e) {
        console.warn('[Capture] orphan recover failed', e);
      }
      storageWritable = true;
    } catch (e) { console.error('[Store] Load error:', e); }
  },

  saveToStorage: async () => {
    if (!storageWritable) {
      console.warn('[Store] Save skipped — storage was not loaded');
      return;
    }
    try {
      const s = get();
      const pairs: [string, string][] = [
        ['presets',            JSON.stringify(s.presets)],
        ['zones',              JSON.stringify(s.zones)],
        ['indoorZones',        JSON.stringify(s.indoorZones)],
        ['brightnessConfig',   JSON.stringify(s.brightnessConfig)],
        ['colorCalibration',   JSON.stringify(s.colorCalibration)],
        ['overrideKillOnZone', JSON.stringify(s.overrideKillOnZone)],
        ['presetApplyMode', JSON.stringify(s.presetApplyMode)],
        ['autoWledDirect', JSON.stringify(s.autoWledDirect)],
        ['alwaysAttemptWledDirect', JSON.stringify(s.alwaysAttemptWledDirect)],
        ['starlightEnabled',   JSON.stringify(s.starlightEnabled)],
        ['starlightTimeoutSec',JSON.stringify(s.starlightTimeoutSec)],
        ['magicBandEnabled',   JSON.stringify(s.magicBandEnabled)],
        ['magicBandTimeoutSec',JSON.stringify(s.magicBandTimeoutSec)],
        ['rulesPaused',        JSON.stringify(s.rulesPaused)],
        ['logMarkerSnippets',  JSON.stringify(s.logMarkerSnippets)],
        ['mbUnmatchedLogEnabled', JSON.stringify(s.mbUnmatchedLogEnabled)],
        ['bleEffectTransitionMs', JSON.stringify(s.bleEffectTransitionMs)],
        ['wledSsid',           JSON.stringify(s.wledSsid)],
        ['wledPass',           JSON.stringify(s.wledPass)],
        ['wledIp',             JSON.stringify(s.wledIp)],
        ['wledPort',           JSON.stringify(s.wledPort)],
        ['boardIp',            JSON.stringify(s.boardIp)],
        ['sheetsEndpoint',     JSON.stringify(s.sheetsEndpoint)],
        ['sheetsUploadQueue',  JSON.stringify(s.sheetsUploadQueue)],
        ['zonesEnabled',       JSON.stringify(s.zonesEnabled)],
        ['syncMode',           JSON.stringify(s.syncMode)],
        ['boardConnectEnabled', JSON.stringify(s.boardConnectEnabled)],
        ['parkMode',            JSON.stringify(s.parkMode)],
        ['statusLedMode',       JSON.stringify(s.statusLedMode)],
        ['statusLedHideOk',     JSON.stringify(s.statusLedHideOk)],
        ['boardRole',           JSON.stringify(s.boardRole)],
        ['scannerMac',          JSON.stringify(s.scannerMac)],
        ['locationPollSec',    JSON.stringify(s.locationPollSec)],
        ['mbMapping',          JSON.stringify(s.mbMapping)],
        ['recallState',        JSON.stringify(s.recallState)],
        ['customPalettes',     JSON.stringify(s.customPalettes)],
        ['savedColors',        JSON.stringify(s.savedColors)],
        ['paletteSets',        JSON.stringify(s.paletteSets)],
        ['activePaletteSetId', JSON.stringify(s.activePaletteSetId)],
        ['customSegmentLayouts', JSON.stringify(s.customSegmentLayouts)],
        ['wledEffects',        JSON.stringify(s.wledEffects)],
        ['wledPalettes',       JSON.stringify(s.wledPalettes)],
        ['wledFxData',         JSON.stringify(s.wledFxData)],
        ['bleCaptureSessions', JSON.stringify(s.bleCaptureSessions.map((sess) => (
          { ...sess, packets: [], packetCount: sess.packetCount ?? sess.packets.length }
        )))],
        ['bleCaptureDurationSec', JSON.stringify(s.bleCaptureDurationSec)],
        ['bleCaptureDraftName',   JSON.stringify(s.bleCaptureDraftName)],
        ['bleCaptureIgnoreTags',  JSON.stringify(s.bleCaptureIgnoreTags)],
        ['parks',              JSON.stringify(s.parks)],
        ['showModeConfig',     JSON.stringify(s.showModeConfig)],
        ['showBindings',       JSON.stringify(s.showBindings)],
        ['showSettings',       JSON.stringify(s.showSettings)],
        ['showInstanceOverrides', JSON.stringify(s.showInstanceOverrides)],
        ['cues',               JSON.stringify(s.cues)],
        ['ftbPresetId',        JSON.stringify(s.ftbPresetId)],
        ['wandLab',            JSON.stringify(s.wandLab)],
        ['magicBands',         JSON.stringify(s.magicBands)],
      ];
      await AsyncStorage.multiSet(pairs.filter(([key]) => !failedLoadKeys.has(key)));
    } catch (e) { console.error('[Store] Save error:', e); }
  },

  ingestWledEffectsRaw: (raw) => {
    try {
      const arr = parseWledJsonArray(raw);
      if (!arr) {
        console.warn('[Store] Effects ingest skipped — invalid JSON', (raw ?? '').slice(0, 80));
        return;
      }
      const fxData = get().wledFxData;
      const effects: WledEffect[] = arr
        .map((name, id) => ({ id, name, metadata: fxData[id] ?? '' }))
        .filter(e => e.name !== 'RSVD' && e.name !== '-');
      set({ wledEffects: effects });
      get().saveToStorage();
    } catch (e) { console.error('[Store] Effects ingest error:', e); }
  },

  ingestWledPalettesRaw: (raw) => {
    try {
      const palettes = parseWledPaletteCatalog(raw);
      if (!palettes) {
        console.warn('[Store] Palettes ingest skipped — invalid JSON', (raw ?? '').slice(0, 80));
        return;
      }
      set({ wledPalettes: palettes });
      get().saveToStorage();
    } catch (e) { console.error('[Store] Palettes ingest error:', e); }
  },

  ingestWledFxDataRaw: (raw) => {
    try {
      const arr = parseWledJsonArray(raw);
      if (!arr) {
        console.warn('[Store] FxData ingest skipped — invalid JSON', (raw ?? '').slice(0, 80));
        return;
      }
      set({ wledFxData: arr });
      const effects = get().wledEffects;
      if (effects.length > 0) {
        set({ wledEffects: effects.map(e => ({ ...e, metadata: arr[e.id] ?? '' })) });
      }
      get().saveToStorage();
    } catch (e) { console.error('[Store] FxData ingest error:', e); }
  },

  syncBoardPresets: (raw) => {
    try {
      const trimmed = (raw ?? '').trim();
      if (!trimmed) return;
      const start = trimmed.indexOf('[');
      const end = trimmed.lastIndexOf(']');
      if (start === -1 || end <= start) return;
      const json = trimmed.slice(start, end + 1);
      if (json === '[]') return;
      const parsed = JSON.parse(json);
      if (!Array.isArray(parsed)) return;
      const existingById = Object.fromEntries(get().presets.map(p => [p.id, p]));
      const fromBoard = parsed.map((p: Partial<Preset> & { id: string; name: string }) => {
        const local = existingById[p.id];
        return normalizePreset({
          ...local,
          ...p,
          memory: p.memory ?? local?.memory,
        });
      });
      const boardIds = new Set(fromBoard.map(p => p.id));
      const phoneOnly = get().presets.filter(p => !boardIds.has(p.id));
      set({ presets: [...fromBoard, ...phoneOnly] });
      get().saveToStorage();
    } catch (e) { console.error('[Store] Board preset sync error:', e); }
  },

  exportData: () => {
    const s = get();
    return {
      version: CURRENT_CONFIG_VERSION, exportedAt: new Date().toISOString(),
      presets: s.presets, zones: s.zones, indoorZones: s.indoorZones,
      brightnessConfig: s.brightnessConfig, recallState: s.recallState,
      colorCalibration: s.colorCalibration,
      overrideKillOnZone: s.overrideKillOnZone,
      presetApplyMode:    s.presetApplyMode,
      autoWledDirect:     s.autoWledDirect,
      alwaysAttemptWledDirect: s.alwaysAttemptWledDirect,
      starlightEnabled:   s.starlightEnabled,   starlightTimeoutSec: s.starlightTimeoutSec,
      magicBandEnabled:   s.magicBandEnabled,
      rulesPaused:        s.rulesPaused,
      logMarkerSnippets:  s.logMarkerSnippets,
      magicBandTimeoutSec:s.magicBandTimeoutSec,
      bleEffectTransitionMs: s.bleEffectTransitionMs,
      statusLedMode:      s.statusLedMode,
      statusLedHideOk:    s.statusLedHideOk,
      boardRole:          s.boardRole,
      scannerMac:         s.scannerMac,
      locationPollSec:    s.locationPollSec,
      mbMapping:          s.mbMapping,
      bleCaptureSessions: s.bleCaptureSessions,
      customPalettes: s.customPalettes, savedColors: s.savedColors, paletteSets: s.paletteSets,
      customSegmentLayouts: s.customSegmentLayouts,
      parks: s.parks, showModeConfig: s.showModeConfig,
      showBindings: s.showBindings, showSettings: s.showSettings,
      showInstanceOverrides: s.showInstanceOverrides,
      cues: s.cues,
      ftbPresetId: s.ftbPresetId, wandLab: s.wandLab,
      magicBands: s.magicBands,
    };
  },

  importData: (data: any) => {
    const m = migrateConfig(data) as Record<string, any>;
    set({
      presets:            (m.presets ?? []).map((p: Preset) => normalizePreset(p)),
      zones:              (m.zones ?? []).map((z: Zone) => normalizeZonePolygon(z)),
      indoorZones:        (m.indoorZones ?? []).map((z: IndoorZone) => normalizeZonePolygon(z)),
      brightnessConfig:   m.brightnessConfig   ?? DEFAULT_BRIGHTNESS,
      colorCalibration:   normalizeColorCalibration(m.colorCalibration),
      recallState:        m.recallState        ?? DEFAULT_RECALL,
      overrideKillOnZone: m.overrideKillOnZone ?? false,
      presetApplyMode:    (m.presetApplyMode === 'board' || m.presetApplyMode === 'wledDirect'
        ? m.presetApplyMode : 'legacy') as PresetApplyMode,
      autoWledDirect:     m.autoWledDirect ?? true,
      alwaysAttemptWledDirect: m.alwaysAttemptWledDirect ?? false,
      starlightEnabled:   m.starlightEnabled   ?? true,
      starlightTimeoutSec:m.starlightTimeoutSec ?? 15,
      magicBandEnabled:   m.magicBandEnabled   ?? true,
      rulesPaused: m.rulesPaused ?? false,
      logMarkerSnippets: Array.isArray(m.logMarkerSnippets) ? m.logMarkerSnippets : [],
      magicBandTimeoutSec:m.magicBandTimeoutSec ?? 15,
      bleEffectTransitionMs: m.bleEffectTransitionMs ?? 700,
      statusLedMode:      (m.statusLedMode as 0 | 1 | 2) ?? 0,
      statusLedHideOk:    !!m.statusLedHideOk,
      boardRole:          (m.boardRole as BoardRoleMode) ?? 'standalone',
      scannerMac:         (m.scannerMac as string) ?? '',
      locationPollSec:    m.locationPollSec ?? DEFAULT_LOCATION_POLL_SEC,
      mbMapping:          normalizeMbMapping(m.mbMapping),
      bleCaptureSessions: m.bleCaptureSessions ?? data.bleCaptureSessions ?? [],
      bleCaptureDurationSec: m.bleCaptureDurationSec ?? data.bleCaptureDurationSec ?? 900,
      bleCaptureDraftName:   m.bleCaptureDraftName   ?? data.bleCaptureDraftName   ?? 'Parade capture',
      customPalettes:     m.customPalettes     ?? [],
      savedColors:        m.savedColors        ?? [],
      paletteSets:        m.paletteSets        ?? [],
      customSegmentLayouts: (m.customSegmentLayouts ?? [])
        .map((l: CustomSegmentLayout) => normalizeSegmentLayout(l))
        .filter(Boolean) as CustomSegmentLayout[],
      parks:              (m.parks as ParkConfig[]) ?? [],
      activePark:         null,
      showModeConfig:     (m.showModeConfig as ShowModeConfig) ?? DEFAULT_SHOW_MODE,
      showBindings:       Array.isArray(m.showBindings)
        ? (m.showBindings as ParkShowBinding[]).map(b => normalizeShowBinding(b, (m.showSettings as ShowSettings) ?? DEFAULT_SHOW_SETTINGS)).filter(Boolean) as ParkShowBinding[]
        : [],
      showSettings:       { ...DEFAULT_SHOW_SETTINGS, ...((m.showSettings as ShowSettings) ?? {}) },
      showInstanceOverrides: (m.showInstanceOverrides as Record<string, ShowInstanceOverride>) ?? {},
      cues: Array.isArray(m.cues)
        ? (m.cues as unknown[]).map((c) => normalizeShowCue(c)).filter((c): c is ShowCue => !!c)
        : [],
      ftbPresetId:        (m.ftbPresetId as string) ?? '',
      wandLab:            (m.wandLab as WandLabConfig) ?? DEFAULT_WAND_LAB,
      magicBands:         normalizeMagicBands(m.magicBands),
    });
    get().saveToStorage();
  },
}));

// ─────────────────────────────────────────────
// Recall helper
// ─────────────────────────────────────────────

const DEFAULT_RECALL_FALLBACK: RecallState = {
  effect: 'always', palette: 'always', parameters: 'memory', color: 'memory', segments: 'never',
};

export function buildRecallPayload(
  preset: Preset,
  recall: RecallState | undefined,
  layouts?: CustomSegmentLayout[],
): object {
  if (!recall) recall = DEFAULT_RECALL_FALLBACK;
  const state = useAppStore.getState();
  const layoutList = layouts ?? state.customSegmentLayouts;
  const sharedMaps = asSharedSegmentMaps(state.mbMapping?.segmentMaps);
  return {
    ...finalizeWledSegmentPayload({
      on: true,
      seg: buildRecalledSegmentsFromPreset(
        preset as Parameters<typeof buildRecalledSegmentsFromPreset>[0],
        recall,
        sharedMaps,
        layoutList,
        DEFAULT_PRESET_MEMORY,
      ),
    }),
    ledmap: resolvePresetLedmap(preset, sharedMaps),
  };
}

// ─────────────────────────────────────────────
// Custom palette → WLED format
// Converts hex colors to WLED custom palette JSON
// WLED supports up to 10 custom palettes via /json/cfg
// ─────────────────────────────────────────────

export function buildWledCustomPalette(palette: CustomPalette): number[][] {
  // WLED custom palette format: array of [position, r, g, b]
  // position 0-255 spread evenly across colors
  return palette.colors.map((hex, i) => {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    const pos = Math.round((i / Math.max(palette.colors.length - 1, 1)) * 255);
    return [pos, r, g, b];
  });
}

/** Flat [pos,r,g,b,…] for WLED /paletteN.json (upload via POST /upload) */
export function buildWledPaletteFile(palette: CustomPalette): { palette: number[] } {
  const flat: number[] = [];
  palette.colors.forEach((hex, i) => {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    const pos = Math.round((i / Math.max(palette.colors.length - 1, 1)) * 255);
    flat.push(pos, r, g, b);
  });
  return { palette: flat };
}

export const WLED_CUSTOM_PALETTE_ID_BASE = 200;

export function wledPalIdFromPdSlot(slot: number): number {
  return WLED_CUSTOM_PALETTE_ID_BASE - slot;
}
