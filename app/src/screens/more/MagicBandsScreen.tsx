import React, { useEffect, useState } from 'react';
import { Alert, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useAppStore } from '../../stores/store';
import { useTheme } from '../../utils/theme';
import { moreStyles } from './moreStyles';
import { newBandId, type MagicBandPoolEntry } from '../../utils/magicBandPool';
import { readMagicBandNfc } from '../../utils/magicBandNfc';
import { startPhoneBleScan } from '../../utils/phoneBleScan';
import { parseC0Reply, parseC4Reply } from '../../utils/mbTlv';
import { disneyPayload, hexToBytes } from '../../utils/e9Parser';

export default function MagicBandsScreen() {
  const { colors } = useTheme();
  const s = moreStyles(colors);
  const magicBands = useAppStore((st) => st.magicBands);
  const setMagicBands = useAppStore((st) => st.setMagicBands);
  const [name, setName] = useState('');
  const [status, setStatus] = useState('');
  const [listening, setListening] = useState(false);

  useEffect(() => {
    if (!listening) return undefined;
    const stop = startPhoneBleScan((pkt) => {
      const payload = disneyPayload(hexToBytes(pkt.hex));
      const reply = pkt.tag === 'C0' ? parseC0Reply(payload) : pkt.tag === 'C4' ? parseC4Reply(payload) : null;
      const id = reply?.id;
      if (!id) return;
      const pool = useAppStore.getState().magicBands;
      const existing = pool.find((b) => b.advertisedId === id || b.longRangeId === id);
      if (existing) {
        setMagicBands(pool.map((b) => (
          b.id === existing.id ? {
            ...b,
            advertisedId: b.longRangeId === id ? b.advertisedId : id,
            firmware: reply.firmware || b.firmware,
            batteryPct: 'batteryPct' in reply && reply.batteryPct != null ? reply.batteryPct : b.batteryPct,
            lastSeenAt: Date.now(),
            lastRssi: pkt.rssi,
          } : b
        )));
        setStatus(`Updated ${existing.name} from ${pkt.tag}`);
        return;
      }
      const entry: MagicBandPoolEntry = {
        id: newBandId(),
        name: name.trim() || `Band ${id.slice(-4)}`,
        longRangeId: '',
        advertisedId: id,
        firmware: reply.firmware || '',
        batteryPct: 'batteryPct' in reply ? reply.batteryPct : null,
        lastSeenAt: Date.now(),
        lastRssi: pkt.rssi,
        group: 0,
        party: '',
        notes: `Added from passive ${pkt.tag} listen`,
      };
      setMagicBands([...pool, entry]);
      setStatus(`Added advertised ID ${id}. Tap NFC for the permanent longRangeID.`);
    });
    return stop;
  }, [listening, name, setMagicBands]);

  const tapNfc = async () => {
    setStatus('Hold the band to the phone…');
    try {
      const read = await readMagicBandNfc();
      const existing = magicBands.find((b) => b.longRangeId === read.longRangeId);
      if (existing) {
        setStatus(`${existing.name} is already in the pool`);
        return;
      }
      const label = [read.vid && `vid ${read.vid}`, read.dsn && `dsn ${read.dsn}`].filter(Boolean).join(' · ');
      const entry: MagicBandPoolEntry = {
        id: newBandId(),
        name: name.trim() || `Band ${read.longRangeId.slice(-4)}`,
        longRangeId: read.longRangeId,
        advertisedId: '',
        firmware: '',
        batteryPct: null,
        lastSeenAt: Date.now(),
        lastRssi: null,
        group: 0,
        party: '',
        notes: label,
      };
      setMagicBands([...magicBands, entry]);
      setName('');
      setStatus(`Added ${entry.name} · ${entry.longRangeId}`);
    } catch (e: any) {
      setStatus(e?.message || 'NFC read failed');
    }
  };

  const rename = (id: string, next: string) => {
    setMagicBands(magicBands.map((b) => (b.id === id ? { ...b, name: next } : b)));
  };

  const forget = (id: string) => {
    Alert.alert('Forget band', 'Remove this band from the pool?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Forget', style: 'destructive', onPress: () => setMagicBands(magicBands.filter((b) => b.id !== id)) },
    ]);
  };

  return (
    <ScrollView style={s.container} contentContainerStyle={s.content}>
      <View style={s.section}>
        <Text style={s.sectionTitle}>Add a band</Text>
        <Text style={s.sectionHint}>
          NFC reads the permanent longRangeID. The phone never sends MagicBand BLE commands.
        </Text>
        <TextInput
          style={s.wledInput}
          placeholder="Name"
          placeholderTextColor={colors.textMuted}
          value={name}
          onChangeText={setName}
        />
        <TouchableOpacity style={s.dataBtn} onPress={tapNfc}>
          <Text style={s.dataBtnText}>Tap band</Text>
        </TouchableOpacity>
        <TouchableOpacity style={s.dataBtn} onPress={() => setListening((v) => !v)}>
          <Text style={s.dataBtnText}>{listening ? 'Stop reply listen' : 'Listen for C0 / C4 replies'}</Text>
        </TouchableOpacity>
        <Text style={s.sectionHint}>
          Reply listen is receive-only. After a wake, C0 carries the advertised ID, battery, and firmware. Before the first wake, C4 carries the permanent longRangeID. If no reply appears, tap NFC instead.
        </Text>
        {!!status && <Text style={s.rowHint}>{status}</Text>}
      </View>

      <View style={s.section}>
        <Text style={s.sectionTitle}>Pool ({magicBands.length})</Text>
        {magicBands.length === 0 && <Text style={s.sectionHint}>No bands yet.</Text>}
        {magicBands.map((band) => (
          <View key={band.id} style={{ gap: 6 }}>
            <TextInput
              style={s.wledInput}
              value={band.name}
              onChangeText={(v) => rename(band.id, v)}
            />
            <Text style={s.rowHint}>longRangeID {band.longRangeId || '—'}</Text>
            <Text style={s.rowHint}>advertisedId {band.advertisedId || '—'}</Text>
            {(band.firmware || band.batteryPct != null) && (
              <Text style={s.rowHint}>
                {[band.firmware && `fw ${band.firmware}`, band.batteryPct != null && `${band.batteryPct}%`].filter(Boolean).join(' · ')}
              </Text>
            )}
            {!!band.notes && <Text style={s.rowHint}>{band.notes}</Text>}
            <TouchableOpacity onPress={() => forget(band.id)}>
              <Text style={{ color: colors.danger }}>Forget</Text>
            </TouchableOpacity>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}
