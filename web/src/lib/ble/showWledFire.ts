/**
 * Turn a MagicBand show instruction or packet into a WLED /json/state body.
 * Rules mode uses the loaded mapping. Direct mode uses the built-in mb_* table.
 */
import {
  disneyPayload,
  e9ShowProgram,
  findMatchingRule,
  hexToBytes,
  previewExtracts,
  resolveOffsetOrAnchor,
} from './e9Decode';
import {
  buildDirectRuleWledPayload,
  extractFireControls,
} from './directWledFire';
import { resolveDirectShowPayload } from './mbBandGroups';
import { applyDualColorRingLayout, dualColorRingFromProgram } from './mbFireLayout';
import { applyReduceAnimation } from './mbFireTuning';
import { wrapShowPacket } from './mbShowProgram';
import { DIRECT_SHOW_MAPPING } from './mbDirectShowTable';
import { fetchMagicBandIds } from '../wled/catalog';
import { postWledState } from '../wled/capture';

export type ShowWledFireMode = 'rules' | 'direct';

export interface ShowWledFireInput {
  hex: string | number[];
  mode: ShowWledFireMode;
  mapping?: {
    rules?: unknown[];
    segmentMaps?: unknown[];
    colors?: string[];
    timingModels?: unknown[];
    gradients?: unknown;
  } | null;
  presets?: unknown[];
  magicband?: { firstFx: number; pal: number } | null;
  wledIp?: string;
  unitNumber?: number;
  reduceAnimation?: boolean;
}

function rgbHex(rgb) {
  if (!Array.isArray(rgb) || rgb.length < 3) return '';
  return `#${rgb.slice(0, 3).map((n) => (Number(n) & 0xff).toString(16).padStart(2, '0')).join('')}`;
}

/** Strip CID, then wrap bare instruction/program bytes so E9 extracts can resolve. */
export function normalizeShowFirePayload(hexOrBytes) {
  const raw = typeof hexOrBytes === 'string' ? hexToBytes(hexOrBytes) : Array.from(hexOrBytes || []);
  const bytes = disneyPayload(raw);
  if (!bytes.length) throw new Error('Enter a show instruction or packet');
  if (e9ShowProgram(bytes)) return { bytes, wrapped: false };
  const wrapped = wrapShowPacket({
    marker: 0xe0,
    cc: 'off',
    target: { mode: 'everyone', bandId: [], group: 0, partyHex: '', e4IdHex: '' },
    v0: 0,
    v1: 0,
    program: bytes,
  });
  return { bytes: wrapped, wrapped: true };
}

function extractInstructionPresent(payloadBytes, ex) {
  if (!ex?.instruction) return true;
  return resolveOffsetOrAnchor(payloadBytes, ex, 0) >= 0;
}

/** Drop extracts whose instruction is absent so a fallback cannot overwrite a live value. */
export function ruleWithPresentExtracts(rule, payloadBytes) {
  const extracts = Array.isArray(rule?.extract) ? rule.extract : [];
  return {
    ...rule,
    extract: extracts.filter((ex) => extractInstructionPresent(payloadBytes, ex)),
  };
}

function choicesFromPreview(rule, previewRows) {
  const choices = {};
  (rule.extract || []).forEach((ex, index) => {
    const controls = extractFireControls(ex);
    const row = previewRows[index];
    if (!controls || !row) return;
    const choice: { color?: string; number?: number } = {};
    if (controls.wantsColor) {
      const hex = rgbHex(row.rgb);
      if (hex) choice.color = hex;
    }
    if (controls.wantsNumber) {
      const n = Number(row.mapped);
      choice.number = Number.isFinite(n) ? n : 0;
    }
    choices[index] = choice;
  });
  return choices;
}

function mappingForMode(mode, mapping) {
  if (mode === 'direct') return DIRECT_SHOW_MAPPING;
  if (!mapping || !Array.isArray(mapping.rules) || !mapping.rules.length) {
    throw new Error('Rules mode needs the current mapping');
  }
  return mapping;
}

/**
 * Build the WLED payload without posting.
 * `magicband` must already hold live firstFx/pal when the look uses MB effects.
 */
export function planShowWledFire(input: ShowWledFireInput) {
  const mode = input.mode === 'direct' ? 'direct' : 'rules';
  const { bytes: rawBytes, wrapped } = normalizeShowFirePayload(input.hex);
  // Direct looks are single-band usermod effects. They exclude 898351 and D04D
  // because the full mapping has replacement rules the nine-look table does not.
  const unit = Number(input.unitNumber);
  const bandUnit = Number.isFinite(unit) ? (unit & 0xff) : 0;
  const bytes = mode === 'direct' ? resolveDirectShowPayload(rawBytes, bandUnit) : rawBytes;
  const mapping = mappingForMode(mode, input.mapping);
  const matched = findMatchingRule(bytes, mapping.rules || []);
  if (!matched) {
    throw new Error(mode === 'direct'
      ? 'No direct MagicBand show look matches this instruction'
      : 'No enabled rule matches this packet');
  }
  const rule = ruleWithPresentExtracts(matched, bytes);
  const segmentMaps = mapping.segmentMaps || [];
  const segmentMap = rule.segmentMapId
    ? segmentMaps.find((m) => m && m.id === rule.segmentMapId) || null
    : null;
  const extracts = previewExtracts(bytes, rule.extract || [], mapping.colors || [], segmentMap, {
    rule,
    timingModels: mapping.timingModels || [],
    gradients: mapping.gradients || null,
  });
  let payload = buildDirectRuleWledPayload({
    rule,
    segmentMaps,
    presets: input.presets || [],
    choices: choicesFromPreview(rule, extracts),
    magicband: input.magicband || null,
  });
  const program = e9ShowProgram(bytes);
  const dualRing = program ? dualColorRingFromProgram(program) : null;
  if (dualRing && (matched.name === 'mb_twinkle' || matched.name === 'mb_shimmer')) {
    payload = applyDualColorRingLayout(payload, dualRing);
  }
  const reduceAnimation = input.reduceAnimation !== false;
  payload = applyReduceAnimation(payload, reduceAnimation);
  return {
    mode,
    wrapped,
    payloadBytes: bytes,
    match: { id: matched.id, name: matched.name, priority: matched.priority },
    extracts: extracts.map((row) => ({
      name: row.name,
      raw: row.raw,
      mapped: row.mapped,
      rgb: row.rgb,
    })),
    payload,
  };
}

/** Resolve live MagicBand ids if needed, plan the look, and POST /json/state. */
export async function fireShowOnWled(input: ShowWledFireInput) {
  const host = String(input.wledIp || '').trim();
  if (!host) throw new Error('Enter a WLED IP');
  let magicband = input.magicband || null;
  if (!magicband) {
    magicband = await fetchMagicBandIds(host);
  }
  const planned = planShowWledFire({ ...input, magicband });
  await postWledState(host, planned.payload);
  return planned;
}
