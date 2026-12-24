#!/usr/bin/env node
/**
 * Migrate embedded_rules.json to MagicBand firmware findings:
 * v0+v1 timing, relaxed v0==0, 7-bit RGB, firmware palette.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'firmware/StrollerController/embedded_rules.json');

const FIRMWARE_COLORS = [
  '#64C8FF', '#4489FF', '#1050FD', '#2800FF', '#0000FF', '#B74DFF', '#D799FF', '#6009E3',
  '#AF00FF', '#F361F3', '#C336C3', '#C10BC1', '#FF00E8', '#FF00C8', '#FF000A', '#FF8205',
  '#FFA020', '#FF8C05', '#FFFF00', '#FF6400', '#FF3200', '#FF0000', '#00FFFF', '#32FFC8',
  '#00C878', '#00FF00', '#6EFF00', '#E6E6FF', '#FFFFFF', '#000000', '#FF9933', '#FF00FF',
];

function walk(node, visit) {
  if (!node || typeof node !== 'object') return;
  visit(node);
  if (Array.isArray(node)) {
    node.forEach((child) => walk(child, visit));
    return;
  }
  Object.values(node).forEach((child) => walk(child, visit));
}

const data = JSON.parse(fs.readFileSync(src, 'utf8'));
const mapping = data.mbMapping || data;

walk(mapping.rules, (node) => {
  if (node?.name === 'Timing Model' && node.type === 'byte' && node.op === 'eq' && node.value === 0
      && node.anchor?.byte === 'E9' && node.anchor?.deltaBytes === 2) {
    node.op = 'gte';
    node.value = 0;
    node.note = 'v0 delay/hold may be nonzero';
  }
  if (node?.channelGroup && node.channelGroup.scale === 'bitReplicate6to8') {
    node.channelGroup.scale = 'times2';
    for (const key of ['r', 'g', 'b']) {
      const ch = node.channelGroup[key];
      if (ch && ch.bitCount === 6 && ch.bitStart === 1) {
        ch.bitStart = 0;
        ch.bitCount = 7;
      }
    }
  }
});

if (Array.isArray(mapping.timingModels)) {
  mapping.timingModels = mapping.timingModels.map((m) => ({
    ...m,
    kind: 'v0v1',
    name: m.id === 'tm_default' ? 'MagicBand v0+v1' : m.name,
  }));
}

if (Array.isArray(mapping.colors)) {
  mapping.colors = FIRMWARE_COLORS.slice();
}

fs.writeFileSync(src, `${JSON.stringify(data, null, 2)}\n`);
console.log('Migrated', src);
