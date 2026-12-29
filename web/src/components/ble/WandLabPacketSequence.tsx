import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Badge,
  Button,
  Checkbox,
  Group,
  NumberInput,
  SegmentedControl,
  Stack,
  Table,
  Text,
  Textarea,
  TextInput,
  Tooltip,
} from '@mantine/core';
import { omitConsecutiveDuplicatePackets, parsePasteToPackets, SHEETS_CAPTURE_HEADER } from '../../lib/ble/captureImport';
import {
  buildShowBodyFromPackets,
  bytesToHex,
  parseHexToBytes,
  payloadToShowHex,
  sendHex,
  startShow,
} from '../../lib/ble/wandSimClient';
import { useShowProgress } from '../../hooks/useShowProgress';
import { generateId } from '../../lib/utils';
import { useWandLabUiState } from '../../lib/ble/wandLabUiState';
import { useRegisterSweepQueueAdder, useSweepQueue } from '../../lib/ble/sweepQueue';
import { observe, wandsimUrlFromIp, DEFAULT_OBSERVE_HOLD_MS } from '../../lib/ble/waveClassifierClient';
import { useWaveClassifierBackend } from '../../lib/ble/useWaveClassifierBackend';
import { WaveClassifierObserveResults } from './WaveClassifierObserveResults';
import { PacketColorPreview } from './PacketColorPreview';
import { previewShowCommand } from '../../lib/ble/mbFiveLeds';
import { readDualSendMode, writeDualSendMode } from '../../lib/ble/wandLabDualSend';
import type { ShowWledFireMode } from '../../lib/ble/showWledFire';

function emptyPacket() {
  return { id: generateId(), bytes: [], waitMs: 1000, label: '' };
}

export function WandLabPacketSequence({
  simIp,
  packets,
  setPackets,
  mapping = null,
  onStatus,
  onLoadToEditor,
  onSequenceComplete,
}) {
  const [pasteText, setPasteText] = useWandLabUiState('sequence.pasteText', '');
  const [strip8301, setStrip8301] = useWandLabUiState('sequence.strip8301', true);
  const [omitConsecutiveDupes, setOmitConsecutiveDupes] = useWandLabUiState('sequence.omitDupes', true);
  const [defaultWaitMs, setDefaultWaitMs] = useWandLabUiState('sequence.defaultWaitMs', 1000);
  const [lastSentId, setLastSentId] = useState<any>(null);
  const [manualNextIdx, setManualNextIdx] = useState(0);
  const [stepping, setStepping] = useState(false);
  const { progress, startPolling, stop } = useShowProgress(simIp);
  const running = progress?.active;
  const wc = useWaveClassifierBackend();
  const sweepQueue = useSweepQueue();
  const [observing, setObserving] = useState(false);
  const [observeReports, setObserveReports] = useState([]);
  const [observeReportCsv, setObserveReportCsv] = useState('');
  const [observeReportMd, setObserveReportMd] = useState('');
  const [observeReportJson, setObserveReportJson] = useState('');
  const [observeWhileSending, setObserveWhileSending] = useState(false);
  const [previewMode, setPreviewMode] = useState<ShowWledFireMode>(() => readDualSendMode());
  const bandUnit = Number(mapping?.unitNumber) || 0;

  const validPackets = useMemo(
    () => packets.filter((p) => p.bytes?.length),
    [packets],
  );

  const handleAddSequenceToQueue = useCallback(() => {
    if (!validPackets.length) return 0;
    sweepQueue.add(validPackets.map((p, i) => ({
      hex_full: payloadToShowHex(p.bytes).toUpperCase(),
      label: p.label || `packet-${i + 1}`,
      source: 'packet-sequence',
      provenance: p.label || `packet-${i + 1}`,
    })));
    onStatus?.(`Added ${validPackets.length} packet${validPackets.length === 1 ? '' : 's'} to sweep queue`);
    return validPackets.length;
  }, [validPackets, sweepQueue, onStatus]);
  useRegisterSweepQueueAdder('sequence', handleAddSequenceToQueue);

  const observeHold = Math.max(DEFAULT_OBSERVE_HOLD_MS, Number(defaultWaitMs) || 0);

  const runSequenceObserve = async (payloads, statusPrefix) => {
    const wandsim = wandsimUrlFromIp(simIp);
    if (!wandsim) {
      onStatus?.('Set Simulator IP first — Observe drives the same board as Send');
      return;
    }
    let ready = wc.available;
    if (!ready) ready = await wc.refresh();
    if (!ready) {
      onStatus?.(wc.disabledTip);
      return;
    }
    setObserving(true);
    onStatus?.(`${statusPrefix} (${payloads.length})…`);
    try {
      const res = await observe(wc.baseUrl, {
        payloads,
        hold_ms: observeHold,
        base_url: wandsim,
        onChunk: (i, n) => {
          if (n > 1) onStatus?.(`${statusPrefix} batch ${i + 1}/${n}…`);
        },
      });
      const reports = (res?.reports || []).map((r, i) => ({
        ...r,
        effect_label: r.effect_label || payloads[i]?.label,
      }));
      setObserveReports(reports);
      setObserveReportCsv(res?.report_csv || '');
      setObserveReportMd(res?.report_md || '');
      setObserveReportJson(res?.report_json || '');
      const fileNote = res?.report_md ? ` → ${res.report_md}` : (res?.report_csv ? ` → ${res.report_csv}` : '');
      onStatus?.(`${statusPrefix} done — ${reports.length} result${reports.length === 1 ? '' : 's'}${fileNote}`);
    } catch (e) {
      onStatus?.(e.message || 'Observe failed');
    } finally {
      setObserving(false);
    }
  };


  // Auto /show: showStep is the 0-based index currently playing among valid packets.
  const autoPlayingId = useMemo(() => {
    if (!running || !progress?.active) return null;
    const step = Number(progress.step) || 0;
    return validPackets[step]?.id ?? null;
  }, [running, progress, validPackets]);

  // Keep last-sent in sync while auto sequence runs (step that just started = last sent).
  useEffect(() => {
    if (!running || !autoPlayingId) return;
    setLastSentId(autoPlayingId);
  }, [running, autoPlayingId]);

  const highlightId = autoPlayingId || lastSentId;

  const nextManualIdx = useMemo(() => {
    let i = Math.max(0, manualNextIdx);
    while (i < packets.length && !(packets[i].bytes?.length)) i++;
    return i;
  }, [manualNextIdx, packets]);

  const nextManualId = nextManualIdx < packets.length ? packets[nextManualIdx]?.id : null;

  useEffect(() => {
    if (manualNextIdx > packets.length) setManualNextIdx(packets.length);
  }, [packets.length, manualNextIdx]);

  const applyPaste = () => {
    const result = parsePasteToPackets(pasteText, {
      strip8301,
      defaultWaitMs,
      lastHoldMs: 3000,
    });
    if (!result.ok || !result.packets.length) {
      onStatus?.(result.message);
      return;
    }
    const rawCount = result.packets.length;
    const packetsOut = omitConsecutiveDupes
      ? omitConsecutiveDuplicatePackets(result.packets)
      : result.packets;
    setPackets(packetsOut.map((p) => ({
      id: generateId(),
      bytes: [...p.bytes],
      waitMs: p.waitMs ?? defaultWaitMs,
      label: p.label || '',
    })));
    setLastSentId(null);
    setManualNextIdx(0);
    const msg = omitConsecutiveDupes && packetsOut.length !== rawCount
      ? `${result.message} — omitted ${rawCount - packetsOut.length} consecutive duplicate${rawCount - packetsOut.length === 1 ? '' : 's'} (${packetsOut.length} kept)`
      : result.message;
    onStatus?.(msg);
    setPasteText('');
  };

  const updatePacket = (id, patch) => {
    setPackets((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  };

  const updatePacketHex = (id, hexRaw) => {
    const bytes = parseHexToBytes(hexRaw);
    updatePacket(id, { bytes });
  };

  const removePacket = (id) => {
    setPackets((prev) => prev.filter((p) => p.id !== id));
    if (lastSentId === id) setLastSentId(null);
  };

  const queueShow = async () => {
    const ip = (simIp || '').trim();
    if (!ip) { onStatus?.('Set simulator IP first'); return; }
    const valid = packets.filter((p) => p.bytes.length);
    if (!valid.length) { onStatus?.('Add at least one packet with bytes'); return; }
    const body = buildShowBodyFromPackets(valid);
    if (!body) { onStatus?.('Could not build /show body'); return; }
    try {
      await startShow(ip, body);
      setLastSentId(null);
      onStatus?.(`Queued ${valid.length} packet${valid.length === 1 ? '' : 's'} via /show`);
      if (observeWhileSending) {
        const payloads = valid.map((p, i) => ({
          hex_full: payloadToShowHex(p.bytes).toUpperCase(),
          label: p.label || `packet-${i + 1}`,
        }));
        void runSequenceObserve(payloads, 'Observe-while-sending');
      }
      startPolling((st) => {
        if (st && !st.showActive) {
          const done = st.showStep >= valid.length;
          onStatus?.(done ? 'Sequence complete' : 'Sequence stopped');
          if (done) {
            const last = valid[valid.length - 1];
            if (last) setLastSentId(last.id);
            onSequenceComplete?.({
              note: `Sequence via /show: ${valid.length} packets`,
              presetKey: 'sequence',
            });
          }
        }
      });
    } catch (e) {
      onStatus?.(e.message || 'Show queue failed');
    }
  };

  const handleStop = async () => {
    await stop();
    onStatus?.('Sequence stopped');
  };

  const resetManualStep = () => {
    setManualNextIdx(0);
    setLastSentId(null);
    onStatus?.('Manual step reset to packet 1');
  };

  const stepOnce = async () => {
    const ip = (simIp || '').trim();
    if (!ip) { onStatus?.('Set simulator IP first'); return; }
    if (running) { onStatus?.('Stop the /show sequence before stepping manually'); return; }
    if (nextManualIdx >= packets.length) {
      onStatus?.('End of sequence — click Reset step to start over');
      return;
    }
    const p = packets[nextManualIdx];
    if (!p?.bytes?.length) {
      onStatus?.('Next row has no bytes');
      return;
    }
    setStepping(true);
    try {
      await sendHex(ip, p.bytes);
      setLastSentId(p.id);
      setManualNextIdx(nextManualIdx + 1);
      const hex = bytesToHex(p.bytes).toUpperCase();
      onStatus?.(
        `Stepped ${nextManualIdx + 1}/${packets.length}`
        + (p.label ? ` (${p.label})` : '')
        + `: ${hex.length > 40 ? `${hex.slice(0, 40)}…` : hex}`,
      );
    } catch (e) {
      onStatus?.(e.message || 'Step send failed');
    } finally {
      setStepping(false);
    }
  };

  const sendRow = async (p, index) => {
    const ip = (simIp || '').trim();
    if (!ip) { onStatus?.('Set simulator IP first'); return; }
    if (running) { onStatus?.('Stop the /show sequence before sending manually'); return; }
    if (!p.bytes?.length) return;
    setStepping(true);
    try {
      await sendHex(ip, p.bytes);
      setLastSentId(p.id);
      setManualNextIdx(index + 1);
      onStatus?.(`Sent packet ${index + 1}: ${bytesToHex(p.bytes).toUpperCase().slice(0, 40)}`);
    } catch (e) {
      onStatus?.(e.message || 'Send failed');
    } finally {
      setStepping(false);
    }
  };

  return (
    <Stack gap="md">
      <Text size="xs" c="dimmed">
        Paste Sheets observation export rows (header with <Text span ff="monospace">observation_id…hex…board_ts</Text>),
        timed /show lines (<Text span ff="monospace">1000 8301…</Text>),
        or one hex string per line. Wait times come from <Text span ff="monospace">board_ts</Text> / timestamps or defaults.
        Use <strong>Step next</strong> to send one packet at a time via /send, or queue the full timed /show.
        <strong> Observe sequence</strong> re-broadcasts those packets and measures them with the webcam
        classifier (it does not trust the original capture labels).
        With consecutive-dedupe on, back-to-back identical payloads are collapsed and their waits are summed (A…A B → A B); the same packet can still appear later after a different one.
      </Text>

      <Textarea
        label="Paste capture or hex"
        placeholder={`${SHEETS_CAPTURE_HEADER}\nobs1\tsess1\tParade\t8301cc03000100\tcc03\tPING\t1783304853204\t2026-07-26T21:00:00Z\t-86\t7\t\t\t\t\tAA:BB:CC:DD:EE:FF\t28.4170\t-81.5810\t12\t`}
        minRows={4}
        value={pasteText}
        onChange={(e) => setPasteText(e.target.value)}
        styles={{ input: { fontFamily: 'monospace', fontSize: 11 } }}
      />

      <Group gap="md" wrap="wrap" align="flex-end">
        <Checkbox
          label="Strip 8301 for payload bytes"
          checked={strip8301}
          onChange={(e) => setStrip8301(e.currentTarget.checked)}
        />
        <Checkbox
          label="Omit consecutive identical packets"
          description="Off = keep back-to-back repeats; on = collapse runs and merge waits"
          checked={omitConsecutiveDupes}
          onChange={(e) => setOmitConsecutiveDupes(e.currentTarget.checked)}
        />
        <NumberInput
          label="Default wait (ms)"
          value={defaultWaitMs}
          onChange={(v) => setDefaultWaitMs(Number(v) || 1000)}
          min={50}
          max={60000}
          step={50}
          w={140}
          size="xs"
        />
        <Button size="xs" variant="default" onClick={applyPaste} disabled={!pasteText.trim()}>
          Parse into packets
        </Button>
        <Button size="xs" variant="default" onClick={() => setPackets((prev) => [...prev, emptyPacket()])}>
          Add row
        </Button>
        <SegmentedControl
          size="xs"
          value={previewMode}
          onChange={(value) => {
            const next = value === 'direct' ? 'direct' : 'rules';
            writeDualSendMode(next);
            setPreviewMode(next);
          }}
          data={[
            { value: 'direct', label: 'Test MB' },
            { value: 'rules', label: 'Rules mapping' },
          ]}
        />
      </Group>
      <Text size="xs" c="dimmed">
        Each packet shows the MagicBand LEDs it lights, or gradient stops as squares.
        Purple/indigo badges mark unit-ID or gradient-ID splits (only some bands see each colour).
        Duration comes from the packet timing. Band unit for “this config” comes from MB mapping unit number.
      </Text>

      {packets.length > 0 && (
        <Table.ScrollContainer minWidth={920}>
          <Table striped highlightOnHover withTableBorder withColumnBorders>
            <Table.Thead>
              <Table.Tr>
                <Table.Th w={36}>#</Table.Th>
                <Table.Th w={88}>Status</Table.Th>
                <Table.Th>Hex (payload)</Table.Th>
                <Table.Th w={56}>Len</Table.Th>
                <Table.Th w={180}>MagicBand</Table.Th>
                <Table.Th w={130}>Wait before next (ms)</Table.Th>
                <Table.Th w={160} />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {packets.map((p, i) => {
                const isPlaying = autoPlayingId === p.id;
                const isLastSent = highlightId === p.id && !isPlaying;
                const isNext = !running && nextManualId === p.id && p.bytes?.length;
                return (
                  <Table.Tr
                    key={p.id}
                    style={
                      isPlaying || (isLastSent && lastSentId === p.id)
                        ? { background: 'color-mix(in srgb, var(--mantine-color-violet-filled) 18%, transparent)' }
                        : isNext
                          ? { background: 'color-mix(in srgb, var(--mantine-color-teal-filled) 12%, transparent)' }
                          : undefined
                    }
                  >
                    <Table.Td>
                      <Text size="xs" c="dimmed">{i + 1}</Text>
                    </Table.Td>
                    <Table.Td>
                      {isPlaying ? (
                        <Badge size="xs" color="violet">Sending</Badge>
                      ) : lastSentId === p.id ? (
                        <Badge size="xs" color="violet" variant="light">Last sent</Badge>
                      ) : isNext ? (
                        <Badge size="xs" color="teal" variant="light">Next</Badge>
                      ) : null}
                    </Table.Td>
                    <Table.Td>
                      <TextInput
                        size="xs"
                        value={bytesToHex(p.bytes).toUpperCase()}
                        onChange={(e) => updatePacketHex(p.id, e.target.value)}
                        placeholder="CF0B00…"
                        styles={{ input: { fontFamily: 'monospace', fontSize: 11 } }}
                      />
                      {p.label && (
                        <Text size="xs" c="dimmed" mt={2}>{p.label}</Text>
                      )}
                    </Table.Td>
                    <Table.Td>
                      <Text size="xs" ff="monospace">{p.bytes.length}</Text>
                    </Table.Td>
                    <Table.Td>
                      {p.bytes?.length ? (
                        <PacketColorPreview preview={previewShowCommand(p.bytes, previewMode, mapping, bandUnit)} />
                      ) : (
                        <Text size="xs" c="dimmed">—</Text>
                      )}
                    </Table.Td>
                    <Table.Td>
                      <NumberInput
                        size="xs"
                        value={p.waitMs}
                        onChange={(v) => updatePacket(p.id, { waitMs: Math.max(50, Number(v) || 1000) })}
                        min={50}
                        max={120000}
                        step={50}
                      />
                    </Table.Td>
                    <Table.Td>
                      <Group gap={4} wrap="nowrap">
                        <Button
                          size="compact-xs"
                          variant="light"
                          color="teal"
                          disabled={!p.bytes.length || running || stepping}
                          onClick={() => sendRow(p, i)}
                        >
                          Send
                        </Button>
                        <Button
                          size="compact-xs"
                          variant="default"
                          disabled={!p.bytes.length}
                          onClick={() => onLoadToEditor?.(p.bytes)}
                        >
                          Editor
                        </Button>
                        <Button size="compact-xs" color="red" variant="light" onClick={() => removePacket(p.id)}>
                          ✕
                        </Button>
                      </Group>
                    </Table.Td>
                  </Table.Tr>
                );
              })}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      )}

      <Group gap="xs" wrap="wrap" align="center">
        {!running ? (
          <Button onClick={queueShow} disabled={!packets.some((p) => p.bytes.length)}>
            Queue /show sequence
          </Button>
        ) : (
          <Button color="red" variant="light" onClick={handleStop}>
            Stop sequence
          </Button>
        )}
        <Button
          variant="light"
          color="teal"
          onClick={stepOnce}
          loading={stepping}
          disabled={running || !packets.some((p) => p.bytes.length) || nextManualIdx >= packets.length}
        >
          Step next
        </Button>
        <Button
          variant="default"
          size="compact-sm"
          onClick={resetManualStep}
          disabled={running || (manualNextIdx === 0 && !lastSentId)}
        >
          Reset step
        </Button>
        <Tooltip
          label={
            !simIp
              ? 'Set Simulator IP first — Observe drives the same board as Send'
              : (wc.available ? 'Re-broadcast and classify each packet' : wc.disabledTip)
          }
        >
          <span>
            <Button
              variant="light"
              color="violet"
              loading={observing}
              disabled={!simIp || !wc.available || observing || !validPackets.length}
              onClick={() => {
                const payloads = validPackets.map((p, i) => ({
                  hex_full: payloadToShowHex(p.bytes).toUpperCase(),
                  label: p.label || `packet-${i + 1}`,
                }));
                void runSequenceObserve(payloads, 'Observe sequence');
              }}
            >
              Observe sequence
            </Button>
          </span>
        </Tooltip>
        <Button
          variant="default"
          disabled={!validPackets.length}
          onClick={handleAddSequenceToQueue}
        >
          Add sequence to sweep queue
        </Button>
        <Checkbox
          size="xs"
          label="capture while sending"
          checked={observeWhileSending}
          onChange={(e) => setObserveWhileSending(e.currentTarget.checked)}
        />
        {progress && (
          <Text size="xs" c="dimmed">
            {progress.active
              ? `Auto step ${progress.step + 1} / ${progress.total}`
              : progress.total
                ? `Finished step ${progress.step} / ${progress.total}`
                : null}
          </Text>
        )}
        {!running && packets.length > 0 && (
          <Text size="xs" c="dimmed">
            Manual: next #{Math.min(nextManualIdx + 1, packets.length)}
            {lastSentId
              ? ` · last sent #${packets.findIndex((p) => p.id === lastSentId) + 1}`
              : ''}
          </Text>
        )}
      </Group>
      {(observing || observeReports.length > 0) && (
        <Stack gap={4}>
          <Text size="xs" fw={600} tt="uppercase" c="dimmed">Observe results</Text>
          <WaveClassifierObserveResults
            reports={observeReports}
            reportCsv={observeReportCsv}
            reportMd={observeReportMd}
            reportJson={observeReportJson}
            backendUrl={wc.baseUrl}
          />
        </Stack>
      )}
    </Stack>
  );
}
