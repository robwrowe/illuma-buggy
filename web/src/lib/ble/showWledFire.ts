/**
 * Turn a MagicBand show instruction or packet into a WLED /json/state body.
 * Rules mode uses the loaded mapping. Direct mode uses the built-in mb_* table.
 */
import {
  disneyPayload,
  e9ShowProgram,
  e9ShowRecord,
  findMatchingRule,
  findShowInstruction,
  hexToBytes,
  previewExtracts,
  resolveInstructionOffset,
  resolveOffsetOrAnchor,
} from './e9Decode';
import {
  buildDirectRuleWledPayload,
  extractFireControls,
  parseHexColor,
} from './directWledFire';
import { resolveBandGroup, resolveDirectShowPayload } from './mbBandGroups';
import { applyDualColorRingLayout, dualColorRingFromProgram } from './mbFireLayout';
import { applyReduceAnimation } from './mbFireTuning';
import { wrapShowPacket } from './mbShowProgram';
import { DIRECT_SHOW_MAPPING } from './mbDirectShowTable';
import {
  attachMagicBandShowTiming,
  readSendShowDuration,
} from './mbShowDuration';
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
    unitNumber?: number;
  } | null;
  presets?: unknown[];
  magicband?: { firstFx: number; pal: number } | null;
  ledCount?: number;
  wledIp?: string;
  unitNumber?: number;
  reduceAnimation?: boolean;
  /** When omitted, planning defaults to sending duration. Fire reads the persisted flag. */
  sendShowDuration?: boolean;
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
  // A short instruction can still be present when this extract's byte is missing.
  // Keep that extract so its fallback can fill the missing byte.
  return resolveInstructionOffset(payloadBytes, ex.instruction, 0) >= 0;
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
  // Rules mode keeps the full packet, so apply the rule's band colour choice like the board does.
  const mappedUnit = Number(input.unitNumber ?? mapping.unitNumber);
  const band = mode === 'rules'
    ? resolveBandGroup(bytes, rule.bandGroup, Number.isFinite(mappedUnit) ? mappedUnit & 0xff : 0)
    : null;
  const mbPalette = !!rule.effect?.mbPalette;
  if (band && !mbPalette) {
    const rgb = parseHexColor(mapping.colors?.[band.pal]) || parseHexColor(band.hex);
    extracts.forEach((row, index) => {
      if (row && !rule.extract[index]?.gradientMap) row.rgb = rgb;
    });
  }
  let payload = buildDirectRuleWledPayload({
    rule,
    segmentMaps,
    presets: input.presets || [],
    choices: choicesFromPreview(rule, extracts),
    magicband: input.magicband || null,
  });
  // The MagicBand palette reads palette indexes. Write mb0 even when the packet has no 0E.
  if (band && mbPalette) {
    for (const seg of payload.seg || []) {
      if (seg && Number(seg.stop) > Number(seg.start ?? 0) && seg.pal === Math.round(Number(input.magicband?.pal))) {
        seg.col = [[band.pal, 255, 255], [255, 255, 255], [255, 255, 255]];
      }
    }
  }
  const program = e9ShowProgram(bytes);
  const dualRing = program ? dualColorRingFromProgram(program) : null;
  if (dualRing && (matched.name === 'mb_twinkle' || matched.name === 'mb_shimmer' || matched.name === 'mb_alternate')) {
    payload = applyDualColorRingLayout(payload, dualRing, input.ledCount);
  }
  // D146 with only mode and period leaves the wave low at 0. A missing extract would otherwise post WLED's default 128.
  const wave = program ? findShowInstruction(program, 'D146') : null;
  const alternateFx = input.magicband ? input.magicband.firstFx + 6 : -1;
  const alternateLook = matched.name === 'mb_alternate'
    || matched.effect?.mbFxOffset === 6
    || (payload.seg || []).some((seg) => seg && seg.fx === alternateFx);
  if (alternateLook && wave && wave.bytes.length < 5) {
    for (const seg of payload.seg || []) {
      if (seg && typeof seg === 'object' && seg.fx != null) seg.ix = 0;
    }
  }
  // A gradient program without D04E has no per-LED offset. Replace only the unset default 128,
  // so an offset chosen on the rule still applies.
  const gradientFx = input.magicband ? input.magicband.firstFx + 7 : -1;
  if (program && gradientFx >= 0 && !findShowInstruction(program, 'D04E')) {
    for (const seg of payload.seg || []) {
      if (seg && typeof seg === 'object' && seg.fx === gradientFx && (seg.ix == null || Number(seg.ix) === 128)) seg.ix = 0;
    }
  }
  const reduceAnimation = input.reduceAnimation !== false;
  payload = applyReduceAnimation(payload, reduceAnimation);
  // Packet frame stays on every show post. plays 0 leaves the look up when duration is omitted.
  const rec = e9ShowRecord(bytes);
  if (rec && rec.len >= 2) {
    const v0 = Number(bytes[rec.index + 2] ?? 0);
    const v1 = Number(bytes[rec.index + 3] ?? 0);
    attachMagicBandShowTiming(payload, v0, v1, input.sendShowDuration !== false);
  }
  if (program && program.some((b, i) => b === 0x48 && program[i + 1] === 0x95)) {
    payload.magicband = { ...(payload.magicband || {}), builtin: 0x95 };
  }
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
  let ledCount = input.ledCount;
  if (!magicband || !ledCount) {
    const info = await (await fetch(`http://${host}/json/info`)).json();
    if (!magicband) {
      const firstFx = Number(info?.magicband?.firstFx);
      const pal = Number(info?.magicband?.pal);
      if (Number.isFinite(firstFx) && firstFx >= 0 && Number.isFinite(pal) && pal >= 0) {
        magicband = { firstFx: Math.round(firstFx), pal: Math.round(pal) };
      }
    }
    const count = Number(info?.leds?.count);
    if (!ledCount && Number.isFinite(count) && count > 0) ledCount = Math.round(count);
  }
  const sendShowDuration = input.sendShowDuration !== undefined
    ? !!input.sendShowDuration
    : readSendShowDuration();
  const planned = planShowWledFire({ ...input, magicband, ledCount, sendShowDuration });
  await postWledState(host, planned.payload);
  return planned;
}
