#!/usr/bin/env node
/**
 * Rewrite show-rule match/extract/timing trees onto the E9 instruction walker.
 * Keeps bespoke signatures; drops leftover E9-presence envelopes.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  disneyPayload,
  e9ShowProgram,
  e9ShowRecord,
  evaluateLeaf,
  findMatchingRule,
  hexToBytes,
  resolveAnchorOffset,
} from '../src/lib/ble/e9Decode.ts';
import { splitShowInstructions } from '../src/lib/ble/mbInstructions.ts';
import { normalizeMbMapping } from '../src/lib/ble/mbMapping.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const rulesPath = join(root, 'firmware/StrollerController/embedded_rules.json');
const baselinePath = '/tmp/mb-rule-baseline.json';

const WAND_OR_CD = /^(cd-|starlight)/;

function payloadOf(hex) {
  return disneyPayload(hexToBytes(hex));
}

function isE9PresenceLeaf(node) {
  return node?.type === 'byte'
    && Number(node.value) === 233
    && !node.anchor
    && (Number(node.offset) === 0 || Number(node.offset) === 2);
}

function isEnvelopeOnly(node) {
  if (!node || typeof node !== 'object') return false;
  if (node.type) return isE9PresenceLeaf(node);
  const kids = node.children || [];
  return kids.length > 0 && kids.every(isEnvelopeOnly);
}

function simplifyMatch(node) {
  if (!node || typeof node !== 'object') return null;
  if (node.type) return isE9PresenceLeaf(node) ? null : node;
  if (isEnvelopeOnly(node)) return null;
  const children = (node.children || []).map(simplifyMatch).filter(Boolean);
  if (!children.length) return null;
  if (children.length === 1 && node.enabled !== false) return children[0];
  const next = { ...node, children };
  return next;
}

function instructionAt(bytes, payloadOffset) {
  const rec = e9ShowRecord(bytes);
  const program = e9ShowProgram(bytes);
  if (!rec || !program) return null;
  const progStart = rec.index + 4;
  const instructions = splitShowInstructions(program);
  for (const ins of instructions) {
    const start = progStart + ins.offset;
    const end = start + ins.bytes.length;
    if (payloadOffset >= start && payloadOffset < end) {
      return {
        prefix: ins.hex.slice(0, 2),
        inner: payloadOffset - start,
        hex: ins.hex,
      };
    }
  }
  return null;
}

function stableInstructionMap(packets, anchor) {
  if (!anchor || String(anchor.byte || '').toUpperCase() !== 'E9') return null;
  const delta = Number(anchor.deltaBytes ?? 0);
  if (delta < 4) return null;
  const hits = [];
  for (const bytes of packets) {
    const off = resolveAnchorOffset(bytes, anchor);
    if (off < 0) return null;
    const hit = instructionAt(bytes, off);
    if (!hit) return null;
    hits.push({ bytes, hit });
  }
  if (!hits.length) return null;
  const inner = hits[0].hit.inner;
  if (!hits.every((row) => row.hit.inner === inner)) return null;

  let prefixLen = 2;
  const maxLen = Math.min(...hits.map((row) => row.hit.hex.length));
  while (prefixLen <= maxLen) {
    const prefixes = new Set(hits.map((row) => row.hit.hex.slice(0, prefixLen)));
    if (prefixes.size === 1) {
      const prefix = hits[0].hit.hex.slice(0, prefixLen);
      const unique = hits.every((row) => {
        const program = e9ShowProgram(row.bytes) || [];
        const found = splitShowInstructions(program).find((ins) => ins.hex.startsWith(prefix));
        return found && found.hex === row.hit.hex;
      });
      if (unique && prefix !== '00') return { prefix, inner };
    }
    prefixLen += 2;
  }
  return null;
}

function convertLeaf(leaf, packets) {
  if (!leaf?.anchor) return leaf;
  const local = packets.filter((bytes) => evaluateLeaf(bytes, leaf));
  const mapped = stableInstructionMap(local.length ? local : packets, leaf.anchor);
  if (!mapped) return leaf;
  if (leaf.type === 'bytesAtOffset') {
    const hex = String(leaf.value || '').replace(/[^0-9a-fA-F]/g, '').toUpperCase();
    const pool = local.length ? local : packets;
    const instructionHit = pool.length > 0 && pool.every((bytes) => {
      const program = e9ShowProgram(bytes) || [];
      return splitShowInstructions(program).some((ins) => ins.hex.startsWith(hex));
    });
    if ((leaf.scan || leaf.contains) && instructionHit) {
      return {
        type: 'containsInstruction',
        value: hex,
        op: leaf.op === 'neq' ? 'neq' : 'eq',
        ...(leaf.name ? { name: leaf.name } : {}),
        ...(leaf.enabled === false ? { enabled: false } : {}),
      };
    }
    return leaf;
  }
  if (leaf.type === 'byte' || leaf.type === 'bits') {
    const next = {
      type: 'instructionByte',
      instruction: mapped.prefix,
      offset: mapped.inner,
      op: leaf.op || 'eq',
      value: leaf.value,
    };
    if (leaf.type === 'bits') {
      next.bitStart = leaf.bitStart ?? 0;
      next.bitCount = leaf.bitCount ?? 1;
    }
    if (leaf.type === 'byte' && leaf.op === 'maskEq') next.mask = leaf.mask ?? 255;
    if (leaf.name) next.name = leaf.name;
    if (leaf.enabled === false) next.enabled = false;
    return next;
  }
  return leaf;
}

function convertMatch(node, packets) {
  if (!node || typeof node !== 'object') return node;
  if (node.type) return convertLeaf(node, packets);
  return {
    ...node,
    children: (node.children || []).map((child) => convertMatch(child, packets)),
  };
}

function convertAnchoredNode(node, packets) {
  if (!node || typeof node !== 'object') return node;
  if (node.anchor && String(node.anchor.byte || '').toUpperCase() === '0E') {
    const next = { ...node, instruction: '0E', offset: Number(node.anchor.deltaBytes ?? 0) };
    delete next.anchor;
    return next;
  }
  if (!node.anchor) return node;
  const mapped = stableInstructionMap(packets, node.anchor);
  if (!mapped || mapped.prefix === '00') return node;
  const next = { ...node, instruction: mapped.prefix, offset: mapped.inner };
  delete next.anchor;
  return next;
}

function convertChannelGroup(group, packets) {
  if (!group || typeof group !== 'object') return group;
  const next = { ...group };
  for (const key of ['r', 'g', 'b']) {
    if (next[key]) next[key] = convertAnchoredNode(next[key], packets);
  }
  return next;
}

function convertExtractLike(node, packets) {
  if (!node || typeof node !== 'object') return node;
  let next = convertAnchoredNode(node, packets);
  if (next.channelGroup) next = { ...next, channelGroup: convertChannelGroup(next.channelGroup, packets) };
  if (next.colorBlend) {
    next = {
      ...next,
      colorBlend: {
        ...next.colorBlend,
        a: convertExtractLike(next.colorBlend.a, packets),
        b: convertExtractLike(next.colorBlend.b, packets),
        ratio: next.colorBlend.ratio?.mode === 'extract'
          ? convertAnchoredNode(next.colorBlend.ratio, packets)
          : next.colorBlend.ratio,
      },
    };
  }
  return next;
}

function collectEqBytes(node, out) {
  if (!node || typeof node !== 'object') return;
  if (node.type === 'byte' && node.anchor && String(node.anchor.byte || '').toUpperCase() === 'E9' && (node.op || 'eq') === 'eq') {
    out.set(Number(node.anchor.deltaBytes ?? 0), Number(node.value) & 0xff);
  }
  for (const child of node.children || []) collectEqBytes(child, out);
}

function collectBitBytes(node, out) {
  if (!node || typeof node !== 'object') return;
  if (node.type === 'bits' && node.anchor && String(node.anchor.byte || '').toUpperCase() === 'E9' && (node.op || 'eq') === 'eq') {
    const delta = Number(node.anchor.deltaBytes ?? 0);
    const bitStart = Number(node.bitStart ?? 0);
    const bitCount = Number(node.bitCount ?? 1);
    const mask = ((1 << bitCount) - 1) << bitStart;
    const prev = out.get(delta) ?? 0;
    out.set(delta, (prev & ~mask) | ((Number(node.value) << bitStart) & mask));
  }
  for (const child of node.children || []) collectBitBytes(child, out);
}

function collectExtractDeltas(node, out) {
  if (!node || typeof node !== 'object') return;
  if (node.anchor && String(node.anchor.byte || '').toUpperCase() === 'E9') {
    out.add(Number(node.anchor.deltaBytes ?? 0));
  }
  for (const value of Object.values(node)) {
    if (value && typeof value === 'object') collectExtractDeltas(value, out);
  }
}

function syntheticShowPacket(rule) {
  const values = new Map();
  collectEqBytes(rule.match, values);
  collectBitBytes(rule.match, values);
  const deltas = new Set(values.keys());
  collectExtractDeltas(rule.colorSources, deltas);
  collectExtractDeltas(rule.extract, deltas);
  if (![...deltas].some((delta) => delta >= 4) && ![...values.keys()].some((delta) => delta >= 4)) return null;
  const maxDelta = Math.max(9, ...deltas, ...values.keys());
  const payload = [0xe9, Math.max(2, maxDelta - 1), 0x00, 0x09];
  for (let delta = 4; delta <= maxDelta; delta++) payload.push(values.get(delta) ?? 0);
  // 0F needs a legal color count so the walker can size the instruction.
  if (payload[4] === 0x0f && ((payload[5] >> 5) < 1 || (payload[5] >> 5) > 5)) payload[5] |= 0x20;
  if (payload[4] === 0x0e && payload[5] === 0) payload[5] = 0xe0;
  return payload;
}

function fixturePackets(rule, rows) {
  const packets = [];
  for (const row of rows) {
    const bytes = payloadOf(row.payload);
    if (findMatchingRule(bytes, [rule])) packets.push(bytes);
  }
  return packets;
}

function matchPackets(rule, rows) {
  const packets = fixturePackets(rule, rows);
  if (packets.length) return packets;
  const synthetic = syntheticShowPacket(rule);
  if (synthetic && e9ShowProgram(synthetic)) return [synthetic];
  return [];
}

function rewriteRule(rule, rows) {
  if (!rule || WAND_OR_CD.test(rule.name || '')) return rule;
  const realPackets = fixturePackets(rule, rows);
  const packets = matchPackets(rule, rows);
  const showRule = packets.some((bytes) => !!e9ShowProgram(bytes))
    || JSON.stringify(rule).includes('"E9"')
    || JSON.stringify(rule).includes('containsInstruction')
    || JSON.stringify(rule).includes('instructionCount');
  if (!showRule) return rule;

  let match = simplifyMatch(rule.match);
  if (!match) match = { type: 'instructionCount', op: 'gte', value: 0 };
  match = convertMatch(match, packets.length ? packets : rows.map((r) => payloadOf(r.payload)));

  const next = {
    ...rule,
    match,
    colorSources: (rule.colorSources || []).map((src) => convertExtractLike(src, realPackets)),
    extract: (rule.extract || []).map((ex) => convertExtractLike(ex, realPackets)),
  };
  if (next.timing?.enabled && next.timing?.anchor && String(next.timing.anchor.byte || '').toUpperCase() === 'E9') {
    next.timing = {
      ...next.timing,
      source: 'e9Show',
      requireAnchor: true,
    };
    delete next.timing.anchor;
  }
  const blob = JSON.stringify(match);
  const prefix = /"instruction":"0E"|"value":"0E/.test(blob)
    ? '0E'
    : (/"instruction":"0F"|"value":"0F/.test(blob) || next.timing?.source === 'e9Show' ? '0F' : '');
  if (prefix) {
    const remap = (node) => {
      if (!node || typeof node !== 'object') return node;
      if (node.anchor && String(node.anchor.byte || '').toUpperCase() === 'E9') {
        const delta = Number(node.anchor.deltaBytes ?? 0);
        if (delta >= 4) {
          const mapped = { ...node, instruction: prefix, offset: delta - 4 };
          delete mapped.anchor;
          return mapped;
        }
      }
      const out = { ...node };
      for (const [k, v] of Object.entries(out)) {
        if (v && typeof v === 'object') out[k] = remap(v);
      }
      return out;
    };
    next.colorSources = next.colorSources.map(remap);
    next.extract = next.extract.map(remap);
  }
  return next;
}

function firstMatches(rules, rows) {
  return rows.map((row) => findMatchingRule(payloadOf(row.payload), rules)?.name || null);
}

const profile = JSON.parse(readFileSync(rulesPath, 'utf8'));
const mapping = profile.mbMapping || profile;
const rows = [
  ...JSON.parse(readFileSync(join(root, 'web/scripts/fixtures/mb-test-codes-284.json'), 'utf8')),
  ...JSON.parse(readFileSync(join(root, 'web/scripts/fixtures/mb-decode-vectors.json'), 'utf8')),
];

const before = firstMatches(mapping.rules, rows);
const rewritten = mapping.rules.map((rule) => rewriteRule(rule, rows));
const after = firstMatches(rewritten, rows);

let mismatches = 0;
for (let i = 0; i < before.length; i++) {
  if (before[i] !== after[i]) {
    mismatches += 1;
    if (mismatches <= 25) {
      console.error(`mismatch ${rows[i].payload}: ${before[i]} -> ${after[i]}`);
    }
  }
}

if (mismatches) {
  console.error(`first-match mismatches: ${mismatches}/${before.length}`);
  process.exit(1);
}

const normalized = normalizeMbMapping({ ...mapping, rules: rewritten });
if (profile.mbMapping) profile.mbMapping = { ...profile.mbMapping, ...normalized, rules: normalized.rules };
else Object.assign(profile, normalized);

writeFileSync(rulesPath, `${JSON.stringify(profile, null, 2)}\n`);
console.log(`rewrote ${rewritten.length} rules; first-match unchanged on ${before.length} fixtures`);
