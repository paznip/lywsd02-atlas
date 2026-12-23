// Copyright (c) 2026 PazNip
// SPDX-License-Identifier: GPL-3.0-only
/**
 * lywsd02_ble.mjs — Web Bluetooth central for Miaomiaoce LYWSD02 clocks.
 * Reference: docs/lywsd02_ICD.md (Miaomiaoce GATT ICD 1.2, public edition).
 * No imports, radio activity or storage on load.
 * Evidence and hardware validation scope: ICD §§1.1 and 13.3.
 *
 * ICD §2.1: serve as JavaScript on HTTPS or localhost. Call request() in a click handler.
 *
 *   import LYWSD02 from './lywsd02_ble.mjs';
 *   connectButton.addEventListener('click', async () => {
 *     const clock = await LYWSD02.request();
 *     try {
 *       render(clock.initialReading);
 *       renderBattery(await clock.readBattery());
 *       const stop = await clock.subscribeLive(render);
 *       disconnectButton.onclick = () => clock.disconnect();
 *       pauseButton.onclick = stop;
 *       if (clock.capabilities.history) {
 *         const batch = await clock.downloadHistory({limit: 24});
 *         if (batch.complete) renderHistory(batch.rows);
 *         else reportGap(batch.reason, batch.gaps);
 *       }
 *     } catch (error) {
 *       clock.disconnect();
 *       throw error;
 *     }
 *   });
 *
 * Alternative: new LYWSD02(device, options), then await clock.connect().
 * requestDevice(options) only chooses. getDevices() returns previous grants.
 * Options: acceptAllDevices, mi, stdio, peers, reconnect (observations only),
 * pollMs (fallback only), timeouts (ms), historyStore, bluetooth (test adapter).
 * ICD §§1.3, 2.1, 11.3: set specQualified:true only after qualifying Mi specification frame delivery.
 * Optional Mi/StdIO/peer service grants and observation reconnect are opt-in.
 * No clock write on connection. Capability discovery is not hardware qualification.
 * Use clock.on('state'|'live'|'error'|'disconnect', callback) for events.
 * on() returns a removal function. subscribeLive() starts the actual observation.
 * Controller I/O methods return promises except disconnect(), which closes
 * the link immediately. Disconnect ends subscriptions and clears session keys.
 *
 * Consumer workflow operations (ICD §§4–5, 13.3; availability is model-dependent)
 *   profile.model                    't1', 'o2', 't8' or null if unverified
 *   profile.capabilities             per-operation support, subject to login
 *   profile.unavailable              reasons for disabled capabilities
 *   readLive()                       {temperatureC, humidity, supplyRaw, ...}
 *   readBattery()                    {percent, raw, receivedAt, quality, ...}
 *   readUnit() / setUnit('C'|'F')    physical display only
 *   readClock() / syncClock()        read / explicitly sync from browser
 *   setClock(utc, offsetMinutes)     UTC seconds and minutes east of Greenwich
 *   readHistoryBounds()              {oldest, latest, count}, inclusive
 *   downloadHistory({limit:24})      rows with index, utc, highC, highRH, lowC, lowRH
 *   setDisplayMode(12|24)            Telink only
 *
 * Additional capability-gated operations (ICD §§5.2, 6.1, 6.3; not covered
 * by the reported consumer workflow validation):
 *   readSnapshot()                   one cached row or null on an empty device
 *   setBatteryInterval(1..12)        Telink battery report hours
 *   setComfort({highC,lowC,rh,confirmEqualRH:true}) replaces BOTH RH limits
 *   readCalibration()                t8 only, read on demand
 *
 * ICD §4.4 and Appendix D.5: a change to UTC can affect logging. Archive
 * important records before clock correction. A t1 has whole-hour zones.
 * Telink supports quarter-hour zones.
 * A missing or inconsistent build identity allows only common read operations.
 *
 * Device times are Unix seconds. Host times use milliseconds since the epoch.
 * Temperatures are always °C. Failures have .code.
 * ICD §§2.3, 2.5: settings return {previous, intended, observed, confirmed, ...}. A transport
 * error after submitting a change can mean OUTCOME_UNKNOWN. Re-read first.
 * ICD §§5.1–5.3: history returns a partial batch after a mid-stream failure. Check .complete.
 * .rows includes out-of-order records. .committedRows is the contiguous prefix.
 * .checkpoint is the last contiguous index, or null if none was committed.
 * A resume re-fetches and compares the checkpoint record. Deduplicate by index.
 * Optional persistence: pass historyStore: createHistoryStore(), choose a
 * generation string when downloading and change it on resets. No secret storage.
 * On a later connection call downloadHistory({generation, resume:true}).
 * Lookup a stored row with store.read([device.id, profile.build, generation], index).
 *
 * ICD §§8.1–8.2, 10.2, 11.1–11.3: account extensions need an authorized,
 * already provisioned clock. Request
 * {mi:true} or {stdio:true} and call login(provider) promptly. See login below.
 * No enrollment, resets, manufacturing commands, peer edits, or firmware writes.
 * As recorded in ICD §13.3, normal identification, live temperature/humidity,
 * battery, clock synchronization, display settings and history download were
 * tested on physical t1, o2 and t8 clocks. This does not establish all gate
 * subcases or platforms. Advanced features remain untested on hardware; apply
 * the relevant ICD §§13.3 and 13.5 acceptance checks before enabling them.
 * selfTest() is a separate offline smoke test, not the full §13.1 harness.
 */

export const ICD_VERSION = '1.2';
// ICD §1 (profile identity) and §5.3 (history retention ceilings).
export const MODELS = Object.freeze({
  t1: Object.freeze({id:'miaomiaoce.sensor_ht.t1', build:'1.1.2_0097', pid:0x045b, capacity:4864}),
  o2: Object.freeze({id:'miaomiaoce.sensor_ht.o2', build:'2.0.1_0060', pid:0x16e4, capacity:3840}),
  t8: Object.freeze({id:'miaomiaoce.sensor_ht.t8', build:'2.0.1_0021', pid:0x2542, capacity:3840})
});

// ICD §§3.1–3.2 and Appendix A. UUID names are qualified by service, including DIS.
export const SERVICES = Object.freeze({
  'DIS': '0000180a-0000-1000-8000-00805f9b34fb',
  'F': 'fafafa00-fafa-fafa-fafa-fafafafafafa',
  'GAP': '00001800-0000-1000-8000-00805f9b34fb',
  'GATT': '00001801-0000-1000-8000-00805f9b34fb',
  'M': '0000fe95-0000-1000-8000-00805f9b34fb',
  'P': '2b43ccc0-2506-415c-a16c-e4cc5f52ef78',
  'S': 'ebe0ccb0-7a0a-4b0c-8a1a-6ff2997da3a6',
  'T': '00000100-0065-6c62-2e74-6f696d2e696d',
  'U': '0000fef5-0000-1000-8000-00805f9b34fb',
});

export const CHARACTERISTICS = Object.freeze({
  'DIS.2A23': '00002a23-0000-1000-8000-00805f9b34fb',
  'DIS.2A24': '00002a24-0000-1000-8000-00805f9b34fb',
  'DIS.2A25': '00002a25-0000-1000-8000-00805f9b34fb',
  'DIS.2A26': '00002a26-0000-1000-8000-00805f9b34fb',
  'DIS.2A27': '00002a27-0000-1000-8000-00805f9b34fb',
  'DIS.2A28': '00002a28-0000-1000-8000-00805f9b34fb',
  'DIS.2A29': '00002a29-0000-1000-8000-00805f9b34fb',
  'DIS.2A2A': '00002a2a-0000-1000-8000-00805f9b34fb',
  'DIS.2A50': '00002a50-0000-1000-8000-00805f9b34fb',
  'F.TEST': 'fafafa01-fafa-fafa-fafa-fafafafafafa',
  'GAP.2A00': '00002a00-0000-1000-8000-00805f9b34fb',
  'GAP.2A01': '00002a01-0000-1000-8000-00805f9b34fb',
  'GAP.2A04': '00002a04-0000-1000-8000-00805f9b34fb',
  'GATT.2A05': '00002a05-0000-1000-8000-00805f9b34fb',
  'M.0001': '00000001-0000-1000-8000-00805f9b34fb',
  'M.0002': '00000002-0000-1000-8000-00805f9b34fb',
  'M.0004': '00000004-0000-1000-8000-00805f9b34fb',
  'M.0005': '00000005-0000-1000-8000-00805f9b34fb',
  'M.0010': '00000010-0000-1000-8000-00805f9b34fb',
  'M.0013': '00000013-0000-1000-8000-00805f9b34fb',
  'M.0014': '00000014-0000-1000-8000-00805f9b34fb',
  'M.0017': '00000017-0000-1000-8000-00805f9b34fb',
  'M.0018': '00000018-0000-1000-8000-00805f9b34fb',
  'M.0019': '00000019-0000-1000-8000-00805f9b34fb',
  'M.001A': '0000001a-0000-1000-8000-00805f9b34fb',
  'M.001B': '0000001b-0000-1000-8000-00805f9b34fb',
  'M.001C': '0000001c-0000-1000-8000-00805f9b34fb',
  'P.CCC1': '2b43ccc1-2506-415c-a16c-e4cc5f52ef78',
  'P.CCC2': '2b43ccc2-2506-415c-a16c-e4cc5f52ef78',
  'P.CCC3': '2b43ccc3-2506-415c-a16c-e4cc5f52ef78',
  'P.CCC4': '2b43ccc4-2506-415c-a16c-e4cc5f52ef78',
  'P.CCC5': '2b43ccc5-2506-415c-a16c-e4cc5f52ef78',
  'P.CCC6': '2b43ccc6-2506-415c-a16c-e4cc5f52ef78',
  'S.CCA1': 'ebe0cca1-7a0a-4b0c-8a1a-6ff2997da3a6',
  'S.CCA2': 'ebe0cca2-7a0a-4b0c-8a1a-6ff2997da3a6',
  'S.CCA3': 'ebe0cca3-7a0a-4b0c-8a1a-6ff2997da3a6',
  'S.CCA4': 'ebe0cca4-7a0a-4b0c-8a1a-6ff2997da3a6',
  'S.CCA5': 'ebe0cca5-7a0a-4b0c-8a1a-6ff2997da3a6',
  'S.CCB7': 'ebe0ccb7-7a0a-4b0c-8a1a-6ff2997da3a6',
  'S.CCB9': 'ebe0ccb9-7a0a-4b0c-8a1a-6ff2997da3a6',
  'S.CCBA': 'ebe0ccba-7a0a-4b0c-8a1a-6ff2997da3a6',
  'S.CCBB': 'ebe0ccbb-7a0a-4b0c-8a1a-6ff2997da3a6',
  'S.CCBC': 'ebe0ccbc-7a0a-4b0c-8a1a-6ff2997da3a6',
  'S.CCBE': 'ebe0ccbe-7a0a-4b0c-8a1a-6ff2997da3a6',
  'S.CCC1': 'ebe0ccc1-7a0a-4b0c-8a1a-6ff2997da3a6',
  'S.CCC2': 'ebe0ccc2-7a0a-4b0c-8a1a-6ff2997da3a6',
  'S.CCC3': 'ebe0ccc3-7a0a-4b0c-8a1a-6ff2997da3a6',
  'S.CCC4': 'ebe0ccc4-7a0a-4b0c-8a1a-6ff2997da3a6',
  'S.CCC8': 'ebe0ccc8-7a0a-4b0c-8a1a-6ff2997da3a6',
  'S.CCD2': 'ebe0ccd2-7a0a-4b0c-8a1a-6ff2997da3a6',
  'S.CCD3': 'ebe0ccd3-7a0a-4b0c-8a1a-6ff2997da3a6',
  'S.CCD4': 'ebe0ccd4-7a0a-4b0c-8a1a-6ff2997da3a6',
  'S.CCD7': 'ebe0ccd7-7a0a-4b0c-8a1a-6ff2997da3a6',
  'S.CCD8': 'ebe0ccd8-7a0a-4b0c-8a1a-6ff2997da3a6',
  'T.0101': '00000101-0065-6c62-2e74-6f696d2e696d',
  'T.0102': '00000102-0065-6c62-2e74-6f696d2e696d',
  'U.42C3DFDD': '42c3dfdd-77be-4d9c-8454-8f875267fb3b',
  'U.457871E8': '457871e8-d516-4ca1-9116-57d0b17b9cb2',
  'U.5F78DF94': '5f78df94-798c-46f5-990a-b3eb6a065c88',
  'U.64B4E8B5': '64b4e8b5-0de5-401b-a21d-acc8db3b913a',
  'U.6C53DB25': '6c53db25-47a1-45fe-a022-7c92fb334fd4',
  'U.724249F0': '724249f0-5ec3-4b5f-8804-42345af08651',
  'U.8082CAA8': '8082caa8-41a6-4021-91c6-56f9b954cc34',
  'U.9D84B9A3': '9d84b9a3-000c-49d8-9183-855b673fda31',
  'U.B7DE1EEA': 'b7de1eea-823d-43bb-a3af-c4903dfce23c',
});

export class BLEError extends Error {
  constructor(code, message = code, details) {
    super(message);
    this.name = 'BLEError';
    this.code = code;
    if (details) this.details = details;
  }
}

function fail(code, message, details) { throw new BLEError(code, message, details); }
function check(valid, code = 'BAD_FRAME', message) {
  if (!valid) fail(code, message);
}
function errorOf(e, fallback = 'GATT_ERROR') {
  if (e instanceof BLEError) return e;
  const code = ({
    AbortError:'CANCELLED', NotFoundError:'UNAVAILABLE', NotSupportedError:'UNAVAILABLE',
    SecurityError:'UNAVAILABLE', NotAllowedError:'UNAVAILABLE', NetworkError:'LINK_LOST',
    InvalidStateError:'STALE_EPOCH', TimeoutError:'TIMEOUT'
  })[e?.name] || fallback;
  return new BLEError(code);
}

function dispose(handle) {
  try { handle?.destroy?.(); } catch { /* A provider cannot prevent link cleanup. */ }
}

// Standalone wire helpers. Tuple layouts follow ICD §13.1 and byte order follows §1.2. Byte inputs accept
// ArrayBuffer and exact windows of DataView or typed arrays, including subarrays.
const U32 = 2 ** 32;
function integer(value, lo, hi) {
  check(Number.isInteger(value) && value >= lo && value <= hi, 'OUT_OF_RANGE');
  return value;
}

function legacy(model) {
  check(['t1', 'o2', 't8'].includes(model), 'UNKNOWN_MODEL');
  return model === 't1';
}

function view(data, length) {
  check(ArrayBuffer.isView(data) || data instanceof ArrayBuffer, 'BYTES_REQUIRED');
  const d = data instanceof ArrayBuffer
    ? new DataView(data)
    : new DataView(data.buffer, data.byteOffset, data.byteLength);
  if (length !== undefined) check(d.byteLength === length);
  return d;
}

function bytes(d) { return new Uint8Array(d.buffer, d.byteOffset, d.byteLength); }

export function hex(data) {
  return Array.from(bytes(view(data)), v => v.toString(16).padStart(2, '0')).join('');
}

export function parseHex(text) {
  check(typeof text === 'string' && /^(?:[a-fA-F0-9]{2})+$/.test(text), 'INVALID_HEX');
  return Uint8Array.from(text.match(/../g), pair => Number.parseInt(pair, 16));
}

// ICD §§4.2, 5.2: a live reading always uses hundredths of a degree. Only archived scales differ.
export function live(model, data) {
  const t1 = legacy(model), d = view(data, t1 ? 3 : 5);
  return [d.getInt16(0, true) / 100, d.getUint8(2), t1 ? null : d.getUint16(3, true)];
}

// ICD §5.1 / D005: inclusive latest, retained count, unsigned oldest index.
export function bounds(model, data) {
  legacy(model);
  const d = view(data, 8), last = d.getUint32(0, true), count = d.getUint32(4, true);
  check(count <= MODELS[model].capacity, 'IMPOSSIBLE_COUNT');
  return [last, count, count ? (last + 1 - count) >>> 0 : null];
}

// ICD §5.1: inclusive first wanted u32 index.
export function cursor(index) {
  const d = new DataView(new ArrayBuffer(4));
  d.setUint32(0, integer(index, 0, U32 - 1), true);
  return bytes(d);
}

function unpackRecord(d, i, scale) {
  return [
    d.getUint32(i, true), d.getUint32(i + 4, true),
    d.getInt16(i + 8, true) / scale, d.getUint8(i + 10),
    d.getInt16(i + 11, true) / scale, d.getUint8(i + 13)
  ];
}

// ICD §5.2: 14-byte CCBC records; profile-specific temperature scaling.
export function stream(model, data) {
  const d = view(data), scale = legacy(model) ? 100 : 10;
  check(d.byteLength > 0 && d.byteLength % 14 === 0);
  return Array.from({length:d.byteLength / 14}, (_, i) => unpackRecord(d, 14 * i, scale));
}

export function snapshot(model, data) {
  const t1 = legacy(model);
  const row = unpackRecord(view(data, t1 ? 16 : 14), 0, t1 ? 100 : 10);
  if (t1) row[5] = null; // ICD §5.2: t1 snapshot repeats high RH in the low RH slot.
  return row;
}

// ICD §4.4: UTC seconds and signed hour/quarter-hour components; t1 whole-hour only.
export function clock(model, utc, minutes) {
  const t1 = legacy(model);
  integer(utc, 0, U32 - 1);
  integer(minutes, -720, t1 ? 720 : 840);
  const h = Math.trunc(minutes / 60), q = integer((minutes - 60 * h) / 15, -3, 3);
  if (t1) check(q === 0 && utc > 0x5a490980, 'T1_TIME_UNREPRESENTABLE');
  const d = new DataView(new ArrayBuffer(t1 ? 5 : 6));
  d.setUint32(0, utc, true);
  d.setInt8(4, h);
  if (!t1) d.setInt8(5, q);
  return bytes(d);
}

export function readClock(model, data) {
  const t1 = legacy(model), d = view(data, t1 ? 5 : 7);
  const h = integer(d.getInt8(4), t1 ? -12 : -24, t1 ? 12 : 24);
  const q = t1 ? 0 : integer(d.getInt8(5), -4, 4);
  return [d.getUint32(0, true), h * 60 + q * 15, t1 ? null : d.getUint8(6)];
}

// ICD §6.1 / D010–D011: comfort read and write formats differ.
export function limits(model, data) {
  check(!legacy(model), 'UNSUPPORTED');
  const d = view(data, 6);
  return [d.getInt16(0, true) / 100, d.getInt16(2, true) / 100, d.getUint8(4), d.getUint8(5)];
}

// ICD §6.1: the device reads hundredths but writes tenths and one common RH value.
export function limitsWrite(model, high, low, rh) {
  check(!legacy(model), 'UNSUPPORTED');
  check(Number.isFinite(high) && Number.isFinite(low), 'OUT_OF_RANGE');
  check(high >= low, 'INVERTED');
  integer(rh, 0, 99);
  const d = new DataView(new ArrayBuffer(6));
  d.setInt16(0, integer(high * 10, -100, 1000), true);
  d.setInt16(2, integer(low * 10, -100, 1000), true);
  d.setUint8(4, rh);
  d.setUint8(5, rh);
  return bytes(d);
}

// ICD §§5.1–5.3 and 13.1: offline collection for one frozen window. See downloadHistory for transport.
export function collect(model, metadata, limit = 4864) {
  const [last, count] = bounds(model, metadata);
  const n = Math.min(count, integer(limit, 0, 4864)), start = (last + 1 - n) >>> 0;
  const records = new Array(n);
  let prefix = 0, conflict = false;
  return {
    state() {
      const missing = [];
      for (let j = prefix; j < n; j++) if (!records[j]) missing.push((start + j) >>> 0);
      return {
        start:n ? start : null, last:n ? last : null, missing,
        contiguous:prefix, complete:!conflict && prefix === n,
        rows:records.filter(Boolean).map(r => r.slice())
      };
    },
    accept(data) {
      check(!conflict, 'CONFLICT');
      for (const row of stream(model, data)) {
        const j = distance(row[0], start);
        if (j >= n) continue;
        if (records[j]?.some((v,k) => v !== row[k])) {
          conflict = true;
          fail('CONFLICT');
        }
        records[j] = row;
      }
      while (prefix < n && records[prefix]) prefix++;
      return prefix;
    }
  };
}

const rxTypes = [0, 3, 10, 11, 12, 13];
// ICD §9.1: segmented envelope with a conservative default data capacity.
export function segmented(type, data, D = 18) {
  check(rxTypes.includes(type));
  integer(D, 4, 127);
  const src = bytes(view(data)), n = integer(Math.ceil(src.length / D), 1, 65535);
  const start = Uint8Array.of(0, 0, 0, type, n & 255, n >> 8);
  const frames = Array.from({length:n}, (_,i) =>
    Uint8Array.of((i + 1) & 255, (i + 1) >> 8, ...src.subarray(i * D, (i + 1) * D)));
  return {start, frames};
}

// ICD §9.2, Appendix D.9 and E.5: track arrival separately from payload bytes; a repeated frame must match.
export function assemble(header, expectedType, expectedBytes, D = 18) {
  const d = view(header, 6);
  integer(D, 4, 127);
  integer(expectedBytes, 1, 65535 * D);
  check(rxTypes.includes(expectedType));
  check(d.getUint16(0, true) === 0 && d.getUint8(2) === 0 && d.getUint8(3) === expectedType);
  const n = d.getUint16(4, true);
  check(n === Math.ceil(expectedBytes / D));
  const parts = new Map();
  let conflict = false;
  return {
    accept(frame) {
      check(!conflict, 'CONFLICT');
      const f = view(frame);
      check(f.byteLength > 2);
      const sn = integer(f.getUint16(0, true), 1, n);
      check(f.byteLength === 2 + (sn < n ? D : expectedBytes - D * (n - 1)));
      const body = bytes(f).slice(2);
      if (parts.has(sn) && !equal(parts.get(sn), body)) {
        conflict = true;
        fail('CONFLICT');
      }
      parts.set(sn, body);
    },
    ack(slots = 1) {
      check(!conflict, 'CONFLICT');
      integer(slots, 1, Math.min(6, Math.floor((D - 2) / 2)));
      if (parts.size === n) return Uint8Array.of(0, 0, 1, 0);
      const reply = [0, 0, 1, 5];
      for (let sn = 1; sn <= n && reply.length < 4 + 2 * slots; sn++)
        if (!parts.has(sn)) reply.push(sn & 255, sn >> 8);
      return Uint8Array.from(reply);
    },
    finish() {
      check(!conflict && parts.size === n, 'INCOMPLETE');
      const result = new Uint8Array(expectedBytes);
      for (const [sn, part] of parts) result.set(part, (sn - 1) * D);
      return result;
    }
  };
}

// ICD §12.4: read-only update status parser for offline diagnostics. This module never flashes.
export function updateEvent(data) {
  const d = view(data);
  check(d.byteLength >= 5 && d.getUint8(1) === d.byteLength - 2 && d.byteLength <= 12);
  if (d.getUint8(0) === 2) {
    check(d.byteLength === 5);
    return {kind:2, status:d.getUint8(2), index:d.getUint16(3,true)};
  }
  check(d.getUint8(0) === 1);
  const op = d.getUint16(2,true), status = d.getUint8(4);
  if (status) return {kind:1, op, status, raw:hex(data)};
  check([1,2,3,4,7].includes(op), 'UNSUPPORTED');
  check(d.byteLength === ({1:7, 2:7, 3:11, 4:5, 7:5})[op]);
  const result = {kind:1, op, status};
  if (op === 1 || op === 2) result.value = d.getUint16(5,true);
  if (op === 3) {
    result.index = d.getUint16(5,true);
    result.crc = d.getUint32(7,true);
  }
  return result;
}

// ICD §4.3 / D004: compare the model-specific semantic unit codes.
export function unit(model, data) {
  const t1 = legacy(model), b = view(data,1).getUint8(0);
  return b === 1 ? 'F' : b === (t1 ? 255 : 0) ? 'C' : null;
}

// ICD §4.3: one unsigned percentage byte; never convert it again.
export function battery(data) { return integer(view(data,1).getUint8(0), 0, 100); }

// ICD §6.3: Telink diagnostic callback counters, not sample sequence numbers.
export function counters(model, data) {
  check(!legacy(model), 'UNSUPPORTED');
  const d = view(data,12);
  return {
    initializations:d.getUint32(0,true),
    temperatureCallbacks:d.getUint32(4,true),
    humidityCallbacks:d.getUint32(8,true)
  };
}

// ICD §6.3, Appendix D.3 / D014–D016: t8 read-only calibration record.
export function calibration(model, data) {
  check(model === 't8', 'UNSUPPORTED');
  const d = view(data,22);
  return {
    utc:d.getUint32(0,true), h:d.getInt8(4), q:d.getInt8(5),
    interval:d.getUint32(6,true), magnitude:d.getUint32(10,true), direction:d.getUint32(14,true),
    slotLowRaw:d.getUint8(18), opaqueTail:hex(bytes(d).subarray(19))
  };
}

// ICD §11.4 and Appendix E.3: selected system replies only.
export function systemReply(model, request, data) {
  check(!legacy(model), 'UNSUPPORTED');
  const d = view(data);
  check([0,2].includes(request), 'UNSUPPORTED');
  check(d.byteLength >= 2 && d.getUint8(0) === request && d.getUint8(1) === d.byteLength - 2);
  if (request === 0) {
    check(d.byteLength === 3 && d.getUint8(2) === 2);
    return 2;
  }
  check(d.byteLength === 12);
  const text = String.fromCharCode(...bytes(d).subarray(2));
  check(text === MODELS[model].build, 'PROFILE_MISMATCH');
  return text;
}

// ICD Appendix D.1 and E.2. Offline conversion of a t1 mean ADC value. S.CCC4 already
// contains a percentage, so do not apply this function to a battery reading.
export function t1Percent(mean) {
  integer(mean, 0, 2047);
  if (mean <= 1136) return 0;
  if (mean > 1705) return 100;
  const [base, width, min, span] = mean <= 1360 ? [1136,224,0,4]
    : mean <= 1584 ? [1360,224,4,24] : [1584,121,28,72];
  return min + Math.floor(span * Math.floor((mean - base) * 65536 / width) / 65536);
}

// ICD Appendix D.3: N=new UTC, D=device UTC, B=stored baseline, I=calibration interval in seconds.
export function t8Estimate(N, D, B, I) {
  for (const n of [N,D,B,I]) integer(n, 0, U32 - 1);
  if (I === U32 - 1) I = 864000;
  check(I > 0 && N > B, 'INVALID_WINDOW');
  if (N - B < I) return {code:255};
  if (D <= N && D <= 1640966399) return {code:252};
  const direction = D > N ? 1 : 0;
  const magnitude = Math.floor((Math.imul(Math.abs(D - N), I) >>> 0) / (N - B));
  if (magnitude < 10 || magnitude > 300) return {code:direction ? 254 : 253};
  return {code:0, direction, magnitude};
}

// ICD Appendix D.4: raw reflected CRC, initial register zero and no final complement.
export function rawCrc(data) {
  let reg = 0;
  for (const b of bytes(view(data))) {
    reg ^= b;
    for (let j = 0; j < 8; j++) reg = (reg >>> 1) ^ ((reg & 1) ? 0xedb88320 : 0);
  }
  return reg >>> 0;
}

// ICD Appendix D.2: start at frame control after FE95. Do not expose radio identifiers.
export function beacon(data) {
  const d = view(data), n = d.byteLength;
  check(n >= 5);
  const fc = d.getUint16(0,true), pid = d.getUint16(2,true), count = d.getUint8(4);
  if (pid === MODELS.t1.pid) {
    check(fc === 0x2070 && n >= 16 && d.getUint8(11) === 9);
    const type = d.getUint16(12,true), size = d.getUint8(14);
    check(size === ({0x1004:2, 0x1006:2, 0x100a:1})[type] && n === 15 + size);
    const measurement = type === 0x1004 ? d.getInt16(15,true) / 10
      : type === 0x1006 ? d.getUint16(15,true) / 10 : d.getUint8(15);
    return {model:'t1', count, type, measurement};
  }
  const model = pid === MODELS.o2.pid ? 'o2' : pid === MODELS.t8.pid ? 't8' : null;
  check(model, 'UNKNOWN_MODEL');
  if (fc === 0x5a30) {
    check(n === 12 && d.getUint8(11) === 8);
    return {model, count, kind:'discovery'};
  }
  check(fc === 0x5848 || fc === 0x5858, 'UNSUPPORTED_FRAME');
  const pos = fc === 0x5848 ? 5 : 11;
  check(n <= 24 && n >= pos + 10);
  const counter = count + 256 * d.getUint8(n-7) + 65536 * d.getUint8(n-6) + 16777216 * d.getUint8(n-5);
  return {model, counter, kind:'protected-unverified', ciphertextLength:n - pos - 7};
}


export const wire = Object.freeze({
  hex, parseHex, live, unit, battery, bounds, cursor, stream, snapshot, collect, clock,
  readClock, limits, limitsWrite, counters, calibration, t1Percent, t8Estimate, beacon,
  segmented, assemble, updateEvent, systemReply, rawCrc
});

const copy = (data, n) => bytes(view(data, n)).slice();
const distance = (end, start) => (end - start) >>> 0;
const now = () => globalThis.performance?.now() ?? Date.now();
const noop = () => {};
const empty = new Uint8Array(0);

function concat(...arrays) {
  const result = new Uint8Array(arrays.reduce((n, b) => n + b.length, 0));
  let offset = 0;
  for (const b of arrays) { result.set(b, offset); offset += b.length; }
  return result;
}

function equal(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

function ascii(data) {
  check(data.length <= 512);
  const s = String.fromCharCode(...data).replace(/\0+$/, '');
  check(/^[\x20-\x7e]*$/.test(s), 'BAD_FRAME', 'Invalid identity text');
  return s;
}

export function decodeLive(model, data, source = 'read') {
  check(source === 'read' || source === 'notify', 'INVALID_SOURCE');
  const [temperatureC, humidity, supplyRaw] = live(model, data);
  const quality = [];
  if (humidity > 100) quality.push('RH_OUT_OF_RANGE');
  if (temperatureC < -100 || temperatureC > 150) quality.push('TEMPERATURE_SUSPECT');
  if (temperatureC === 0 && humidity === 0) quality.push('POSSIBLE_STARTUP');
  return {
    temperatureC, humidity, supplyRaw, source, raw:hex(data), quality,
    // ICD §4.2: diagnostic comparison only. The physical unit is unverified.
    supplyComparable:supplyRaw === null ? null : supplyRaw - (source === 'read' ? 230 : 0)
  };
}

export function decodeBounds(model, data) {
  const [latest, count, oldest] = bounds(model, data);
  return {latest, count, oldest};
}
function retained(b, i) { return b.count > 0 && distance(i, b.oldest) < b.count; }

function record(values, raw, receivedAt) {
  const [index, utc, highC, highRH, lowC, lowRH] = values;
  const quality = [];
  if (lowRH === null) quality.push('LOW_RH_UNAVAILABLE');
  if (highRH > 100 || lowRH > 100) quality.push('RH_OUT_OF_RANGE');
  if (lowC > highC || (lowRH !== null && lowRH > highRH)) quality.push('INVERTED_EXTREMA');
  if (utc === 0) quality.push('ZERO_TIMESTAMP');
  return {index, utc, highC, highRH, lowC, lowRH, raw, quality, receivedAt};
}

export function decodeHistory(model, data, receivedAt = Date.now()) {
  const b = bytes(view(data));
  return stream(model, b).map((row, j) =>
    record(row, hex(b.subarray(j * 14, j * 14 + 14)), receivedAt));
}

export function decodeClock(model, data) {
  const [utc, offsetMinutes, modeRaw] = readClock(model, data);
  const mode = modeRaw === 0xaa ? 12 : modeRaw === 0 ? 24 : null;
  return {utc, offsetMinutes, mode, modeRaw, raw:hex(data)};
}

/** ICD Appendix D.2: parse a complete BLE advertising packet, including length and type bytes.
 * For the browser's serviceData.get(SERVICES.M) use beacon() directly instead.
 * Protected advertisements are returned as structural metadata only. */
export function decodeAdvertisement(data) {
  const b = bytes(view(data)), results = [];
  for (let i = 0; i < b.length;) {
    const length = b[i++];
    if (!length) break;
    const end = i + length;
    check(end <= b.length);
    if (length >= 3 && b[i] === 0x16 && b[i + 1] === 0x95 && b[i + 2] === 0xfe)
      results.push(beacon(b.subarray(i + 3, end)));
    i = end;
  }
  return results;
}

/** ICD Appendix D.2: optional passive monitoring of a granted device. Request {mi:true}.
 * No GATT connection required. Stop separately with the returned function.
 * Do not combine these unverified observations with device history. */
export async function watchAdvertisements(device, listener, {signal, onError = noop} = {}) {
  check(typeof device?.watchAdvertisements === 'function', 'UNAVAILABLE');
  check(typeof listener === 'function' && typeof onError === 'function', 'INVALID_CALLBACK');
  aborted(signal);
  const controller = new AbortController();
  const handle = event => {
    try {
      const data = event.serviceData?.get(SERVICES.M);
      if (data == null) return;
      const value = {...beacon(data), receivedAt:Date.now(), verified:false, rssi:event.rssi ?? null};
      Promise.resolve(listener(value)).catch(() => onError(new BLEError('CALLBACK_ERROR')));
    } catch (e) { onError(errorOf(e, 'BAD_FRAME')); }
  };
  const stop = () => {
    if (controller.signal.aborted) return;
    signal?.removeEventListener('abort', stop);
    device.removeEventListener('advertisementreceived', handle);
    controller.abort();
  };
  signal?.addEventListener('abort', stop, {once:true});
  device.addEventListener('advertisementreceived', handle);
  try {
    await device.watchAdvertisements({signal:controller.signal});
    aborted(signal);
    return stop;
  } catch (e) { stop(); throw errorOf(e, 'UNAVAILABLE'); }
}

function decodeComfort(model, data) {
  const [highC, lowC, highRH, lowRH] = limits(model, data);
  return {highC, lowC, highRH, lowRH};
}

// ICD §2.1: browser API access is lazy so that importing pure codecs also works in workers.
function adapter(options) {
  const policy = globalThis.document?.permissionsPolicy ?? globalThis.document?.featurePolicy;
  check(globalThis.isSecureContext !== false, 'UNAVAILABLE', 'Use HTTPS or localhost');
  check(!policy?.allowsFeature || policy.allowsFeature('bluetooth'),
    'UNAVAILABLE', 'Bluetooth is disabled by the embedding permissions policy');
  const b = options?.bluetooth ?? globalThis.navigator?.bluetooth;
  check(b, 'UNAVAILABLE', 'Web Bluetooth is unavailable in this browser');
  return b;
}

export function isSupported(options) {
  try { return typeof adapter(options).requestDevice === 'function'; }
  catch { return false; }
}

export async function getAvailability(options) {
  if (!isSupported(options)) return false;
  const b = adapter(options);
  return b.getAvailability ? b.getAvailability() : null;
}

function serviceKeys(options) {
  const keys = ['S', 'DIS'];
  if (options.peers) keys.push('P');
  if (options.mi || options.stdio) keys.push('M');
  if (options.stdio) keys.push('T');
  return keys;
}

export function requestOptions(options = {}) {
  const optionalServices = serviceKeys(options).map(k => SERVICES[k]);
  return options.acceptAllDevices
    ? {acceptAllDevices:true, optionalServices}
    : {filters:[{namePrefix:'LYWSD02'}, {services:[SERVICES.S]}], optionalServices};
}

export async function requestDevice(options = {}) {
  try {
    const b = adapter(options);
    check(typeof b.requestDevice === 'function', 'UNAVAILABLE');
    // No await before the chooser. Transient user activation must survive.
    return await b.requestDevice(requestOptions(options));
  } catch (e) {
    if (e?.name === 'NotFoundError') fail('CANCELLED', 'No clock selected');
    throw errorOf(e, 'UNAVAILABLE');
  }
}

export async function getDevices(options) {
  const b = adapter(options);
  check(typeof b.getDevices === 'function', 'UNAVAILABLE', 'Previous grants are unavailable');
  try { return await b.getDevices(); } catch (e) { throw errorOf(e); }
}

const deadlines = Object.freeze({
  connect:20000, discovery:15000, operation:5000, history:10000, stage:6000, login:15000
});

function aborted(signal) {
  if (signal?.aborted) throw signal.reason instanceof BLEError ? signal.reason : new BLEError('CANCELLED');
}

// ICD §2.3: guard both promise settlement and the timer. Background tabs may run timers late.
function timed(promise, ms, signal, code = 'TIMEOUT') {
  const end = now() + ms;
  return new Promise((resolve, reject) => {
    let done = false;
    const finish = (fn, value) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
      if (now() > end && fn === resolve) reject(new BLEError(code));
      else fn(value);
    };
    const cancel = () => finish(reject, signal.reason instanceof BLEError
      ? signal.reason : new BLEError('CANCELLED'));
    const timer = setTimeout(() => finish(reject, new BLEError(code)), Math.max(0, ms));
    signal?.addEventListener('abort', cancel, {once:true});
    Promise.resolve(promise).then(v => finish(resolve, v), e => finish(reject, e));
    if (signal?.aborted) cancel();
  });
}

function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return {promise, resolve, reject};
}

const propertyNames = {R:'read', W:'write', C:'writeWithoutResponse', N:'notify', I:'indicate'};
const methods = {R:'readValue', W:'writeValueWithResponse', C:'writeValueWithoutResponse',
  N:'startNotifications', I:'startNotifications'};

function supported(ch, flag) {
  if (!ch?.properties?.[propertyNames[flag]] || typeof ch[methods[flag]] !== 'function') return false;
  return !'NI'.includes(flag) || ['stopNotifications', 'addEventListener', 'removeEventListener']
    .every(k => typeof ch[k] === 'function');
}

function normalizeUUID(uuid) {
  const s = typeof uuid === 'number' ? uuid.toString(16) : String(uuid).toLowerCase();
  return /^[\da-f]{1,8}$/.test(s) ? s.padStart(8, '0') + SERVICES.M.slice(8) : s;
}
const refByPair = new Map(Object.entries(CHARACTERISTICS).map(([k, id]) =>
  [k.split('.')[0] + ':' + id, k]));

// ICD §2.2: only one procedure can own a connection. An awaited notification never holds
// an ATT operation open. Protocol acknowledgments stay inside the procedure.
class Link {
  constructor(device, epoch, options, terminate) {
    this.device = device;
    this.epoch = epoch;
    this.options = options;
    this.time = options.timeouts;
    this.abort = new AbortController();
    this.signal = this.abort.signal;
    this.terminate = terminate;
    this.entries = new Map();
    this.notifications = new Map();
    this.services = {};
    this.discoveryErrors = {};
    this.queue = Promise.resolve();
    this.lost = () => terminate(new BLEError('LINK_LOST'));
    this.deadline = Infinity;
    this.tid = 0;
  }
  assert() {
    aborted(this.signal);
    if (now() >= this.deadline) fail('TIMEOUT');
  }
  run(task) {
    const result = this.queue.then(async () => {
      this.assert();
      try { return await task(this); }
      catch (e) { throw errorOf(e); }
    });
    this.queue = result.catch(noop);
    return result;
  }
  async att(op, ms = this.time.operation) {
    this.assert();
    const budget = Math.min(ms, this.deadline - now());
    try {
      const value = await timed(op(), budget, this.signal);
      this.assert();
      return value;
    } catch (e) {
      const err = errorOf(e);
      if (['LINK_LOST','STALE_EPOCH','TIMEOUT'].includes(err.code)) this.terminate(err);
      throw err;
    }
  }
  has(ref, ...flags) {
    if (this.services[ref.split('.')[0]] !== 'present') return false;
    const list = this.entries.get(ref);
    return list?.length === 1 && flags.every(f => supported(list[0], f));
  }
  require(ref, flag) {
    this.assert();
    if (!this.has(ref, flag)) fail('UNAVAILABLE', ref + ' requires a unique ' + propertyNames[flag] + ' characteristic');
    return this.entries.get(ref)[0];
  }
  verify() {
    this.assert();
    check(this.profile?.verified, 'UNVERIFIED_BUILD', 'Read-only profile. Check DIS and the sensor layout.');
  }
  async read(ref) {
    const ch = this.require(ref, 'R');
    return this.att(async () => copy(await ch.readValue()));
  }
  async write(ref, data, flag = 'W') {
    this.verify();
    const ch = this.require(ref, flag);
    const value = copy(data);
    check(value.length >= 1 && value.length <= 20, 'BAD_LENGTH');
    return this.att(() => ch[methods[flag]](value));
  }
  // ICD §5.3 / D007: installing and enabling are separate operations for the CCBA → CCBC order.
  listen(ref, deliver, onError) {
    const ch = this.require(ref, 'N');
    check(!this.notifications.has(ref), 'BUSY');
    const handler = event => {
      if (this.signal.aborted || this.notifications.get(ref) !== subscription) return;
      try {
        this.assert();
        deliver(copy(event.target.value), Date.now());
      } catch (e) { onError(errorOf(e, 'BAD_FRAME')); }
    };
    let enabled = false;
    const detach = () => {
      if (this.notifications.get(ref) !== subscription) return;
      ch.removeEventListener('characteristicvaluechanged', handler);
      if (this.notifications.get(ref) === subscription) this.notifications.delete(ref);
    };
    const subscription = {
      detach,
      start:async () => {
        try {
          await this.att(() => ch.startNotifications());
          enabled = true;
        } catch (e) { detach(); throw e; }
      },
      stop:async () => {
        detach();
        if (!enabled || this.signal.aborted) return;
        enabled = false;
        try { await this.att(() => ch.stopNotifications()); }
        catch (e) { this.terminate(e); throw e; }
      }
    };
    this.notifications.set(ref, subscription);
    ch.addEventListener('characteristicvaluechanged', handler);
    return subscription;
  }
  close(error) {
    if (this.signal.aborted) return;
    this.abort.abort(error);
    this.device.removeEventListener('gattserverdisconnected', this.lost);
    clearTimeout(this.poll);
    for (const sub of this.notifications.values()) sub.detach();
    dispose(this.session);
    this.session = null;
    this.entries.clear();
    if (this.ownsGatt) {
      try { this.device.gatt.disconnect(); } catch { /* Already lost. */ }
    }
    if (this.connecting && this.unlock) this.connecting.then(this.unlock, this.unlock);
    else this.unlock?.();
  }
}

// ICD §§1.3, 2.1, 4.1: feature detection and identity. A firmware suffix alone never grants writes.
function buildFor(text) {
  return Object.keys(MODELS).find(k => {
    const build = MODELS[k].build;
    return text === build || text === build.slice(-4);
  }) ?? null;
}

// ICD §§1.3 and 13.3: reported capability flags reflect the discovered profile;
// they do not assert that advanced operations have passed hardware qualification.
function capabilities(c, verified, model) {
  const ok = {}, reasons = {};
  const feature = (name, condition, reason = 'Missing characteristic or method') => {
    ok[name] = Boolean(condition);
    if (!condition) reasons[name] = reason;
  };
  const has = (ref, ...flags) => c.has(ref, ...flags);
  const sensor = (suffix, ...flags) => has('S.CC' + suffix, ...flags);
  const read = suffix => sensor(suffix, 'R');
  const rw = suffix => sensor(suffix, 'R', 'W');
  const t1 = model === 't1', telink = model === 'o2' || model === 't8';
  feature('live', read('C1'));
  feature('notifyLive', sensor('C1', 'N'));
  feature('battery', read('C4'));
  feature('clock', read('B7'));
  feature('unit', read('BE'));
  feature('bounds', read('B9'));
  feature('snapshot', read('BB') && read('B9'));
  feature('comfort', c.codec !== 't1' && read('D7'));
  feature('displayConfig', t1 && read('C3'));
  feature('counters', telink && has('S.CCA2','R'));
  feature('batteryInterval', telink && has('S.CCA3','R'));
  feature('diagnostics', telink && has('S.CCA4','R'));
  feature('calibration', model === 't8' && has('S.CCA5','R'));
  const qualified = (name, condition, reason) =>
    feature(name, verified && condition, verified ? reason : 'Unverified build or layout');
  qualified('history', read('B9') && sensor('BA','W') && sensor('BC','N'));
  qualified('setUnit', rw('BE'));
  qualified('setClock', rw('B7'));
  qualified('setDisplayMode', telink && rw('B7'));
  qualified('setComfort', telink && rw('D7'), 'Equal RH only on Telink');
  qualified('setBatteryInterval', telink && has('S.CCA3','R','W'));
  qualified('system', telink && has('M.001C','C','N'));
  qualified('login', t1 ? has('M.0010','W') && has('M.0001','W','N')
    : telink && has('M.0010','C','N') && has('M.0019','C','N') && !!globalThis.crypto?.subtle,
    'Requires the Mi grant and login endpoints');
  qualified('stdio', telink && ok.login && has('T.0101','C') && has('T.0102','N'));
  qualified('spec', c.options.specQualified === true && telink && ok.login &&
    has('M.001A','C','N') && has('M.001B','C','N'), 'Requires qualified Mi transport and spec endpoints');
  qualified('peerExport', t1 && ok.login && has('P.CCC5','N'), 'Requires t1, Mi and peer grants');
  for (const k of ['enrollment','peerEdits','reset','firmwareUpdate','manufacturing']) {
    feature(k, false, 'Outside the consumer profile');
  }
  return {capabilities:Object.freeze(ok), unavailable:Object.freeze(reasons)};
}

async function discover(c, server) {
  c.deadline = now() + c.time.discovery;
  const keys = serviceKeys(c.options);
  const instances = [];
  const all = await c.att(() => server.getPrimaryServices(), c.time.discovery);
  for (const key of keys) {
    const svcs = all.filter(s => normalizeUUID(s.uuid) === SERVICES[key]);
    c.services[key] = svcs.length ? 'present' : 'absent';
    for (let i = 0; i < svcs.length; i++) {
      let chars;
      try { chars = await c.att(() => svcs[i].getCharacteristics(), c.time.discovery); }
      catch (e) {
        c.assert();
        c.services[key] = e.code === 'UNAVAILABLE' ? 'inaccessible' : 'discovery-failed';
        c.discoveryErrors[key] = e.code;
        continue;
      }
      for (const ch of chars) {
        const uuid = normalizeUUID(ch.uuid);
        const ref = refByPair.get(key + ':' + uuid) ?? null;
        const access = Object.keys(propertyNames).filter(f => supported(ch, f)).join('');
        instances.push(Object.freeze({service:key, instance:i, ref, uuid, access}));
        if (!ref || ref === 'DIS.2A25') continue;
        if (!c.entries.has(ref)) c.entries.set(ref, []);
        c.entries.get(ref).push(ch);
      }
    }
    if (svcs.length > 1) c.services[key] = 'ambiguous';
  }
  check(c.services.S === 'present', 'UNAVAILABLE', 'No unique sensor service in this grant');
  const identity = {};
  for (const [field, id] of Object.entries({
    modelNumber:'2A24', firmware:'2A26', software:'2A28', hardware:'2A27', manufacturer:'2A29'
  })) {
    const ref = 'DIS.' + id;
    identity[field] = null;
    if (!c.has(ref,'R')) continue;
    try { identity[field] = ascii(await c.read(ref)); }
    catch (e) { c.assert(); c.discoveryErrors[ref] = e.code; }
  }
  const raw = await c.read('S.CCC1');
  check(raw.length === 3 || raw.length === 5, 'PROFILE_MISMATCH', 'Expected a 3 or 5 byte live reading');
  const t1 = raw.length === 3;
  const fw = buildFor(identity.firmware), sw = buildFor(identity.software);
  const candidate = fw ?? sw;
  const issues = [];
  const has = ref => c.entries.has(ref);
  if (!candidate) issues.push('UNKNOWN_BUILD');
  if (fw && sw && fw !== sw) issues.push('CONFLICTING_VERSIONS');
  if (!fw && identity.firmware) {
    // A split version can have the base in 2A26 and the suffix in 2A28.
    // A known suffix must not authorize an unrelated or newer firmware.
    if (!sw || identity.firmware !== MODELS[sw].build.split('_')[0])
      issues.push('UNRECOGNIZED_FIRMWARE');
  }
  if (fw && !sw && /^\d{4}$/.test(identity.software ?? '')) issues.push('CONFLICTING_VERSIONS');
  if (candidate && (candidate === 't1') !== t1) fail('PROFILE_MISMATCH', 'Firmware and live value lengths disagree');
  if (t1) {
    if (!has('S.CCD2') || !has('S.CCD3')) issues.push('INCOMPLETE_T1_LAYOUT');
    if (has('S.CCD7') || has('S.CCA5')) issues.push('MIXED_LAYOUT');
  } else {
    if (has('S.CCD2') || has('S.CCD3')) issues.push('MIXED_LAYOUT');
    if (candidate && (candidate === 't8') !== has('S.CCA5')) issues.push('CALIBRATION_LAYOUT_MISMATCH');
  }
  if (c.services.DIS === 'ambiguous' || ['DIS.2A26','DIS.2A28'].some(k => c.entries.get(k)?.length > 1))
    issues.push('AMBIGUOUS_DIS');
  const verified = issues.length === 0;
  const model = verified ? candidate : null;
  // o2 is used only as the shared five-byte decoder when the build is uncertain.
  c.codec = t1 ? 't1' : model ?? 'o2';
  c.profile = Object.freeze({
    deviceId:c.device.id, name:c.device.name ?? null, epoch:c.epoch, model, verified,
    id:model ? MODELS[model].id : null, build:model ? MODELS[model].build : null,
    family:t1 ? 'Dialog' : 'Telink', ...identity, issues:Object.freeze(issues),
    services:Object.freeze(c.services), characteristics:Object.freeze(instances),
    discoveryErrors:Object.freeze(c.discoveryErrors), ...capabilities(c, verified, model)
  });
  c.assert();
  c.deadline = Infinity;
  return observation(c, raw, 'read');
}

function observation(c, raw, source, receivedAt = Date.now()) {
  if (raw.length !== (c.codec === 't1' ? 3 : 5)) {
    const e = new BLEError('PROFILE_MISMATCH', 'Live value changed shape. Rediscover the device.');
    c.terminate(e);
    throw e;
  }
  return {...decodeLive(c.codec, raw, source), epoch:c.epoch, model:c.profile.model, receivedAt};
}

async function getClock(c) {
  const startedAt = Date.now();
  const data = await c.read('S.CCB7');
  const finishedAt = Date.now();
  const value = decodeClock(c.codec, data);
  return {...value, startedAt, finishedAt, driftSeconds:value.utc - (startedAt + finishedAt) / 2000};
}

async function getUnit(c) {
  const data = await c.read('S.CCBE');
  return {unit:unit(c.codec, data), raw:data[0]};
}
async function getComfort(c) { return decodeComfort(c.codec, await c.read('S.CCD7')); }
async function getInterval(c) { return integer(view(await c.read('S.CCA3'),1).getUint8(0),1,12); }
async function getBounds(c) { return decodeBounds(c.codec, await c.read('S.CCB9')); }

// ICD §§2.2–2.3, 2.5: separate transport success from semantic confirmation. Never retry a change.
async function setting(c, ref, get, intended, encode, verify) {
  c.verify();
  c.require(ref, 'W');
  const previous = await get(c);
  const value = encode(previous);
  const sentAt = Date.now();
  try {
    await c.write(ref, value);
    const observed = await get(c);
    const confirmedAt = Date.now();
    const checks = verify(previous, observed, (confirmedAt - sentAt) / 1000);
    const confirmed = Object.values(checks).every(Boolean);
    return {previous, intended, observed, checks, confirmed, confirmedAt,
      outcome:confirmed ? 'CONFIRMED' : 'READBACK_MISMATCH'};
  } catch (e) {
    fail('OUTCOME_UNKNOWN', 'Read ' + ref + ' again before another change',
      {ref, previous, intended, reason:errorOf(e).code});
  }
}

function requireFeature(c, feature) {
  check(c.profile.capabilities[feature], 'UNAVAILABLE', c.profile.unavailable[feature] ?? feature);
}

async function deviceLock(c) {
  const locks = globalThis.navigator?.locks;
  if (!locks?.request || !c.device.id) return;
  const grant = deferred(), release = deferred();
  c.unlock = release.resolve;
  locks.request('lywsd02:' + c.device.id, {ifAvailable:true, mode:'exclusive'}, lock => {
    if (!lock) { grant.reject(new BLEError('BUSY', 'This clock is open in another tab')); return; }
    grant.resolve();
    return release.promise;
  }).catch(e => grant.reject(errorOf(e, 'UNAVAILABLE')));
  await timed(grant.promise, c.time.connect, c.signal);
}

/** One instance per granted BluetoothDevice. Read profile.capabilities after connect(). */
export class LYWSD02 {
  #link = null;
  #opening = null;
  #late = null;
  #epoch = 0;
  #state = 'idle';
  #listeners = new Map();
  #observers = new Set();
  #retry = null;
  #attempt = 0;
  #device;
  #options;
  #initial = null;
  #last = null;

  constructor(device, options = {}) {
    if (!device?.gatt && device?.device) { options = device; device = options.device; }
    check(device?.gatt && typeof device.addEventListener === 'function', 'DEVICE_REQUIRED');
    const timeouts = {...deadlines, ...options.timeouts};
    for (const n of Object.values(timeouts)) integer(n, 1, 600000);
    this.#device = device;
    this.#options = {...options, timeouts, pollMs:integer(options.pollMs ?? 30000, 1000, 3600000)};
  }

  static async request(options = {}) {
    return new this(await requestDevice(options), options).connect();
  }
  static isSupported(options) { return isSupported(options); }
  static getDevices(options) { return getDevices(options); }
  get device() { return this.#device; }
  get state() { return this.#state; }
  get epoch() { return this.#epoch; }
  get connected() { return this.#state === 'ready' && !!this.#link?.profile; }
  get authenticated() { return !!this.#link?.session; }
  get profile() { return this.#link?.profile ?? null; }
  get model() { return this.profile?.model ?? null; }
  get capabilities() { return this.profile?.capabilities ?? null; }
  get initialReading() { return this.#initial; }
  get lastReading() { return this.#last; }

  on(type, fn) {
    check(typeof fn === 'function', 'INVALID_CALLBACK');
    if (!this.#listeners.has(type)) this.#listeners.set(type, new Set());
    const listeners = this.#listeners.get(type);
    listeners.add(fn);
    return () => listeners.delete(fn);
  }
  #call(fn, value, isError = false) {
    const failed = () => { if (!isError) this.#emit('error', new BLEError('CALLBACK_ERROR')); };
    try { Promise.resolve(fn(value)).catch(failed); } catch { failed(); }
  }
  #emit(type, value) {
    for (const fn of [...this.#listeners.get(type) ?? []]) this.#call(fn, value, type === 'error');
  }
  #stateTo(state) {
    this.#state = state;
    this.#emit('state', {state, epoch:this.epoch});
  }
  #end(c, error) {
    if (c !== this.#link) return;
    this.#link = null;
    c.close(error);
    const retry = this.#options.reconnect === true && this.#observers.size > 0 &&
      error.code === 'LINK_LOST' && this.#attempt < 3;
    if (!retry) this.#observers.clear();
    this.#stateTo(error.code === 'CANCELLED' ? 'idle' : 'suspended');
    this.#emit('disconnect', {epoch:c.epoch, reason:error.code, retry});
    if (retry && !this.#link && this.#observers.size) {
      const ms = (1000 << this.#attempt++) * (0.9 + 0.2 * Math.random());
      this.#retry = setTimeout(() => {
        if (!this.#observers.size || this.#link) return;
        this.connect().catch(e => this.#emit('error', e));
      }, ms);
    }
  }

  connect() {
    if (this.#opening) return this.#opening;
    if (this.connected) return Promise.resolve(this);
    if (this.#late) return Promise.reject(new BLEError('BUSY', 'Waiting for a previous GATT connection to settle'));
    clearTimeout(this.#retry);
    const c = new Link(this.#device, ++this.#epoch, this.#options, e => this.#end(c, e));
    this.#link = c;
    this.#initial = null;
    this.#opening = Promise.resolve().then(() => this.#open(c)).finally(() => { this.#opening = null; });
    return this.#opening;
  }
  async #open(c) {
    try {
      c.assert();
      this.#stateTo('connecting');
      await deviceLock(c);
      c.assert();
      this.#device.addEventListener('gattserverdisconnected', c.lost);
      c.ownsGatt = true;
      // A Web Bluetooth connect cannot be cancelled by a JS timeout. Keep a
      // barrier until any late success has been closed before allowing reuse.
      const attempt = Promise.resolve(this.#device.gatt.connect());
      this.#late = c.connecting = attempt;
      const settled = server => {
        if (c.signal.aborted) { try { server?.disconnect(); } catch { /* lost */ } }
        c.connecting = null;
        if (this.#late === attempt) this.#late = null;
      };
      attempt.then(settled, () => settled(null));
      const server = await c.att(() => attempt, c.time.connect);
      c.connectedAt = now();
      this.#stateTo('discovering');
      const sample = await discover(c, server);
      c.assert();
      this.#initial = sample;
      if (!sample.quality.length) this.#last = sample;
      if (this.#observers.size) await this.#startLive(c);
      c.assert();
      this.#attempt = 0;
      this.#stateTo('ready');
      return this;
    } catch (e) {
      const reason = errorOf(e);
      this.#end(c, reason);
      throw reason;
    }
  }
  disconnect() {
    clearTimeout(this.#retry);
    this.#attempt = 0;
    this.#observers.clear();
    if (this.#link) this.#end(this.#link, new BLEError('CANCELLED'));
    else if (this.#state !== 'idle') this.#stateTo('idle');
  }

  #run(fn) {
    if (!this.connected) return Promise.reject(new BLEError('NOT_CONNECTED'));
    return this.#link.run(fn);
  }
  #publish(sample) {
    if (!sample.quality.length) this.#last = sample;
    this.#emit('live', sample);
    for (const observer of [...this.#observers]) this.#call(observer.fn, sample);
    return sample;
  }
  readLive() {
    return this.#run(async c => {
      check(!c.live, 'BUSY', 'Use live notifications or stop the subscription before polling');
      return this.#publish(observation(c, await c.read('S.CCC1'), 'read'));
    });
  }
  async #startLive(c) {
    if (c.live) return;
    if (c.has('S.CCC1', 'N')) {
      const sub = c.listen('S.CCC1', (b, time) => this.#publish(observation(c, b, 'notify', time)),
        e => this.#emit('error', e));
      c.live = sub;
      try { await sub.start(); } catch (e) { c.live = null; throw e; }
    } else {
      requireFeature(c, 'live');
      const poll = {stop:async () => clearTimeout(c.poll)};
      c.live = poll;
      const schedule = () => {
        if (c.signal.aborted || c.live !== poll) return;
        c.poll = setTimeout(() => c.run(async () => {
          if (c.live === poll) this.#publish(observation(c, await c.read('S.CCC1'), 'read'));
        }).catch(e => this.#emit('error', e)).finally(schedule), this.#options.pollMs);
      };
      schedule();
    }
  }
  /** Multiple subscribers share one characteristic and an idempotent async stop. */
  subscribeLive(fn) {
    return this.#run(async c => {
      check(typeof fn === 'function', 'INVALID_CALLBACK');
      const observer = {fn};
      this.#observers.add(observer);
      try { await this.#startLive(c); }
      catch (e) { this.#observers.delete(observer); throw e; }
      return async () => {
        if (!this.#observers.delete(observer) || this.#observers.size) return;
        clearTimeout(this.#retry);
        const active = this.#link;
        if (!active) return;
        if (this.#opening) await this.#opening.catch(noop);
        if (active !== this.#link) return;
        return active.run(async () => {
          if (!active.live || this.#observers.size) return;
          const sub = active.live;
          active.live = null;
          await sub.stop();
        });
      };
    });
  }

  readBattery() {
    return this.#run(async c => {
      const raw = view(await c.read('S.CCC4'), 1).getUint8(0);
      return {percent:raw <= 100 ? raw : null, raw, receivedAt:Date.now(), epoch:c.epoch,
        quality:raw > 100 ? ['BATTERY_OUT_OF_RANGE'] : []};
    });
  }
  readUnit() { return this.#run(getUnit); }
  setUnit(value) {
    return this.#run(c => {
      check(value === 'C' || value === 'F', 'INVALID_UNIT');
      return setting(c, 'S.CCBE', getUnit, {unit:value}, () => Uint8Array.of(value === 'F' ? 1 : 0),
        (_, seen) => ({unit:seen.unit === value}));
    });
  }
  readClock() { return this.#run(getClock); }
  /** ICD §4.4: setClock(utcSeconds, minutesEast) or setClock({utc, offsetMinutes}).
   *  No arguments synchronizes to the browser at the actual time of writing. */
  setClock(utc, offsetMinutes) {
    if (utc && typeof utc === 'object' && ('utc' in utc || 'offsetMinutes' in utc))
      ({utc, offsetMinutes} = utc);
    return this.#run(c => {
      if (utc !== undefined) integer(utc,0,U32-1);
      if (offsetMinutes !== undefined) integer(offsetMinutes,-720,840);
      const intended = {};
      return setting(c, 'S.CCB7', getClock, intended, () => {
        intended.utc = utc ?? Math.floor(Date.now() / 1000);
        intended.offsetMinutes = offsetMinutes ?? -new Date(intended.utc * 1000).getTimezoneOffset();
        return clock(c.codec, intended.utc, intended.offsetMinutes);
      }, (old, seen, elapsed) => ({
        utc:seen.utc >= intended.utc - 1 && seen.utc <= intended.utc + Math.ceil(elapsed) + 1,
        offset:seen.offsetMinutes === intended.offsetMinutes, mode:old.modeRaw === seen.modeRaw
      }));
    });
  }
  syncClock() { return this.setClock(); }
  setDisplayMode(mode) {
    return this.#run(c => {
      requireFeature(c, 'setDisplayMode');
      check(mode === 12 || mode === 24, 'INVALID_MODE');
      return setting(c, 'S.CCB7', getClock, {mode},
        () => Uint8Array.of(0,0,0,0,0,0,mode === 12 ? 0xaa : 0),
        (old, seen) => ({mode:seen.mode === mode, offset:seen.offsetMinutes === old.offsetMinutes,
          utc:Math.abs(seen.utc - old.utc - (seen.finishedAt - old.finishedAt) / 1000) <= 2}));
    });
  }

  readComfort() { return this.#run(c => { requireFeature(c, 'comfort'); return getComfort(c); }); }
  /** ICD §6.1 / D011: firmware replaces BOTH humidity limits. Explicitly consent to this loss. */
  setComfort({highC, lowC, rh, confirmEqualRH} = {}) {
    return this.#run(c => {
      requireFeature(c, 'setComfort');
      check(confirmEqualRH === true, 'CONSENT_REQUIRED', 'Both humidity limits will become the same value');
      const data = limitsWrite(c.codec, highC, lowC, rh);
      const target = {highC, lowC, highRH:rh, lowRH:rh};
      return setting(c, 'S.CCD7', getComfort, target, () => data, (_, seen) =>
        Object.fromEntries(Object.entries(target).map(([k,v]) => [k, seen[k] === v])));
    });
  }
  readBatteryInterval() {
    return this.#run(c => { requireFeature(c, 'batteryInterval'); return getInterval(c); });
  }
  setBatteryInterval(hours) {
    return this.#run(c => {
      requireFeature(c, 'setBatteryInterval');
      integer(hours,1,12);
      return setting(c, 'S.CCA3', getInterval, hours, () => Uint8Array.of(hours),
        (_, seen) => ({hours:seen === hours}));
    });
  }
  readCounters() {
    return this.#run(async c => {
      requireFeature(c, 'counters');
      return counters(c.codec, await c.read('S.CCA2'));
    });
  }
  readDiagnostics() {
    return this.#run(async c => {
      requireFeature(c, 'diagnostics');
      const raw = view(await c.read('S.CCA4'),1).getUint8(0);
      return {logging:raw !== 0, raw};
    });
  }
  readCalibration() {
    return this.#run(async c => {
      requireFeature(c, 'calibration');
      return calibration(c.codec, await c.read('S.CCA5'));
    });
  }
  readDisplayConfig() {
    return this.#run(async c => {
      requireFeature(c, 'displayConfig');
      const b = copy(await c.read('S.CCC3'), 6);
      return [0,2,4].map(i => ({enabled:b[i] === 1, flag:b[i], value:b[i + 1]}));
    });
  }
  readHistoryBounds() { return this.#run(getBounds); }
  readCursor() { return this.#run(async c => view(await c.read('S.CCBA'),4).getUint32(0,true)); }
  readSnapshot() {
    return this.#run(async c => {
      const window = await getBounds(c);
      if (!window.count) return null;
      const data = await c.read('S.CCBB');
      const row = record(snapshot(c.codec, data), hex(data), Date.now());
      if (!retained(window, row.index)) row.quality.push('OUTSIDE_WINDOW');
      if (c.codec === 't1') row.quality.push('CURSOR_CACHE');
      else if (row.index !== window.latest) row.quality.push('LATEST_CHANGED_OR_STALE');
      if (data.every(x => x === 0)) row.quality.push('EMPTY_OR_FAILED');
      return row;
    });
  }
  /**
   * ICD §§5.1–5.3: default all retained rows. limit selects the newest N, or the first N
   * starting at the inclusive from index. Options include signal, retries (0–2),
   * onProgress({received, contiguous, total, attempt}), generation, store,
   * resume (recheck stored checkpoint), t1Budget (write 23) and subscribeFirst.
   */
  downloadHistory(options = {}) {
    return this.#run(c => archive(c, {...options, store:options.store ?? this.#options.historyStore}));
  }

  /** ICD §11.4 / Appendix E.3: selector 0 returns the protocol number, 2 the full build string. */
  readSystem(selector = 2) { return this.#run(c => systemQuery(c, selector)); }
  readProductId() {
    return this.#run(async c => {
      check(c.profile.model === 't1', 'UNAVAILABLE');
      const pid = view(await c.read('M.0002'),2).getUint16(0,true);
      check(pid === MODELS.t1.pid, 'PROFILE_MISMATCH');
      return pid;
    });
  }
  /**
   * ICD §§8.1–8.2 and 10.2: existing-owner login only (not hardware-qualified).
   * Use an approved provider that checks the owner
   * and device association before releasing a temporary 12-byte token.
   *   await clock.login({openLogin: async profile => authorizedTokenBytes});
   * A broker can instead supply a ready-to-use proof provider via openLogin.
   * See createLoginProvider for the interface. Disconnect to end the session.
   */
  login(provider) { return this.#run(c => ownerLogin(c, provider)); }
  readMiVersion() {
    return this.#run(async c => {
      c.verify();
      if (c.codec !== 't1') {
        const b = await c.read('M.0004');
        check(b.length <= 20);
        return {raw:hex(b)};
      }
      check(c.session?.version, 'AUTH_REQUIRED');
      const b = await c.read('M.0004');
      try {
        check(b.length > 0 && b.length <= 10);
        const version = ascii(copy(await timed(c.session.version(b), c.time.stage, c.signal)));
        check(version.length > 0);
        return {version};
      } catch (e) { c.terminate(errorOf(e)); throw e; }
    });
  }
  readProducts() {
    return this.#run(async c => {
      check(c.codec === 't1' && c.session, 'AUTH_REQUIRED');
      const d = view(await c.read('S.CCD3'));
      check(d.byteLength > 0);
      const n = d.getUint8(0);
      check(n <= 5 && d.byteLength >= 1 + n * 2);
      return Array.from({length:n}, (_, i) => d.getUint16(1 + i * 2, true));
    });
  }
  exportPeers() { return this.#run(c => peerList(c)); }
  /** ICD §11.2: protected diagnostic. Returns authenticated reply bytes, with no command interpretation. */
  stdio(data) { return this.#run(c => stdioExchange(c, data)); }
  /** ICD §11.3: read-only protocol test or property request. Require qualified transport explicitly. */
  specTest() { return this.#run(c => specQuery(c, null)); }
  specGet(properties) {
    return this.#run(c => {
      check(Array.isArray(properties), 'INVALID_PROPERTIES');
      return specQuery(c, properties);
    });
  }
}

export { LYWSD02 as LYWSD02BLE };
export default LYWSD02;
export async function connect(device, options) { return new LYWSD02(device, options).connect(); }

// ICD §§5.1–5.3: indexed history. All array positions are relative to a frozen start.
// The inclusive end of a missing range can be smaller than its start on wrap.
function ranges(start, size, include) {
  const result = [];
  for (let i = 0; i < size;) {
    if (!include(i)) { i++; continue; }
    const first = i;
    do { i++; } while (i < size && include(i));
    result.push({from:(start + first) >>> 0, to:(start + i - 1) >>> 0, count:i - first});
  }
  return result;
}

async function archive(c, options) {
  c.verify();
  const {
    signal, store, from, limit, resume = false, generation = 'default', onProgress,
    retries = 2, timeoutMs = c.time.history, t1Budget = false, subscribeFirst = false
  } = options;
  integer(retries, 0, 2);
  integer(timeoutMs, 1, 600000);
  if (limit !== undefined) integer(limit, 0, U32 - 1);
  if (from !== undefined) integer(from, 0, U32 - 1);
  check(typeof generation === 'string' && generation.length > 0, 'INVALID_GENERATION');
  check(!resume || (store?.load && from === undefined && limit === undefined), 'INVALID_RESUME',
    'Resume requires a store and an unrestricted range');
  check(!store || (typeof store.save === 'function' && c.device.id), 'INVALID_STORE');
  check(!onProgress || typeof onProgress === 'function', 'INVALID_CALLBACK');
  aborted(signal);
  const key = Object.freeze([c.device.id, c.profile.build, generation]);
  const frozen = await getBounds(c);
  const prior = resume ? await timed(store.load(key), c.time.history, c.signal, 'STORAGE_ERROR') : null;
  if (prior) {
    integer(prior.index, 0, U32 - 1);
    check(retained(frozen, prior.index), 'CHECKPOINT_EVICTED',
      'Stored checkpoint is outside the retained window. Reconcile before resuming.');
  }
  const first = prior?.index ?? from;
  if (first !== undefined && !retained(frozen, first)) fail('OUTSIDE_WINDOW');
  const available = first === undefined ? frozen.count : distance(frozen.latest, first) + 1;
  const n = Math.min(limit ?? available, available);
  const start = n ? first ?? ((frozen.latest + 1 - n) >>> 0) : null;
  const end = n ? (start + n - 1) >>> 0 : null;
  const slots = new Array(n);
  let contiguous = 0, committed = 0, received = 0, attempts = 0, ignored = 0, duplicates = 0;
  let current = frozen, reason = null, conflict = null, progressAt = now();
  let wake, broken = false, after = null;
  const elapsed = () => now() - progressAt;
  const invalidate = code => { reason ??= code; wake?.resolve(); };
  const cancel = () => invalidate('CANCELLED');
  const lost = () => invalidate(c.signal.reason?.code ?? 'LINK_LOST');
  const commit = async () => {
    if (committed >= contiguous || broken || conflict) return;
    const next = contiguous;
    if (store) {
      try {
        await timed(store.save(key, slots.slice(committed, next)), c.time.history, null, 'STORAGE_ERROR');
      }
      catch (e) {
        broken = true;
        reason = e instanceof BLEError && e.code === 'CONFLICT' ? e.code : 'STORAGE_ERROR';
        return;
      }
    }
    committed = next;
  };
  const accept = (data, time) => {
    if (reason) return;
    if (elapsed() > timeoutMs) { invalidate('GAP_TIMEOUT'); return; }
    let changed = false;
    for (const row of decodeHistory(c.codec, data, time)) {
      const j = distance(row.index, start);
      if (j >= n) { ignored++; continue; }
      const old = slots[j] ?? (j === 0 ? prior : null);
      if (old && old.raw !== row.raw) {
        conflict = {index:row.index, first:old.raw, second:row.raw};
        invalidate('CONFLICT');
        return;
      }
      if (slots[j]) { duplicates++; continue; }
      slots[j] = row;
      received++;
      changed = true;
    }
    if (!changed) return;
    while (contiguous < n && slots[contiguous]) contiguous++;
    progressAt = now();
    wake?.resolve();
    if (onProgress) {
      try {
        Promise.resolve(onProgress({received, contiguous, total:n, attempt:attempts}))
          .catch(() => invalidate('CALLBACK_ERROR'));
      } catch { invalidate('CALLBACK_ERROR'); }
    }
  };
  c.assert();
  aborted(signal);
  if (n) requireFeature(c,'history');
  signal?.addEventListener('abort', cancel, {once:true});
  c.signal.addEventListener('abort', lost, {once:true});
  try {
    if (n && t1Budget && c.codec === 't1') await c.write('S.CCC2', Uint8Array.of(23));
    while (contiguous < n && !reason && attempts <= retries) {
      const gap = (start + contiguous) >>> 0;
      if (attempts) {
        current = await getBounds(c);
        if (reason) break;
        if (!retained(current, gap)) { reason = 'EVICTED'; break; }
        if (distance(current.latest, frozen.latest) >= 0x80000000) {
          reason = 'GENERATION_CHANGED'; break;
        }
      }
      attempts++;
      const sub = c.listen('S.CCBC', accept, e => invalidate(e.code));
      progressAt = now();
      try {
        if (subscribeFirst) await sub.start();
        if (!reason && contiguous < n) await c.write('S.CCBA', cursor(gap));
        if (!subscribeFirst && !reason) await sub.start();
        while (!reason && contiguous < n) {
          await commit();
          if (reason || contiguous >= n) break;
          if (elapsed() >= timeoutMs) { reason = 'GAP_TIMEOUT'; break; }
          wake = deferred();
          try { await timed(wake.promise, timeoutMs - elapsed(), c.signal, 'GAP_TIMEOUT'); }
          catch (e) { invalidate(e.code); }
          finally { wake = null; }
        }
      } finally {
        await sub.stop();
        await commit();
      }
      if (reason === 'GAP_TIMEOUT' && attempts <= retries && !signal?.aborted) reason = null;
    }
    if (n && !c.signal.aborted && !signal?.aborted) {
      after = await getBounds(c);
      if (!after.count || distance(after.latest, frozen.latest) >= 0x80000000)
        reason ??= 'GENERATION_CHANGED';
    }
  } catch (e) {
    reason = errorOf(e).code;
  } finally {
    signal?.removeEventListener('abort', cancel);
    c.signal.removeEventListener('abort', lost);
    await commit();
  }
  const missing = j => !slots[j];
  const gaps = ranges(start, n, missing);
  const evicted = ranges(start, n, j => missing(j) && !retained(after ?? current, (start + j) >>> 0));
  const delta = after ? distance(after.latest, frozen.latest) : 0;
  const complete = !reason && committed === n;
  return {
    deviceId:key[0], build:key[1], generation, epoch:c.epoch, model:c.profile.model,
    frozen, after, start, end, total:n, received, contiguous, committed, attempts, ignored,
    duplicates, rows:slots.filter(Boolean), committedRows:slots.slice(0, committed),
    checkpoint:committed ? slots[committed - 1].index : null, persisted:!!store && committed > 0,
    gaps, evicted, conflict, newer:delta < 0x80000000 ? delta : null,
    complete, reason:complete ? null : reason ?? 'INCOMPLETE'
  };
}

/**
 * ICD §§2.3 and 5.3: opt-in IndexedDB store. Each transaction checks for changed duplicates before
 * advancing the checkpoint. Nothing is created until the first load or save.
 * Keys are [origin-scoped device ID, verified firmware, caller generation].
 * load(key) returns the last row. read(key, index) returns one archived row.
 * Custom stores implement async load(key) and atomic save(key, contiguousRows).
 */
export function createHistoryStore(name = 'lywsd02-history') {
  let opening;
  function open() {
    if (opening) return opening;
    check(globalThis.indexedDB, 'UNAVAILABLE', 'IndexedDB is unavailable');
    opening = new Promise((resolve, reject) => {
      const request = globalThis.indexedDB.open(name, 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore('rows');
        request.result.createObjectStore('heads');
      };
      request.onerror = () => reject(new BLEError('STORAGE_ERROR'));
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => { db.close(); opening = null; };
        resolve(db);
      };
    }).catch(e => { opening = null; throw e; });
    return opening;
  }
  async function read(table, key) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const r = db.transaction(table).objectStore(table).get(key);
      r.onsuccess = () => resolve(r.result ?? null);
      r.onerror = () => reject(new BLEError('STORAGE_ERROR'));
    });
  }
  return {
    load:key => read('heads', key),
    read:(key, index) => read('rows', [...key, integer(index,0,U32-1)]),
    async close() { if (opening) (await opening).close(); opening = null; },
    async save(key, records) {
      if (!records.length) return;
      const db = await open();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(['rows','heads'], 'readwrite');
        const rows = tx.objectStore('rows'), heads = tx.objectStore('heads');
        let conflict = false;
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(new BLEError(conflict ? 'CONFLICT' : 'STORAGE_ERROR'));
        for (const row of records) {
          const id = [...key, row.index], lookup = rows.get(id);
          lookup.onsuccess = () => {
            if (lookup.result && lookup.result.raw !== row.raw) {
              conflict = true;
              tx.abort();
            } else if (!lookup.result) rows.add(row, id);
          };
        }
        const head = heads.get(key);
        head.onsuccess = () => {
          const last = records[records.length - 1];
          // A separate, disjoint download cannot advance an earlier checkpoint
          // over missing rows. A later resume can join the ranges.
          if (!head.result || distance(last.index, head.result.index) <= records.length)
            heads.put(last, key);
        };
      });
    }
  };
}

// ICD §2.2: notification mailbox. Subscribe before a command; a reply may precede the
// return from startNotifications() or writeValueWithoutResponse().
class Inbox {
  constructor(c, ref, filter = null) {
    this.c = c;
    this.ref = ref;
    this.pending = [];
    this.sub = c.listen(ref, b => {
      if (filter && !filter(b)) return;
      check(this.pending.length < 512, 'OVERFLOW');
      this.pending.push(b);
      this.wake?.resolve();
    }, e => this.fail(e));
  }
  fail(e) {
    this.error ??= e;
    this.wake?.resolve();
  }
  async take(until = Infinity, timeoutCode = 'TIMEOUT') {
    const c = this.c;
    c.assert();
    const end = Math.min(until, c.deadline);
    if (this.error) throw this.error;
    if (!this.pending.length) {
      check(!this.wake, 'BUSY');
      this.wake = deferred();
      try { await timed(this.wake.promise, end - now(), c.signal, timeoutCode); }
      finally { this.wake = null; }
    }
    c.assert();
    if (this.error) throw this.error;
    if (now() > end) fail(timeoutCode);
    return this.pending.shift();
  }
  async stop() {
    for (const b of this.pending) b.fill(0);
    this.pending.length = 0;
    await this.sub.stop();
  }
}

async function procedure(c, ms, body, closeOnError = false) {
  c.verify();
  const inboxes = [];
  const listen = async (ref, filter) => {
    const inbox = new Inbox(c, ref, filter);
    inboxes.push(inbox);
    await inbox.sub.start();
    return inbox;
  };
  c.deadline = now() + ms;
  try {
    const result = await body(listen);
    c.assert();
    return result;
  } catch (err) {
    const e = errorOf(err);
    if (closeOnError || e.code === 'TIMEOUT' || e.code === 'PROFILE_MISMATCH') c.terminate(e);
    throw e;
  } finally {
    c.deadline = Infinity;
    for (const inbox of inboxes.reverse()) await inbox.stop();
  }
}

// ICD §11.4 / D030: selected system request and reply correlation.
async function systemQuery(c, selector) {
  requireFeature(c,'system');
  check(selector === 0 || selector === 2, 'UNSUPPORTED');
  return procedure(c, c.time.stage, async listen => {
    const replies = await listen('M.001C');
    check(!replies.pending.length, 'BAD_FRAME', 'Unexpected system response before request');
    await c.write(replies.ref, Uint8Array.of(selector), 'C');
    const b = await replies.take();
    if (b[0] === 0xff) fail('DEVICE_ERROR', 'System query failed', {status:255, length:b[1] ?? null});
    return systemReply(c.codec, selector, b);
  });
}

// ICD §7.2 / D018 and Appendix D.7: authorized, read-only peer export.
async function peerList(c) {
  requireFeature(c, 'peerExport');
  check(c.session, 'AUTH_REQUIRED');
  return procedure(c, 60000, async listen => {
    const inbox = await listen('P.CCC5');
    const rows = new Map();
    let total, deadline = now() + c.time.history;
    for (;;) {
      const b = copy(await inbox.take(deadline), 9);
      total ??= b[0];
      check(b[0] === total && total <= 32, 'CONFLICT');
      if (!total) return [];
      const i = integer(b[1], 0, total - 1);
      if (rows.has(i)) { check(equal(rows.get(i), b), 'CONFLICT'); continue; }
      rows.set(i, b);
      deadline = now() + c.time.history;
      if (rows.size === total) {
        return Array.from({length:total}, (_, ordinal) => {
          const data = rows.get(ordinal);
          return {ordinal, address:hex(data.slice(2,8).reverse()).match(/../g).join(':'),
            marker:data[8], policy:data[8] === 100 ? 'allow' : data[8] === 0 ? 'block' : null};
        });
      }
    }
  });
}

// ICD §§9.1–9.3: RXFER conservative profile uses D=18, one LOST slot and no extra CRC.
async function sendSegments(c, inbox, type, data, beforeLast = noop) {
  const {start, frames} = segmented(type, data);
  const end = now() + c.time.stage;
  const send = b => c.write(inbox.ref, b, 'C');
  const status = async () => {
    const b = await inbox.take(end);
    check(b.length >= 4 && b[0] === 0 && b[1] === 0 && b[2] === 1);
    check(b.length === (b[3] === 5 ? 6 : 4));
    if ([2,3,4].includes(b[3])) fail('RXFER_REJECTED', 'Transfer declined', {status:b[3]});
    return b;
  };
  await send(start);
  check((await status())[3] === 1, 'BAD_FRAME', 'Expected RXFER ready');
  for (let i = 0; i < frames.length; i++) {
    if (now() >= end) fail('TIMEOUT');
    if (i + 1 === frames.length) beforeLast();
    await send(frames[i]);
  }
  for (let repair = 0;; repair++) {
    const b = await status();
    if (b[3] === 0) return;
    check(b[3] === 5 && repair < 3, 'RXFER_INCOMPLETE');
    const n = integer(view(b).getUint16(4,true), 1, frames.length);
    await send(frames[n - 1]);
  }
}

async function receiveSegments(c, inbox, type, minBytes, maxBytes = minBytes) {
  const end = now() + c.time.stage, D = 18;
  const send = b => c.write(inbox.ref, b, 'C');
  const start = view(await inbox.take(end), 6);
  check(start.getUint16(0,true) === 0 && start.getUint8(2) === 0 && start.getUint8(3) === type);
  const n = integer(start.getUint16(4,true), Math.ceil(minBytes/D), Math.ceil(maxBytes/D));
  const parts = new Array(n);
  let received = 0, repairs = 0;
  const lost = async () => {
    check(++repairs <= 3, 'RXFER_INCOMPLETE');
    const missing = parts.findIndex(v => !v) + 1;
    await send(Uint8Array.of(0,0,1,5,missing & 255,missing >> 8));
  };
  await send(Uint8Array.of(0,0,1,1));
  let gap = now() + 400;
  while (received < n) {
    let b;
    try { b = await inbox.take(Math.min(gap, end), 'RXFER_GAP'); }
    catch (e) {
      if (e.code !== 'RXFER_GAP') throw e;
      check(now() < end, 'TIMEOUT');
      await lost();
      gap = now() + 400;
      continue;
    }
    check(b.length > 2 && b.length <= D + 2);
    const sn = integer(view(b).getUint16(0,true), 1, n);
    const chunk = b.subarray(2);
    if (sn < n) check(chunk.length === D);
    else integer((n - 1)*D + chunk.length, minBytes, maxBytes);
    if (parts[sn - 1]) { check(equal(parts[sn - 1], chunk), 'CONFLICT'); continue; }
    parts[sn - 1] = chunk;
    received++;
    if (sn === n && received !== n && !inbox.pending.length) await lost();
    gap = now() + 400;
  }
  await send(Uint8Array.of(0,0,1,0));
  return concat(...parts);
}

// ICD §11.1 and Appendix E.6: Web Crypto provides underlying AES and SHA operations. CCM parameters
// here are fixed to a 12-byte nonce, 4-byte tag and a three-byte length.
// These functions take Uint8Array / BufferSource. Seal returns ciphertext || tag.
function subtle() {
  const api = globalThis.crypto?.subtle;
  check(api, 'UNAVAILABLE', 'Web Crypto is required for the protected channel');
  return api;
}

async function ccmKeys(key) {
  const api = subtle();
  const b = copy(key, 16);
  try {
    return await Promise.all(['AES-CTR','AES-CBC'].map(name =>
      api.importKey('raw', b, {name}, false, ['encrypt'])));
  } finally { b.fill(0); }
}

async function ccmBody(keys, nonce, input, aad, open) {
  const api = subtle(), iv = copy(nonce,12), src = copy(input), ad = copy(aad);
  const size = integer(src.length - (open ? 4 : 0), 0, 0xffffff);
  const ctr = new Uint8Array(16);
  ctr[0] = 2;
  ctr.set(iv,1);
  // Counter zero masks the tag. Message encryption begins at counter one.
  const blocks = new Uint8Array(16 + size);
  blocks.set(src.subarray(0,size),16);
  const stream = new Uint8Array(await api.encrypt({name:'AES-CTR',counter:ctr,length:24}, keys[0], blocks));
  const plain = open ? stream.subarray(16) : src;
  const aadPrefix = ad.length === 0 ? 0 : ad.length < 0xff00 ? 2 : 6;
  const offset = 16 + Math.ceil((aadPrefix + ad.length) / 16) * 16;
  const mac = new Uint8Array(offset + Math.ceil(size / 16) * 16);
  mac[0] = (ad.length ? 0x40 : 0) | 0x0a;
  mac.set(iv,1);
  mac[13] = size >>> 16;
  mac[14] = size >>> 8;
  mac[15] = size;
  if (aadPrefix === 2) view(mac).setUint16(16, ad.length, false);
  if (aadPrefix === 6) {
    view(mac).setUint16(16, 0xfffe, false);
    view(mac).setUint32(18, ad.length, false);
  }
  mac.set(ad,16 + aadPrefix);
  mac.set(plain,offset);
  try {
    // The MAC input is block-aligned. Skip the Web Crypto PKCS#7 padding block.
    const chain = new Uint8Array(await api.encrypt({name:'AES-CBC',iv:new Uint8Array(16)}, keys[1], mac));
    const tag = stream.slice(0,4);
    for (let i = 0; i < 4; i++) tag[i] ^= chain[mac.length - 16 + i];
    chain.fill(0);
    if (!open) return concat(stream.subarray(16),tag);
    check(equal(tag, src.subarray(size)), 'AUTH_REJECTED', 'Message authentication failed');
    return plain.slice();
  } finally { mac.fill(0); stream.fill(0); blocks.fill(0); src.fill(0); }
}

export async function ccmSeal(key, nonce, plaintext, aad = empty) {
  const iv = copy(nonce,12), payload = copy(plaintext), ad = copy(aad);
  return ccmBody(await ccmKeys(key), iv, payload, ad, false);
}
export async function ccmOpen(key, nonce, sealed, aad = empty) {
  const iv = copy(nonce,12), payload = copy(sealed), ad = copy(aad);
  return ccmBody(await ccmKeys(key), iv, payload, ad, true);
}

async function sessionCipher(schedule) {
  let incoming = await ccmKeys(schedule.subarray(0,16));
  let outgoing = await ccmKeys(schedule.subarray(16,32));
  const rx = schedule.slice(32,36), tx = schedule.slice(36,40);
  const nonce = (iv, counter) => concat(iv, cursor(0), cursor(counter));
  let sent = 0, accepted = 0, busy = false;
  function destroy() {
    incoming = outgoing = null;
    rx.fill(0);
    tx.fill(0);
  }
  // ICD §11.1 / D027 and Appendix D.9: initial qualification policy caps both
  // directions before counter extension; first host counter still needs hardware validation.
  return {
    destroy,
    async seal(plain) {
      check(outgoing && !busy && sent < 32767, 'AUTH_REQUIRED');
      busy = true;
      const n = ++sent;
      try {
        const body = await ccmBody(outgoing, nonce(tx,n), plain, empty, false);
        check(outgoing, 'AUTH_REQUIRED');
        return concat(cursor(n).subarray(0,2), body);
      } catch (e) { destroy(); throw e; }
      finally { busy = false; }
    },
    async open(value) {
      check(incoming && !busy, 'AUTH_REQUIRED');
      busy = true;
      try {
        const b = copy(value);
        check(b.length >= 6);
        const n = view(b).getUint16(0,true);
        check(n > accepted && n < 32768, 'AUTH_REJECTED');
        const plain = await ccmBody(incoming, nonce(rx,n), b.subarray(2), empty, true);
        check(incoming, 'AUTH_REQUIRED');
        accepted = n;
        return plain;
      } catch (e) { destroy(); throw e; }
      finally { busy = false; }
    }
  };
}

// ICD §8.2 and Appendix E.4: legacy field compatibility only, restricted to the existing owner exchange.
// Each field uses a new state. No key recovery, enrollment or persistent token.
function legacyField(key, data) {
  const s = Uint8Array.from({length:256}, (_,i) => i);
  let j = 0;
  for (let i = 0; i < 256; i++) {
    j = (j + s[i] + key[i % key.length]) & 255;
    [s[i], s[j]] = [s[j], s[i]];
  }
  const result = copy(data);
  j = 0;
  for (let i = 1; i <= result.length; i++) {
    j = (j + s[i]) & 255;
    [s[i], s[j]] = [s[j], s[i]];
    result[i - 1] ^= s[(s[i] + s[j]) & 255];
  }
  s.fill(0);
  return result;
}

/**
 * ICD §§8.1–8.2, 10.2 and 11.1: optional local implementation of an authorized
 * provider, single login only. See §13.3 for hardware validation status.
 * For broker-managed keys, implement this interface in the broker instead:
 * t1   challenge(bytes) -> {answer, confirm(bytes) -> {version(bytes), destroy()}}
 * o2/t8 prove(appRandom,deviceRandom,deviceProof) -> {proof, session}
 * session methods: seal(plain), open(envelope), destroy(). All except destroy
 * may be async. destroy() on the provider releases only the login state.
 * The caller owns the original credential buffer and should erase it after use.
 */
export function createLoginProvider(model, token) {
  const t1 = legacy(model);
  const secret = copy(token,12);
  let used = false, working, disposed = false;
  function begin() { check(!used, 'AUTH_REQUIRED'); used = true; }
  function destroy() { disposed = used = true; secret.fill(0); working?.fill(0); }
  if (t1) return {
    destroy,
    challenge(value) {
      begin();
      working = secret.slice();
      const random = legacyField(secret, copy(value,4));
      for (let i = 0; i < 4; i++) working[i] ^= random[i];
      random.fill(0);
      const answer = legacyField(working, parseHex('09acbf93'));
      let active = true;
      return {answer, confirm(reply) {
        check(active && !disposed, 'AUTH_REQUIRED');
        active = false;
        const ok = equal(legacyField(working, parseHex('c9589a36')), copy(reply,4));
        if (!ok) { destroy(); fail('AUTH_REJECTED'); }
        const key = secret.slice();
        destroy();
        let valid = true;
        return {
          version(b) { check(valid && b.length <= 10, 'AUTH_REQUIRED'); return legacyField(key,b); },
          destroy() { key.fill(0); valid = false; }
        };
      }};
    }
  };
  return {
    destroy,
    async prove(appRandom, deviceRandom, deviceProof) {
      begin();
      const a = copy(appRandom,16), d = copy(deviceRandom,16), proof = copy(deviceProof,32);
      const api = subtle();
      let schedule;
      try {
        const key = await api.importKey('raw', secret, 'HKDF', false, ['deriveBits']);
        schedule = new Uint8Array(await api.deriveBits({name:'HKDF',hash:'SHA-256',salt:concat(a,d),
          info:new TextEncoder().encode('mible-login-info')}, key, 512));
        const macKey = (at, usage) => api.importKey('raw', schedule.subarray(at, at + 16),
          {name:'HMAC', hash:'SHA-256'}, false, [usage]);
        check(await api.verify('HMAC', await macKey(0,'verify'), proof, concat(d,a)), 'AUTH_REJECTED');
        const response = await api.sign('HMAC', await macKey(16,'sign'), concat(a,d));
        return {proof:new Uint8Array(response), session:await sessionCipher(schedule)};
      } finally { schedule?.fill(0); destroy(); }
    }
  };
}

// ICD §§8.2 and 10.1–10.2: existing-owner authentication only; no enrollment.
async function ownerLogin(c, broker) {
  requireFeature(c, 'login');
  check(!c.session, 'ALREADY_AUTHENTICATED');
  check(typeof broker?.openLogin === 'function', 'AUTH_REQUIRED', 'Supply an authorized existing-owner provider');
  const t1 = c.codec === 't1';
  const remaining = t1 ? Math.min(10000 - (now() - c.connectedAt), c.time.login) : c.time.login;
  check(remaining > 0, 'AUTH_REQUIRED', 'Reconnect before starting legacy login');
  let provider, pending;
  const guarded = promise => timed(promise, c.deadline - now(), c.signal);
  try {
    await procedure(c, remaining, async listen => {
      const supplied = await guarded(broker.openLogin(c.profile));
      check(supplied, 'AUTH_REQUIRED');
      provider = ArrayBuffer.isView(supplied) || supplied instanceof ArrayBuffer
        ? createLoginProvider(c.codec, supplied) : supplied;
      if (t1) {
        check(typeof provider.challenge === 'function', 'AUTH_REQUIRED');
        const exchange = await listen('M.0001');
        check(!exchange.pending.length, 'BAD_FRAME');
        await c.write('M.0010', parseHex('00bc43cd'));
        const step = await guarded(provider.challenge(copy(await exchange.take(),4)));
        check(!exchange.pending.length, 'BAD_FRAME');
        await c.write('M.0001', copy(step.answer,4));
        pending = await guarded(step.confirm(copy(await exchange.take(),4)));
        check(!exchange.pending.length && pending?.version, 'AUTH_REJECTED');
      } else {
        check(typeof provider.prove === 'function', 'AUTH_REQUIRED');
        const channel = await listen('M.0019');
        let proofSent = false;
        const status = await listen('M.0010', b => {
          if (b.length === 4 && view(b).getUint32(0,true) === 0x21 && proofSent) return true;
          const err = new BLEError('AUTH_REJECTED','Login declined or unexpected control',
            {status:b.length === 4 ? b[0] : null});
          channel.fail(err);
          throw err;
        });
        const a = globalThis.crypto.getRandomValues(new Uint8Array(16));
        check(!status.error && !channel.pending.length, 'AUTH_REJECTED');
        await c.write('M.0010', cursor(0x24), 'C');
        if (status.error) throw status.error;
        await sendSegments(c, channel, 0x0b, a);
        const d = await receiveSegments(c, channel, 0x0d, 16);
        const signature = await receiveSegments(c, channel, 0x0c, 32);
        const value = await guarded(provider.prove(a, d, signature));
        pending = value.session;
        check(pending?.seal && pending?.open, 'AUTH_REJECTED');
        if (status.error) throw status.error;
        await sendSegments(c, channel, 0x0a, copy(value.proof,32), () => { proofSent = true; });
        await status.take();
        check(!status.pending.length && !channel.pending.length && !channel.error, 'AUTH_REJECTED');
      }
      check(typeof pending?.destroy === 'function', 'AUTH_REJECTED');
    }, true);
    c.assert();
    c.session = pending;
    pending = null;
    return {epoch:c.epoch, model:c.profile.model, authenticated:true};
  } catch (e) {
    dispose(pending);
    throw errorOf(e,'AUTH_REJECTED');
  } finally { dispose(provider); }
}

// ICD §11.2: protected StdIO diagnostic exchange.
async function stdioExchange(c, data) {
  requireFeature(c,'stdio');
  check(c.session, 'AUTH_REQUIRED');
  const payload = copy(data);
  integer(payload.length,1,14);
  return procedure(c,c.time.stage,async listen => {
    const reply = await listen('T.0102');
    const envelope = copy(await timed(c.session.seal(payload), c.deadline - now(), c.signal));
    check(envelope.length === payload.length + 6 && !reply.pending.length);
    await c.write('T.0101', envelope, 'C');
    const b = await reply.take();
    check(b.length >= 6 && b.length <= 20);
    return copy(await timed(c.session.open(b), c.deadline - now(), c.signal));
  },true);
}

// ICD §11.3: Mi specification v2. Read-only requests, strict typed result decoder.
// Results are diagnostic and can be fixed placeholders. Use S.CCC1 for readings.
export function specRequest(tid, properties = null) {
  integer(tid,0,65535);
  const test = properties === null;
  if (!test) check(Array.isArray(properties) && properties.length >= 1 && properties.length <= 255, 'INVALID_PROPERTIES');
  const d = new DataView(new ArrayBuffer(test ? 5 : 6 + properties.length * 3));
  d.setUint16(0,0x2000 | d.byteLength,true);
  d.setUint16(2,tid,true);
  d.setUint8(4,test ? 0xf0 : 2);
  if (!test) {
    d.setUint8(5,properties.length);
    for (const [i, p] of properties.entries()) {
      d.setUint8(6 + i * 3,integer(p.siid,0,255));
      d.setUint16(7 + i * 3,integer(p.piid,0,65535),true);
    }
  }
  return bytes(d);
}

export function parseSpec(data) {
  const d = view(data), n = d.byteLength;
  check(n >= 5 && n <= 4095 && d.getUint16(0,true) === (0x2000 | n));
  const tid = d.getUint16(2,true), opcode = d.getUint8(4);
  const records = [];
  if (opcode === 0xf0) { check(n === 5); return {tid,opcode,records}; }
  check(n >= 6 && [1,3,4].includes(opcode), 'UNSUPPORTED');
  let i = 6;
  const take = size => {
    check(i + size <= n);
    i += size;
    return i - size;
  };
  const read8 = () => d.getUint8(take(1));
  const read16 = () => d.getUint16(take(2), true);
  for (let j = 0; j < d.getUint8(5); j++) {
    const siid = read8(), piid = read16(), status = opcode === 4 ? null : read16();
    const row = {siid,piid,status};
    if (opcode === 4 || (opcode === 3 && status === 0)) {
      const field = read16(), type = field >>> 12, len = field & 1023;
      check(!(field & 0xc00) && type <= 10);
      const start = take(len);
      row.type = type;
      if (type === 10) {
        try { row.value = new TextDecoder('utf-8',{fatal:true}).decode(bytes(d).subarray(start,start + len)); }
        catch { fail('BAD_FRAME'); }
      } else {
        check(len === [1,1,1,2,2,4,4,8,8,4][type]);
        const getter = ['getUint8','getUint8','getInt8','getUint16','getInt16',
          'getUint32','getInt32','getBigUint64','getBigInt64','getFloat32'][type];
        const value = d[getter](start,true);
        if (type === 0) check(value === 0 || value === 1);
        row.value = type === 0 ? Boolean(value) : value;
      }
    }
    records.push(row);
  }
  check(i === n);
  return {tid,opcode,records};
}

async function specQuery(c, properties) {
  requireFeature(c,'spec');
  check(c.session, 'AUTH_REQUIRED');
  const tid = c.tid = c.tid % 65535 + 1;
  const request = specRequest(tid, properties);
  const test = request[4] === 0xf0;
  return procedure(c, 3 * c.time.stage, async listen => {
    const tx = await listen('M.001A'), rx = await listen('M.001B');
    const envelope = copy(await timed(c.session.seal(request), c.deadline - now(), c.signal));
    check(envelope.length === request.length + 6);
    await sendSegments(c, tx, 0, envelope);
    const events = [];
    for (;;) {
      const b = await receiveSegments(c, rx, 0, 11, 4101);
      const result = parseSpec(await timed(c.session.open(b), c.deadline - now(), c.signal));
      if (result.opcode === 4) {
        check(events.length < 32, 'OVERFLOW');
        events.push(result);
        continue;
      }
      check(result.tid === tid && result.opcode === (test ? 0xf0 : 3), 'CONFLICT');
      if (!test) {
        const wanted = view(request);
        check(result.records.length === request[5], 'CONFLICT');
        const ids = result.records.map(r => r.siid * 65536 + r.piid).sort((a,b) => a - b);
        const expected = ids.map((_,j) => request[6 + 3*j] * 65536 + wanted.getUint16(7 + 3*j,true))
          .sort((a,b) => a - b);
        check(ids.every((id,i) => id === expected[i]), 'CONFLICT');
      }
      return {...result, events, diagnostic:true};
    }
  },true);
}

/** ICD §§13.2, 13.4 and Appendix E.2–E.6: deterministic offline smoke test.
 *  Uses synthetic public fixtures and local test cases, not real devices.
 *  Separate from the full §13.1 reference harness and §13.3 acceptance gates. */
export async function selfTest() {
  let checks = 0;
  function expect(condition) { check(condition, 'SELF_TEST_FAILED', 'Check ' + (checks + 1)); checks++; }
  const h = parseHex;
  expect(live('t1',h('008000'))[0] === -327.68);
  expect(decodeLive('t8',h('c40932d20a')).supplyComparable === 2540);
  expect(hex(clock('o2',1700000000,-210)) === '00f15365fdfe');
  expect(hex(limitsWrite('t8',27,19,50)) === '0e01be003232');
  expect(bounds('t1',h('0100000003000000'))[2] === U32-1);
  expect(t1Percent(1644) === 63);
  expect(systemReply('o2',0,h('000102')) === 2);
  const packet = segmented(0, new Uint8Array(40).fill(0xa5));
  const inbox = assemble(packet.start,0,40);
  inbox.accept(packet.frames[2]); inbox.accept(packet.frames[0]);
  expect(hex(inbox.ack()) === '000001050200');
  inbox.accept(packet.frames[1]);
  expect(inbox.finish().every(x => x === 0xa5));
  const legacy = createLoginProvider('t1',h('202122232425262728292a2b'));
  const exchange = legacy.challenge(h('d64f8372'));
  expect(hex(exchange.answer) === 'ca0bca18');
  exchange.confirm(h('0affefbd')).destroy();
  const key = h('000102030405060708090a0b0c0d0e0f'), nonce = h('101112131415161718191a00');
  expect(hex(await ccmSeal(key,nonce,empty)) === '53047a8e');
  const provider = createLoginProvider('o2',h('0102030405060708090a0b0c'));
  const {proof,session} = await provider.prove(h('101112131415161718191a1b1c1d1e1f'),
    h('202122232425262728292a2b2c2d2e2f'),
    h('67a833ccc2371c9d2ef869c19282e8ef33298bd114349e7737d66dd7bb039bca'));
  try {
    expect(hex(proof) === '921783f7688aa691a7a68702de2cb4afe03ca9b494caebdfaef39c35c2e8ab13');
    expect(hex(await session.seal(specRequest(1))) === '0100d27058e7295a494070');
    expect(hex(await session.open(h('0100c9ac573977a1816c1d'))) === '05200100f0');
  } finally { session.destroy(); }
  return {ok:true, checks, icd:ICD_VERSION};
}
