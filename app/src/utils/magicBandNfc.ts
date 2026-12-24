/**
 * NFC reader for MagicBand+ longRangeID. Reader mode keeps the tap in-app
 * so the Disney setup URL does not open. No BLE TX.
 */
import NfcManager, { NfcTech } from 'react-native-nfc-manager';

const LONG_RANGE_AID = [0x27, 0xe1, 0x78];
const URL_AID = [0x01, 0x02, 0x03];

function toHex(bytes: number[]): string {
  return bytes.map((b) => (b & 0xff).toString(16).padStart(2, '0')).join('').toUpperCase();
}

function statusOk(resp: number[]): boolean {
  return resp.length >= 2 && resp[resp.length - 2] === 0x90 && resp[resp.length - 1] === 0x00;
}

async function transceive(bytes: number[]): Promise<number[]> {
  const resp = await NfcManager.isoDepHandler.transceive(bytes);
  return Array.from(resp || []);
}

async function selectAid(aid: number[]): Promise<boolean> {
  const resp = await transceive([0x00, 0xa4, 0x04, 0x00, aid.length, ...aid, 0x00]);
  return statusOk(resp);
}

async function readFile1(): Promise<number[]> {
  const selectFile = await transceive([0x00, 0xa4, 0x00, 0x00, 0x02, 0x00, 0x01]);
  if (!statusOk(selectFile)) {
    // DESFire ISO read without a prior file select still works on some stacks.
  }
  const resp = await transceive([0x00, 0xb0, 0x00, 0x00, 0x18]);
  if (!statusOk(resp) || resp.length < 10) {
    throw new Error('Could not read MagicBand NFC file 1');
  }
  return resp.slice(0, -2);
}

function parseUrlLabels(bytes: number[]): { vid?: string; dsn?: string } {
  const text = String.fromCharCode(...bytes.filter((b) => b >= 32 && b < 127));
  const vid = /vid=([A-Za-z0-9]+)/i.exec(text)?.[1];
  const dsn = /dsn=([A-Za-z0-9]+)/i.exec(text)?.[1];
  return { vid, dsn };
}

export interface NfcBandRead {
  longRangeId: string;
  vid?: string;
  dsn?: string;
}

export async function readMagicBandNfc(): Promise<NfcBandRead> {
  const supported = await NfcManager.isSupported();
  if (!supported) throw new Error('This phone does not support NFC');
  await NfcManager.start();
  try {
    await NfcManager.requestTechnology(NfcTech.IsoDep, {
      alertMessage: 'Hold the MagicBand+ to the phone',
    });
    if (!(await selectAid(LONG_RANGE_AID))) {
      throw new Error('MagicBand NFC application 27E178 was not found');
    }
    const file = await readFile1();
    if (file.length < 8) throw new Error('NFC file 1 was too short');
    const longRangeId = toHex([...file.slice(0, 8)].reverse());

    let vid: string | undefined;
    let dsn: string | undefined;
    try {
      if (await selectAid(URL_AID)) {
        const urlFile = await transceive([0x00, 0xb0, 0x00, 0x00, 0x40]);
        if (statusOk(urlFile)) {
          const labels = parseUrlLabels(urlFile.slice(0, -2));
          vid = labels.vid;
          dsn = labels.dsn;
        }
      }
    } catch {
      // URL app is optional labels only.
    }

    return { longRangeId, vid, dsn };
  } finally {
    try { await NfcManager.cancelTechnologyRequest(); } catch { /* already closed */ }
  }
}
