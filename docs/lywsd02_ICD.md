# Xiaomi Mijia Miaomiaoce LYWSD02 / LYWSD02MMC (t1, o2, t8) GATT Interface Control Document

Copyright © 2026 PazNip.  
Licensed under the [Creative Commons Attribution-ShareAlike 4.0 International License (CC BY-SA 4.0)](https://creativecommons.org/licenses/by-sa/4.0/).  
`SPDX-License-Identifier: CC-BY-SA-4.0`

> **Notice:** This is an unofficial, independently authored interoperability specification for Miaomiaoce LYWSD02 / LYWSD02MMC devices, based on static analysis of firmware builds `1.1.2_0097`, `2.0.1_0060` and `2.0.1_0021` and their associated clients. Consumer workflows have also been tested successfully on physical `t1`, `o2` and `t8` clocks; advanced features remain untested on hardware. See §1.1 and §13.3 for the distinction. This project is not affiliated with or endorsed by Miaomiaoce or Xiaomi. No complete original firmware or application binaries, proprietary source code, or real device credentials are distributed with this document. Appendix E includes synthetic test vectors and short firmware byte excerpts; those byte excerpts are reproduced solely as factual interoperability evidence and are excluded from the CC BY-SA 4.0 grant.

## 1. Implementation contract

**Release scope · ICD 1.2**

**Revision guide.** Appendix E contains the byte-level evidence and all revision 1.2 test vectors, including full AES-CCM inputs and outputs. E.7 distinguishes missing runtime/ROM observations from out-of-scope security material. Appendix D records targeted verification of battery conversion, advertising, calibration, startup behavior, service effects, history generation, legacy identity, update handling and the limits of the security review. It takes precedence over brief summaries elsewhere.

This document specifies a Web Bluetooth central for three Miaomiaoce clocks. It separates the browser implementation contract from the evidence for it. The primary release path is identity, live readings, battery, clock, display and indexed history. Extensions cover the t1 peer system, the two Mi protocols, framed data and firmware servicing. The controller must present the capabilities available on the connected unit. A missing or unqualified operation is a visible state, never a simulated success.

| Device model | Platform and image | Identifying combination | Application paths |
|---|---|---|---|
| `miaomiaoce.sensor_ht.t1` | Dialog DA14585 Cortex-M0, `1.1.2_0097` | LYWSD02, P service, 3-byte live value, S.CCD2 and S.CCD3. PID `045B` | Sensor, peers, legacy Mi login, SUOTA |
| `miaomiaoce.sensor_ht.o2` | Telink TC32, `2.0.1_0060` | LYWSD02MMC, DIS firmware suffix `0060`, PID `16E4`, 5-byte live, no S.CCA5 in this table | Sensor, standard Mi, StdIO, Telink update |
| `miaomiaoce.sensor_ht.t8` | Telink TC32, `2.0.1_0021` | LYWSD02MMC, DIS firmware suffix `0021`, PID `2542`, 5-byte live, S.CCA5 present | o2 family plus calibration record |

See D.2 for passive discovery layouts. The model strings identify client profiles. Do not expect them as Bluetooth names. Both Telink images return the same NUL-padded GAP name and DIS model. Their PID words come from firmware configuration. On t1 the call at 07FC70F4–07FC70FA passes 07FD0C04 to the initializer. At 07FCD278 the halfword at +2 (`5B 04`) goes to 07FD1B22. The M.0002 template points there at 07FD064C. Confirm the live two-byte M.0002 value before using that identity in provisioning. The label alone cannot authenticate hardware. The t1 full version combines the image strings at file 3FE0 and 3FE8. Some version fields contain only the suffix. Preserve both the observed string and its profile match.

### 1.1 Evidence and boundaries

- **Image** means an extracted field or a traced producer, parser or state transition. Static analysis does not establish data freshness, radio timing or which ROM profiles a live device enables.
- **Client** means the observed wire intention of a named RN module, MPK method or Android service. A generic client's list of candidates is insufficient evidence of endpoint presence.
- **Policy** means a controller decision in this specification. MUST, SHOULD and MAY constrain the new implementation. They describe no new firmware requirement.
- **Inferred** means the interpretation fits evidence but depends on missing stack code, environmental state or server behavior. **Open** means that a deployable value or transition cannot be established here. Gate these features as specified.
- The three builds belong to one product family. The primary evidence consists of the analyzed firmware images, control panels and APK. Appendix C records 35 protocol ambiguities and implementation decisions checked against this evidence. The interface description, tables and synthetic examples are presented as an interoperability specification. Appendix E includes short instruction excerpts as evidence. No original binary is required by the implementation or reference test harness.

**Release decision.** The wire-level evidence in this ICD is primarily a static analysis baseline. Consumer-level workflows have been tested successfully on physical t1, o2 and t8 clocks: device identification, live temperature and humidity, battery reporting, clock synchronization, display settings and history download. Advanced features, including peer management, account enrollment and login, protected channels, advanced diagnostics, service operations and firmware updates, have not been validated on physical devices. The separate consumer tests do not establish every static interpretation or every acceptance gate in §13. No genuine binding transcript, server contract, Dialog ROM dump or post-update boot result is documented here. A browser by itself cannot guarantee an account-issued credential, access to the peripheral address, native link tuning or recovery from interrupted firmware installation. Implement explicit feature states and apply the relevant §13 acceptance checks before enabling each additional capability.

### 1.2 Reading the wire tables

All byte offsets begin at zero. Lengths count value octets after ATT headers. Unless specified, multibyte fields use little endian. `u8, i8, u16, i16, u32` carry the indicated signedness and width. Integer values in prose are decimal. Identifiers, opcodes, byte strings, memory addresses and masks use hexadecimal. Concatenation preserves byte order. For example `00 01` is 256 as a little-endian u16. A label such as S.CCC1 always includes its service namespace. CCCD denotes Bluetooth descriptor 2902.

**Terminology.** ATT is the Bluetooth Attribute Protocol and GATT defines how services use its attributes. A central initiates the connection. Here the browser is the GATT client. MTU is the negotiated maximum transmission unit. DIS is Device Information. PID denotes a Mi product identifier, UID an owner account identifier and DID the assigned device identifier. An OOB step uses an out-of-band channel. RXFER refers to the segmented transfer protocol in §9. SUOTA is the Dialog software update procedure. DFU refers to device firmware update. RN denotes React Native. SIID and PIID select service and property instances in the Mi specification protocol.

Use DataView accessors with the little-endian argument set to true, including unaligned offsets. Use signed integer accessors before scaling. Preserve raw bytes alongside engineering values when quality is uncertain. Treat timestamps as Unix seconds in UTC and convert to milliseconds only at the UI boundary. All temperature units on this profile are Celsius regardless of the screen setting. The frontend must never send the text characters of a hex dump.

### 1.3 Feature contract

| Tier | Initial capability | Enable when | Fallback |
|---|---|---|---|
| Inspect | Chooser, discover, identify | Origin permission and accessible service | Unsupported browser, denied, unknown profile or ambiguous family |
| Observe | Live, battery, time, bounds and units | Matching structure and read/notify properties | Mark missing or stale, retain last good sample with time |
| History | Cursor write and CCBC subscription | Recognized record scale and read/write/notify support | Export partial records with explicit gaps |
| Configure | Clock, display, comfort, disconnect | Verified build, user intention, supported write form and readback plan | Leave disabled if partial effects are unacceptable |
| Owner and peer | t1 list and timer administration | Authorized owner, tested peer profile and address source | Read-only or unavailable |
| Account | Mi enrollment, login, encrypted channels | Authorized integration, correct identity, vetted cryptography, verified transcript | Explicitly require account integration, retain allowed local functions |
| Service | Diagnostics, reset and updates | Separate service role, tested build, signed artifact policy, recovery plan | Disabled in a consumer build |
| Manufacturing | F and synthetic history | Outside the normal product surface | Never expose through a generic write console |

## 2. Browser transport and controller

### 2.1 Prerequisites and discovery

Use a secure context, a supported browser and a user gesture for `navigator.bluetooth.requestDevice`. Check `isSecureContext`, `navigator.bluetooth`, the embedding Permissions Policy for `bluetooth` and optional availability. Feature detection is mandatory. Provide an explicit unsupported-platform state. Where available, `getDevices()` can recover previously granted devices. A new grant still requires the chooser. See references B1–B5.

1. Build an allowed service list from §3. For the normal panel request S and DIS. Add P or M only for the features being offered. Include T or U for their dedicated flows. Omit F from general grants and avoid direct GAP/GATT dependencies. For a full engineering profile, pass the service UUIDs S, DIS, P, M, T and U in `optionalServices`.
2. Initial filters may use `namePrefix` equal to `LYWSD02`, or an alternative filter containing S if advertised. Filter objects are alternatives. Multiple services inside one filter are an intersection. Provide a second user-initiated `acceptAllDevices` path with the same optional list and without filters for sparse advertising. A missing advertised service does not prove that the GATT service is absent.
3. Store the returned opaque BluetoothDevice ID scoped to the origin and profile. Treat it as a local alias. Never derive a MAC, owner UID or Mi DID from it. Bind a single `gattserverdisconnected` listener before connect. Connect, enumerate permitted primary services and call `getCharacteristics()` for each. Key entries by service and characteristic, retaining instances. If duplicate pairs cannot be disambiguated, decline affected writes.
4. Prefer DIS 2A26 then 2A28 for build identification. Strip trailing NULs from ASCII text only. Match the observed S table and live length. Treat an unavailable optional service, a blocklisted characteristic, a failed lookup and a negative discovery as distinct outcomes. Never classify o2 from a failed CCA5 lookup alone. With ambiguous Telink builds, permit common read operations only. With mismatched sensor lengths, stop decoding and request rediscovery.
5. Register local event handlers before enabling notifications. A pending operation owns its listener before the first possible reply. A notification may arrive before the promise settles. Read battery, units and bounds when useful. Do not set the clock, transfer an owner, enroll, reset or request an update on connection. Allow a short-lived protected session to start immediately when the user chose that mode.

### 2.2 Connection state and ownership

| State | Entry and work | Exit or failure |
|---|---|---|
| Idle → selecting | User activates chooser | Cancellation returns idle without repeated prompts |
| Connecting | Save a new monotonically increasing epoch, attach disconnect handler, connect once | Timeout invalidates epoch. Close a late connection before starting another |
| Discovering | Rebuild instance map, read allowed identity, reconcile profile | Unknown build enters limited inspection |
| Ready | Maintain background observations and serialize ordinary operations | A procedure acquires a lease for history, account, peer export or update |
| Busy | Maintain its own message parser, expected direction, deadline and completion criteria | Complete, surface partial result, or fail and release lease |
| Disconnecting | Cancel timers and pending work, release subscriptions best effort, disconnect | Invalidate all objects, pending promises and session data |
| Suspended | Keep last committed data, identity and reason | Reconnect only under the policy below |

**One transport queue per connection.** Enqueue individual reads, writes, starts and stops. Await each GATT promise before the next. A procedure lease spans multiple queue items. Never hold the queue itself while waiting for an event whose ACK needs to be queued. Give protocol replies priority. Route incoming events by epoch, endpoint, state and, where present, transaction ID. Copy exactly the DataView window on arrival. A backing ArrayBuffer can include unrelated bytes. Do not issue parallel procedures that share a characteristic.

Use `readValue()` for R, `writeValueWithResponse(bytes)` for W, `writeValueWithoutResponse(bytes)` for C and `startNotifications()` / `stopNotifications()` for N or I. Register `characteristicvaluechanged` with `addEventListener` on each characteristic and copy `event.target.value` immediately. Test method existence and the live property flags `read`, `write`, `writeWithoutResponse`, `notify` and `indicate`. Use `device.gatt.connect()`, `server.getPrimaryServices()` and `service.getCharacteristics()` for the instance map. Do not write descriptor 2902 directly. Reject unsupported write modes. On t1, use a confirmed command path only where exposed. Never switch methods as a retry after a possible transmission. No generic ATT fragmentation is specified. A 20-byte application ceiling is the conservative starting point. Application budgets, ATT MTU, link data length and RXFER data size are independent.

Reference-count subscriptions by characteristic instance. Reads and notifications can both refresh the cached value and fire value-change events. Avoid an overlapping live poll during a subscription, especially on Telink. If an immediate read is needed, do it before subscription and mark it as such. For transactional replies, arm the parser first and use the return value of the read independently. A successful write means only transport delivery or local queuing. Confirm changes with the appropriate later read, status or version.

### 2.3 Deadlines, retry and storage policy

These defaults are frontend policy. Use 20 s for connect, 15 s for discovery, 5 s for one ordinary GATT operation, 10 s without progress for a history or peer stream, and the stricter protocol deadlines in §§8–12. Use monotonic time for intervals. Page suspension can delay timers, so expire overdue procedures on resume. A JS timeout cannot cancel an in-flight ATT transaction. On an indeterminate operation, quarantine its generation, disconnect, then rediscover. Never submit a second operation into a stuck queue.

| Condition | Controller result and recovery |
|---|---|
| Chooser dismissed or no match | `CANCELLED`. Keep the connect action available |
| Missing capability, permission or blocklist | `UNAVAILABLE`. Explain the missing property or service permission. Offer a new chooser only on user action |
| Adapter down, NetworkError or unexpected disconnect | `LINK_LOST`. Discard old references. For a user-enabled observation session, try reconnect after 1, 2 and 4 s with jitter, then stop |
| InvalidStateError or stale reference | `STALE_EPOCH`. Rebuild the map before further work |
| Invalid length, contradictory duplicate, impossible bounds | `BAD_FRAME` or `CONFLICT`. Retain a redacted diagnostic and stop that parser |
| A write may have taken effect | `OUTCOME_UNKNOWN`. Re-read or reconcile state before deciding whether to ask for a new action |
| Login unavailable or rejected | `AUTH_REQUIRED` or `AUTH_REJECTED`. Never fall back to default credentials or automatic enrollment |
| User stop, reset or scheduled reboot | Suppress automatic reconnect until the procedure calls for verification |

Persist observations in IndexedDB by origin-scoped device, verified build, history generation and unsigned index. Store original UTC, measurement units, quality, raw non-sensitive measurement bytes and receive time. Deduplicate on identity and index. A timestamp can repeat. Store the last contiguous checkpoint atomically with records. Never log account identifiers, peer lists, raw authentication exchanges, credentials, IVs or protected payloads. Use a broker or secure platform storage for durable secrets. Stop listeners on disposal and isolate simultaneous tabs with an exclusive device lock where available.

### 2.4 Worked browser session

This synthetic o2 session demonstrates transaction boundaries. Each row begins after the preceding GATT promise has settled. Notifications are asynchronous. The identifiers are expanded in §3. Fields shown as hex are bytes. No account procedure, configuration write or native MTU request is needed by this example. If the actual unit requires authorization for a step, pause that feature and honor the access decision.

| Step | Browser action | Expected data and decision |
|---|---|---|
| 1 | User grants S and DIS. Attach disconnect listener, connect and enumerate | Both required pairs for identification found. Record live properties. Compare the S profile before allowing any writes |
| 2 | Read DIS 2A24 and 2A26, then S.CCC1 | Model LYWSD02MMC, version 2.0.1_0060 and `C4 09 32 D2 0A` give the o2 profile, 25 °C, 50% and raw supply 2770 |
| 3 | Arm the S.CCC1 handler and enable notifications | Example `C4 09 32 EC 09` gives raw 2540. The 230 difference is consistent with separate read and notify paths |
| 4 | Read S.CCC4, S.CCBE and S.CCB7 individually | `46` means 70%, `00` means Celsius, `00 F1 53 65 FD FE AA` means UTC 1700000000, zone −03:30, 12-hour mode |
| 5 | User requests archive. Acquire lease and read S.CCB9 | `2A 00 00 00 03 00 00 00` yields [40,42] inclusive. Plan three records |
| 6 | Attach CCBC handler, write S.CCBA with response using `28 00 00 00`, then enable S.CCBC | Accept index 40 while start is pending. Validate and commit it. The ordinary live handler routes only S.CCC1 |
| 7 | Receive 42, a duplicate 40, then 41 | Stage 42, accept an identical repeat without advancing, commit 41 and 42 together. A conflict or absent 41 prevents completion |
| 8 | Stop S.CCBC and read S.CCB9 again | If latest is now 43, show the three archived rows and offer a separate incremental fetch. Release the lease |
| 9 | User disconnects | Stop observation if possible, invalidate epoch, release objects, preserve only committed state |

### 2.5 Frontend result contract

These are recommended domain objects for implementers. Fields that have no verified value should be null with a reason. Preserve valid zero values.

| Result | Required information |
|---|---|
| Profile | Local device ID, firmware string, model or unknown, epoch, service/characteristic instances, method flags, supported features and reasons for disabled features |
| Observation | Epoch, local receipt time, source read or notify, temperature °C, RH %, raw supply or null, battery % with its own read time, quality flags |
| Clock | Device UTC seconds, signed offset minutes, display mode or unknown, local request interval, drift estimate and readback state |
| History batch | Device, build, generation, frozen latest, count, requested interval, contiguous checkpoint, missing ranges, conflicts, committed rows and terminal outcome |
| Setting result | Previous semantic value, intended value, observed result or unknown, confirmation time, effect on other settings and any partial change |
| Procedure result | Epoch, phase, status namespace, public code, confirmation type and terminal reason. Exclude sensitive payloads. Separate transport, device and server decisions |
| Update progress | Approved package identity, model, byte count, confirmed block or fragment, checkpoint and verified active build. 100% transfer does not imply a successful boot |

## 3. Service and characteristic directory

The UUID is the key inside the named service. Names and addresses are hints. Use the exact pair even when the trailing four digits look familiar. Hexadecimal IDs in the tables are case insensitive. Supply the browser with lowercase, hyphenated 128-bit strings or integer assigned numbers.

### 3.1 Service dictionary

| Key | Service UUID | Use |
| --- | --- | --- |
| S | `ebe0ccb0-7a0a-4b0c-8a1a-6ff2997da3a6` | All models · sensor and settings |
| P | `2b43ccc0-2506-415c-a16c-e4cc5f52ef78` | t1 · peer relationships |
| M | `0000fe95-0000-1000-8000-00805f9b34fb` | All models · different protocols |
| T | `00000100-0065-6c62-2e74-6f696d2e696d` | o2 / t8 · protected stream |
| U | `0000fef5-0000-1000-8000-00805f9b34fb` | t1 · Dialog update |
| F | `fafafa00-fafa-fafa-fafa-fafafafafafa` | Manufacturing only |
| DIS | `0000180a-0000-1000-8000-00805f9b34fb` | Identity · optional on t1 |
| GAP | `00001800-0000-1000-8000-00805f9b34fb` | Platform-managed |
| GATT | `00001801-0000-1000-8000-00805f9b34fb` | Platform-managed |

### 3.2 Capability matrix

Each cell reads **position / access / table bytes**. The position is decimal. On t1 it is an application index or a service-relative template ordinal. On o2 and t8 it is the handle in this build. Never send or cache these positions. A dash means no entry in the recovered tables. A tilde marks inferred properties. Actual discovery governs every operation. Table size can be a maximum, a dummy backing allocation or a flagged limit. The transaction chapters specify wire lengths.

**R** read, **W** write with response, **C** command without response, **N** notify, **I** indicate. For WC prefer W when both work, except where a named profile specifies commands. t1 W reflects a write path in the image. Confirm the available write form at discovery. Notification setup uses the characteristic API.

#### S · Sensor

| Key | Role | Characteristic UUID | t1 | o2 | t8 |
| --- | --- | --- | --- | --- | --- |
| `S.CCB7` | Clock and mode | `ebe0ccb7-7a0a-4b0c-8a1a-6ff2997da3a6` | 17 / ~RW / 6 | 29 / RW / 7 | 29 / RW / 7 |
| `S.CCB9` | History window | `ebe0ccb9-7a0a-4b0c-8a1a-6ff2997da3a6` | 19 / ~R / 8 | 32 / R / 8 | 32 / R / 8 |
| `S.CCBA` | Cursor | `ebe0ccba-7a0a-4b0c-8a1a-6ff2997da3a6` | 21 / ~RW / 4 | 35 / RW / 4 | 35 / RW / 4 |
| `S.CCBB` | Snapshot | `ebe0ccbb-7a0a-4b0c-8a1a-6ff2997da3a6` | 23 / ~R / 16 | 38 / R / 14 | 38 / R / 14 |
| `S.CCBC` | History stream | `ebe0ccbc-7a0a-4b0c-8a1a-6ff2997da3a6` | 25 / ~RN / 20 | 41 / N / 14 | 41 / N / 14 |
| `S.CCBE` | Units | `ebe0ccbe-7a0a-4b0c-8a1a-6ff2997da3a6` | 28 / ~RW / 1 | 45 / RW / 1 | 45 / RW / 1 |
| `S.CCC1` | Live | `ebe0ccc1-7a0a-4b0c-8a1a-6ff2997da3a6` | 30 / ~RN / 3 | 48 / RN / 5 | 48 / RN / 5 |
| `S.CCC2` | Stream budget | `ebe0ccc2-7a0a-4b0c-8a1a-6ff2997da3a6` | 33 / ~RW / 2 | 52 / W / 1 | 52 / W / 1 |
| `S.CCC3` | Display config | `ebe0ccc3-7a0a-4b0c-8a1a-6ff2997da3a6` | 35 / ~RW / 6 | – | – |
| `S.CCC4` | Battery | `ebe0ccc4-7a0a-4b0c-8a1a-6ff2997da3a6` | 37 / ~R / 1 | 55 / R / 1 | 55 / R / 1 |
| `S.CCC8` | Disconnect | `ebe0ccc8-7a0a-4b0c-8a1a-6ff2997da3a6` | 39 / ~W / 1 | 58 / W / 4 | 58 / W / 4 |
| `S.CCD2` | Owner | `ebe0ccd2-7a0a-4b0c-8a1a-6ff2997da3a6` | 41 / ~RW / 13 | – | – |
| `S.CCD3` | Product policy | `ebe0ccd3-7a0a-4b0c-8a1a-6ff2997da3a6` | 43 / ~RW / 20 | – | – |
| `S.CCD4` | Reset | `ebe0ccd4-7a0a-4b0c-8a1a-6ff2997da3a6` | 45 / ~W / 1 | 61 / W / 1 | 61 / W / 1 |
| `S.CCD7` | Comfort | `ebe0ccd7-7a0a-4b0c-8a1a-6ff2997da3a6` | – | 64 / RW / 6 | 64 / RW / 6 |
| `S.CCD8` | Link timing | `ebe0ccd8-7a0a-4b0c-8a1a-6ff2997da3a6` | – | 67 / W / 2 | 67 / W / 2 |
| `S.CCA1` | Synthetic history | `ebe0cca1-7a0a-4b0c-8a1a-6ff2997da3a6` | – | 70 / W / 3 | 70 / W / 3 |
| `S.CCA2` | Counters | `ebe0cca2-7a0a-4b0c-8a1a-6ff2997da3a6` | – | 73 / R / 12 | 73 / R / 12 |
| `S.CCA3` | Interval | `ebe0cca3-7a0a-4b0c-8a1a-6ff2997da3a6` | – | 76 / RW / 1 | 76 / RW / 1 |
| `S.CCA4` | Logging | `ebe0cca4-7a0a-4b0c-8a1a-6ff2997da3a6` | – | 79 / RW / 1 | 79 / RW / 1 |
| `S.CCA5` | Calibration | `ebe0cca5-7a0a-4b0c-8a1a-6ff2997da3a6` | – | – | 82 / RW / 22 |

#### P · Peer

| Key | Role | Characteristic UUID | t1 | o2 | t8 |
| --- | --- | --- | --- | --- | --- |
| `P.CCC1` | Peer result | `2b43ccc1-2506-415c-a16c-e4cc5f52ef78` | 2 / ~R / 20 | – | – |
| `P.CCC2` | Countdown | `2b43ccc2-2506-415c-a16c-e4cc5f52ef78` | 4 / ~WN / 20 | – | – |
| `P.CCC3` | Display | `2b43ccc3-2506-415c-a16c-e4cc5f52ef78` | 7 / ~W / 20 | – | – |
| `P.CCC4` | Peer policy | `2b43ccc4-2506-415c-a16c-e4cc5f52ef78` | 9 / ~W / 20 | – | – |
| `P.CCC5` | Policy export | `2b43ccc5-2506-415c-a16c-e4cc5f52ef78` | 11 / ~N / 20 | – | – |
| `P.CCC6` | Peer check | `2b43ccc6-2506-415c-a16c-e4cc5f52ef78` | 14 / ~W / 20 | – | – |

#### M · Mi service

| Key | Role | Characteristic UUID | t1 | o2 | t8 |
| --- | --- | --- | --- | --- | --- |
| `M.0004` | Version | `00000004-0000-1000-8000-00805f9b34fb` | 7 / R / 10 | 87 / R / 20 | 90 / R / 20 |
| `M.0010` | Control | `00000010-0000-1000-8000-00805f9b34fb` | 12 / W / 4 | 90 / CN / 4 | 93 / CN / 4 |
| `M.0017` | Update control | `00000017-0000-1000-8000-00805f9b34fb` | – | 94 / WN / 20 | 97 / WN / 20 |
| `M.0018` | Update data | `00000018-0000-1000-8000-00805f9b34fb` | – | 98 / CN / 20 | 101 / CN / 20 |
| `M.0019` | Standard auth | `00000019-0000-1000-8000-00805f9b34fb` | – | 102 / CN / 20 | 105 / CN / 20 |
| `M.001A` | Spec request | `0000001a-0000-1000-8000-00805f9b34fb` | – | 106 / CN / 10 | 109 / CN / 10 |
| `M.001B` | Spec response | `0000001b-0000-1000-8000-00805f9b34fb` | – | 110 / CN / 10 | 113 / CN / 10 |
| `M.001C` | System info | `0000001c-0000-1000-8000-00805f9b34fb` | – | 114 / CN / 10 | 117 / CN / 10 |
| `M.0001` | Legacy exchange | `00000001-0000-1000-8000-00805f9b34fb` | 2 / WN / 12 | – | – |
| `M.0002` | Product | `00000002-0000-1000-8000-00805f9b34fb` | 5 / R / 2 | – | – |
| `M.0005` | Reserved | `00000005-0000-1000-8000-00805f9b34fb` | 9 / WN / 20 | – | – |
| `M.0013` | Device ID | `00000013-0000-1000-8000-00805f9b34fb` | 14 / RW / 20 | – | – |
| `M.0014` | Beacon field | `00000014-0000-1000-8000-00805f9b34fb` | 16 / R / 12 | – | – |

#### T · StdIO

| Key | Role | Characteristic UUID | t1 | o2 | t8 |
| --- | --- | --- | --- | --- | --- |
| `T.0101` | StdIO input | `00000101-0065-6c62-2e74-6f696d2e696d` | – | 119 / C / 20 | 122 / C / 20 |
| `T.0102` | StdIO output | `00000102-0065-6c62-2e74-6f696d2e696d` | – | 123 / N / 20 | 126 / N / 20 |

#### U · SUOTA

| Key | Role | Characteristic UUID | t1 | o2 | t8 |
| --- | --- | --- | --- | --- | --- |
| `U.8082CAA8` | MEM_DEV | `8082caa8-41a6-4021-91c6-56f9b954cc34` | 2 / ~RW / 4 | – | – |
| `U.724249F0` | GPIO_MAP | `724249f0-5ec3-4b5f-8804-42345af08651` | 4 / ~RW / 4 | – | – |
| `U.6C53DB25` | MEM_INFO | `6c53db25-47a1-45fe-a022-7c92fb334fd4` | 6 / ~R / 4 | – | – |
| `U.9D84B9A3` | PATCH_LEN | `9d84b9a3-000c-49d8-9183-855b673fda31` | 8 / ~RW / 2 | – | – |
| `U.457871E8` | PATCH_DATA | `457871e8-d516-4ca1-9116-57d0b17b9cb2` | 10 / ~WC / 244 | – | – |
| `U.5F78DF94` | STATUS | `5f78df94-798c-46f5-990a-b3eb6a065c88` | 12 / ~RN / 1 | – | – |
| `U.64B4E8B5` | VERSION | `64b4e8b5-0de5-401b-a21d-acc8db3b913a` | 15 / ~R / 1 | – | – |
| `U.42C3DFDD` | PATCH_SIZE | `42c3dfdd-77be-4d9c-8454-8f875267fb3b` | 17 / ~R / 2 | – | – |
| `U.B7DE1EEA` | MTU | `b7de1eea-823d-43bb-a3af-c4903dfce23c` | 19 / ~R / 2 | – | – |

#### F · Manufacturing

| Key | Role | Characteristic UUID | t1 | o2 | t8 |
| --- | --- | --- | --- | --- | --- |
| `F.TEST` | Factory | `fafafa01-fafa-fafa-fafa-fafafafafafa` | 48 / ~RW / 20 | 83 / C / 4 | 86 / C / 4 |

#### DIS · Device Information

| Key | Role | Characteristic UUID | t1 | o2 | t8 |
| --- | --- | --- | --- | --- | --- |
| `2A23` | System ID | `00002a23-0000-1000-8000-00805f9b34fb` | 14 / ~R / 8 | 14 / R / 6 | 14 / R / 6 |
| `2A24` | Model | `00002a24-0000-1000-8000-00805f9b34fb` | 4 / ~R / 128 | 16 / R / 11 | 16 / R / 11 |
| `2A25` | Serial | `00002a25-0000-1000-8000-00805f9b34fb` | 6 / ~R / 128 | 18 / R / 20 | 18 / R / 20 |
| `2A26` | Firmware | `00002a26-0000-1000-8000-00805f9b34fb` | 10 / ~R / 128 | 20 / R / 11 | 20 / R / 11 |
| `2A27` | Hardware | `00002a27-0000-1000-8000-00805f9b34fb` | 8 / ~R / 128 | 22 / R / 5 | 22 / R / 5 |
| `2A28` | Software | `00002a28-0000-1000-8000-00805f9b34fb` | 12 / ~R / 128 | 24 / R / 5 | 24 / R / 5 |
| `2A29` | Manufacturer | `00002a29-0000-1000-8000-00805f9b34fb` | 2 / ~R / 128 | 26 / R / 15 | 26 / R / 15 |
| `2A2A` | Regulatory | `00002a2a-0000-1000-8000-00805f9b34fb` | 16 / ~R / 8 | – | – |
| `2A50` | PnP ID | `00002a50-0000-1000-8000-00805f9b34fb` | 18 / ~R / 7 | – | – |

#### GAP · Generic Access

| Key | Role | Characteristic UUID | t1 | o2 | t8 |
| --- | --- | --- | --- | --- | --- |
| `2A00` | Name | `00002a00-0000-1000-8000-00805f9b34fb` | – | 3 / RN / 11 | 3 / RN / 11 |
| `2A01` | Appearance | `00002a01-0000-1000-8000-00805f9b34fb` | – | 5 / R / 2 | 5 / R / 2 |
| `2A04` | Preferred connection | `00002a04-0000-1000-8000-00805f9b34fb` | – | 7 / R / 8 | 7 / R / 8 |

#### GATT · Generic Attribute

| Key | Role | Characteristic UUID | t1 | o2 | t8 |
| --- | --- | --- | --- | --- | --- |
| `2A05` | Service Changed | `00002a05-0000-1000-8000-00805f9b34fb` | – | 10 / I / 4 | 10 / I / 4 |

## 4. Identity, measurement and time

### 4.1 Identity and standard services

The fixed Telink service ranges in hex are GAP 01–07, GATT 08–0B, DIS 0C–1A, S 1B–50 on o2 or 1B–53 on t8, F 51–54 or 54–57, M 55–74 or 58–77, T 75–7D or 78–80. t1 application indices split P 0–14, S 15–45 and F 46–48 in decimal. Other t1 profiles are added by the stack. Table order is evidence for these builds only.

| UUID | Value and controller handling |
|---|---|
| 2A00, 2A01 | Telink name `LYWSD02MMC` plus NUL, appearance `00 00`. 2A00 declares 12 hex but has no companion 2902. Use the name as a hint only |
| 2A04 | Four u16 values, interval min 20, max 40 in 1.25 ms units, latency 0 and supervision timeout 1000 in 10 ms units. These are preferences |
| 2A05 | 4-byte Service Changed indication, first and last affected handles as u16. Let the platform manage caching. On a detected change drop the map and rediscover |
| 2A23 | Binary System ID. Telink storage is 6 bytes, t1 template 8. Do not infer the address needed for enrollment |
| 2A24, 2A26, 2A27, 2A28, 2A29 | Read model, firmware, hardware, software and manufacturer individually. Telink 2A28 is the four-digit suffix plus NUL, 2A29 is `miaomiaoce.com` plus NUL. Hardware may be filled at runtime. Preserve leading zeros. t1 template sizes are upper limits. Use the actual returned lengths |
| 2A25 | Serial. The Web Bluetooth registry blocks this UUID. Do not make discovery or enrollment depend on it |
| 2A2A, 2A50 | t1 optional regulatory data and PnP. For PnP parse source u8, vendor, product and product-version u16. Do not substitute this PID for a Mi PID |

### 4.2 Live sample S.CCC1

Read or notify. Require exactly 3 bytes on t1 or 5 on Telink. Preserve sample source, receipt time and quality. The payload has no application timestamp, sequence number, checksum or record count.

| Offset | Wire | Decode |
|---|---|---|
| 0 | i16 | Divide by 100 for °C on every model |
| 2 | u8 | Whole percent RH. Preserve zero. Above 100 is suspect |
| 3 | u16 | Only on o2 / t8. Retain as `supplyRaw` with source. Calibrated units unverified |

**Direction matters.** o2/t8 reads add 230 to the supply helper. Notifications use the unadjusted helper value. If comparing like quantities for diagnostics, subtract 230 from the read word only, in a wider integer, and retain the original. Never derive battery percentage from that comparison. A cached value, startup zero or a successful read does not establish freshness. Display the age and await a fresh event. No fixed notification cadence is guaranteed. Poll only when notifications are unavailable, at a configurable interval such as 30 s, with no overlapping operations.

**Evidence.** t1 VA 07FC7E0C and RN lines 1221–1251. o2/t8 read 9AF4/9FF8, notify 816C/8260 and source A604/AE08. The live send path checks state and transmit space. o2 RN module 10010 line 993 and t8 panel mapping at 425985 corroborate the client route. Both historical and live parsers in some panels compare an unsigned scaled number with a strict greater-than boundary. A signed load handles `00 80` correctly, including when the physical value is implausible.

### 4.3 Battery S.CCC4 and display S.CCBE

Battery is **one unsigned percentage byte**. Preserve 0, flag >100 and do not smooth over a genuine step. Telink internal thresholds give 0 at ≤1800, 5 at 1801–2200, 10 at 2201–2350, 40 at 2351–2520, 70 at 2521–2550 and 100 above. t1 uses a six-entry rolling conversion detailed in D.1. Read the provided percentage in both cases. Producers are t1 07FC804C and o2/t8 9AE0/9FE4.

Unit read and write each use one byte. `01` means °F. Write `00` for °C and interpret the normal t1 readback `FF` or Telink `00` as °C. Preserve unexpected values and warn on any other code. The t1 handler 07FC7C1E maps non-01 to FF and its settings path 07FC9EAA caches that value at 07FD468B. Producer 07FC802C publishes it. Telink uses 9B34/9B48 and A038/A04C. Compare the semantic setting after a write. Never convert the received temperature twice.

### 4.4 Clock S.CCB7

| Model and direction | Exact frontend payload | Meaning |
|---|---|---|
| t1 R | 5 bytes | u32 UTC at 0, i8 hour H at 4 |
| t1 W | 5 bytes preferred | UTC then signed H from −12 through +12. A 4-byte UTC-only path exists. No quarter-hour byte is established |
| o2 / t8 R | 7 bytes | u32 UTC, i8 H, i8 Q, u8 display flag |
| o2 / t8 W | 5 bytes | UTC and H. Clears quarter part |
| o2 / t8 W | 6 bytes preferred | UTC and H then Q, both signed. Offset in minutes is 60H + 15Q |
| o2 / t8 W | 7 bytes | Mode only. Send six zero bytes then AA for 12-hour display or 00 for 24-hour display |

Use seconds since epoch without applying the zone. Encode a UTC offset east of Greenwich in minutes. For the browser's current offset take the negative of `getTimezoneOffset()`. Compute H by truncating minutes divided by 60 toward zero, then Q as (minutes − 60H)/15. Reject fractional Q, implausible zones and UTC outside u32. Restrict the general UI to actual supported offsets, normally −12 h to +14 h. On t1 reject unsupported offsets with a clear message or offer an explicit UTC-only choice. Never floor a negative fractional hour and then append a negative remainder. For −03:30 send `FD FE`. For +05:45 send `05 03`. Use the selected zone at the requested instant. There is no DST rule in this protocol.

Read first and compare drift with the browser clock at the midpoint of the read. Offer a correction for a zone change or a drift beyond a stated tolerance, for example 10 s. Synchronizing can change hour boundaries and logging. Snapshot history before a large time shift or restart. The startup check in D.5 can clear the t1 archive. Read back UTC, zone and mode separately. Compare elapsed time with a tolerance for transport latency. Do not retry blindly if just one field changed.

**Image.** t1 07FC7952 stages UTC before checking the zone, 07FC7932 requires UTC > `5A490980` and a ready RTC, and 07FC7F24 publishes five bytes despite the maximum of six. Telink 9DF0/A528 dispatches on length. 9D14/A2D8 accepts individual H within ±24 and Q within ±4, normalizes the sign and reduces hour magnitude modulo 24. Keep canonical Q in −3…3. Read functions 9CBC/A1C0 restore signed components. t8 additionally runs time-change logic at 938C and 963C. Echoing a seven-byte read cannot set the time. The t8 shared panel at lines 247029–247059 and o2 time helpers demonstrate different client rounding choices.

## 5. Indexed history

### 5.1 Metadata and cursor

Read **S.CCB9** as exactly eight bytes. Offset 0 is `latest` u32, the newest committed index inclusive when count is positive. Offset 4 is `count` u32, the retained count on **all three** builds. Zero count means empty even if the first field is nonzero. `(0,1)` is a valid single record. For a nonempty snapshot compute

- `oldest = (latest + 1 − count) mod 2^32`.
- `distance(i) = (i − oldest) mod 2^32`. Membership requires `distance(i) < count`.
- To request the most recent K records use `n = min(K,count)`, then start at `(latest + 1 − n) mod 2^32`. If n is zero, finish without writing a cursor.

Use unsigned arithmetic. JS Number is exact for these sums and differences. A positive modulo can be written as `(x + 4294967296) % 4294967296` within the stated ranges. Reject counts above the build ceiling. Treat implausible backwards jumps, a device reset or a wrap inconsistent with retained data as a new or uncertain generation. Modular arithmetic prevents a host arithmetic error but cannot certify full firmware rollover behavior.

Write **S.CCBA** as exactly four bytes, u32 first wanted index inclusive. Keep the requested index separate from the last accepted index. t1 has a cached read capability with incomplete ROM semantics. A Telink read returns a request mirror. The sentinel may read as zero. Neither is an acknowledgment of a delivered record. Never send an empty cursor.

**Evidence chain.** o2 9B98 calls B290. At B29E–B2B0 it subtracts the oldest index from the next index, bounds the difference by 3840 and stores it through the second output pointer. 9BB6–9BBE publishes the preceding index and that difference. t8 A09C calls BA94 with the corresponding subtraction at BAA6 and second store at BAB4. t1 07FC7F84 publishes the latest and count state words. A local exclusive endpoint in a panel explains the extra increment. For `2A 00 00 00 03 00 00 00` the complete retained window is 40, 41, 42.

### 5.2 S.CCBC stream and S.CCBB snapshot

| Offset | Type | CCBC meaning |
|---|---|---|
| 0 | u32 | Record index |
| 4 | u32 | Device UTC seconds |
| 8 | i16 | High temperature |
| 10 | u8 | High RH % |
| 11 | i16 | Low temperature, unaligned |
| 13 | u8 | Low RH % |

One **CCBC** record occupies 14 bytes. Temperature divisor is **100 for t1** and **10 for o2 and t8**. Require a positive multiple of 14 per event. Process each slice independently. The environmental extrema can occur at different times. Do not create pairs of simultaneous readings from them. Preserve gaps, zeroes, impossible extrema and out-of-range RH with quality flags. A panel may round to an hour, apply a client clock delta or replace an outlier with an earlier value. These are display transformations. Persist the original record.

| S.CCBB read | Source | Exceptions |
|---|---|---|
| o2 / t8, 14 bytes | Latest completed record using CCBC layout | Independent of CCBA. An empty or failed read can give zero bytes throughout. Check CCB9 |
| t1, 16 bytes | Cached snapshot when refreshed at the current cursor, clamped up to the retained floor | Bytes 0–12 follow CCBC. Byte 13 repeats high RH. Set low RH to unknown. Ignore 14–15. An invalid cursor can leave old data |

Use CCBC for archives. t1 07FC7FAC–07FC8028 compares the request with newest and oldest, reads one entry, then reuses the same byte at output 10 and 13. The physical t1 record reader at 07FCA3A4–07FCA3B2 maps packed input +10 to high RH and +11/+12 to the low-temperature word in its working structure. Do not serialize that intermediate structure. Telink snapshot callbacks are 9C08/A10C. Panel evidence includes t1 lines 1232–1256, o2 module 10010 lines 611–628 and t8 lines 247424–247455.

### 5.3 Download procedure

1. Acquire the history lease. Install a CCBC handler with its own generation and bounded buffer. Stop any prior stream and wait for stop completion. Collect CCB9, validate it, freeze the target inclusive index and derive an explicit expected ordinal set. Never wait for an empty-window notification.
2. On t1 only, optionally set S.CCC2 to the known safe budget before starting. Write CCBA with the first missing record. Then call `startNotifications()` on CCBC. Accept in-range events during the pending subscription. The listener must already exist. This ordering follows the panel and avoids opening an unpositioned stream. Start the progress clock when the request is armed.
3. Parse the whole event. Ignore previous-generation or outside-window data and count it diagnostically. Stage out-of-order records by unsigned index. Discard identical duplicates. On contradictory bytes for one index, stop, preserve both non-sensitive versions and resnapshot. Record skipped or missing indices separately.
4. Atomically persist the longest contiguous prefix. Advance the durable checkpoint only across contiguous accepted indices. Completion requires every targeted index or an explicitly partial result. Receiving the highest index, a quiet connection or an ATT write response alone cannot complete the job. There is no reliable end marker.
5. On timeout or an interior gap stop notifications, re-read CCB9 and test membership for the first gap. If evicted, report the lost interval. If still retained, reposition and restart for missing data, at most twice by default. On a tested stack that requires subscription first, buffer and filter stale data, enable CCBC, then write CCBA. Use that alternate order only as an explicit compatibility policy.
6. On completion stop notifications if no other subscriber needs them. Remove the handler and re-read bounds. Report a newer tail separately. Never keep extending a frozen download. On reconnect begin again with a new epoch and reconcile the last committed record. Never fabricate records from elapsed hours.

**Panel windows.** The t1 RN client uses an exclusive local endpoint and subtracts 24 on its recent branch (lines 1916–1937). The o2 panel starts at inclusive latest minus 23, bounded at zero (10010 line 1430). The shared t8 offline branch can subtract 168 from its local endpoint (246964). The earlier t1 MPK also contains a short five-record request. Use the §5.1 formula for the chosen K. None of these is the physical capacity.

**Capacity and pacing.** t1 stores 19 sectors × 256 slots, ceiling 4864. Telink stores 15 × 256, ceiling 3840. Sector reclamation can advance the floor by 256. Between reclaim and commit 3584 can remain, with 3585 after the next append. There is no guaranteed minimum. A clear may leave advancing indices. Trust fresh CCB9 and track gaps across clock changes. Telink normally transmits one record per event. Transmission pressure and an unreadable slot have distinct effects. A sender can skip an unreadable record. Local flash errors are not history footer bytes.

**S.CCC2** is an application packet budget on t1. One byte or little-endian u16 is clamped to 23…247 at 07FC7BC2. The sender at 07FC7420 uses floor((budget − 3)/14) and continues on completion. For 23, 155 and 247 the capacities are 1, 10 and 17. The 20-byte table field does not describe every possible notification allocation. With an unmeasured browser link, prefer `17` hex for 23. Never infer a negotiated MTU from the RN client's `9B` write. The corresponding Telink callbacks 96C8/9BC0 are no-ops. Skip them.

**Telink link negotiation.** The loops at 95E8/9AE0 contain separate conditional attempts at MTU exchange with target 132 and a link data-length change. Thresholds are 40,000,000 then 8,000,000 clock ticks, approximately 2.5 s and a further 0.5 s assuming 16 MHz. Completion, effective payload and central support are unobserved. Neither waiting those intervals nor setting CCC2 authorizes a larger browser frame.

## 6. Configuration and service-only operations

### 6.1 Comfort S.CCD7 on Telink

| Offset | Read, 6 bytes | Write, 6 bytes |
|---|---|---|
| 0 | i16 upper °C × 100 | i16 upper °C × 10 |
| 2 | i16 lower °C × 100 | i16 lower °C × 10 |
| 4 | u8 upper RH | u8 shared RH |
| 5 | u8 lower RH | Send the same RH for clarity. The callback ignores this byte |

The read functions 9A04/9F04 publish temperature words directly. Defaults reconstructed from B914/C328 are 2700, 1900, 8500 and 2000 in the underlying hundredths. The RH conversion divides by 100. Write functions 9A44/9F44 sign-extend temperature, multiply by ten and assign the byte at +4 times 100 to **both** internal RH fields. Validators B8BC/C2D0 require −10 ≤ low ≤ high ≤ 100 °C and ordered humidity with upper ≤99%. Equal temperatures can pass. Use integer tenths for input, reject extra precision instead of silently rounding.

Example read `8C 0A 6C 07 55 14` means 27 °C, 19 °C, 85% and 20%. A write of `0E 01 BE 00 32 32` requests 27 °C, 19 °C and **50% for both**. Expect `8C 0A 6C 07 32 32` after refresh. A six-byte write cannot preserve unequal RH limits. Disable ordinary comfort edits by default. If explicitly offering the supported equal-RH mode, disclose the loss first, require confirmation and verify all four readings. Never echo a read buffer.

### 6.2 Link timing S.CCD8 and disconnect S.CCC8

S.CCD8 is a Telink connection parameter request. Send u16 milliseconds. A third byte is accepted by the callback for mode 1 (range) or 0 (fixed). The declared length is two. Use two for normal fixed requests. Gate three on platform testing. Let q = floor(ms × 1000 / 1250). All intervals below are in 1.25 ms ticks.

| Inputs | Min | Max |
|---|---|---|
| Fixed <10 ms or range <45 ms | 20 | 40 |
| Fixed 10…499 ms | q | q |
| Range 45…499 ms | q − 16 | q |
| Fixed ≥500 ms | 400 | 400 |
| Range ≥500 ms | 384 | 400 |

Callbacks 9948/9E48 request latency zero and timeout 600 in 10 ms units. The central may refuse. Android/iOS paths in the shared panel request `F4 01 00` or `F4 01 01` after history. Avoid routine link tuning from a browser. It does not expose the native requestMtu operation.

S.CCC8 is a peripheral disconnect request. The first byte `88` triggers it. t1 accepts one byte. The Telink callbacks at 96D0/9BC8 test the leading value byte despite a four-byte backing field. The t1 test is at 07FC77B4. Prefer `device.gatt.disconnect()` for the browser's own connection. If explicitly requesting a peripheral disconnect, send a single `88` and expect a possible race between the link event and write completion. Do not reconnect automatically.

### 6.3 Display, counters and calibration

| Characteristic | Contract | Policy |
|---|---|---|
| t1 S.CCC3 | Six bytes in three (enable u8, value u8) pairs. Enable 1 adopts the value. Disabling can retain a prior value. Third pair affects link context. 07FC7B50 / 07FC7F5C | Display raw state. Physical segment meaning and value ranges remain open |
| S.CCA2 | 12-byte Telink read. Three u32 counters in order internal offsets 0, 8, 4. 979C/9C9C | Label as initialization, temperature callback and RH callback counts. No sampling interval can be inferred |
| S.CCA3 | Telink R/W one byte, interval 1…12. Block byte 12. Validators A88C/B090 | Battery report interval in hours. Default 12 on the initialization fallback. Do not use it to set history cadence |
| S.CCA4 | Telink R/W one byte. Block byte 13. Zero off, nonzero on. Setters A8AC/B0B0 | Write only 00 or 01 under a qualified service procedure. Gates diagnostic output. It does not control the history stream |
| S.CCA5 | t8 only. Read 22 bytes. Clock and calibration share the value | A read can refresh diagnostic state. Avoid polling. Keep writes disabled in ordinary use |

**Counter evidence.** In the initialization sequence A21E/A9CA the helper A8CC/B0D0 increments a persistent word, initializing an erased value to 1. A84C/B050 copies this count into the first word and zeros the other two. Treat it as an initialization count, since a one-to-one correspondence with every reset is untested. In stack state 1, the object-ID 4C01 temperature path increments internal +8 at DD8A/E74A. The 4C02 humidity path increments +4 at DDB4/E774. These are callback counts. They cannot be used as sequence numbers for S.CCC1 or CCBC.

**Reporting and logging.** The hourly handler at A4D8/ACDC tests the current hour modulo the value at block +12. At A53E/AD42 a match schedules a battery level report. A noon low-power event has a separate condition. For an interval of 5 the candidate local hours are 0, 5, 10, 15 and 20. This does not promise an event on S.CCC4, which is read-only. Block +13 gates diagnostic formatting at F302/F384 and FE5E/FEE0. The fallback initializes it to zero. Do not enable diagnostic output during account operations.

**S.CCA5 by byte.** UTC u32 at 0, signed H and Q at 4–5. At 6, u32 correction interval, interpreted as seconds, default 864000 when erased. At 10 the u32 is the correction magnitude per full interval. At 14 the u32 is the direction. A26C–A290 copies the respective values returned by BF60 and BF48. At 18, a successful lookup writes the low byte of the zero-based journal slot. The byte can be stale on failure and can wrap. Treat 19–21 as opaque. At A298–A29E the response pointer +18 is the **second** argument to BE9C. BF04 copies four bytes into the first argument on the stack. BF16 stores one byte through the second argument.

**Calibration processing.** The t8 baseline path at 938C records correction state and writes direction 1 at 9508 or 0 at 9542. The worker at 9654 checks a pending flag, a calendar year after 2021 and hour/minute 03:30 from the RTC. For a valid state and nonzero interval, 96CA–972C takes whole intervals since a journal timestamp, multiplies by the magnitude, then **adds for direction 0** or **subtracts for direction 1**. The time path at 91D4 receives the result. This is evidence for the arithmetic. Calibration accuracy, clock domain, activation conditions and useful operating bounds require a timed test. Retain raw words, including uninitialized values, and never apply the adjustment again in the UI.

A3B4 distinguishes 5 and 6 byte clock forms from 10 bytes. For the last form, only +6…9 update the RAM interval. At A3FE–A424, the code reads a 24-byte block, calls BCA8 (all bytes FF) and writes the interval at block offset 16 only on the erased-block branch. A RAM change is insufficient proof of persistence. Use CCB7 for the ordinary clock. See D.3 for calibration learning thresholds and the difference between CCB7 and CCA5.

### 6.4 Operations with irreversible side effects

Exclude maintenance operations from automatic synchronization, error recovery and generic editing. Require build identity, explicit ownership, a separate confirmation naming the data at risk and a backup. No automatic retry. The consequences and index rules are detailed in D.6. The service labels below allow a controller to recognize and suppress these operations.

- S.CCD4 is a one-byte reset request with value `01`. t1 07FC768A checks application state 1, clears settings, peers and history and restores UTC+8 before reset. Telink 9A90/9F90 tests the authorization helper for **nonzero** and invokes settings, history and account-state paths. Reconnect under a new generation. A disconnect alone proves neither erasure nor unbinding. Keep cloud removal separate.
- S.CCA1 is a three-byte manufacturing history generator. It replaces the archive with synthetic hourly data and restarts. The time guard is strictly UTC > 3600 × positive count with a synchronized clock. At 987A/9D7A two shift-and-subtract operations give 15N then 225N, followed by ×16. A controller must never use this endpoint to query history.
- F.TEST is a factory mode transition, with a four-byte comparison and different consequences on the two families, including loss of history. Do not request this service in the production chooser or expose its trigger. The legacy o2 UI label is insufficient evidence for a safe user reset.

## 7. t1 owner and peer service

P.CCC1 and S.CCC1 are unrelated. P is intended for the clock and fellow devices as well as list management by the owner. Keep four independent state variables for origin permission, OS link protection, FE95 session and peer policy. A UID, PID or Bluetooth address alone does not establish the user's authority. All mutations in this chapter require a verified owner context. Disable flag transitions as specified in D.7. No automatic list cleanup.

### 7.1 Owner and product policy on S

| Path | Value | Rules |
|---|---|---|
| S.CCD2 read | u8 length L then L owner bytes | Zero length is unpopulated. Require L ≤12 and enough bytes |
| S.CCD2 write | L then reversed ASCII decimal account digits | Require 1…12 digits. Preserve leading zeroes. Example 1234 → `04 34 33 32 31`. Do not reverse the count |
| S.CCD3 read | u8 count N then N u16 product IDs | N ≤5. Parse the counted portion. Reject truncated or excessive lists |
| S.CCD3 edit | Operation 01 add or 02 remove then PID u16 | Require the owner, read first, do not add duplicates or remove an absent PID. Re-read after each edit |
| S.CCD3 clear path | One-byte 0A | Destructive peer-store operation. Never use as a routine product-filter reset |

**Image.** t1 07FC7796/7756 handles owner write/publication. A changed value can erase the address list. 07FC770A/76C0 handles product edits and publication. The 0A path calls 07FC9D64 with 37 shifted left 13 bits, giving sector 4A000. The settings path at 07FC9D88 references 49000. The peer and PID lists therefore need separate readback. The delete path can reduce the count even when the item is absent. Treat an uncertain mutation as a conflict requiring fresh state.

### 7.2 Address policies

P.CCC4 is a **nine-byte write**. Byte 0 is 01 or 02. Bytes 1–6 are the peer address in reverse display order, then PID u16 at 7. The t1 RN panel sometimes supplies PID zero. Do not infer a universal wildcard. The older seven-byte MPK pattern cannot satisfy this image's nine-byte check. Never substitute a Web Bluetooth ID.

| PID relationship | 01 | 02 |
|---|---|---|
| In S.CCD3 | Add/update an ordinary allow entry | Record an explicit block |
| Outside S.CCD3 | Add/update an explicit allow | Remove the address entry |

P.CCC5 is a **notification export**. Subscribe to trigger enumeration. Each regular notification has nine bytes, total at 0, zero-based ordinal at 1, reversed address at 2…7 and exported marker at 8. Total zero is terminal and the remaining bytes have no meaning. Otherwise require a stable total ≤32, ordinal less than total and all ordinals present. Marker `64` (100 decimal) selects the allow list in t1 RN lines 1353–1357. `00` selects the block list. Preserve unknown markers as unknown. Neither marker establishes current connectivity.

A final ordinal with holes is incomplete. Report a changed total, ambiguous duplicates or timeout. Restart by stopping and subscribing anew. Untouched, deleted and live physical slots differ. The 32-slot layout does not guarantee 32 usable additions. Evidence includes t1 VA 07FC780E, 07FC77EC, 07FCA0AE, 07FC77C6 and 07FC7330.

### 7.3 Peer-only interaction

1. For a provisioned peer, P.CCC6 has PID u16 at 0, length L at 2 and exactly L owner bytes at 3 using the S.CCD2 convention. Limit to the owner's 12-byte representation. Confirm matching ownership and an authorized identity before attempting a peer procedure. A browser often lacks the required stable identity. Expose that condition as unavailable.
2. The firmware checks owner presence and match, then membership and link address. A listed PID is denied on an explicit block. An unlisted PID needs a matching ordinary allow entry. Success selects peer state 2. Read P.CCC1 for the result. The backing value is 20 bytes. A refreshed six-byte all-FE result indicates failure. A successful six-byte value comes from a platform call. Do not infer the identity of those bytes or infer success from an unchanged startup buffer.
3. P.CCC2 accepts a six-byte countdown. Byte 0 equal to zero sets the internal option to 1. Other values clear it. The physical effect is unverified. Byte 1 equal to 1 runs, other values stop. Bytes 2–5 are individual decimal digits for minute tens, minute units, second tens, second units. Enforce 00…59 for each pair. Example `00 01 00 02 03 00` requests 02:30. The timer uses 60 × minutes + seconds. The two-byte notification carries binary minutes then seconds. The example yields fields 02 and 1E at initialization. The getter 07FCAF36 returns the two state bytes populated by 07FCAF0A. The sender at 07FC7E86 and 07FC7EFC copies them in order. Verify publication cadence and terminal behavior on the device.
4. P.CCC3 forwards display data only in peer state 2. The application copies at most 13 bytes and refreshes the display. There is no qualified glyph map. Disable free-form writing. A peer inactivity path exists. Do not depend on a precise tick duration.

Evidence includes 07FC7AF2 → 07FC79AC, 07FC78D6 → 07FCAF0A, 07FC7B3C and 07FC78AE → 07FCB05E. The physical pairing trigger, the success identifier and the display encoding remain acceptance gates.

## 8. Mi service, identity and t1 login

### 8.1 Integration boundary

Implement two separate profiles. **M.0010 is not interchangeable across them.** t1 uses W and replies on M.0001. Telink uses C and N on M.0010 with framed messages on M.0019. The sensor S service carries its own ordinary application data. No Mi wrapper was identified in the S sensor parsers. Test OS security and live application access on each unit. Never treat an access failure as permission to replace a binding.

For accounts, require a trusted integration selected by the product owner. The following defines an interface between the frontend and that integration. It does not assert that Xiaomi exposes a public web endpoint.

| Operation | Inputs | Required output and failure handling |
|---|---|---|
| `authorize` | User session, action, model, build and device association | Expiring authorization tied to the unit. Fail closed on identity conflict |
| `openLogin` | Authorization and family | Isolated proof/session provider for the owner's existing 12-byte token, or `NO_BINDING`. Never infer a token from the firmware |
| `beginEnrollment` | Approved new-device action and identity | Transaction ID, correct family, approved address and OOB requirements, broker handling for legacy provisioning |
| `resolveDeviceId` | Transaction, capability response and any already assigned DID | Verified fixed-width device identity matched to the account, or explicit refusal |
| `confirmBinding` | Transaction and validated device response | Authoritative account decision. Send a positive binding result only after acceptance |
| `finish / abort` | Device outcome and transaction | Persist new material only after matching completion, or reconcile partial state. Never silently overwrite an existing binding |

Use an opaque credential handle where possible. Keep secrets outside page storage, analytics, error payloads and crash reports. Do not use the application session as proof of cloud ownership. If the broker or required OOB input is unavailable, show the missing prerequisite. An offline mock can exercise the interface. It cannot certify account operations.

### 8.2 t1 existing-owner session

M.0001 exchanges challenge traffic. M.0002 is a two-byte product field. M.0004 is a version value with a ten-byte ceiling. M.0005 is a 20-byte write/notify template with no established role in this flow. M.0013 carries a protected 20-byte device ID. M.0014 is a protected 12-byte beacon-related field. Do not subscribe to similarly sized endpoints by trial.

The legacy client uses RC4 with a fresh state for each field and no discarded prefix. Isolate this legacy operation in the approved compatibility provider. Do not reuse it for new application data. Prepare credentials before connecting. The device's connection timer is about 10 s and Android also has 15 s stage timers. At 07FCD73E the expiry callback sets local state to 1 via 07FCEE48 and posts local event 2 or 3 via 07FC841A. It contains no direct disconnect. Subsequent behavior depends on event handling. A late or missing event requires a fresh authorized connection.

| Step | Operation | Accepted result |
|---|---|---|
| 1 | Arm M.0001 notifications. W M.0010 with `00 BC 43 CD` | One four-byte challenge on M.0001 |
| 2 | Apply the field transform with the existing token T to obtain four challenge bytes R. Make a copy K of T and XOR R into K[0…3] only | Bytes 4…11 of K remain unchanged. Retain original T |
| 3 | W M.0001 with the transform under K of `09 AC BF 93` | Four-byte notification. Verify against the transform under K of `C9 58 9A 36` |
| 4 | On successful comparison read M.0004 if required | Apply the original token transform for version text. Validate the result and end the session on unexpected data |

Reject wrong lengths, failed comparison, missing notifications and out-of-state traffic. The MPK, the RN bridge and link establishment do not replace proof verification. Keep Android errors −31 malformed data, −10 confirmation mismatch and −7 timeout local. Revoke the session on disconnect.

### 8.3 t1 provisioning boundary

The provisioning path is distinct from login. The firmware dispatcher at 07FD0568 selects control, exchange and DID events. 07FCDD34 expects the initial 12-byte exchange **from the central**. Its reply uses the same characteristic. The Android address converter at classes13 code item 55777C writes displayed octets in reverse order. The two native mixer exports at BC0 and DC0 and the firmware routines 07FCED9E/07FCEDDC use platform address and product metadata. That address must come from the approved pairing process.

Delegate the binding decision and binding material to the trusted integration. Implement the transport as a transaction with these states. The central must not reconstruct enrollment by treating an existing login failure as a new device.

| State | Controller contract |
|---|---|
| Owner approved | Subscribe M.0001, submit provider's four-byte enrollment command on M.0010 |
| Exchange | W M.0001 with provider's 12-byte offer, receive 12-byte reply, require provider validation, then W the four-byte confirmation on M.0001 |
| Identity | Read M.0013 (producer 07FCD65C). Forward its 20 encrypted bytes for identity reconciliation. Write a new 20-byte field there only if required and explicitly issued for this transaction |
| Binding decision | Wait for provider decision, forward its four-byte protected result on M.0010. Neither a BLE write response nor a DID prefix establishes server acceptance |
| Reconciliation | Check account result, obtain a fresh authorized login and verify identity. Do not export the beacon field or raw token |

The provider owns all enrollment-specific opaque bytes. No cloud binding endpoint or account issuance contract is established here. A standalone browser cannot complete this step with device discovery alone. This boundary also applies to account recovery and ownership transfer.

### 8.4 Telink routing

The o2/t8 global routers 17428/18034 handle writes even when the attribute table shows a null or trivial direct callback. Registration at 17178/17D84 modifies permission bit 10 hex. The predicted value permission becomes 03 on M.0004, 0010, 0019, 001A, 001B and 001C. It remains 13 on 0017/0018. A declaration, an initial permission pointer and an application gate express different conditions. At 17538 and adjacent branches protected routes compare session state to 1. M.0017/18 and 001A/B require login. M.0010/19 carry the establishment procedure. M.001C is a separate system path. M.0004 has up to 20 runtime bytes. Preserve them if the representation is not recognized.

The shared ATT path checks a custom callback before ordinary length enforcement. A default stored write can report ATT 0D. Some declared lengths therefore differ from procedure sizes. Only implement the exact forms specified here. Never probe with oversized or partial writes to find a limit.

## 9. Telink reliable transfers

### 9.1 Envelope

Use one transfer state per M.0019 (standard auth), M.0018 (update data), M.001A (spec request) and M.001B (spec reply). Both directions need notifications for acknowledgments. The central writes commands without response to the same characteristic that delivers the notification. M.0010 control, M.0017 update control, M.001C system and T data have separate formats.

Start each connection with data capacity D = 18 and one missing-sequence slot. A default full frame is 20 bytes including the u16 sequence. Logical payloads are nonempty. Sequence 0 introduces control, positive sequence numbers carry data. Do not negotiate higher values just because the platform supports a large write.

| Prefix or complete frame | Body and meaning |
|---|---|
| `00 00 00 tt NN NN` | Segmented start, exactly 6 bytes. tt is content type. N is u16 number of frames, ceil(logical bytes / D) |
| `00 00 01 ss` | Segmented receiver status. 00 complete, 01 ready, 02 busy, 03 timeout, 04 cancel or capacity rejection, 05 missing |
| `00 00 01 05` | Append one or more u16 sequence numbers. Each must be 1…N, unique and within the negotiated list limit |
| `ss ss`, nonzero u16 | Data at offset (sequence − 1) × D. Every non-final frame has D bytes, final has 1…D |
| `00 00 02 tt` | Single command. Append 1…D−2 data bytes. Sender uses this shortcut only for an eligible negotiated channel |
| `00 00 03 ss` | Single acknowledgment. 00 success, 02 busy, 04 reject |
| `00 00 04 sub` | Management offer or probe |
| `00 00 05 sub` | Management reply or probe echo |

Types 00 generic data, 03 public key, 0A app proof, 0B app random, 0C device proof, 0D device random. These are hex. Validate type using the current procedure and direction. The idle masks FFE9 segmented and FF79 single are wider than the supported application vocabulary. Do not enable an operation solely from a mask.

### 9.2 Sender and receiver

**Sending.** Subscribe before use. Construct the complete logical object including any session protection, calculate N, reject N outside 1…65535 or the procedure limit. At defaults use segmented transfer even for a 16-byte random. Send start, wait for READY, write each numbered block serially under browser backpressure, and wait for SUCCESS. Store the exact framed bytes through completion. On LOST retransmit only requested sequences from that same buffer. Never re-encrypt a fragment or allocate a new session counter on a transport retry. Treat conflicting starts, other negative statuses and malformed requests as failure. Do not start a new message until its predecessor completes.

**Receiving.** Arm the expected type and size before the request that can generate a reply. Before allocating, bound N by the maximum allowed logical length. Examples are 64 for public keys, 32 for proofs, 16 for randoms, 24 for version-one device information or a protected DID, 514 for the standard update slice. Check N against the permitted lengths. Reply READY immediately. Maintain a presence bitmap, final length and buffer. Validate every sequence and slice length before writing. Accept identical repeats. A different payload at an existing sequence is a conflict. No byte value, including A5, can substitute for a presence bit.

For complete, well-formed transfers send SUCCESS on that endpoint and deliver exactly the assembled bytes once. Queue the next expected type before the ACK if the peer can send immediately. On a final frame with holes or a pause, send LOST for the first missing sequences, bounded by slots and floor((D−2)/2). Allow three bounded repair rounds. Use a single ACK for an eligible single command. A transport ACK cannot stand in for a successful login, update result or authenticated message. The browser must yield promptly for replies. Abort on prolonged background suspension.

**Timing and examples.** The receive side in firmware uses approximately 400 ms gap timers. Android channel stages use about 6 s. Use a short no-progress repair timer near 400 ms, a 6 s stage deadline and an overall procedure deadline. A 64-byte public key starts `00 00 00 03 04 00`. Receiver replies `00 00 01 01`. Data frames start `01 00` through `04 00` and contain 18, 18, 18 and 10 bytes. A missing second frame requests `00 00 01 05 02 00`. Completion is `00 00 01 00`.

### 9.3 Negotiation and checksums

Optional M.0010 control A4 starts management on M.0019. A typical offer is `00 00 04 00 06 7F`, slots 6 and D 127. Reply `00 00 05 00 slots D` using minima bounded by tested capacity. The following `00 00 04 01` probe has a repeated candidate-size byte body of D−2 bytes. Return `00 00 05 01` with the same body only after checking the length and pattern. On incomplete probe assume no increase and reset the channel to defaults or reconnect. Treat the negotiated capacity as connection-wide. The conservative browser profile skips A4.

Android classes13 code items 2A65B8 and 26CD84 return false for the standard-auth and update managers' extra transfer CRC. Append **no RXFER checksum** to 0019 or 0018. Optional generic-channel CRC32, the t1 image XOR, image CRC, staging checksum and authenticated tag are separate mechanisms. Require explicit channel evidence before using a generic CRC mode. No additional channel CRC is established for the protected spec profile.

**Evidence.** o2/t8 RXFER ingress 1AC3C/1B848, receive 1AEF8/1BB04, send 1B380/1BF8C, ACK 1AA74/1B680 and placement 1AB54/1B760. The Android side includes classes14 wt1, classes13 ff2 at 20EECC and classes8 zze at 255E64. Response timing on a particular browser and OS still requires testing.

## 10. Telink standard authentication

### 10.1 States and control words

Active account authorization is a prerequisite for protected work. Create a single foreground procedure on a fresh connection. Arm M.0019 then M.0010, enable notifications on both, and prepare for an early status on either. A controller start or reply on M.0010 is a **four-byte little-endian word**. The table gives the low byte. Send the upper three bytes zero for the baseline, so 24 means `24 00 00 00`. Capability-selected enrollment parameters are distinct from login. Do not run A2, A4, enrollment and login concurrently.

| Code | Direction and interpretation | Controller action |
|---|---|---|
| A2 | Central asks for device information | Receive type 00 on M.0019 |
| A4 | Central requests optional link negotiation | Use only the tested management procedure |
| 15 | Start an approved enrollment | Select the authorized capability branch. Baseline high bytes zero |
| 13 / 14 | Central binding acceptance / rejection | Account decision only, never a login response |
| 11 / 12 | Device registration success / failure | Reconcile with account status. Do not treat registration as an active login |
| 24 | Existing-token login | Start the random exchange below |
| 21 | Device login success | Accept only after verifying the device proof and sending the client proof |
| 22 / 23 | Failure | Android maps both to −52. Firmware explicitly has a 23 failure path. Preserve stage and status |
| E0 | Login unavailable, strongest indication is missing registration | Check binding independently. Android −16 |
| E1 | Already registered or registration precondition | Stop and reconcile with the account. Reachability depends on configuration |
| E2 | Redundant or conflicting login state | Android −53 requests renewed login. Do not assume access. Disconnect and reconcile |
| E3 | Registration precondition or unsupported OOB selection | Fail closed. Do not silently downgrade |

Firmware control dispatchers 15B98/167A4 and procedure code 15C04/16810 are serialized. Internal busy result 11 **decimal** and internal restore/delete events are separate from hex 11 registration success. In the o2 login code, 16638 loads E2, 16674 loads 23 and 16804 loads E0 before control publication. Names for those failure causes have lower confidence than the status values. Log direction, phase and raw public status, with no secret material. Use about 15 s as a login deadline and a 30 s device procedure budget as an upper planning bound. A 6 s channel timeout is separate. Android local errors include −27 subscribe, −28 write, −55 registration timeout and −7 login timeout.

### 10.2 Login using the authorized token

Use fresh 16-byte cryptographic randoms, raw bytes throughout and an isolated authorized key provider. The 12-byte token T is the registered device's token. A bind key, owner UID, device ID or platform identifier cannot substitute. Require non-exportable or provider-managed long-term material where supported.

| Step | Direction | Operation and exact length |
|---|---|---|
| 1 | App → device | M.0010 word 24. Abort on a negative control |
| 2 | App → device | M.0019 type 0B, app random A, 16 bytes. Default start `00 00 00 0B 01 00` |
| 3 | Device → app | Type 0D, device random D, 16 bytes. Finish its transport acknowledgment |
| 4 | Local | Derive 64 bytes as below. Arm the proof receiver immediately. Random and proof may be adjacent |
| 5 | Device → app | Type 0C, 32-byte HMAC-SHA256 with device key over D followed by A. Authenticate with a verified provider comparison |
| 6 | App → device | Only after successful verification, type 0A, 32-byte HMAC-SHA256 with app key over A followed by D |
| 7 | Device → app | M.0010 word 21. Require this and completed proofs before entering the protected session. Expire the context on any failure |

Derive K using HKDF-SHA256 as in RFC 5869 (B8). Input key material T, salt A concatenated with D, info exactly ASCII `mible-login-info` without terminator, output 64 bytes. Byte slices below use an exclusive upper bound.

| Slice | Meaning |
|---|---|
| K[0,16) | Device-to-app key |
| K[16,32) | App-to-device key |
| K[32,36) | Device IV prefix |
| K[36,40) | App IV prefix |
| K[40,64) | No assigned controller use |

**Direction check.** o2 15FB2 receives 0B. 16074 sends 0D, 160A4 sends 0C and 160D8 waits for 0A. t8 16C80, 16CB0, 16CE4 and 16D50 agree. APK classes13 502694 constructs the login schedule, verifies the device confirmation and then signals an app confirmation. The device-first order is required. Retransmitting an alternative order on an active session is prohibited by this controller contract.

### 10.3 Authorized enrollment and device identity

Before enrollment, obtain account authorization under §8. A2 returns a type-00 device-information message with little-endian u16 version at 0 and u16 capability mask at 2. Version 1 in these images has 4 bytes or 24 with a 20-byte device identity. Store the original 20 bytes exactly. Client display conversions, including reversing bytes for some older versions, are separate from identity verification. Later versions in generic client branches are outside this build profile.

The low capability nibble is input and the next nibble is output. At configuration +10 the two analyzed images store zero. Accept the no-OOB mode only for an authorized new-unit transaction with matching live capabilities. A nonzero unexpected mask, changed identity, a required certificate flow or an unrecognized version halts this procedure. The approval and final identity must come from the authorized account integration. Do not create a device ID from the Bluetooth name.

1. For the permitted baseline the enrollment transaction uses M.0010 word 15 and M.0019 type 03 public key exchange, app first, device second. Each public key is a P-256 X coordinate followed by Y, exactly 32 big-endian bytes each, retaining leading zeros. For a Web Crypto raw uncompressed point, add the single 04 prefix on import and remove it on export. Use a fresh private key for every attempt, validate the peer point through a vetted library, and derive the fixed-width 32-byte ECDH secret S.
2. For the no-OOB branch O is sixteen zero bytes. A qualified OOB branch uses exactly 16 approved bytes instead. The generic Android connector supports a QR output mode. The conditional sequence after public keys is device confirmation 0C, app confirmation 0A, device random 0D, app random 0B. Proofs are full HMAC-SHA256 keyed by S over the corresponding 16-byte random followed by O. Verify the device proof when the device random arrives. Do not continue on mismatch. Neither sample establishes that such a nonzero mode can be used in deployment.
3. Use HKDF-SHA256 with input S, salt O, ASCII `mible-setup-info` and length 64. The token is [0,12), the binding field is [12,28), and the DID protection key is [28,44). Leave [44,64) unused. Keep setup, login and data keys separate.
4. The account-issued DID is a 20-byte field. For a shorter approved byte string the Android fixed-width helper copies from the end, padding the **left** with zeros. Reject oversize or conflicting data. Protect these 20 bytes with AES-128-CCM, 12-byte nonce `10 11 12 13 14 15 16 17 18 19 1A 1B`, AAD ASCII `devID`, four-byte tag. This nonce belongs only to a single setup operation with fresh key material. The M.0019 type 00 object has 24 bytes, ciphertext followed by tag.
5. Complete the broker's real account-binding decision. Honor any additional account verification steps before signaling the decision via 13 or 14. Wait for 11 or report failure. Keep staged state separate until the broker and device agree. Reconcile a lost final response with the account. Do not start a second registration to recover. Confirm with a new login.

**Evidence.** The capability and control paths are present in the two firmware builds. In o2 15CFC/15D60 process the keys. 168F6 emits type 0C on the optional branch, 16528, 1655A and 1658E operate on 0A, 0D and 0B. 169B2/175BE are associated with the protected DID. The setup and login labels occur at 1FF38 and 20554 on o2, 2121C and 21838 on t8. Android classes13 503360, 5034DC, 502FAC and 503CF8 establish the constants, confirmation ordering, nonce, AAD and setup slices. Classes5 1FD3A4 establishes the short-field padding direction. Production provisioning requires an authorized account provider and a matched enrollment trace.

## 11. Protected data and system channels

### 11.1 Directional session envelope

Install a session only on completed login. For each direction keep a private 32-bit counter, key and four-byte IV prefix from §10. Use a single serialized session context across protected endpoints in that direction. Encryption uses AES-128-CCM with a 12-byte nonce, L = 3, four-byte authentication tag and empty AAD. This is distinct from the DID setup operation.

| Region | Representation |
|---|---|
| Nonce, local only | Direction IV[4], four zero bytes, full u32 counter LE |
| Wire 0…1 | Low 16 bits of the same counter, little endian |
| Wire 2…n+1 | Ciphertext for n plaintext bytes |
| Wire n+2…n+5 | Four-byte tag |

Firmware 1A6B4 installs state. 1A70C/1B318 sends with the device key and pre-increments to 1. 1A808/1B414 receives with the app key. The controller starts outgoing at 1 as a conservative policy. The first counter used by the host is unresolved. Verify that policy on a provisioned test unit. Never reuse a reserved counter on an uncertain send, change keys on reconnect, and require a fresh login before exhaustion. For initial qualification reauthenticate before 32,768 protected sends in a direction, avoiding a known disagreement between client and device about counter extension.

For receive, combine the last accepted upper word with the received low word. A previous low ≥8000 hex and a new low <8000 hex indicates an upper-word increment. Reject unexpected regression, repeated values, overflows and unverifiable discontinuities. Authenticate before delivering plaintext or advancing the accepted counter. End the session on tag failure. Do not use a zero counter as a recovery mechanism. A transport retransmission repeats the saved ciphertext, never a changed plaintext under an old nonce.

Use a maintained CCM implementation or authorized provider. Portable SubtleCrypto encryption does not expose an AES-CCM selection (B6). AES-GCM is incompatible. Test the tag length, nonce order, empty AAD and failure behavior independently. The example vectors use synthetic inputs only.

### 11.2 StdIO T.0101 and T.0102

Enable notifications on T.0102, then send one complete session envelope via T.0101 as a command. For a 20-byte value the plaintext ceiling is 14. No RXFER header. A descriptor beside T.0101 does not imply a notify property. The application path in o2 runs 177AC → 1771C → 1A808 and a logging/echo path around 3D6C → 179C8. Treat a returned authenticated echo as a diagnostic only. No additional command vocabulary or fragmentation contract has been established.

### 11.3 Mi specification transport

Profile the spec channel separately from sensor telemetry. Subscribe M.001A and M.001B. A request is constructed as plaintext, protected once with the session envelope, then segmented as RXFER type 00 on M.001A. Receive its transport ACKs there. Reassemble a reply or event from M.001B, return its ACKs there, authenticate, then parse the plaintext. The backing table reports 10 bytes on 001A/B/C while the application supports larger logical values. Gate the spec feature on measured delivery of the required frames.

Header at 0 is u16 = (version shifted left 12) plus total plaintext length, including header. Use version 2. At 2 is u16 transaction ID, at 4 a u8 opcode. Require the low 12 bits to match the received length. Reject lengths <5. Allocate an unused transaction ID and correlate by epoch, transaction and response opcode. A test exchange with TID 1 has plaintext `05 20 01 00 F0`. Require the same ID and F0 on return. This logical test vector must still be protected and framed.

| Opcode | Body after offset 5 |
|---|---|
| 00 set | u8 count, repeat SIID u8, PIID u16, packed type/length u16, value |
| 01 set result | u8 count, repeat SIID u8, PIID u16, status u16 |
| 02 get | u8 count, repeat SIID u8 and PIID u16 |
| 03 get result | u8 count, repeat SIID u8, PIID u16, status u16. Success adds packed type/length and value |
| 04 changed | Set-style values. Treat as an event |
| 05 action | Generic client envelope uses SIID u8, action ID u8, count u8 and property arguments. Action-specific bodies require separate qualification |
| 06 action result | Status and optional outputs. Preserve raw body if unqualified |
| 07 event | Generic event vocabulary only. No per-event device contract demonstrated here |
| F0 | Protocol exchange, empty body |

For set records, bits 15…12 encode type. Firmware at o2 1BF22/1BF24 explicitly isolates **ten low bits** when advancing over the value. Emit bits 10–11 zero and reject unsupported extensions. The common client type codes in decimal are 0 bool, 1 u8, 2 i8, 3 u16, 4 i16, 5 u32, 6 i32, 7 u64, 8 i64, 9 IEEE float32, 10 string. Enforce the width for each fixed scalar, maintain 64-bit precision and bound every value by the remaining body. Preserve unsigned status bits and optionally display the corresponding signed i16. Require complete consumption. Do not assume that every client-defined type or command is implemented by this device.

| Build | What the application actually returns |
|---|---|
| o2 | Getter DE78 loads float bits `445E3852`, approximately 888.88. This fixed value is unsuitable for real measurements |
| t8 | E838 switches by service and property. Decimal (2,1003) routes to battery, (3,1001) to temperature in tenths converted to float, (3,1002) to u8 RH. Fallback values include 27.0 and 50. A plausible result alone cannot prove freshness |
| Both | Set DB78/E538 and action DB4C/E50C can return success without a demonstrated physical change. Prefer S for measurements and configuration |

### 11.4 System M.001C

Subscribe before a one-byte command. No spec header and no transfer wrapper. Response starts selector u8 then data length u8. Require the length and selector to agree with the request.

| Request | Successful reply |
|---|---|
| `00` | `00 01 02` |
| `02` | `02 0A` then ten ASCII build bytes, `2.0.1_0060` or `2.0.1_0021` |

Do not probe other selectors. Selector 01 has a distinct internal path. Preserve an FF error with its raw length and fail the transaction. No dependable selector echo is established for errors. A local response capacity of 17 does not establish support for all such sizes. See o2/t8 DBC4/E584 and o2 173D0/17604.

## 12. Firmware servicing

### 12.1 Release controls for both families

A production panel MUST separate inspection, package validation, transfer, device validation, activation and confirmed boot. Only a device reporting the intended running build after rediscovery can be shown as updated. Do not offer arbitrary file upload or a firmware console. Require owner and service authorization, an approved release catalog, exact hardware and build compatibility, an independent package digest, rollback policy, tested power criteria, a stable foreground link and a proven recovery procedure. Pause routine writes, timers and history work. Keep the browser foregrounded. Treat a tab crash or a lost final acknowledgment as an indeterminate outcome. Neither family has a qualified browser recovery procedure established by this specification.

**Checksums serve different purposes.** When this document says standard CRC32 it means reflected IEEE with polynomial EDB88320, all-ones starting register and final complement. Store u32 values in little endian. CRC and XOR can detect transfer mistakes but cannot authorize a release. A product must use independently trusted update metadata. Verify digital signatures with maintained libraries and an independently selected trust anchor. Reject malformed counts, bounds, DER, trailing garbage, model mismatch and unknown critical metadata.

### 12.2 t1 Dialog SUOTA

Names prefixed U refer to the Role column in the U matrix of §3. The relative service positions in §3 are part of the dynamic FEF5 template. Do not assume a fixed base. U.VERSION reads one byte, expected 0D. U.PATCH_SIZE is `42c3dfdd-77be-4d9c-8454-8f875267fb3b`. U.MTU is `b7de1eea-823d-43bb-a3af-c4903dfce23c`. At 07FC2B08 the initializer sets relative 15 to 13 decimal and relative 17 to **244**. In 07FC30EE, relative 19 branches to 07FC317A, which obtains a two-byte per-connection quantity from ROM. The latter's MTU interpretation is a strong inference. Verify it on a link with known parameters. Do not use its value as the browser's negotiated-write guarantee.

| t1 image offset | Analyzed chameleon_plus.img |
|---|---|
| 0 | Signature `70 51` then `AA FF` in the sample |
| 4 | u32 payload length 70,556. Demand exact total 64 + length |
| 8 | u32 standard CRC32 `0AA68EC9` over payload only, independently recomputed |
| 12 | 16-byte version field beginning ASCII `0097`. Preserve original bytes |
| 28 | u32 image timestamp field, sample bytes `70 58 6D 60` |
| 32…63 | Flags and reserved bytes. No transformation for this sample |

Transfer the original **64-byte header and full payload**, then append exactly one byte equal to XOR of the complete file. This sample has 70,620 file bytes and suffix `FE`, hence 70,621 stream bytes and a final running XOR of zero. Do not remove the header or recompute it. The file carries no separately verified vendor signature in this review. A trusted release manifest is required. The application sees the header and XOR. The bootloader's independent validation is unknown.

| Phase | Central action | Expected response |
|---|---|---|
| Prepare | Resolve U. Subscribe STATUS. Read capabilities when exposed. Reject unexpected mode or version | STATUS is a one-byte notification |
| Start | W MEM_DEV `00 00 00 13`, interpreted as a u32 with operation in byte 3 | Wait for 10. Use automatic bank policy. Do not override wiring |
| Length | W PATCH_LEN with nonzero u16 data count, e.g. `14 00` for 20 | Await write response. No independent success notification expected |
| Block | Send **one** PATCH_DATA command of precisely that length, preferring C as in RN. Keep at most one block outstanding | Wait for 02. Only then advance confirmed offset. Repeat length if changed |
| Final short block | Set its exact length and send the remaining bytes, including the XOR suffix | Wait for 02 |
| Finalize | W MEM_DEV `00 00 00 FE` | Require a fresh 02 after this write. 04 means checksum failure |
| Activate | Only after final success and approval, W MEM_DEV `00 00 00 FD` | Expect disconnect. Reconnect and read version |
| Cancel | If the active session is known, the profile defines MEM_DEV `00 00 00 FF` | 03 exit. An interrupted installation still requires inspection |

The RN path uses 20 bytes on Android and 155 on iOS. At a 20-byte payload the sample stream takes 3,531 full writes and one final byte. At 155 it takes 455 full writes and 96 final bytes. Stay within the discovered property, tested transport limit, patch-size field and 244-byte table limit. Keep 20 as the conservative baseline. The internal 512-byte buffer is a separate capacity. MEM_INFO is a four-byte state value. GPIO_MAP is a four-byte platform parameter. Record both if readable. Do not derive wiring, an absolute offset or safe resume from them.

**Why one write per block.** At 07FC4654 incoming bytes accumulate in a 512-byte buffer. At 07FC4690–4696 the firmware compares PATCH_LEN with the length of the **current write** before the XOR loop and processing call. 07FC435A waits for 64 bytes before parsing the complete header. These facts are compatible. A 64-byte header can span several individually acknowledged blocks. Multiple writes within one announced block are not qualified. A lost 02 is ambiguous because it has no block ID. Stop, reconcile and use a controlled restart. There is no proven arbitrary resume command.

**Bank policy.** 07FC421A validates the low selector up to 2 and saves it at state +17. 07FC41DA clears the working field at +4 and sets the active mode. Header validation also reads bank metadata from flash. These facts do not guarantee which physical bank will boot. Use the panel's zero selector. Do not expose manual bank switching.

| Status | Interpret at current phase |
|---|---|
| 02, 03, 04 | Block or finalize accepted, requested exit, XOR failure |
| 05, 06, 07, 08 | Length error, storage or size failure, overflow, invalid mode or command |
| 10, 11, 12, 13 | Started, invalid bank, bad image magic, invalid size |
| 14, 15, 16 | Invalid product header, duplicate version/timestamp, flash read error |

Reject a status in the wrong phase. As policy use 10 s per start/block and an explicit longer finalization deadline on tested hardware. The t1 panel writes start, data, end and reboot at lines 10668, 10724, 10738 and 10745. MPK FileUtil.initBlocksSuota and the firmware reinforce the separate file, block and acknowledgment layers.

### 12.3 Telink package preflight

The configured staging area is 0x4A000 through 0x7E7FF inclusive, 215,040 bytes, for both builds. The configuration at o2/t8 file 2391C/24BF4 contains PID +8, capability mask +10, transfer capacity byte +14 and unaligned u32 staging base +15 and capacity +19. Validate the **complete** package size. No host operation needs a flash address.

| Source | Identity and local checks |
|---|---|
| o2 raw | 146,020 bytes. `KNLT` at +8. u32 size at +24. Last u32 `B5015A1F` equals bitwise complement of standard CRC32 over all earlier bytes. No signed o2 package was analyzed |
| t8 raw | 150,852 bytes, same header conventions. Tail u32 `01556069` matches the complemented CRC check |
| t8 signed | 152,197 bytes. The raw 150,852-byte prefix is identical to the analyzed t8 raw file. Only the complete signed form is an update candidate for this profile |

The following intervals are half-open file offsets in decimal. The signed t8 sample is the positive validation fixture. Do not hard-code certificate or DER signature sizes into a general parser.

| File interval | Bytes | Interpretation |
|---|---|---|
| [0,150852) | 150852 | t8 raw image |
| [150852,150928) | 76 | Signed metadata including the marker |
| [150928,151515) | 587 | Intermediate PEM certificate |
| [151515,152126) | 611 | Leaf PEM certificate |
| [152126,152197) | 71 | DER ECDSA signature |

Start at the declared raw image length, check bounds, then verify relative metadata fields. The signature covers **all bytes [0,150928)** including the last four metadata bytes. SHA-256 of this signed span is `a8622e4188a8141588e1c53a747e97295ca99ac674392514c00139fc6fe4ef07`.

| Relative offset | Encoding | Sample and requirement |
|---|---|---|
| 0 | 16 bytes | `00 00 00 00 4D 49 EF 54 46 4F 54 41 82 56 26 47` |
| 16 | u16 | 76, metadata length including marker. Require a bounded supported layout |
| 18 | u16 | 2542 hex. Match the allowed product |
| 20 | u32 | 150852. Must agree with marker position and raw header |
| 24 | u16 | 1198 bytes of certificate text. At t8 1DF66–1DF6C and 1E02C–1E032 the parser combines only bytes +24 and +25 |
| 26 | Two bytes | `00 00` reserved or flags. Unknown meanings must not extend the certificate length |
| 28 | TLVs | Type u8, length u8, value. Stop before the last four bytes of metadata |
| 72 | Four bytes | `23 1A F9 34`, numeric LE `34F91A23`. Matches reflected CRC32 with raw register start zero and no final complement over [0,150924). One sample cannot establish a general validation rule |

TLVs in sample order are 01 length 5, bytes `02 00 01 15 00` for 2.0.1 build 21, 04 length 23 ASCII `miaomiaoce.sensor_ht.t8`, 06 length 1 value 00, 03 length 1 value 01 and 05 length 4 PID `42 25 00 00`. Reject conflicting model or product information. Preserve unknown flags for review. Require the exact certificate span, parse the chain and one complete DER signature, and reject excess bytes. Web Crypto ECDSA verification expects its own fixed-width signature representation (B7). Use a validated DER decoder or a verifier accepting DER directly. Do not confuse the 71-byte sample encoding with a universal P-256 signature length.

**Trust result.** The APK root at `assets/MijiaRootCert.der` has SHA-256 `0efa59bd969170149136a494c735d2fabad3bddf28345c0d3435e9b337be8bbe`. Its P-256 point matches the 64 raw coordinate bytes at 20E50/22134. OpenSSL validated the sample chain at the review date. The public key verifies the intermediate, the intermediate verifies the leaf, and the leaf verifies the image signature using ECDSA-SHA256. A one-byte mutation failed verification. A strict Python X.509 parser rejected the APK root's algorithm encoding. OpenSSL parsed the original root and exported its public key, which was also compared independently. Do not weaken the production certificate policy. Require a reviewed trust store, validity and purpose checks and an independently provisioned pin. This verifies sample integrity and origin within that chain. It cannot establish on-device acceptance, revocation status or safe rollback.

### 12.4 Telink update control M.0017

Require successful standard login. Subscribe to M.0017 and M.0018 before sending. Keep one command or fragment outstanding. W control requests are `op:u16, size:u8, body[size]`. Require exactly 3 + size bytes. Notifications are `event:u8, size:u8, body[size]`. The event builder accepts up to ten body bytes. Require exact lengths and current procedure correlation.

| Event | Body |
|---|---|
| 01 command result | op u16, status u8, then operation data. Check the echoed op |
| 02 fragment result | status u8, index u16. Check the one-based index |

| Op | Request body | Success data and transition | o2 / t8 handler |
|---|---|---|---|
| 1 | Empty | Protocol version u16 = 4. Reset transfer state and start worker | 18536 / 19142 |
| 2 | Empty | Fragment capacity u16, normally 512. Enter receiving state | 18496 / 190A2 |
| 3 | Empty | Last committed fragment u16, rolling CRC32 u32. Reconcile resume state | 18430 / 1903C |
| 4 | u32 delay in seconds | Verification and scheduling, asynchronous final result. Clears saved progress | 1841C / 19028 |
| 7 | Single policy byte | Application-specific result. Vocabulary unverified, leave disabled | 183E2 / 18FEE |
| 0, 5, 6, >7 | Unsupported | Status 1. Never send a generic APK MCU command | 183BE / 18FCA |

Example request `01 00 00` expects `01 05 01 00 00 04 00`. A 512-byte grant returns `01 05 02 00 00 00 02`. A successful checkpoint result has prefix `01 09 03 00 00` and six data bytes. Fragment 1 completion is `02 03 00 01 00`. An update controller should treat a command timeout, an out-of-phase event and failed device validation as different outcomes.

### 12.5 M.0018 data, resume and activation

1. Validate the package and compare its digest to the approved release manifest **before** entering update mode. Query 1 then 2 then 3. The selected capacity is 512 when D ≤18 and 2048 for the higher-capacity branch. Honor the returned value only within the approved profile. In t8 190B0–190BE and 1921A select the two sizes. A new D changes resume geometry.
2. Form each fragment as **u16 one-based index followed by package bytes**. Use RXFER type 00 on M.0018. No per-fragment channel CRC, no extra session envelope and no SUOTA XOR. The fragment number is independent of the RXFER sequence. Its package offset is (index − 1) × capacity. All full slices have the granted size. The last slice uses the actual remainder.
3. With 512-byte slices, the sample needs **298 fragments**. The first logical object is 514 bytes, N = 29 at D = 18. Its start is `00 00 00 00 1D 00`. The first data frame begins `01 00 01 00` followed by the first 16 image bytes. The final fragment carries 133 image bytes. At 2048 the sample needs 75 fragments, last length 645. Do not pad the file.
4. Wait for both RXFER completion on M.0018 and matching event 02 success on M.0017 before advancing. Buffer an early result while the other half finishes. Track submitted versus confirmed bytes. The worker writes staging data, checks it in 256-byte readback steps and retries internally. A local transport success is insufficient.
5. Firmware checkpoints every fourth fragment in a 16-byte record. Offset 0 is reserved, +2 last index u16, +4 running CRC32, +8 committed byte count u32, +12 reserved. Only the index and CRC are returned by 3. If interrupted, reconnect, authenticate, query again and compare stored device, release digest, fragment size, range and CRC over exactly the local prefix of min(index × capacity, file length) bytes. This is standard CRC32 over package bytes only, excluding fragment numbers. Sample prefix CRC32 after 512 bytes is `16439B30` and after 2048 is `919CCFEE`. Full package CRC32 is `70A59214`.
6. Resume from index + 1 only on an exact match. Up to three confirmed but uncheckpointed fragments may need retransmission. A nonzero checkpoint with no trusted matching local record is a conflict. Do not guess a reset or erase command. Stop for the service recovery path. A reported zero index means start at 1 under an authorized fresh transfer.
7. After all fragment results, request 4 with exactly four delay bytes. The ordinary scheduling field is in seconds. Zero requests immediate switching after verification. D.8 details the scheduler, connection gate and special values. Keep both FFFFFFFE and FFFFFFFF unavailable. Wait for the asynchronous validation result. Use a provisional 20 s control deadline for qualification, with a separate qualified verification budget. Never repeat finalize automatically after losing its result.
8. Mark a successful validation as pending activation. After expected disconnect reconnect, rediscover and verify model and running version. Require a fresh session. If the old version remains or no device appears, report an unresolved installation and follow the authorized recovery plan.

**Status handling.** Zero indicates success. Observed meanings include 1 unsupported, 2 certificate/signature validation failure, 3 parameter error, 5 staging or CRC failure, 6 missing or invalid signature block and 7 transfer failure. Preserve 4, 8 and other unknowns without assigning internal return values to the wire. Android can map 1…8 to −501…−508 and unknown to −599. Record the phase, public code and index. Never send a host error back. Firmware operation tables are at 20B00/21DE4, event builder 17A44/18650, worker 17AE4/186F0 and CRC routine on t8 1A0E8. Missing notifications after a denied operation are not evidence that an ATT error must have been raised.

## 13. Acceptance tests and release record

### 13.1 Offline reference

The ICD is self-contained. The repository includes the reference wire module (`src/wire.mjs`), browser module (`src/lywsd02_ble.mjs`), test fixtures (`tests/golden.json`, `tests/gatt.json` and `tests/vectors.json`) and offline verification harness (`tests/verify.mjs`). From the repository root run `node tests/verify.mjs` with Node 24+. No installation, network, firmware, APK or account is needed for the offline reference suite. The revision 1.2 reference harness performed 489 assertions, including 65 synthetic measurement, setting and cursor examples. The wire module has no Bluetooth access. It illustrates decoding and transfer bookkeeping, leaving permissions, UI, the production queue and cryptographic providers to the implementation.

| Function | Output or responsibility |
|---|---|
| `live(model, bytes)` | [°C, RH, supplyRaw or null]. Attach quality and receipt time in the transport layer |
| `t1Percent(mean)`, `t8Estimate(N,D,B,I)` | Offline reconstruction for D.1 and D.3. The second assumes a populated baseline, rejects invalid windows and returns the internal result code |
| `beacon(bytes)` | D.2 service data only. Handles the illustrated forms. A protected frame yields structural information only. Treat all observations as unverified |
| `rawCrc(bytes)` | D.4 zero-initialized CRC. Use the exact byte range. Excludes the stored word when calculating its value |
| `battery(bytes)`, `unit(model, bytes)` | Validated percentage or display unit code C, F or null. Retain suspect raw bytes outside the helper |
| `counters(model, bytes)`, `calibration(model, bytes)` | Read-only diagnostic fields with u32 counters, raw direction, journal ordinal and opaque bytes |
| `systemReply(model, request, bytes)` | Validate a selected system response against these build profiles |
| `bounds(model, bytes)` | [inclusive latest, retained count, oldest or null] |
| `cursor(index)` | Four-byte request |
| `stream(model, bytes)` | List of [index, UTC, high °C, high RH, low °C, low RH] |
| `snapshot(model, bytes)` | Same single-record shape. Missing t1 low RH is null |
| `collect(model, metadata, limit)` | Isolated snapshot. Call `accept` on each notification and `state` for missing indices, contiguous prefix and records. Discard on cancellation or conflict |
| `clock(model, utc, offsetMinutes)`, `readClock` | UTC write form, or [UTC, offset minutes, mode or null] from read form |
| `limits`, `limitsWrite` | Decode four comfort limits, encode explicit common RH only |
| `segmented`, `assemble` | Encode default segmented transfer or validate fixed-length receive. Maintain timers and role outside these helpers |
| `updateEvent` | Decode the supported Telink update event subset. Match operation and phase outside the parser |

The JSON ledger uses full normalized UUIDs. `identity` is model/service UUID/value UUID, `position` is decimal and `address` is a code or data reference. `kind` separates fixed, template and generated entries. `permission` and `properties` use hex strings. `initial` on a service is its selected UUID, otherwise any documented initial value is represented in hex. The public ledger does not include original firmware backing-byte dumps. Empty initial data means unknown, unavailable or runtime state. Never send a stored initial value as a default. `read` and `write` are anchors for further verification. An entry may have an application handler even when its direct callback is empty.

### 13.2 Golden measurement examples

All values below are synthetic. The test file adds signed endpoints, wrap, negative zones, malformed frames and out-of-order traffic.

| Input or intended setting | Expected result |
|---|---|
| t1 S.CCC1 `0C FE 00` | −5.00 °C, 0% |
| o2 S.CCC1 `C4 09 32 D2 0A` | 25.00 °C, 50%, raw supply 2770 |
| Live `00 80` temperature | −327.68 °C. Preserve value and flag physical implausibility |
| t8 S.CCB7 write for UTC 1700000000 and −210 min | `00 F1 53 65 FD FE` |
| t1 same UTC and +480 min | `00 F1 53 65 08` |
| t8 switch to 12 h | `00 00 00 00 00 00 AA`. No clock update |
| S.CCB9 `00 00 00 00 01 00 00 00` | One record at index 0 |
| CCBC `28 00 00 00 00 F1 53 65 EB 00 41 CC FF 1C` | Index 40, UTC 1700000000, RH 65/28. Telink high 23.5 °C and low −5.2 °C. t1 high 2.35 °C and low −0.52 °C |
| S.CCBA index 2147483648 | `00 00 00 80`. Positive u32 |
| P.CCC5 `01 00 06 05 04 03 02 01 64` | One entry, display address 01:02:03:04:05:06, allow |
| M.001C `02 0A 32 2E 30 2E 31 5F 30 30 32 31` | t8 version `2.0.1_0021` |
| M.0017 `01 09 03 00 00 04 00 EE CF 9C 91` | Operation 3 succeeded, index 4, prefix CRC32 919CCFEE |

### 13.3 Acceptance gates

Record model, exact version, browser, OS, adapter, test time, device epoch and observed results. Capture only authorized traces and sanitize identifiers and key material. Execute against each supported build and target browser/OS. Passing the offline suite does not clear these gates.

| Gate | Exercise | Pass criteria |
|---|---|---|
| G01 discovery | Clean grant, revoked permission, missing optional service, same-name units, unsupported browser | No incorrect model selection or writes. Duplicate instances refused. Exact discovered properties recorded |
| G02 transport | Early notification, disconnect during a read, timeout followed by a late success, tab suspension, concurrent user actions | No stale events, no parallel ATT operations, no blind write repeats, no leaked listeners |
| G03 measurement | Live R and N against clock display, stable low/negative °C, zero RH fixture and battery transition | Correct sign, scale and freshness. No double adjustment of supply. Trace the read/notify difference |
| G04 time | Whole zone, negative half-hour, positive quarter-hour, DST boundary and mode change on Telink | UTC monotonic within tolerance, correct local display, t1 unsupported zone refused, no time shift from mode writes |
| G05 history | Empty, singleton, 3-entry known range, repeated timestamp, full retained window, stale cursor, gap, disconnect, new data while downloading | Exact target indices once, durable contiguous checkpoint, resumed prefix matches, incomplete ranges labeled |
| G06 snapshot | Compare a nonlatest cursor, CCBB and first CCBC | Establish cache refresh timing, preserve t1 missing RH, distinguish Telink latest |
| G07 configuration | Unit toggle and restoration, equal-RH comfort with consent on a test unit, noncanonical write refusal | Correct semantic readback and persistence, no unintended loss of unequal RH settings |
| G08 owner/peer | Authorized t1 test account and peer, empty and populated list, enable and stop countdown | Confirm owner encoding, marker, timer bytes and state transitions. Leave unverified peer display and edits disabled |
| G09 credentials | Existing authorized credentials for each family, broker cancellation, test-provider rejection and simulated timeout | Correct proof direction, all rejection paths close the session, no secrets in logs. No auto-enrollment |
| G10 provisioning | Approved new unit and real provider, DID match, denial and partial completion | Account and device agree. Reconnect and prove the new session. No unauthorized credential replacement |
| G11 protected channel | Independent test session, retransmission, missing middle frame, altered tag fixture and counter transition | Exact reassembly, no changed duplicate accepted, no plaintext released on failed tag, monotonic counters, measured first host counter |
| G12 updates | Authorized bench setup with external recovery, package validation, interruption at each controlled phase and reconnect | Refuse tampered and wrong-model packages offline. Confirm each stage separately, match resume prefix, and prove boot into intended version. Without a recovery plan keep disabled |
| G13 regression | Changed firmware, browser permission differences, inaccessible DIS serial, changing characteristic set | Capability downgrade is visible. No inherited write allowlist for an unknown build |

**Hardware validation status.** Consumer-level testing on all three physical profiles (t1, o2 and t8) has covered device identification, live temperature and humidity, battery reporting, clock synchronization, display settings and history download. These results cover the normal consumer workflows relevant to G01, G03, G04, G05 and the display-setting subset of G07. They do not establish all negative cases, boundary conditions, target platforms, snapshot semantics, transport regression checks or comfort-limit write behavior in the gate table. Advanced functions, including G08–G12, remain untested on physical devices. Detailed per-gate records, exact live firmware builds and browser/OS/adapter combinations are not included in this ICD. The revision 1.2 offline evidence passes schema and vector checks. A formal release record must still distinguish passed, failed, untested and non-applicable cases per build and platform; apply the remaining relevant acceptance checks before enabling each additional capability.

### 13.4 Synthetic session verification

The following known-answer tests use invented material. No field is a device secret or a captured exchange. The setup test starts with an already computed test secret. The zero OOB input belongs only to this fixture. For login use the explicit token below. The plaintext is a spec test body. Each counter example is a separate construction with the indicated full counter. The boundary vector tests encoding independently of the early reauthentication policy.

| Procedure | Field | Hex bytes |
|---|---|---|
| Login | `token` | `0102030405060708090a0b0c` |
| Login | `appRandom` | `101112131415161718191a1b1c1d1e1f` |
| Login | `deviceRandom` | `202122232425262728292a2b2c2d2e2f` |
| Login | `okm` | `13b1bdd213cff480dcb1cb2e06a19756d0eaa58419c2cec8d7bbc7d35eecd3dc20465160667a1952748226f5c4c8a0ccdd81f5c9f5c8ba183680f3400bd6f092` |
| Login | `deviceProof` | `67a833ccc2371c9d2ef869c19282e8ef33298bd114349e7737d66dd7bb039bca` |
| Login | `appProof` | `921783f7688aa691a7a68702de2cb4afe03ca9b494caebdfaef39c35c2e8ab13` |
| Login | `plain` | `05200100f0` |
| Login | `appCounter1` | `0100d27058e7295a494070` |
| Login | `deviceCounter1` | `0100c9ac573977a1816c1d` |
| Login | `deviceCounter65536` | `0000c686c2efa1c1655fcf` |
| Setup | `secret` | `6162636465666768696a6b6c6d6e6f707172737475767778797a7b7c7d7e7f80` |
| Setup | `oob` | `00000000000000000000000000000000` |
| Setup | `okm` | `db1d6198d4cae4450c22d99e25ca1e0c031b7ecc92e89c6bd337354d0cd11986a9a0f903d02fe9740f9502ba4d37223d078cf342a6a20b50a9fdbeace9e42249` |
| Setup | `nonce` | `101112131415161718191a1b` |
| Setup | `aad` | `6465764944` |
| Setup | `did` | `00000000000000626c742e332e6578616d706c65` |
| Setup | `protectedDid` | `ebf4124b27f5e7cf3e0df08f440fac8927bb59ebcb93f716` |

The reference suite checks these values with Node cryptographic primitives against independently generated Python fixtures and rejects a modified authentication tag. This tests byte order, labels, key slices, framing and test inputs. Only an authorized session trace can confirm interoperability with a deployed account and clock.
 
### 13.5 Release record

Maintain a release record with one row per gate and model, repeated for each target browser, OS and adapter. Mark a row PASS only with the identified build, redacted evidence and reviewer recorded. Use FAIL with a reproduction path, UNTESTED with the unqualified feature disabled, or N/A with a documented model or scope reason. Reopen dependent rows after a build change. The consumer workflow results in §13.3 do not replace this per-gate record.

| Proposed release | Required evidence |
|---|---|
| Local viewing | G01–G03, G13. Show an explicit unavailable state if optional readings cannot be obtained |
| Clock and stored settings | Local viewing plus G04 and relevant G07 checks. Re-read settings after reconnect |
| Archive and snapshot | Local viewing plus G05 for the archive and G06 before offering snapshot semantics |
| Legacy peer and account | Local viewing plus G08 for peers, G09 for sessions, G10 for enrollment. A peer path also requires the actual authorized platform identity |
| Standard protected operations | Local viewing plus G09, G11 and, when onboarding, G10. Test every offered endpoint separately |
| Updates | G01, G02, G12, G13 and any required account or transfer gates. Approval is per exact hardware, source build, destination package and recovery setup |
| Service and factory functions | No default release permission. Separate qualification is required for any service extension. Keep factory operations outside the consumer controller |

## Appendix A. Complete attribute ledger

The following 302 fixed entries and 56 t1 template positions include declarations and descriptors in addition to the values summarized in §3. Every position is decimal. Type keys on value rows expand through §3. Other types are Bluetooth 16-bit UUIDs. 2800 means primary service, 2803 characteristic declaration, 2901 user description and 2902 client characteristic configuration. A row with no known producer may use a stack value, previously published cache or shared dispatcher.

**Addr** is t1 virtual address or Telink file offset. **Perm** is the raw permission word or byte. **P** is the hexadecimal property mask on a declaration, repeated on its value if explicit. **B** is the table length after removing size flags. Template placeholders without a meaningful maximum show a dash. **In / Out** are write-side and read-side or publication code anchors. For t1, In and Out identify dispatch or producer locations. The descriptors omit these pointers. FE95 generated rows reference their input record. Absolute t1 ATT handles are unavailable.

### t1 · P · fixed

| Pos | Type | B | Perm | P | Addr | In | Out | Description |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | 2800 | 16 | 00000001 | – | 07fd0d94 | – | – | – |
| 1 | 2803 | 0 | 00000001 | – | 07fd0da8 | – | – | – |
| 2 | P.CCC1 | 20 | 00000001 | – | 07fd0dbc | – | 07fc79ac | – |
| 3 | 2803 | 0 | 00000001 | – | 07fd0dd0 | – | – | – |
| 4 | P.CCC2 | 20 | 00028208 | – | 07fd0de4 | 07fc78d6 | 07fc7e66 | – |
| 5 | 2902 | 2 | 00020009 | – | 07fd0df8 | 07fc7b3c | – | – |
| 6 | 2803 | 0 | 00000001 | – | 07fd0e0c | – | – | – |
| 7 | P.CCC3 | 20 | 00028008 | – | 07fd0e20 | 07fc78ae | – | – |
| 8 | 2803 | 0 | 00000001 | – | 07fd0e34 | – | – | – |
| 9 | P.CCC4 | 20 | 00028008 | – | 07fd0e48 | 07fc780e | – | – |
| 10 | 2803 | 0 | 00000001 | – | 07fd0e5c | – | – | – |
| 11 | P.CCC5 | 20 | 00000200 | – | 07fd0e70 | – | 07fc7330 | – |
| 12 | 2902 | 2 | 00028009 | – | 07fd0e84 | 07fc77c6 | – | – |
| 13 | 2803 | 0 | 00000001 | – | 07fd0e98 | – | – | – |
| 14 | P.CCC6 | 20 | 00028008 | – | 07fd0eac | 07fc7af2 | – | – |

### t1 · S · fixed

| Pos | Type | B | Perm | P | Addr | In | Out | Description |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 15 | 2800 | 16 | 00000001 | – | 07fd0ec0 | – | – | – |
| 16 | 2803 | 0 | 00000001 | – | 07fd0ed4 | – | – | – |
| 17 | S.CCB7 | 6 | 00028009 | – | 07fd0ee8 | 07fc7952 | 07fc7f24 | – |
| 18 | 2803 | 0 | 00000001 | – | 07fd0efc | – | – | – |
| 19 | S.CCB9 | 8 | 00000001 | – | 07fd0f10 | – | 07fc7f84 | – |
| 20 | 2803 | 0 | 00000001 | – | 07fd0f24 | – | – | – |
| 21 | S.CCBA | 4 | 00028009 | – | 07fd0f38 | 07fc7c42 | – | – |
| 22 | 2803 | 0 | 00000001 | – | 07fd0f4c | – | – | – |
| 23 | S.CCBB | 16 | 00000001 | – | 07fd0f60 | – | 07fc7fac | – |
| 24 | 2803 | 0 | 00000001 | – | 07fd0f74 | – | – | – |
| 25 | S.CCBC | 20 | 00000201 | – | 07fd0f88 | – | 07fc7420 | – |
| 26 | 2902 | 2 | 00020009 | – | 07fd0f9c | – | – | – |
| 27 | 2803 | 0 | 00000001 | – | 07fd0fb0 | – | – | – |
| 28 | S.CCBE | 1 | 00028009 | – | 07fd0fc4 | 07fc7c1e | 07fc802c | – |
| 29 | 2803 | 0 | 00000001 | – | 07fd0fd8 | – | – | – |
| 30 | S.CCC1 | 3 | 00000201 | – | 07fd0fec | – | 07fc7e0c | – |
| 31 | 2902 | 2 | 00020009 | – | 07fd1000 | – | – | – |
| 32 | 2803 | 0 | 00000001 | – | 07fd1014 | – | – | – |
| 33 | S.CCC2 | 2 | 00028009 | – | 07fd1028 | 07fc7bc2 | – | – |
| 34 | 2803 | 0 | 00000001 | – | 07fd103c | – | – | – |
| 35 | S.CCC3 | 6 | 00028009 | – | 07fd1050 | 07fc7b50 | 07fc7f5c | – |
| 36 | 2803 | 0 | 00000001 | – | 07fd1064 | – | – | – |
| 37 | S.CCC4 | 1 | 00000001 | – | 07fd1078 | – | 07fc804c | – |
| 38 | 2803 | 0 | 00000001 | – | 07fd108c | – | – | – |
| 39 | S.CCC8 | 1 | 00028008 | – | 07fd10a0 | 07fc77b4 | – | – |
| 40 | 2803 | 0 | 00000001 | – | 07fd10b4 | – | – | – |
| 41 | S.CCD2 | 13 | 00028009 | – | 07fd10c8 | 07fc7796 | 07fc7756 | – |
| 42 | 2803 | 0 | 00000001 | – | 07fd10dc | – | – | – |
| 43 | S.CCD3 | 20 | 00028009 | – | 07fd10f0 | 07fc770a | 07fc76c0 | – |
| 44 | 2803 | 0 | 00000001 | – | 07fd1104 | – | – | – |
| 45 | S.CCD4 | 1 | 00028008 | – | 07fd1118 | 07fc768a | – | – |

### t1 · F · fixed

| Pos | Type | B | Perm | P | Addr | In | Out | Description |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 46 | 2800 | 16 | 00000001 | – | 07fd112c | – | – | – |
| 47 | 2803 | 0 | 00000001 | – | 07fd1140 | – | – | – |
| 48 | F.TEST | 20 | 00028009 | – | 07fd1154 | 07fc7654 | – | – |

### t1 · DIS · template

| Pos | Type | B | Perm | P | Addr | In | Out | Description |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | 2800 | – | 00000001 | – | 07fcf980 | – | – | – |
| 1 | 2803 | – | 00000001 | – | 07fcf98c | – | – | – |
| 2 | 2A29 | 128 | 00000001 | – | 07fcf998 | – | – | – |
| 3 | 2803 | – | 00000001 | – | 07fcf9a4 | – | – | – |
| 4 | 2A24 | 128 | 00000001 | – | 07fcf9b0 | – | – | – |
| 5 | 2803 | – | 00000001 | – | 07fcf9bc | – | – | – |
| 6 | 2A25 | 128 | 00000001 | – | 07fcf9c8 | – | – | – |
| 7 | 2803 | – | 00000001 | – | 07fcf9d4 | – | – | – |
| 8 | 2A27 | 128 | 00000001 | – | 07fcf9e0 | – | – | – |
| 9 | 2803 | – | 00000001 | – | 07fcf9ec | – | – | – |
| 10 | 2A26 | 128 | 00000001 | – | 07fcf9f8 | – | – | – |
| 11 | 2803 | – | 00000001 | – | 07fcfa04 | – | – | – |
| 12 | 2A28 | 128 | 00000001 | – | 07fcfa10 | – | – | – |
| 13 | 2803 | – | 00000001 | – | 07fcfa1c | – | – | – |
| 14 | 2A23 | 8 | 00000001 | – | 07fcfa28 | – | – | – |
| 15 | 2803 | – | 00000001 | – | 07fcfa34 | – | – | – |
| 16 | 2A2A | 8 | 00000001 | – | 07fcfa40 | – | – | – |
| 17 | 2803 | – | 00000001 | – | 07fcfa4c | – | – | – |
| 18 | 2A50 | 7 | 00000001 | – | 07fcfa58 | – | – | – |

### t1 · U · template

| Pos | Type | B | Perm | P | Addr | In | Out | Description |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | 2800 | 2 | – | – | 07fcfaa4 | – | – | – |
| 1 | 2803 | – | 00000000 | – | 07fcfab4 | – | – | – |
| 2 | U.8082CAA8 | 4 | 000a0009 | – | 07fcfba4 | 07fc2f28 | 07fc30ee | – |
| 3 | 2803 | – | 00000000 | – | 07fcfacc | – | – | – |
| 4 | U.724249F0 | 4 | 000a0009 | – | 07fcfbbc | 07fc2f28 | 07fc30ee | – |
| 5 | 2803 | – | 00000000 | – | 07fcfae4 | – | – | – |
| 6 | U.6C53DB25 | 4 | 00080001 | – | 07fcfbd4 | – | 07fc30ee | – |
| 7 | 2803 | – | 00000000 | – | 07fcfafc | – | – | – |
| 8 | U.9D84B9A3 | 2 | 000a0009 | – | 07fcfbec | 07fc2f28 | 07fc30ee | – |
| 9 | 2803 | – | 00000000 | – | 07fcfb14 | – | – | – |
| 10 | U.457871E8 | 244 | 000a8009 | – | 07fcfc04 | 07fc2f28 | – | – |
| 11 | 2803 | – | 00000000 | – | 07fcfb2c | – | – | – |
| 12 | U.5F78DF94 | 1 | 00080201 | – | 07fcfc1c | – | 07fc30ee | – |
| 13 | 2902 | – | 00020009 | – | 07fcfb44 | – | – | – |
| 14 | 2803 | – | 00000000 | – | 07fcfb5c | – | – | – |
| 15 | U.64B4E8B5 | 1 | 00080001 | – | 07fcfc34 | – | 07fc30ee | – |
| 16 | 2803 | – | 00000000 | – | 07fcfb74 | – | – | – |
| 17 | U.42C3DFDD | 2 | 00080001 | – | 07fcfc4c | – | 07fc30ee | – |
| 18 | 2803 | – | 00000000 | – | 07fcfb8c | – | – | – |
| 19 | U.B7DE1EEA | 2 | 00080001 | – | 07fcfc64 | – | 07fc30ee | – |

### t1 · M · template

| Pos | Type | B | Perm | P | Addr | In | Out | Description |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | 2800 | 2 | – | – | 07fd05a8 | – | – | – |
| 1 | 2803 | 5 | 01 | 18 | 07fd05dc | – | – | – |
| 2 | M.0001 | 12 | – | 18 | 07fd05dc | – | – | – |
| 3 | 2902 | 2 | – | – | 07fd05dc | – | – | – |
| 4 | 2803 | 5 | 01 | 02 | 07fd0620 | – | – | – |
| 5 | M.0002 | 2 | – | 02 | 07fd0620 | – | – | – |
| 6 | 2803 | 5 | 01 | 02 | 07fd0664 | – | – | – |
| 7 | M.0004 | 10 | – | 02 | 07fd0664 | – | – | – |
| 8 | 2803 | 5 | 01 | 18 | 07fd06a8 | – | – | – |
| 9 | M.0005 | 20 | – | 18 | 07fd06a8 | – | – | – |
| 10 | 2902 | 2 | – | – | 07fd06a8 | – | – | – |
| 11 | 2803 | 5 | 01 | 08 | 07fd06ec | – | – | – |
| 12 | M.0010 | 4 | – | 08 | 07fd06ec | – | – | – |
| 13 | 2803 | 5 | 01 | 0a | 07fd0730 | – | – | – |
| 14 | M.0013 | 20 | – | 0a | 07fd0730 | – | – | – |
| 15 | 2803 | 5 | 01 | 02 | 07fd0774 | – | – | – |
| 16 | M.0014 | 12 | – | 02 | 07fd0774 | – | – | – |

### o2 · GAP · fixed

| Pos | Type | B | Perm | P | Addr | In | Out | Description |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 2800 | 2 | 01 | – | 0001e5a7 | – | – | – |
| 2 | 2803 | 5 | 01 | 12 | 0001e5c2 | – | – | – |
| 3 | 2A00 | 11 | 01 | 12 | 0001e5dd | – | – | – |
| 4 | 2803 | 5 | 01 | 02 | 0001e5f8 | – | – | – |
| 5 | 2A01 | 2 | 01 | 02 | 0001e613 | – | – | – |
| 6 | 2803 | 5 | 01 | 02 | 0001e62e | – | – | – |
| 7 | 2A04 | 8 | 01 | 02 | 0001e649 | – | – | – |

### o2 · GATT · fixed

| Pos | Type | B | Perm | P | Addr | In | Out | Description |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 8 | 2800 | 2 | 01 | – | 0001e664 | – | – | – |
| 9 | 2803 | 5 | 01 | 20 | 0001e67f | – | – | – |
| 10 | 2A05 | 4 | 01 | 20 | 0001e69a | – | – | – |
| 11 | 2902 | 2 | 03 | – | 0001e6b5 | – | – | – |

### o2 · DIS · fixed

| Pos | Type | B | Perm | P | Addr | In | Out | Description |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 12 | 2800 | 2 | 01 | – | 0001e6d0 | – | – | – |
| 13 | 2803 | 1 | 01 | 02 | 0001e6eb | – | – | – |
| 14 | 2A23 | 6 | 01 | 02 | 0001e706 | – | – | – |
| 15 | 2803 | 1 | 01 | 02 | 0001e721 | – | – | – |
| 16 | 2A24 | 11 | 01 | 02 | 0001e73c | – | – | – |
| 17 | 2803 | 1 | 01 | 02 | 0001e757 | – | – | – |
| 18 | 2A25 | 20 | 01 | 02 | 0001e772 | – | – | – |
| 19 | 2803 | 1 | 01 | 02 | 0001e78d | – | – | – |
| 20 | 2A26 | 11 | 01 | 02 | 0001e7a8 | – | – | – |
| 21 | 2803 | 1 | 01 | 02 | 0001e7c3 | – | – | – |
| 22 | 2A27 | 5 | 01 | 02 | 0001e7de | – | – | – |
| 23 | 2803 | 1 | 01 | 02 | 0001e7f9 | – | – | – |
| 24 | 2A28 | 5 | 01 | 02 | 0001e814 | – | – | – |
| 25 | 2803 | 1 | 01 | 02 | 0001e82f | – | – | – |
| 26 | 2A29 | 15 | 01 | 02 | 0001e84a | – | – | – |

### o2 · S · fixed

| Pos | Type | B | Perm | P | Addr | In | Out | Description |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 27 | 2800 | 16 | 11 | – | 0001e865 | – | – | – |
| 28 | 2803 | 1 | 11 | 0a | 0001e880 | – | – | – |
| 29 | S.CCB7 | 7 | 13 | 0a | 0001e89b | 9df0 | 9cbc | – |
| 30 | 2901 | 5 | 11 | – | 0001e8b6 | – | – | Time |
| 31 | 2803 | 1 | 11 | 02 | 0001e8d1 | – | – | – |
| 32 | S.CCB9 | 8 | 13 | 02 | 0001e8ec | – | 9b98 | – |
| 33 | 2901 | 11 | 11 | – | 0001e907 | – | – | Data Count |
| 34 | 2803 | 1 | 11 | 0a | 0001e922 | – | – | – |
| 35 | S.CCBA | 4 | 13 | 0a | 0001e93d | 9bd8 | 9c9c | – |
| 36 | 2901 | 6 | 11 | – | 0001e958 | – | – | Index |
| 37 | 2803 | 1 | 11 | 02 | 0001e973 | – | – | – |
| 38 | S.CCBB | 14 | 13 | 02 | 0001e98e | – | 9c08 | – |
| 39 | 2901 | 10 | 11 | – | 0001e9a9 | – | – | Data Read |
| 40 | 2803 | 1 | 11 | 10 | 0001e9c4 | – | – | – |
| 41 | S.CCBC | 14 | 13 | 10 | 0001e9df | – | – | – |
| 42 | 2901 | 12 | 11 | – | 0001e9fa | – | – | Data Notify |
| 43 | 2902 | 2 | 13 | – | 0001ea15 | – | – | – |
| 44 | 2803 | 1 | 11 | 0a | 0001ea30 | – | – | – |
| 45 | S.CCBE | 1 | 13 | 0a | 0001ea4b | 9b48 | 9b34 | – |
| 46 | 2901 | 17 | 11 | – | 0001ea66 | – | – | Temperature Uint |
| 47 | 2803 | 1 | 11 | 12 | 0001ea81 | – | – | – |
| 48 | S.CCC1 | 5 | 13 | 12 | 0001ea9c | – | 9af4 | – |
| 49 | 2901 | 25 | 11 | – | 0001eab7 | – | – | Temperature and Humidity |
| 50 | 2902 | 2 | 13 | – | 0001ead2 | – | – | – |
| 51 | 2803 | 1 | 11 | 08 | 0001eaed | – | – | – |
| 52 | S.CCC2 | 1 | 13 | 08 | 0001eb08 | 96c8 | – | – |
| 53 | 2901 | 28 | 11 | – | 0001eb23 | – | – | Negotiate Notification Size |
| 54 | 2803 | 1 | 11 | 02 | 0001eb3e | – | – | – |
| 55 | S.CCC4 | 1 | 13 | 02 | 0001eb59 | – | 9ae0 | – |
| 56 | 2901 | 5 | 11 | – | 0001eb74 | – | – | Batt |
| 57 | 2803 | 1 | 11 | 08 | 0001eb8f | – | – | – |
| 58 | S.CCC8 | 4 | 13 | 08 | 0001ebaa | 96d0 | – | – |
| 59 | 2901 | 11 | 11 | – | 0001ebc5 | – | – | disconnect |
| 60 | 2803 | 1 | 11 | 08 | 0001ebe0 | – | – | – |
| 61 | S.CCD4 | 1 | 13 | 08 | 0001ebfb | 9a90 | – | – |
| 62 | 2901 | 11 | 11 | – | 0001ec16 | – | – | reset data |
| 63 | 2803 | 1 | 11 | 0a | 0001ec31 | – | – | – |
| 64 | S.CCD7 | 6 | 13 | 0a | 0001ec4c | 9a44 | 9a04 | – |
| 65 | 2901 | 26 | 11 | – | 0001ec67 | – | – | comfortable temp and humi |
| 66 | 2803 | 1 | 11 | 08 | 0001ec82 | – | – | – |
| 67 | S.CCD8 | 2 | 13 | 08 | 0001ec9d | 9948 | – | – |
| 68 | 2901 | 18 | 11 | – | 0001ecb8 | – | – | set conn interval |
| 69 | 2803 | 1 | 11 | 08 | 0001ecd3 | – | – | – |
| 70 | S.CCA1 | 3 | 13 | 08 | 0001ecee | 9818 | – | – |
| 71 | 2901 | 15 | 11 | – | 0001ed09 | – | – | debug fakedata |
| 72 | 2803 | 1 | 11 | 02 | 0001ed24 | – | – | – |
| 73 | S.CCA2 | 12 | 13 | 02 | 0001ed3f | – | 979c | – |
| 74 | 2901 | 15 | 11 | – | 0001ed5a | – | – | debug event cnt |
| 75 | 2803 | 1 | 11 | 0a | 0001ed75 | – | – | – |
| 76 | S.CCA3 | 1 | 13 | 0a | 0001ed90 | 9804 | 9788 | – |
| 77 | 2901 | 21 | 11 | – | 0001edab | – | – | debug power intervel |
| 78 | 2803 | 1 | 11 | 0a | 0001edc6 | – | – | – |
| 79 | S.CCA4 | 1 | 13 | 0a | 0001ede1 | 97f0 | 9774 | – |
| 80 | 2901 | 17 | 11 | – | 0001edfc | – | – | debug log enable |

### o2 · F · fixed

| Pos | Type | B | Perm | P | Addr | In | Out | Description |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 81 | 2800 | 16 | 11 | – | 0001ee17 | – | – | – |
| 82 | 2803 | 1 | 11 | 04 | 0001ee32 | – | – | – |
| 83 | F.TEST | 4 | 13 | 04 | 0001ee4d | 96ec | – | – |
| 84 | 2901 | 11 | 11 | – | 0001ee68 | – | – | fact check |

### o2 · M · fixed

| Pos | Type | B | Perm | P | Addr | In | Out | Description |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 85 | 2800 | 2 | 11 | – | 0001ee83 | – | – | – |
| 86 | 2803 | 1 | 11 | 02 | 0001ee9e | – | – | – |
| 87 | M.0004 | 20 | 13 | 02 | 0001eeb9 | – | – | – |
| 88 | 2901 | 8 | 11 | – | 0001eed4 | – | – | Version |
| 89 | 2803 | 1 | 11 | 14 | 0001eeef | – | – | – |
| 90 | M.0010 | 4 | 13 | 14 | 0001ef0a | – | – | – |
| 91 | 2901 | 15 | 11 | – | 0001ef25 | – | – | Authentication |
| 92 | 2902 | 2 | 13 | – | 0001ef40 | – | – | – |
| 93 | 2803 | 1 | 11 | 18 | 0001ef5b | – | – | – |
| 94 | M.0017 | 20 | 13 | 18 | 0001ef76 | – | – | – |
| 95 | 2901 | 9 | 11 | – | 0001ef91 | – | – | ota_ctrl |
| 96 | 2902 | 2 | 13 | – | 0001efac | – | – | – |
| 97 | 2803 | 1 | 11 | 14 | 0001efc7 | – | – | – |
| 98 | M.0018 | 20 | 13 | 14 | 0001efe2 | 96cc | – | – |
| 99 | 2901 | 9 | 11 | – | 0001effd | – | – | ota_data |
| 100 | 2902 | 2 | 13 | – | 0001f018 | – | – | – |
| 101 | 2803 | 1 | 11 | 14 | 0001f033 | – | – | – |
| 102 | M.0019 | 20 | 13 | 14 | 0001f04e | 96cc | – | – |
| 103 | 2901 | 9 | 11 | – | 0001f069 | – | – | standard |
| 104 | 2902 | 2 | 13 | – | 0001f084 | – | – | – |
| 105 | 2803 | 1 | 11 | 14 | 0001f09f | – | – | – |
| 106 | M.001A | 10 | 13 | 14 | 0001f0ba | 96cc | – | – |
| 107 | 2901 | 8 | 11 | – | 0001f0d5 | – | – | spec_rd |
| 108 | 2902 | 2 | 13 | – | 0001f0f0 | – | – | – |
| 109 | 2803 | 1 | 11 | 14 | 0001f10b | – | – | – |
| 110 | M.001B | 10 | 13 | 14 | 0001f126 | 96cc | – | – |
| 111 | 2901 | 8 | 11 | – | 0001f141 | – | – | spec_wr |
| 112 | 2902 | 2 | 13 | – | 0001f15c | – | – | – |
| 113 | 2803 | 1 | 11 | 14 | 0001f177 | – | – | – |
| 114 | M.001C | 10 | 13 | 14 | 0001f192 | 96cc | – | – |
| 115 | 2901 | 9 | 11 | – | 0001f1ad | – | – | sys_info |
| 116 | 2902 | 2 | 13 | – | 0001f1c8 | – | – | – |

### o2 · T · fixed

| Pos | Type | B | Perm | P | Addr | In | Out | Description |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 117 | 2800 | 16 | 11 | – | 0001f1e3 | – | – | – |
| 118 | 2803 | 1 | 11 | 04 | 0001f1fe | – | – | – |
| 119 | T.0101 | 20 | 13 | 04 | 0001f219 | – | – | – |
| 120 | 2901 | 9 | 11 | – | 0001f234 | – | – | STDIO_RX |
| 121 | 2902 | 2 | 13 | – | 0001f24f | – | – | – |
| 122 | 2803 | 1 | 11 | 10 | 0001f26a | – | – | – |
| 123 | T.0102 | 20 | 13 | 10 | 0001f285 | – | – | – |
| 124 | 2901 | 9 | 11 | – | 0001f2a0 | – | – | STDIO_TX |
| 125 | 2902 | 2 | 13 | – | 0001f2bb | – | – | – |

### t8 · GAP · fixed

| Pos | Type | B | Perm | P | Addr | In | Out | Description |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 2800 | 2 | 01 | – | 0001f677 | – | – | – |
| 2 | 2803 | 5 | 01 | 12 | 0001f692 | – | – | – |
| 3 | 2A00 | 11 | 01 | 12 | 0001f6ad | – | – | – |
| 4 | 2803 | 5 | 01 | 02 | 0001f6c8 | – | – | – |
| 5 | 2A01 | 2 | 01 | 02 | 0001f6e3 | – | – | – |
| 6 | 2803 | 5 | 01 | 02 | 0001f6fe | – | – | – |
| 7 | 2A04 | 8 | 01 | 02 | 0001f719 | – | – | – |

### t8 · GATT · fixed

| Pos | Type | B | Perm | P | Addr | In | Out | Description |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 8 | 2800 | 2 | 01 | – | 0001f734 | – | – | – |
| 9 | 2803 | 5 | 01 | 20 | 0001f74f | – | – | – |
| 10 | 2A05 | 4 | 01 | 20 | 0001f76a | – | – | – |
| 11 | 2902 | 2 | 03 | – | 0001f785 | – | – | – |

### t8 · DIS · fixed

| Pos | Type | B | Perm | P | Addr | In | Out | Description |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 12 | 2800 | 2 | 01 | – | 0001f7a0 | – | – | – |
| 13 | 2803 | 1 | 01 | 02 | 0001f7bb | – | – | – |
| 14 | 2A23 | 6 | 01 | 02 | 0001f7d6 | – | – | – |
| 15 | 2803 | 1 | 01 | 02 | 0001f7f1 | – | – | – |
| 16 | 2A24 | 11 | 01 | 02 | 0001f80c | – | – | – |
| 17 | 2803 | 1 | 01 | 02 | 0001f827 | – | – | – |
| 18 | 2A25 | 20 | 01 | 02 | 0001f842 | – | – | – |
| 19 | 2803 | 1 | 01 | 02 | 0001f85d | – | – | – |
| 20 | 2A26 | 11 | 01 | 02 | 0001f878 | – | – | – |
| 21 | 2803 | 1 | 01 | 02 | 0001f893 | – | – | – |
| 22 | 2A27 | 5 | 01 | 02 | 0001f8ae | – | – | – |
| 23 | 2803 | 1 | 01 | 02 | 0001f8c9 | – | – | – |
| 24 | 2A28 | 5 | 01 | 02 | 0001f8e4 | – | – | – |
| 25 | 2803 | 1 | 01 | 02 | 0001f8ff | – | – | – |
| 26 | 2A29 | 15 | 01 | 02 | 0001f91a | – | – | – |

### t8 · S · fixed

| Pos | Type | B | Perm | P | Addr | In | Out | Description |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 27 | 2800 | 16 | 11 | – | 0001f935 | – | – | – |
| 28 | 2803 | 1 | 11 | 0a | 0001f950 | – | – | – |
| 29 | S.CCB7 | 7 | 13 | 0a | 0001f96b | a528 | a1c0 | – |
| 30 | 2901 | 5 | 11 | – | 0001f986 | – | – | Time |
| 31 | 2803 | 1 | 11 | 02 | 0001f9a1 | – | – | – |
| 32 | S.CCB9 | 8 | 13 | 02 | 0001f9bc | – | a09c | – |
| 33 | 2901 | 11 | 11 | – | 0001f9d7 | – | – | Data Count |
| 34 | 2803 | 1 | 11 | 0a | 0001f9f2 | – | – | – |
| 35 | S.CCBA | 4 | 13 | 0a | 0001fa0d | a0dc | a1a0 | – |
| 36 | 2901 | 6 | 11 | – | 0001fa28 | – | – | Index |
| 37 | 2803 | 1 | 11 | 02 | 0001fa43 | – | – | – |
| 38 | S.CCBB | 14 | 13 | 02 | 0001fa5e | – | a10c | – |
| 39 | 2901 | 10 | 11 | – | 0001fa79 | – | – | Data Read |
| 40 | 2803 | 1 | 11 | 10 | 0001fa94 | – | – | – |
| 41 | S.CCBC | 14 | 13 | 10 | 0001faaf | – | – | – |
| 42 | 2901 | 12 | 11 | – | 0001faca | – | – | Data Notify |
| 43 | 2902 | 2 | 13 | – | 0001fae5 | – | – | – |
| 44 | 2803 | 1 | 11 | 0a | 0001fb00 | – | – | – |
| 45 | S.CCBE | 1 | 13 | 0a | 0001fb1b | a04c | a038 | – |
| 46 | 2901 | 17 | 11 | – | 0001fb36 | – | – | Temperature Uint |
| 47 | 2803 | 1 | 11 | 12 | 0001fb51 | – | – | – |
| 48 | S.CCC1 | 5 | 13 | 12 | 0001fb6c | – | 9ff8 | – |
| 49 | 2901 | 25 | 11 | – | 0001fb87 | – | – | Temperature and Humidity |
| 50 | 2902 | 2 | 13 | – | 0001fba2 | – | – | – |
| 51 | 2803 | 1 | 11 | 08 | 0001fbbd | – | – | – |
| 52 | S.CCC2 | 1 | 13 | 08 | 0001fbd8 | 9bc0 | – | – |
| 53 | 2901 | 28 | 11 | – | 0001fbf3 | – | – | Negotiate Notification Size |
| 54 | 2803 | 1 | 11 | 02 | 0001fc0e | – | – | – |
| 55 | S.CCC4 | 1 | 13 | 02 | 0001fc29 | – | 9fe4 | – |
| 56 | 2901 | 5 | 11 | – | 0001fc44 | – | – | Batt |
| 57 | 2803 | 1 | 11 | 08 | 0001fc5f | – | – | – |
| 58 | S.CCC8 | 4 | 13 | 08 | 0001fc7a | 9bc8 | – | – |
| 59 | 2901 | 11 | 11 | – | 0001fc95 | – | – | disconnect |
| 60 | 2803 | 1 | 11 | 08 | 0001fcb0 | – | – | – |
| 61 | S.CCD4 | 1 | 13 | 08 | 0001fccb | 9f90 | – | – |
| 62 | 2901 | 11 | 11 | – | 0001fce6 | – | – | reset data |
| 63 | 2803 | 1 | 11 | 0a | 0001fd01 | – | – | – |
| 64 | S.CCD7 | 6 | 13 | 0a | 0001fd1c | 9f44 | 9f04 | – |
| 65 | 2901 | 26 | 11 | – | 0001fd37 | – | – | comfortable temp and humi |
| 66 | 2803 | 1 | 11 | 08 | 0001fd52 | – | – | – |
| 67 | S.CCD8 | 2 | 13 | 08 | 0001fd6d | 9e48 | – | – |
| 68 | 2901 | 18 | 11 | – | 0001fd88 | – | – | set conn interval |
| 69 | 2803 | 1 | 11 | 08 | 0001fda3 | – | – | – |
| 70 | S.CCA1 | 3 | 13 | 08 | 0001fdbe | 9d18 | – | – |
| 71 | 2901 | 15 | 11 | – | 0001fdd9 | – | – | debug fakedata |
| 72 | 2803 | 1 | 11 | 02 | 0001fdf4 | – | – | – |
| 73 | S.CCA2 | 12 | 13 | 02 | 0001fe0f | – | 9c9c | – |
| 74 | 2901 | 15 | 11 | – | 0001fe2a | – | – | debug event cnt |
| 75 | 2803 | 1 | 11 | 0a | 0001fe45 | – | – | – |
| 76 | S.CCA3 | 1 | 13 | 0a | 0001fe60 | 9d04 | 9c88 | – |
| 77 | 2901 | 21 | 11 | – | 0001fe7b | – | – | debug power intervel |
| 78 | 2803 | 1 | 11 | 0a | 0001fe96 | – | – | – |
| 79 | S.CCA4 | 1 | 13 | 0a | 0001feb1 | 9cf0 | 9c74 | – |
| 80 | 2901 | 17 | 11 | – | 0001fecc | – | – | debug log enable |
| 81 | 2803 | 1 | 11 | 0a | 0001fee7 | – | – | – |
| 82 | S.CCA5 | 22 | 13 | 0a | 0001ff02 | a3b4 | a218 | – |
| 83 | 2901 | 22 | 11 | – | 0001ff1d | – | – | debug write fake time |

### t8 · F · fixed

| Pos | Type | B | Perm | P | Addr | In | Out | Description |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 84 | 2800 | 16 | 11 | – | 0001ff38 | – | – | – |
| 85 | 2803 | 1 | 11 | 04 | 0001ff53 | – | – | – |
| 86 | F.TEST | 4 | 13 | 04 | 0001ff6e | 9be4 | – | – |
| 87 | 2901 | 11 | 11 | – | 0001ff89 | – | – | fact check |

### t8 · M · fixed

| Pos | Type | B | Perm | P | Addr | In | Out | Description |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 88 | 2800 | 2 | 11 | – | 0001ffa4 | – | – | – |
| 89 | 2803 | 1 | 11 | 02 | 0001ffbf | – | – | – |
| 90 | M.0004 | 20 | 13 | 02 | 0001ffda | – | – | – |
| 91 | 2901 | 8 | 11 | – | 0001fff5 | – | – | Version |
| 92 | 2803 | 1 | 11 | 14 | 00020010 | – | – | – |
| 93 | M.0010 | 4 | 13 | 14 | 0002002b | – | – | – |
| 94 | 2901 | 15 | 11 | – | 00020046 | – | – | Authentication |
| 95 | 2902 | 2 | 13 | – | 00020061 | – | – | – |
| 96 | 2803 | 1 | 11 | 18 | 0002007c | – | – | – |
| 97 | M.0017 | 20 | 13 | 18 | 00020097 | – | – | – |
| 98 | 2901 | 9 | 11 | – | 000200b2 | – | – | ota_ctrl |
| 99 | 2902 | 2 | 13 | – | 000200cd | – | – | – |
| 100 | 2803 | 1 | 11 | 14 | 000200e8 | – | – | – |
| 101 | M.0018 | 20 | 13 | 14 | 00020103 | 9bc4 | – | – |
| 102 | 2901 | 9 | 11 | – | 0002011e | – | – | ota_data |
| 103 | 2902 | 2 | 13 | – | 00020139 | – | – | – |
| 104 | 2803 | 1 | 11 | 14 | 00020154 | – | – | – |
| 105 | M.0019 | 20 | 13 | 14 | 0002016f | 9bc4 | – | – |
| 106 | 2901 | 9 | 11 | – | 0002018a | – | – | standard |
| 107 | 2902 | 2 | 13 | – | 000201a5 | – | – | – |
| 108 | 2803 | 1 | 11 | 14 | 000201c0 | – | – | – |
| 109 | M.001A | 10 | 13 | 14 | 000201db | 9bc4 | – | – |
| 110 | 2901 | 8 | 11 | – | 000201f6 | – | – | spec_rd |
| 111 | 2902 | 2 | 13 | – | 00020211 | – | – | – |
| 112 | 2803 | 1 | 11 | 14 | 0002022c | – | – | – |
| 113 | M.001B | 10 | 13 | 14 | 00020247 | 9bc4 | – | – |
| 114 | 2901 | 8 | 11 | – | 00020262 | – | – | spec_wr |
| 115 | 2902 | 2 | 13 | – | 0002027d | – | – | – |
| 116 | 2803 | 1 | 11 | 14 | 00020298 | – | – | – |
| 117 | M.001C | 10 | 13 | 14 | 000202b3 | 9bc4 | – | – |
| 118 | 2901 | 9 | 11 | – | 000202ce | – | – | sys_info |
| 119 | 2902 | 2 | 13 | – | 000202e9 | – | – | – |

### t8 · T · fixed

| Pos | Type | B | Perm | P | Addr | In | Out | Description |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 120 | 2800 | 16 | 11 | – | 00020304 | – | – | – |
| 121 | 2803 | 1 | 11 | 04 | 0002031f | – | – | – |
| 122 | T.0101 | 20 | 13 | 04 | 0002033a | – | – | – |
| 123 | 2901 | 9 | 11 | – | 00020355 | – | – | STDIO_RX |
| 124 | 2902 | 2 | 13 | – | 00020370 | – | – | – |
| 125 | 2803 | 1 | 11 | 10 | 0002038b | – | – | – |
| 126 | T.0102 | 20 | 13 | 10 | 000203a6 | – | – | – |
| 127 | 2901 | 9 | 11 | – | 000203c1 | – | – | STDIO_TX |
| 128 | 2902 | 2 | 13 | – | 000203dc | – | – | – |

## Appendix B. Evidence and reproducibility

### B.1 Scope and independent checks

The attribute tables were extracted from the analyzed firmware images and checked against the corresponding producer, parser, dispatcher and client paths. Appendix C records 35 protocol ambiguities and implementation decisions. TC32 instruction decoding and translation were used to trace the relevant code paths. A variable name or the mere presence of a UUID string does not determine a wire contract.

| Profile | Fixed rows | Additional profile positions | Characteristic values | Independent checks |
|---|---:|---:|---:|---|
| t1 | 49 | 56 | 46 | Dialog descriptors and construction records, original MPK, refactored RN, legacy Android service |
| o2 | 125 | 0 | 39 | Packed TC32 table, callback and dispatch paths, indexed RN modules, Android |
| t8 | 128 | 0 | 40 | Packed TC32 table, callback and dispatch paths, shared RN panel, SDK, Android, signed file |
| Total | 302 | 56 | 125 | 65 distinct service and characteristic pairs |

Cross-checking these tables against `tests/gatt.json` confirms matching fixed positions, attribute UUIDs, permissions, table lengths, fixed Telink value properties, and all 56 additional template types and value lengths. This confirms internal table consistency; actual permissions, firmware-initialized values, dynamically omitted attributes and runtime effects still require hardware verification.

The method used little-endian structure decoding, UUID byte reordering, pointer reconstruction, Thumb instruction decoding with LLVM 19 and translation of the TC32 instruction classes used in the traced paths. Control flow was checked against literal pools, table references, producer lengths and corresponding client operations. The translated instructions are an analysis aid. They do not emulate the SoCs, their ROM or the BLE stack. The APK binary manifest identifies `com.xiaomi.smarthome` 11.7.709, version code 110717091, compiled for SDK 35. APK and MPK DEX indexes were built from definitions and code items. Inspection followed the relevant call sites in 14 top-level APK DEX files and the MPK. No claim is made about unrelated app features, unexecuted cloud branches or every instruction in the APK.

### B.2 Firmware structures

All addresses here are hexadecimal. The t1 addresses are virtual addresses. Telink code references in the procedure chapters are file offsets. A slash between two offsets gives o2 first, then t8, unless a model is named.

| Source | Reconstruction |
|---|---|
| t1 mapping | Skip the 64-byte header. File offset = VA − 07FC0000 + 40 hex. Initial stack pointer 07FD3260 and reset vector 07FC05BD agree with that mapping |
| t1 application | VA 07FD0D94, file 10DD4. 49 records of 20 decimal bytes. UUID pointer u32, UUID width u32, flags u32, maximum u16, initial length u16, data pointer u32. For primary service 2800, inspect the separate service value. The stack generates declaration details |
| t1 DIS | 07FCF980, 19 records at 12 bytes. Type, flags and size as u32 fields. Optional profile features can change the discovered subset |
| t1 U | 07FCFAA4 supplies FEF5. Merge declaration and descriptor records at 07FCFAB4 with value records at 07FCFBA4, stride 24 bytes. UUID slot 16 bytes, flags u32, size word. Apply the low 15 bits to the value limit. Raw 8002 gives two bytes |
| t1 M | 07FD05A8 service. Seven composite records at 07FD05DC, stride 68 bytes. Identifier at +4, property word at +40 and length u16 at +48. Builder 07FCD032 expands these into 17 positions with necessary configuration descriptors |
| Telink RAM | Initialization literals at file 134, 138, 13C give source, destination and exclusive end. o2 maps 222EC to 843B00…845263, t8 maps 235D0 to 843B00…84525F. Translate addresses in those ranges to the corresponding initialized bytes |
| Telink attributes | Base 1E58C/1F65C. Record zero gives count. Each subsequent 27-byte record has u16 group count at 0, permission pointer at 2, u8 UUID width at 6, u32 length at 7, UUID pointer at 11, value pointer at 15, write and read pointers at 19 and 23. Pointers are u32. Dereference the permission byte. For code locations remove the low state bit |
| Telink properties | Use the first byte of the 2803 value. Check for optional 2901 labels and 2902 configurations separately. Inspect the generic write router even if the table callback is null. Keep application actions separate from declarations |

### B.3 Client evidence map

RN references are one-based lines of the unpacked bundle. Indexed o2 references are module IDs in decimal and one-based lines within each module. Android entries identify offsets in the uncompressed DEX named in the row. They are evidence locations, never protocol constants.

| Client | Anchors | Interface question |
|---|---|---|
| t1 MPK | `BlueHandler` B781C, B79A8, B7C34, B7F10. B96BC, BABEC, C6C2C and C6C88 | Notification setup, clock, disconnect, short history request, update blocks, UUID map and history bounds |
| t1 RN 1.0.59 · API 10059 | 1070–1203, 1221–1260, 1345–1362, 1796, 1937 | Service wiring, sign and scale, export marker, cursor and recent window |
| t1 RN update | 10668, 10676–10681, 10724, 10738 and 10745 | Length, command form for data, completion and reboot |
| o2 RN 1.0.97 · API 10097 | Indexed RAM module 10118 at 4C239, 10010 lines 611–628, 993 and 1430–1440. Module 10121 lines 179–189, 284–285 and 314–317 | Catalog, record parsing, live reading, time, metadata and cursor before stream enable. The catalog retains peer references absent from these Telink tables |
| t8 shared RN 1.1.15 · API 10115 | `miot.plugin.spec` lines 4926, 4934, 246946–246980, 247029–247059, 247424–247455 and 425955–426027 | Shared UUIDs, history selection, zone handling, scaling and routing. Candidate CCD2, CCD3, CCBD and CCE4 entries do not create t8 attributes |
| Shared SDK 1.1.16 · API 10116 | Lines 56446, 56470 and 56495 | Ordinary write type 0, command without response type 1 and notification bridge. These SDK integers are local conventions |
| APK classes14 | 3E9590, 3E9704, 3E9928, 1BEC7C and 1F4450 | Native read, notify, write, MTU and transport operations. Web Bluetooth does not expose all native choices |
| APK classes13 and ARM64 library | 55777C, 1D87E0, 1D8EB8 and library offsets 089C, 0BC0, 0DC0 | Address conversion, legacy identity, binding and platform field transforms |
| APK classes13 | 1EA34C, 5025E4, 502694, 503360, 5034DC, 502FAC and 503CF8 | Command writes, login constants and proof direction, setup confirmation, protected DID and derivation |
| APK classes5, 8 and 13 | 5 at 1FD3A4, 8 at 255E64, 13 at 20EECC, 2A65B8, 26CD84 and 26D064 | Fixed-width padding, segmented transport, optional channel checksum flags and update checkpoint |

### B.4 Input fingerprints

These fingerprints identify the original firmware and client artifacts used for the analysis. Filenames are shown with model or client context where needed to distinguish artifacts with identical basenames. APK member names refer to uncompressed members. The hashes identify exact input bytes; the artifacts themselves are not distributed with this specification and are not required by the reference implementation or test harness.

| Source | Bytes | SHA-256 |
|---|---:|---|
| `com.xiaomi.smarthome.apk` (11.7.709) | 244,510,121 | `73335d3c17dff3e73097db7e2f86a373b7eb2c67611dc82749883ab2da3f0b6e` |
| `chameleon_plus.img` (t1) | 70,620 | `674401d81d98481353b3bf2f192dcc08fa778648e3b7970953e5cc159b2043d0` |
| `miaomiaoce_sensor_ht_o2_2.0.1_0060.bin` | 146,020 | `aadd79b5ecdfe5add6af293d8ba278c3e128866dab419188f32b05abe003b263` |
| `miaomiaoce.sensor_ht.t8_2.0.1_0021.bin` | 150,852 | `4656264b4a29742699501e190f686d8146ebb72dc1e6a84a332995d3dff2c8f9` |
| `miaomiaoce.sensor_ht.t8_2.0.1_0021_signed.bin` | 152,197 | `5661b01991bca4a9fdf6f34f413ddc13773a178ecef3c34069bb53ada57c24b3` |
| `classes.dex` (t1 MPK) | 1,503,760 | `fbd167099b309da58f259551136984f2c120e3fdff534e7760814f05fee65a7f` |
| `main.bundle` (t1 RN 1.0.59) | 2,218,857 | `24cbda8979039e26f62c8238fd86cf646b84c239c2a8995005c3a2d314e77c5d` |
| `main.bundle` (o2 RN 1.0.97) | 499,703 | `3dfb892c3ee25e125145e2ad0b71c68d832c4b4086933dc09a1048eb5b666656` |
| `main.bundle` (t8 shared RN 1.1.15) | 40,617,223 | `4942c30a074df73cbd4dad2d6e1b70ec6de09da4defe079276db0631e3558917` |
| `sdk.bundle` (shared SDK 1.1.16) | 12,402,758 | `b0d5eada39e966873940dbbbaea520bfcb977f9527c90716f861d2e706ccfa5f` |
| `classes5.dex` | 9,056,396 | `c34fcbb919201e0678275d5a3af1be67147ea77db885a3cafb900611a84d531c` |
| `classes8.dex` | 9,869,456 | `1b0acc711bf570a9777a508c016a111b0a937a8a5cc516497667032185f9c0b8` |
| `classes13.dex` | 10,387,868 | `f102f462e1d01e52726eadc3faa86738a3f4946ceadf2718c58f6fa950896860` |
| `classes14.dex` | 10,189,476 | `6c53616d45863d8f3b2f8f2e9b871a221da154dfb3ec2dcbd0fdc53c90ad5ef3` |
| `lib/arm64-v8a/libblecipher.so` | 9,848 | `62600cf03585f81b186f8481eaf334a461e42f2067955610d13cb26d1f0ac221` |

### B.5 Browser and standards references

The following references support the web platform and standard primitive choices. Product-specific semantics come from the analyzed artifacts. Check target implementations again at release.

| ID | Reference | Use |
|---|---|---|
| B1 | [Chrome Developers · Communicating with Bluetooth devices over JavaScript](https://developer.chrome.com/docs/capabilities/bluetooth) | Secure context, chooser, connection, discovery and lifecycle |
| B2 | [MDN · Bluetooth.requestDevice](https://developer.mozilla.org/en-US/docs/Web/API/Bluetooth/requestDevice) | User activation, constraints, service grants and alternatives |
| B3 | [MDN · BluetoothRemoteGATTCharacteristic](https://developer.mozilla.org/en-US/docs/Web/API/BluetoothRemoteGATTCharacteristic) | Methods, properties and events |
| B4 | [Web Bluetooth Community Group · GATT blocklist](https://github.com/WebBluetoothCG/registries/blob/master/gatt_blocklist.txt) | Serial access and direct descriptor writes |
| B5 | [MDN · BluetoothDevice.id](https://developer.mozilla.org/en-US/docs/Web/API/BluetoothDevice/id) | Browser device identifier |
| B6 | [MDN · SubtleCrypto.encrypt](https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/encrypt) | Web cryptography encryption algorithm choices |
| B7 | [MDN · SubtleCrypto.sign](https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/sign) | ECDSA signature representation |
| B8 | [RFC 5869 · HMAC-based Extract-and-Expand Key Derivation Function](https://www.rfc-editor.org/rfc/rfc5869.html) | Extract, expand, salt and context |

## Appendix C. Protocol nuances and implementation decisions

This register records 35 protocol ambiguities and implementation decisions across the supported builds. An image or client finding settles the specific static question in that row. It does not establish real-device acceptance. A policy is a deliberate frontend choice. Open questions retain a release gate. The implementation requirements in §§1–13 define the controller contract, with targeted clarifications in Appendix D and supporting evidence in Appendix E.

| ID | Topic | Finding for these builds | Evidence or remaining check |
|---|---|---|---|
| D001 | GAP 2A00 | Telink declares 12 hex, read plus notify. No matching 2902. Treat as a name hint | Image, §4.1. Avoid notification dependency |
| D002 | Update denial | Require verified login, response and stage result. An ATT write alone is insufficient | Open, §8.4. Exact denial surfaced by the stack needs a trace |
| D003 | Signed temperature | Load i16 directly. Some panel comparisons mishandle exactly 8000 hex | Image and client, §4.2. Test the signed boundary |
| D004 | Celsius | Write 00. t1 normally returns FF, Telink 00 | Image, §4.3. Compare meaning |
| D005 | CCB9 second word | Retained count on all three. First word is inclusive latest for a nonempty store | Image and client, §5.1 |
| D006 | CCBB selection | t1 uses the cursor with a lower clamp when refreshed. Telink returns latest | Image, §5.2. Cache timing remains open |
| D007 | CCBA and CCBC | Attach local handler, write the cursor, then enable CCBC. Retain duplicates and gaps for reconciliation | Client and policy, §5.3. Verify first event on each OS |
| D008 | t1 packed record | Packed +10 high RH and +11…12 low temperature become working +12 and +10…11 respectively. Use CCBC wire order | Image 07FCA3A4, §5.2 |
| D009 | Retention | 3584 and 3585 refer to the Telink reclaim boundary before and after append. Neither is a minimum archive size | Image, §5.3. Trust CCB9 |
| D010 | Comfort scale | Read temperatures in hundredths, write in tenths | Image, §6.1 |
| D011 | Comfort order | High precedes low. Only byte 4 supplies both written RH values | Image, §6.1. Protect unequal thresholds |
| D012 | CCD4 | A nonzero authorization helper permits the Telink reset path. t1 tests state 1 | Image, §6.4. No destructive testing performed |
| D013 | CCA1 | Positive count N requires synchronized UTC above 3600 × N | Image, §6.4. Exclude from consumer flows |
| D014 | CCA5 tail | Only +18 is proved to receive the low byte of the journal ordinal. +19…21 remain opaque | Image A298–A29E and BF16, §6.3 |
| D015 | CCA5 storage | Correction interval is a field at offset 16 of a 24-byte block | Image A3FE–A424 |
| D016 | CCA5 persistence | The observed block-write branch requires erased contents. RAM may still change | Image BCA8. Reboot persistence remains open |
| D017 | CCD3 operation 0A | Targets the peer store. PID configuration uses a different sector | Image 07FC770A and 07FC9D64, §7.1 |
| D018 | Export marker | 100 decimal means allow, zero block. It says nothing about an active link | t1 RN lines 1353–1357, §7.2 |
| D019 | Legacy identity | t1 protected identity is a 20-byte M.0013 field. M.0001 carries the exchange | Image 07FCD65C and Android, §8.3 |
| D020 | Enrollment address | Reverse the six displayed octets at the Android compatibility boundary. The platform must supply the actual address | Android 55777C, §8.3 |
| D021 | Legacy timeout | The callback resets local state to 1 and posts event 2 or 3. It contains no direct disconnect call | Image 07FCD73E. Subsequent stack behavior remains open |
| D022 | Optional OOB order | In the conditional branch expect device confirmation, app confirmation, device random, app random | Image and client, §10.3. Deployment support remains open |
| D023 | Login order | App random, device random, device proof, app proof, terminal success | Image and client, §10.2 |
| D024 | Control 23 | Failure, mapped by Android with 22 to −52 | Image and client, §10.1 |
| D025 | Control E0 | Failure consistent with missing binding. Check the account before drawing a conclusion | Image 16804 and client, §10.1. Cause inferred |
| D026 | Control E2 | Conflicting session state. Android requests a renewed login. Reconcile on a fresh connection | Image 16638 and client, §10.1. Cause inferred |
| D027 | First host counter | Start the qualification profile at 1. Firmware proves 1 for the device sender | Policy and open, §11.1. Capture the first authorized host exchange |
| D028 | o2 spec literal | IEEE binary32 445E3852 is approximately 888.88. Do not display it as a sensor measurement | Image DE78, §11.3 |
| D029 | t8 spec behavior | t8 dispatches by service and property and has fallback values. Use S for environmental data | Image E838, §11.3 |
| D030 | System failure | FF is an error. Reject the transaction without relying on a selector echo | Open exact failure framing, §11.4 |
| D031 | SUOTA limits | Relative 17 supplies 244 for PATCH_SIZE. Relative 19 uses a per-connection ROM query consistent with MTU | Image and inference, §12.2. Confirm relative 19 on hardware |
| D032 | SUOTA bank | Use selector zero. The selector at state +17 and initialized field +4 are distinct | Policy, §12.2. Manual bank outcome open |
| D033 | PATCH_DATA | The comparison uses the current write length. Announce one block per write | Image 07FC4690–4696, §12.2 |
| D034 | Certificate width | The metadata length at +24 uses two bytes. Preserve +26…27 independently | Image 1DF66 and 1E02C, §12.3 |
| D035 | Metadata tail | Actual bytes at +72 are `23 1A F9 34`. LE word 34F91A23 | Signed sample, §12.3. D.4 confirms the exact checksum on the sample. General rule unproved |

**Release boundary.** The fixed attribute inventory and offline fixtures are reproducible. The broker, browser and physical unit must still agree on operations that depend on their state. Any new build needs a profile review before inheriting write capabilities.

## Appendix D. Targeted firmware verification

This appendix documents targeted static firmware verification and its implications for the controller. It uses the firmware images, bundles and Android 11.7.709 APK identified in Appendix B. All addresses are hexadecimal. t1 references use virtual addresses. Telink pairs give o2 and t8 file offsets, respectively. Byte offsets and thresholds are decimal unless marked. Multibyte application fields are little-endian. The packet examples are constructed from static evidence, not radio captures. No devices were altered for these appendix-specific verification procedures; the separate consumer workflow tests are summarized in §13.3.

| Topic | Finding | Controller change |
|---|---|---|
| t1 battery | Six-sample rolling mean, three fixed-point segments | Read the one-byte result directly |
| FE95 advertising | t1 rotating objects and Telink discovery and protected formats identified | Parse by frame flags. Keep beacon observations separate from GATT |
| t8 calibration | Threshold and signed direction depend on two timestamps, a baseline and interval | Avoid automatic time writes. Distinguish diagnostic interval writes from calibration learning |
| t8 signed metadata | Exact reflected CRC match with zero initial and final XOR | Check only against this package profile in addition to the signature |
| t1 startup | Strict ten-day age test with extra validity checks | Preserve archives before servicing |
| Service effects | Factory, reset and synthetic history have distinct consequences | Exclude factory operations. Invalidate cached history after any external reset |
| Peer flags | Flash updates are asymmetric | Require full list reconciliation and keep unqualified edits off |
| Legacy identity | Firmware and Android byte order agree on the working representation | Convert display address once at a trusted boundary |
| Update timing | High unsigned delay values have separate branches | Never equate an internal callback with boot |
| Security boundaries | Defensive controller requirements in D.9 | Exploit testing is out of scope; no claim that any attack works or is prevented |

### D.1 t1 battery percentage on S.CCC4

**Wire value.** Exactly one u8 in percent. The clock computes this internally. There is no raw ADC input in the three-byte t1 S.CCC1 notification. Use the following reconstruction for independent fixtures and diagnostics.

At 07FC80EE–07FC8146 a 16-bit sample enters a circular array of six entries. The divisor grows from 1 through 6, then stays at 6. Let `a = floor(sum / populatedCount)`. The conversion at 07FC1550–07FC15C0 divides before multiplying. Define `Q(d,w) = floor(65536 × d / w)`. Apply the indicated branch once.

| Mean ADC code a | Percent |
|---|---|
| a ≤ 1136 | 0 |
| 1137…1360 | `floor(4 × Q(a − 1136, 224) / 65536)` |
| 1361…1584 | `4 + floor(24 × Q(a − 1360, 224) / 65536)` |
| 1585…1705 | `28 + floor(72 × Q(a − 1584, 121) / 65536)` |
| a > 1705 | 100 |

| a | 1136 | 1192 | 1359 | 1360 | 1416 | 1472 | 1583 | 1584 | 1644 | 1704 | 1705 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Percent | 0 | 1 | 3 | 4 | 10 | 16 | 27 | 28 | 63 | 99 | 100 |

The separate display path at 07FC16AA and 07FC8148–07FC8162 tests `floor(3600 × a / 2047) ≤ 2570` only after six samples. In the normal ADC range the last qualifying code is 1461. The scheduling path 07FC8188–07FC81A4 samples on an empty buffer or when seconds are zero and minutes divisible by five. Scheduling depends on the clock task running. Publication at 07FC804C also depends on link state.

### D.2 Advertising and scan data

**Parser boundary.** Treat the payload as a sequence of BLE advertising data structures. A length byte L counts the type and its data, excluding L itself. At an AD boundary, zero terminates padding. Reject structures extending outside the packet. For type `16` with bytes `95 FE`, service data starts after those UUID bytes. Some scan APIs already provide that slice. Never strip a second UUID from it. Offsets below start at the first frame-control byte. Neither the chooser nor a GATT read should be treated as a raw advertising capture.

#### t1 · rotating plaintext objects

The normal builder emits `03 02 1A 18` followed by `L 16 95 FE` and the service data below. The first element is an incomplete 16-bit service list containing 181A. It does not establish an accessible 181A service. A separate scan-response buffer supplies `03 03 F5 FE`. The local name is LYWSD02. Let the platform combine name and scan data.

| Offset | Size | Data |
|---|---:|---|
| 0 | 2 | `70 20`, frame control 2070 |
| 2 | 2 | `5B 04`, PID 045B |
| 4 | 1 | Counter low byte, wraps modulo 256 |
| 5 | 6 | Stack-order address. Reverse the six bytes for conventional display |
| 11 | 1 | Capability `09` |
| 12 | 2 | Object ID |
| 14 | 1 | Value size n |
| 15 | n | Value. Require service data length 15 + n |

| Object bytes | Value | L in outer AD |
|---|---|---|
| `04 10 02 tt tt` | i16 tenths °C. The producer divides signed hundredths by ten toward zero | `14` |
| `0A 10 01 pp` | u8 battery percent | `13` |
| `06 10 02 hh hh` | u16 tenths % RH. Initial construction multiplies integer RH by ten | `14` |

A synthetic complete advertising buffer is `03 02 1A 18 14 16 95 FE 70 20 5B 04 2A 06 05 04 03 02 01 09 04 10 02 CE FF`. It represents −5.0 °C. The order in the advancing state machine is temperature, battery, humidity, then repeat. The first observed packet can be any of them. At 07FC7284–07FC72DA, when the new RH word equals the preceding two bytes in the shared object-value buffer, the update path increments it by one before publication. The preceding object may be a different type. Do not infer an actual 0.1% change or always subtract one. Preserve the original measurement and source.

**Evidence.** 07FD00C0 contains the capabilities, frame-control seed and interval words. 07FC6FA6 wraps 07FC6D1C. 07FC7100–07FC7236 constructs a frame, 07FC7246–07FC72F4 updates one while advertising, and 07FC72F6 loads interval words of 1600, nominally 1000 ms in BLE units. Rotation is task-driven. This does not promise delivery of one different object every second.

#### o2 and t8 · FE95 v5

The normal service-data path uses `02 01 06 L 16 95 FE` followed by the selected value. L equals three plus the service-data length. Both devices may use LYWSD02MMC. PID bytes are `E4 16` on o2 and `42 25` on t8. Matching these bytes identifies a candidate profile only.

| Offset or cursor | Width | Decode |
|---|---:|---|
| 0 | 2 | Frame control. Version is the upper nibble of the high byte. Check version 5 before applying this layout |
| 2 | 2 | Product ID |
| 4 | 1 | Low byte of the counter |
| 5 if mask 0010 | 6 | Stack-order MAC, otherwise consume zero |
| Next if mask 0020 | 1 or more | Capability byte. The analyzed basic branch has `08`. The general builder can append further fields. Do not extrapolate a fixed skip to other configurations |
| Next if mask 0040 | Variable | Object section. For the protected branch mask 0008 is also set. Process the entire protected section before interpreting object values |
| End of protected section | 3 + 4 | Three high counter bytes in little-endian order, then four authentication-tag bytes. The three bytes follow the protected object data |
| End if mask 0080 | 2 | Optional trailing field outside the protected section in the general builder. Reserve for a qualified profile |

**Discovery example.** With the input configuration at +13 equal to 04 and the capability mask at +10 zero, the basic builder produces the shape `02 01 06 0F 16 95 FE 30 5A PIDlo PIDhi C0 M0 M1 M2 M3 M4 M5 08`. The counter can be reused on frames with no object. Optional additional AD structures can follow. This reconstruction describes one branch. Other packets can differ.

**Object examples.** In the regular one-object path, a value of up to three bytes selects the MAC-present form. The four-byte temperature value selects the shorter header without a MAC. Under the analyzed configuration the corresponding protected service-data layouts are as follows. C0…C3 are counter bytes, M is the six-byte address, X is ciphertext and T is the four-byte tag.

| Example | Reconstructed service data | AD length L |
|---|---|---|
| Temperature | `48 58 PIDlo PIDhi C0 X[7] C1 C2 C3 T[4]` | `16` |
| Humidity or one-byte battery | `58 58 PIDlo PIDhi C0 M[6] X[4] C1 C2 C3 T[4]` | `19` |
| Event with empty value | `58 58 PIDlo PIDhi C0 M[6] X[3] C1 C2 C3 T[4]` | `18` |

A separate fallback uses manufacturer AD type FF and company bytes `8F 03`. Do not treat those as an FE95 prefix. For an authorized decoded object, consume `ID:u16, size:u8, value[size]` until the object section is exhausted. The object ID combines 4000 hex, SIID shifted left ten, the low nine bits of (instance − 1000), and 0200 hex for events. This namespace differs from t1.

| Plain object prefix | Meaning | Evidence |
|---|---|---|
| `01 4C 04` | Service 3, property 1001, binary32 °C. The callback can fall back to 27.0 | DC3C/E5FC and E032/EB8E |
| `02 4C 01` | Service 3, property 1002, whole % RH. Fallback 50 | DC3C/E5FC and E046/EBA2 |
| `03 48 01` | Service 2, property 1003, battery percent | A12E/A8DA and 1A338/1AF44 |
| `01 4A 00` | Service 2, event 1001 with no arguments, low power | A1AC/A958 and 1A404/1B010. Empty-body encoding is inferred |

The builder at 195A8/1A1B4 adds presence flags, writes the counter and appends the protected trailer. The discovery profile starts at 19AC8/1A6D4. The periodic and queued callers invoke the builder at 19EE0/1AAEC and 1A0B2/1ACBE. The periodic registration at E02A/EB86 passes 1100 to the timer setup. Radio scheduling and actual object cadence are unmeasured. Treat protected bytes as opaque unless an authorized provider authenticates them. Never merge unauthenticated advertisements into authoritative stored history.

### D.3 t8 clock calibration and S.CCA5

**Three different paths.** The calibration learner is reached from successful five- and six-byte **S.CCB7** UTC writes at A5A2 and A62C. The separate S.CCA5 clock paths at A42C–A4FC set the clock without those calls. The ten-byte S.CCA5 path at A3B4–A424 takes a u32 interval at +6. It does not apply the learning threshold to that u32. It updates RAM and attempts a configuration write at block +16 only on the erased 24-byte block branch. Never expose arbitrary interval writes.

Let N be the new UTC in the clock write, D the device UTC sampled before the write, B the stored baseline at block +0 and I the interval at block +16, all u32 seconds. The test at 93D2 checks just the first 16 bytes for erased state. I defaults to 864000 only when the interval word is FFFFFFFF. Return codes below are internal decimal bytes. They are not ATT errors.

| Decision in order | Result | Evidence |
|---|---|---|
| First 16 bytes all FF | Seed +0 and +20 with N, save the 24-byte block, return 0. No learned magnitude yet | 93C6–93EE |
| E = (N − B) mod 2³² is below I | Store N at +20, leave B alone, return 255 (−1) | 9400–9416, 943A–945E |
| D > N | Fast clock branch. Compute magnitude using D − N. Direction 1 subtracts | 9418–941C, 9460–949C, 9508 |
| D ≤ N and D ≤ 1640966399 | Too early for slow branch. Store N at +20, return 252 (−4) | 941E–9438 |
| D ≤ N and D > 1640966399 | Slow clock branch. Compute magnitude using N − D. Direction 0 adds | 94B4–94F0, 9542 |
| Fast magnitude outside 10…300 | Store N at +20, return 254 (−2) | 9492–94B2 |
| Slow magnitude outside 10…300 | Store N at +20, return 253 (−3) | 94E6–9506 |
| Magnitude accepted | Save magnitude +4, direction +8, enabled word 1 at +12, reread interval at +16 and N at +20. Preserve original B. Return 0 | 9516–954E |

**Exact magnitude.** For a positive, well-ordered interval, `M = floor(((abs(D − N) × I) mod 2³²) / E)`. The firmware performs a 32-bit multiply before division. The test is `((M − 10) mod 2³²) ≤ 290`. Both 10 and 300 pass. The D cutoff is 2021-12-31 15:59:59 UTC and applies to just one branch. E equal to I passes the age test. The baseline remains the original value after a successful estimate. Use wide integers or BigInt for diagnostic calculations. Refuse inconsistent, zero or wrapped time bases in the controller. A rejected estimate does not undo the earlier clock write. The callers clear the RAM magnitude on nonzero return.

**Checks.** With B = 1700000000, I = 864000 and N = 1700864000, device times N + 9 and N − 301 reject. N + 10 yields magnitude 10 and direction 1. N − 300 yields 300 and direction 0. At E = 2I a difference of 20 seconds yields magnitude 10. The scheduled worker at 9654 is a separate step with its own pending, calendar and 03:30 tests. Its direction arithmetic is described in §6.3.

### D.4 t8 signed package checksum

The signed t8 sample has 152197 bytes. The following was recomputed with both a bitwise implementation and an independent library calculation. The checks use half-open file offsets.

| Input span | Raw reflected CRC-32, init 0 and xorout 0 | Standard IEEE CRC-32 |
|---|---|---|
| Image [0,150852) | `4B99003B` | `FFFFFFFF` |
| First 72 metadata bytes [150852,150924) | `DBA1035B` | `D463B809` |
| Image plus those 72 bytes [0,150924) | **`34F91A23`** | `245EFCA4` |
| Image plus all 76 metadata bytes [0,150928) | **`00000000`** | `0054C7C6` |

Initialize a 32-bit register to zero. For every input byte XOR it into the low byte of the register. Repeat eight times, shifting right logically one bit and XORing `EDB88320` when the pre-shift low bit was 1. Use the resulting register with no final complement. The equivalent zlib expression is `zlib.crc32(data, 0xffffffff) ^ 0xffffffff`.

The word at metadata +72 is therefore exactly `23 1A F9 34` in file order. It covers the complete raw image including its own footer and tag bytes +0…71. It excludes itself, the certificates and signature. The independently verified ECDSA signature **includes** this CRC word. This establishes the match for the analyzed file. It does not establish a required check in the bootloader or across suppliers. A CRC match cannot authorize an update. There is no signed o2 comparison file.

### D.5 t1 startup and archive preservation

The initialization sequence at 07FC8576–07FC8588 loads settings, scans the archive, then calls 07FC8478. That function refreshes the clock, reads the current seconds C and asks for one record at the newest index. Let H be its stored UTC. The age-based clear occurs only if **all** of the following hold.

1. The returned record count equals one.
2. H differs from FFFFFFFF and H is strictly less than C.
3. C − H is strictly greater than 864000 seconds.
4. H is strictly greater than `5F2441E0`, decimal 1596211680, or 2020-07-31 16:08:00 UTC.

The comparisons at 07FC84A8–07FC84D4 are unsigned. Exactly ten days does not pass. A missing record, erased timestamp, equal or backward clock, or timestamp at the cutoff does not pass. The clock accessor at 07FC90E2 returns a status alongside C. The caller uses the stored time word without a separate branch on that status. No inference about RTC survival across battery removal is warranted.

On the clear branch, 07FC9D30 erases the settings and peer areas and all 19 history sectors. 07FC9D74 also clears two additional sectors. The path reloads state, sets +480 minutes and rescans history. There is no basis for treating this as confirmed cloud unbinding. The check runs at startup. A clock write does not directly run this check. Preserve data before lengthy storage, substantial clock changes or firmware servicing. On return, read identity, bounds, units, clock and permitted owner state afresh.

### D.6 Service effects and synthetic history

These are descriptions for detecting external changes and protecting archives. No factory activation sequence is included. Consumer controllers must not grant F, synthesize history on a device or attempt a reset to diagnose a read failure.

| Path | Shape and effect | What to invalidate |
|---|---|---|
| t1 F.TEST | Four-byte comparison in a value with a 20-byte ceiling. The accepted branch changes display/test state, erases all 19 history sectors through 07FC9C1A and refreshes the display | History and visible mode. This path does not demonstrate the complete t1 startup reset |
| Telink F.TEST | Four-byte manufacturing command. Disconnect request, archive erase, explicit history bookkeeping reset, configuration and account cleanup request, factory state changes | All history indices including any saved cursor, settings and sessions. Confirm state on a fresh connection |
| Telink S.CCD4 | One-byte owner reset path. It checks application authorization, clears history, saves the cleared store, requests account cleanup and restarts | History contents, settings and credentials. A nonzero next index may survive an empty archive |
| Telink S.CCA1 | Three-byte service value with a selector at 0 and positive u16 record count N at 1. Checks synchronized time. Disconnect request, clear, generate N hourly records and restart | Entire archive, cache and connection epoch |

**Index semantics.** On o2/t8 the common history clear at AE3C/B640 erases 15 sectors, moves the retained floor to the next index and resets the write position. The factory-specific ABCC/B3D0 additionally zeros all four bookkeeping words. The user reset calls ABBC/B3C0 to persist the cleared state. Both issue the same internal account cleanup request. A request is insufficient proof that persistent keys were deleted, that an account was removed or that the cloud agreed. Treat both as destructive. Reconnect and reconcile through the authorized provider.

**Synthetic record recognition.** Let U be the clock UTC sampled by the generator. Require U > 3600 × N. Define `T0 = floor((U − 3600 × N) / 3600) × 3600`. For ordinal i from zero through N − 1 the append sequence is as follows.

| Field | Formula |
|---|---|
| UTC | `T0 + 3600 × i`. Last is the start of the preceding hour |
| Low temperature, integer tenths °C | `((400 + 10 × i) mod 700) − 100` |
| High temperature, integer tenths °C | low + 20 |
| Low RH, whole % | `20 + (i mod 60)` |
| High RH, whole % | low + 2 |
| Index | Assigned by the ordinary append function. Derive it from the returned record |

For N = 3 and U = 1700000000, the timestamps are 1699988400, 1699992000 and 1699995600. The first record has 32.0/30.0 °C and 22/20% RH. The temperature sequence repeats every 70 records, RH every 60 and their joint pattern every 420. The comparison and append loops are 987A–992C and 9D7A–9E2C. A pattern match alone is insufficient to discard data. Mark it for review and retain the original.

### D.7 t1 peer storage and legacy identity

**P.CCC4.** The application-level nine-byte request and P.CCC5 export remain as in §7. The persistent representation is a 256-byte list of 32 eight-byte slots. Each holds six address bytes, one lifecycle byte and one policy byte. A deletion marks a record inactive. Free space and the active count are different. A full-store branch can compact records. In the observed flag-change paths, one direction edits a field in place. The reverse direction retires the old record and writes a replacement in the next physical position. The ordinary free-slot search is not established for that replacement. Overwrite safety is unproved. Keep flag transitions unavailable by default. Verify the entire authorized export before and after a qualified edit. Stop on a lost, duplicate or unrelated changed entry. Never issue an automatic repair write.

**MAC representation.** Android classes13 code item 55777C splits the printed address, parses each hexadecimal component and places octet i at index 5 − i for six octets. Code items 5577D0 and 557838 both call that converter before the ARM64 JNI entry points at 0BC0 and 0DC0. They form the two PID bytes low first. In t1, 07FC5020 → 07FC67DA obtains six stack bytes. Initialization at 07FCD26C–07FCD27C puts them immediately before the product halfword. The advertising builder uses the same getter. Both legacy callers consume that six-byte buffer without another reversal. This is static consistency across the callers. The Dialog ROM address acquisition and a real pairing transcript remain unobserved.

For an artificial display address `01:02:03:04:05:06` the expected provider representation is `06 05 04 03 02 01` and the t1 PID is `5B 04`. Use neither a browser device ID nor an unverified advertisement as an authorization credential.

**Registration scope.** The legacy transaction uses four-byte M.0010 control, a 12-byte central offer and 12-byte reply on M.0001, a four-byte M.0001 confirmation, a protected 20-byte identity on M.0013 and a four-byte control result. An authorized integration owns registration constants, key material and account decisions. Existing-owner login is separate. No unauthorized replacement-key derivation, factory activation bytes or account takeover procedure is documented here.

### D.8 Telink DFU timing and verification outcomes

**Operation 4.** The four-byte body is an unsigned delay in seconds, sent with the operation and body length specified in §12.4. The code at 18614/19220 stores it and requests checkpoint removal. The scheduling worker is separate from package validation. In the observed state-4 path it waits on a connection-related flag before dispatching the delay. The disconnect processing at 17030/17C3C calls 18678/19284, which releases that wait when the transfer state is 4. Do not count from the start of the ATT write.

| Delay as u32 | Worker behavior once released |
|---|---|
| 0 | Internal callback event 4 with subvalue zero when installed, then immediate switch routine. The routine reaches restart through 3C50 → 4D64 or 3EA0 → 4FB4 |
| 1…59 | Arm a timer for 1000 × delay milliseconds and set remaining seconds to zero |
| 60 decimal through FFFFFFFD hex | Arm a 60000 ms timer and subtract 60. Repeat on service. For 61 the sequence is 60 s, then 1 s, then the zero case |
| FFFFFFFE | Internal event 4 with subvalue 1 if the callback is installed. No switch call or timer is visible on this branch. A subsequent reboot is unproved |
| FFFFFFFF | Leaves this dispatch without that callback, timer or switch. It is also the initialized delay sentinel |

**Boundary proof.** 17D30–17D5E and 1893C–1896A first exclude zero and 1…59. Adding three and testing unsigned carry with a nonzero result selects only FFFFFFFE and FFFFFFFF. FFFFFFFD wraps to zero at that addition, taking the minute path. The selected cases are separated by adding two. The ordinary timer paths begin at 1803A/18C46 and 18070/18C7C. Special delay values therefore do not guarantee switching on the next disconnect. A production controller should expose only qualified ordinary schedules.

**Signature state.** The initialized validation byte in both analyzed images is `11` hex. It is separate from the DFU operation state, wire status and session status. The three explicit certificate or package-signature failure branches set it to 1 and report operation failure with status 2. The final signature-success branch sets it to 0 and reports success, making the operation eligible for scheduling. The tag/certificate parse-error branch does not appear to initialize a new verification result. The initial-state parse failure is associated with status 6. An unsigned file must fail the frontend preflight. Do not assume that every invalid input produces one deterministic device status, or trust a prior status for another package.

The positive example is the analyzed signed t8 file. Its chain and signature passed offline verification, and an altered signed byte failed. Neither malformed nor unsigned files were transmitted. Repeated-transaction behavior and active boot remain unqualified. Require a fresh, independently verified package and identity for every update. Never infer authorization from the internal byte.

### D.9 Defensive requirements and unresolved security questions

The following rows specify defensive controller requirements and the limits of the available evidence. They do not certify security properties of any peripheral profile. Peripheral vulnerability hypotheses are unverified and this specification does not provide vulnerability reproduction steps, credential replacement, authentication bypass or replay techniques.

| Question | Implementation rule | Verification boundary |
|---|---|---|
| RXFER initialization and missing frames | Keep an explicit sequence-presence map and validated length for each slot. Support all octet values. An empty slot is a state, never a byte string. Reject contradictory repeats and acknowledge complete coverage only | The revision 1.2 offline suite tests the frontend receiver with repeated content, omissions and out-of-order delivery. It does not establish a collision in either peripheral |
| Re-registration and A2 | Require an account-approved new-device transaction. Treat an existing or uncertain binding as ineligible. Minimize and redact DID information. A capability mask describes supported input and output. It cannot authorize an ownership change | No claim of unauthenticated DID disclosure or key replacement. Existing credentials require provider reconciliation |
| F.TEST and S.CCD4 access | Exclude F from requested services. Keep service operations behind independent owner authorization. Check both device and cloud state after any reset | D.6 describes consequences. It does not classify any path as a way to bypass authentication or prove credential erasure |
| Counter zero and duplicates | Track the full directional counter and a session epoch. Begin the qualified profile at 1. Refuse full counter zero and repeats. A low word of 0000 can also represent a nonzero extended counter. Use the early renewal policy in §11.1 | This is frontend policy. No peripheral replay acceptance is claimed |
| Authentication failure | On any failed tag, release no plaintext. Revoke session state, detach listeners, fail pending work and request a local disconnect. Do not await a remote cleanup action before invalidating the session | The offline cryptography tests reject altered tags. Local disconnect and the remote firmware's reaction are independent. Whether the peripheral closes the link on this path is unverified |

**Acceptance additions.** For G03 compare the source and units of a passive observation against a contemporaneous S.CCC1 reading. For G04 distinguish CCB7 clock changes from CCA5 diagnostics. For G05 retain a pre-service archive and verify a new generation after externally performed maintenance. For G08 record an authorized read-only list snapshot. For G11 test rejection in an isolated frontend mock. For G12 record delay, disconnect, validation result and running version separately. Keep all affected features disabled until their applicable checks pass.

## Appendix E. Firmware bytes and inline conformance vectors

There are two kinds of evidence here. The firmware tables reproduce short instruction-byte ranges read directly from the three images identified in Appendix B for evidence. The test vectors are constructed inputs and computed outputs, not captured device traffic. The controller rules in D.9 remain separate from observed behavior. For consumer workflow hardware validation, see §13.3.

For t1 the start is a virtual address. Subtract 07FC0000 and add 40 hex for a file offset. For Telink it is a file offset. Code rows retain the original TC32 bytes before instruction translation. Instruction bytes belong to the image. Only the explicitly labeled characteristic values belong in GATT tests. Within each hex string, decode successive pairs left to right. ∅ represents exactly zero bytes.

### E.1 History state after service operations

**Observed in both Telink images.** Track the four u32 words of the history control structure in order of offsets +0, +4, +8 and +12. Write the previous next index as J. The common clear leaves (J, 0, J, 0). The factory path then stores (0, 0, 0, 0). The user reset passes the cleared structure to the persistence routine without the additional zeroing. If J was already zero, these states are indistinguishable. A zero retained count does not establish which transition occurred.

| Image | Start | Bytes in file order | Observation |
|---|---|---|---|
| o2 | `0000AE54` | `04 0B 9A 58 1A 50 00 A2 DA 50 5A 50` | Load the word at +8, store at +0, then zero +12 and +4 |
| t8 | `0000B658` | `04 0B 9A 58 1A 50 00 A2 DA 50 5A 50` | Corresponding copy and two zero stores |
| o2 | `0000972E` | `01 90 85 9B 01 90 4B 9A` | Factory path calls AE3C, then ABCC |
| t8 | `00009C26` | `01 90 0B 9D 01 90 D1 9B` | Factory path calls B640, then B3D0 |
| o2 | `0000ABD0` | `00 A2 9A 50 1A 50 DA 50 5A 50` | Load zero and store at +8, +0, +12 and +4 |
| t8 | `0000B3D4` | `00 A2 9A 50 1A 50 DA 50 5A 50` | Same four stores |
| o2 | `00009AAE` | `01 90 C5 99 01 90 83 98` | User reset calls AE3C, then ABBC |
| t8 | `00009FAE` | `01 90 47 9B 01 90 05 9A` | User reset calls B640, then B3C0 |
| o2 | `0000ABBC` | `00 65 02 08 FF 97 3C 9F 00 6D` | Pass the current structure to AA3C |
| t8 | `0000B3C0` | `00 65 02 08 FF 97 3C 9F 00 6D` | Pass the current structure to B240 |

**Open on the available evidence.** Actual persistence across reset depends on completion of flash I/O and the next startup scan. The ordinary save path calls A910/B114 from AAFC/B300. Its invocation alone cannot prove the next boot state. Both service paths request account cleanup as recorded in D.6. No post-reboot registration-store result was observed for these service paths.

### E.2 t1 battery S.CCC4

The following instructions link the fixed-point converter to the one-byte characteristic. The input mean is a device-internal u16. No ADC word is transmitted by S.CCC4.

| Image | Start | Bytes in file order | Observation |
|---|---|---|---|
| t1 | `07FC8138` | `20 46 55 F7 3D FF 80 B2 A8 81 F9 F7 05 FA A8 73` | Divide the accumulated sum by the count, narrow to u16, call 07FC1550, store the result byte |
| t1 | `07FC1550` | `10 B5 5B 49 88 42 01 D9 64 20 10 BD` | Compare with 1705. Larger values return 100 |
| t1 | `07FC15B0` | `00 04 E0 21 5C F7 16 FD 80 02 00 0E` | Low segment. Shift the numerator, divide by 224, then scale with shifts |
| t1 | `07FC158E` | `00 04 E0 21 5C F7 27 FD 18 21 48 43 00 14 00 1D` | Middle segment. Divide by 224, multiply by 24, shift and add 4 |
| t1 | `07FC156A` | `00 04 79 21 5C F7 39 FD 48 21 48 43 00 14 1C 30` | High segment. Divide by 121, multiply by 72, shift and add 28 |
| t1 | `07FC805E` | `B6 4B 00 22 3C 33 01 21 47 F7 E8 FF` | Address state +60 and publish a value of length one via the stack |

**Computed curve points.** For each row let all populated samples have the given mean. Below or at 1136 the result is zero. Above 1705 it is 100. For a segment with (lower, upper, base, span), compute Q = floor((mean − lower) × 65536 / (upper − lower)), then percent = base + floor(Q × span / 65536). Use (1136,1360,0,4), (1360,1584,4,24) or (1584,1705,28,72), open at the lower endpoint and closed at the upper endpoint.

| Mean code | Internal u16 LE | Percentage | S.CCC4 value |
|---|---|---|---|
| 0 | `0000` | 0 | `00` |
| 1135 | `6F04` | 0 | `00` |
| 1136 | `7004` | 0 | `00` |
| 1137 | `7104` | 0 | `00` |
| 1192 | `A804` | 1 | `01` |
| 1248 | `E004` | 2 | `02` |
| 1304 | `1805` | 3 | `03` |
| 1359 | `4F05` | 3 | `03` |
| 1360 | `5005` | 4 | `04` |
| 1361 | `5105` | 4 | `04` |
| 1416 | `8805` | 10 | `0A` |
| 1461 | `B505` | 14 | `0E` |
| 1462 | `B605` | 14 | `0E` |
| 1472 | `C005` | 16 | `10` |
| 1583 | `2F06` | 27 | `1B` |
| 1584 | `3006` | 28 | `1C` |
| 1585 | `3106` | 28 | `1C` |
| 1644 | `6C06` | 63 | `3F` |
| 1704 | `A806` | 99 | `63` |
| 1705 | `A906` | 100 | `64` |
| 1706 | `AA06` | 100 | `64` |
| 2047 | `FF07` | 100 | `64` |

**Open at ROM.** The image calls 07F1DFB8 for the mean, 07F1DFE4 for the scaled divisions and 07F1003A for publication. Their bodies are outside the analyzed application image. The table uses integer quotient semantics inferred from the call sites. No physical ADC calibration or notification timing can be measured from these bytes.

### E.3 M.001C system replies

The normal reply contains the request selector, the number of payload bytes and the payload. The raw version literals below include the adjacent NUL for comparison. The callback copies ten bytes. The returned value ends at the last digit.

| Image | Start | Bytes in file order | Observation |
|---|---|---|---|
| o2 | `0000DBD4` | `00 AD 13 C1 01 A3 23 42` | Selector 00 branch and one-byte length |
| o2 | `0000DBF0` | `02 A2 1A 40` | Store payload byte 02 |
| o2 | `0000DC00` | `02 AD 06 C0` | Test selector 02 |
| o2 | `0000DC12` | `0A A3 23 42` | Store length 0A |
| o2 | `0000DC2A` | `03 09 0A A2 01 90 A1 98` | Load literal address and copy ten bytes |
| o2 | `0001F930` | `32 2E 30 2E 31 5F 30 30 36 30 00` | Firmware string and following NUL |
| o2 | `0001754C` | `33 48 2B 40 21 4A 69 40 02 B1 09 F6 09 FE C5 87` | Copy selector and size to the reply header. Add two for total length |
| t8 | `0000E594` | `00 AD 13 C1 01 A3 23 42` | Selector 00 branch and one-byte length |
| t8 | `0000E5B0` | `02 A2 1A 40` | Store payload byte 02 |
| t8 | `0000E5C0` | `02 AD 06 C0` | Test selector 02 |
| t8 | `0000E5D2` | `0A A3 23 42` | Store length 0A |
| t8 | `0000E5EA` | `03 09 0A A2 01 90 6F 99` | Load literal address and copy ten bytes |
| t8 | `00020B34` | `32 2E 30 2E 31 5F 30 30 32 31 00` | Firmware string and following NUL |
| t8 | `00018158` | `33 48 2B 40 21 4A 69 40 02 B1 09 F6 09 FE C5 87` | Copy selector and size to the reply header. Add two for total length |

| Model | Request | Expected notification | Total bytes | Decoded result |
|---|---|---|---|---|
| o2 | `00` | `000102` | 3 | 02 |
| o2 | `02` | `020A322E302E315F30303630` | 12 | 2.0.1_0060 |
| t8 | `00` | `000102` | 3 | 02 |
| t8 | `02` | `020A322E302E315F30303231` | 12 | 2.0.1_0021 |

### E.4 Existing-owner t1 login

This example covers §8.2 using an invented, already provisioned token. It has no enrollment step. Each field transform starts with fresh RC4 state for its specified key and processes the complete four-byte input. The control is transmitted in literal byte order. Plain comparison words are internal values.

| Image | Start | Bytes in file order | Observation |
|---|---|---|---|
| t1 | `07FCD8D0` | `F6 49` | Load login control literal |
| t1 | `07FCDCAC` | `00 BC 43 CD` | Login control |
| t1 | `07FCEB0E` | `33 49 03 98 88 42` | Load central comparison literal and compare |
| t1 | `07FCEBDC` | `09 AC BF 93` | Central proof before transformation |
| t1 | `07FCEB34` | `35 48 03 90` | Load and stage device comparison literal |
| t1 | `07FCEC0C` | `C9 58 9A 36` | Device proof before transformation |

| Step | Meaning | Raw hex |
|---|---|---|
| 1 | Synthetic token T, local only | `202122232425262728292A2B` |
| 2 | Synthetic four-byte random R, local only | `10203040` |
| 3 | Central → M.0010 control | `00BC43CD` |
| 4 | M.0001 → central, transform R with T | `D64F8372` |
| 5 | Local K, XOR R with the first four bytes of T and retain the remaining eight | `300112632425262728292A2B` |
| 6 | Internal central comparison word | `09ACBF93` |
| 7 | Central → M.0001, transform central word with K | `CA0BCA18` |
| 8 | Internal device comparison word | `C9589A36` |
| 9 | M.0001 → central, transform device word with K | `0AFFEFBD` |

Nettle and libgcrypt independently produced the same three transformed fields with the exact 12-byte keys. The wire example is synthetic. This example was not obtained from a device or account login. The reference Node harness checks the working-key combination and literal words. Its default provider is not required to implement RC4.

### E.5 RXFER out-of-order and missing-frame fixtures

**Synthetic receiver test.** Generic type 00, capacity 18, one requested missing sequence per reply, 40 logical data bytes. Each row is a complete characteristic value. The sequence prefix is little-endian. The object has three frames containing 18, 18 and 4 payload bytes. These examples exercise the reference assembler independently of any device's receive-buffer implementation.

| Symbol | Direction or use | Raw hex |
|---|---|---|
| START | Sender | `000000000300` |
| READY | Receiver | `00000101` |
| F1 | Sender | `0100000102030405060708090A0B0C0D0E0F1011` |
| F2 | Sender | `020012131415161718191A1B1C1D1E1F20212223` |
| F3 | Sender | `030024252627` |
| MISSING 2 | Receiver | `000001050200` |
| SUCCESS | Receiver | `00000100` |
| OUTPUT | Reassembled bytes | `000102030405060708090A0B0C0D0E0F101112131415161718191A1B1C1D1E1F2021222324252627` |

| Case | Sequence after START and READY | Expected result |
|---|---|---|
| Out of order | F2, F1, identical F2, F3 | SUCCESS and exactly one OUTPUT. No duplicate bytes |
| Gap | F1, F3 | MISSING 2 and incomplete output. Finalize must fail |
| Repair | Continue the gap case with F2 | SUCCESS and exactly the same OUTPUT as the first case |

### E.6 AES-128-CCM known-answer tests

These are standalone primitive tests for a library or provider. They have no GATT counter prefix, RXFER framing, padding or device credential. The plaintext lengths cover empty input, both sides of a single AES block, a multiblock object and 256 bytes. Each case has a distinct 12-byte nonce. The transmitted cryptographic output for a test is the concatenation of its ciphertext and four-byte tag.

The key is `000102030405060708090A0B0C0D0E0F` in every case. AAD is the exact byte string in the table and is excluded from the ciphertext. Each plaintext is the indicated prefix of the byte sequence 00 through FF. The complete inputs and results are printed below. The negative input keeps the entire ciphertext and replaces only the tag with the supplied bad tag. The last tag byte differs by XOR 01. Empty plaintext still requires an authenticated tag.

| ID | Length | Nonce | AAD | Correct tag | Bad tag |
|---|---|---|---|---|---|
| C00 | 0 | `101112131415161718191A00` | ∅ | `53047A8E` | `53047A8F` |
| C01 | 0 | `101112131415161718191A01` | `A0A1A2A3A4A5A6A7` | `1A92AF24` | `1A92AF25` |
| C02 | 1 | `101112131415161718191A02` | ∅ | `B4498ACD` | `B4498ACC` |
| C03 | 1 | `101112131415161718191A03` | `A0A1A2A3A4A5A6A7` | `DEFAA081` | `DEFAA080` |
| C04 | 15 | `101112131415161718191A04` | ∅ | `6A79B9EC` | `6A79B9ED` |
| C05 | 15 | `101112131415161718191A05` | `A0A1A2A3A4A5A6A7` | `5CADC2BA` | `5CADC2BB` |
| C06 | 16 | `101112131415161718191A06` | ∅ | `E33FA495` | `E33FA494` |
| C07 | 16 | `101112131415161718191A07` | `A0A1A2A3A4A5A6A7` | `59AAC5EE` | `59AAC5EF` |
| C08 | 17 | `101112131415161718191A08` | ∅ | `A3B7B79C` | `A3B7B79D` |
| C09 | 17 | `101112131415161718191A09` | `A0A1A2A3A4A5A6A7` | `CE4E63BC` | `CE4E63BD` |
| C10 | 40 | `101112131415161718191A0A` | ∅ | `F0FC26D3` | `F0FC26D2` |
| C11 | 40 | `101112131415161718191A0B` | `A0A1A2A3A4A5A6A7` | `F97E8EFE` | `F97E8EFF` |
| C12 | 256 | `101112131415161718191A0C` | ∅ | `6C8AA725` | `6C8AA724` |
| C13 | 256 | `101112131415161718191A0D` | `A0A1A2A3A4A5A6A7` | `3653CB59` | `3653CB58` |

**Raw plaintext by length.** The two cases on each row share the same input bytes. Visual line wrapping does not introduce extra bytes.

| Cases | Bytes | Plaintext hex |
|---|---|---|
| C00 / C01 | 0 | ∅ |
| C02 / C03 | 1 | `00` |
| C04 / C05 | 15 | `000102030405060708090A0B0C0D0E` |
| C06 / C07 | 16 | `000102030405060708090A0B0C0D0E0F` |
| C08 / C09 | 17 | `000102030405060708090A0B0C0D0E0F10` |
| C10 / C11 | 40 | `000102030405060708090A0B0C0D0E0F101112131415161718191A1B1C1D1E1F2021222324252627` |
| C12 / C13 | 256 | `000102030405060708090A0B0C0D0E0F101112131415161718191A1B1C1D1E1F202122232425262728292A2B2C2D2E2F303132333435363738393A3B3C3D3E3F404142434445464748494A4B4C4D4E4F505152535455565758595A5B5C5D5E5F606162636465666768696A6B6C6D6E6F707172737475767778797A7B7C7D7E7F808182838485868788898A8B8C8D8E8F909192939495969798999A9B9C9D9E9FA0A1A2A3A4A5A6A7A8A9AAABACADAEAFB0B1B2B3B4B5B6B7B8B9BABBBCBDBEBFC0C1C2C3C4C5C6C7C8C9CACBCCCDCECFD0D1D2D3D4D5D6D7D8D9DADBDCDDDEDFE0E1E2E3E4E5E6E7E8E9EAEBECEDEEEFF0F1F2F3F4F5F6F7F8F9FAFBFCFDFEFF` |

**Complete ciphertext by case.** Append the corresponding tag above exactly once. A valid open returns precisely the matching input, including zero bytes for C00 and C01. Every invalid open must reject, including both empty-message cases.

| ID | Bytes | Ciphertext hex |
|---|---|---|
| C00 | 0 | ∅ |
| C01 | 0 | ∅ |
| C02 | 1 | `12` |
| C03 | 1 | `43` |
| C04 | 15 | `BF39986D5C092C76D64226FFF6F711` |
| C05 | 15 | `CE444A8DEBD761A497DB8412BA9040` |
| C06 | 16 | `895EEE207C8312B172D2D4B712BD2C1B` |
| C07 | 16 | `50A1163313555165E457E2A469C84E67` |
| C08 | 17 | `8DBB2D2986D8B0DD75E1EEC7F8B9028448` |
| C09 | 17 | `EABE8AB71DEFB905218D35339AE7E1624E` |
| C10 | 40 | `3F0A5160EEBEA8F85DF53C4F06BA190D319EBA83B2020BC48DA9E0FFBD15AA155F41B101C8FA2CE3` |
| C11 | 40 | `155CF8BE4E99771874BC78819F0760FA59E0AC944595C197392DC4E99FDBBF60F7ED443DC75EB4BD` |
| C12 | 256 | `5469EED90CFEB15C0D82CA8014C243BB0738AB0959AE8E3CCB9BCCB936CCCC571028F87041E5C8F8AA57F7AF41D6F096C48EF9A172CD657091570328F887154852688B70BA8D208CC57BD5EF9B26DC1B1AF2EFDA93934036B84B0B6002550C92A4B1643764909C79410970A6A3210D8E06F15614AB50AD95EBFE4577C1849B2766C94C689EF10C512A871D98AF9A9AE9506E5CB2430E0F7794F436CDA79BF3C7AEE1F5A28366ECFEF99D1287622819933B8E6D758AA0E3A2E4D3EE2B76562F155A6A3C881DDF9BFD01AADF914D2AC5805C0741BD42E3860FB46B75BDA169C50376F429C03BEF29A45B49595DDE45A35795AAE036F97484B4B1889C3BF58A4D3E` |
| C13 | 256 | `BE5C96CBCFEF77F12A468EBA29AADDC55E4C7D3055DB18C724B0815CD7A2302B52BDA68235A3D2E80FA9741AA02B782BBAB95D50552DB47927389AF964603512D7A3DD67E3AD1E4661466BDC49842EFEA43E2C52229F6DE218737D6C26406F7C252DA31D07CDA8CD00C1F4E46D2564DACCAAC1E7B781D0A71C070BEFFDEC54EF9340B3340725E35CC245EF6C21527E24BC447492CB8987D0F17F3C3FD722B2680530AFFECAA9CFCB462C5ED6E0C1BC92EC8D8130FA0B4BF6C7AAEECCA403122703A1516DC883BED87B10F0EECB5A69D85963C55B181FD899DC40DAD7A9A4CA366AEB6581AA60B964EDF9B09548347D60627CECFD51BC6FB0B22A69A4DDF32935` |

**Whole-output examples.** These rows include the final four-byte tag. They illustrate the split between message bytes and authentication bytes.

| ID | Valid ciphertext + tag | Invalid ciphertext + tag |
|---|---|---|
| C00 | `53047A8E` | `53047A8F` |
| C01 | `1A92AF24` | `1A92AF25` |
| C02 | `12B4498ACD` | `12B4498ACC` |
| C03 | `43DEFAA081` | `43DEFAA080` |
| C08 | `8DBB2D2986D8B0DD75E1EEC7F8B9028448A3B7B79C` | `8DBB2D2986D8B0DD75E1EEC7F8B9028448A3B7B79D` |
| C09 | `EABE8AB71DEFB905218D35339AE7E1624ECE4E63BC` | `EABE8AB71DEFB905218D35339AE7E1624ECE4E63BD` |
| C10 | `3F0A5160EEBEA8F85DF53C4F06BA190D319EBA83B2020BC48DA9E0FFBD15AA155F41B101C8FA2CE3F0FC26D3` | `3F0A5160EEBEA8F85DF53C4F06BA190D319EBA83B2020BC48DA9E0FFBD15AA155F41B101C8FA2CE3F0FC26D2` |
| C11 | `155CF8BE4E99771874BC78819F0760FA59E0AC944595C197392DC4E99FDBBF60F7ED443DC75EB4BDF97E8EFE` | `155CF8BE4E99771874BC78819F0760FA59E0AC944595C197392DC4E99FDBBF60F7ED443DC75EB4BDF97E8EFF` |
| C12 | `5469EED90CFEB15C0D82CA8014C243BB0738AB0959AE8E3CCB9BCCB936CCCC571028F87041E5C8F8AA57F7AF41D6F096C48EF9A172CD657091570328F887154852688B70BA8D208CC57BD5EF9B26DC1B1AF2EFDA93934036B84B0B6002550C92A4B1643764909C79410970A6A3210D8E06F15614AB50AD95EBFE4577C1849B2766C94C689EF10C512A871D98AF9A9AE9506E5CB2430E0F7794F436CDA79BF3C7AEE1F5A28366ECFEF99D1287622819933B8E6D758AA0E3A2E4D3EE2B76562F155A6A3C881DDF9BFD01AADF914D2AC5805C0741BD42E3860FB46B75BDA169C50376F429C03BEF29A45B49595DDE45A35795AAE036F97484B4B1889C3BF58A4D3E6C8AA725` | `5469EED90CFEB15C0D82CA8014C243BB0738AB0959AE8E3CCB9BCCB936CCCC571028F87041E5C8F8AA57F7AF41D6F096C48EF9A172CD657091570328F887154852688B70BA8D208CC57BD5EF9B26DC1B1AF2EFDA93934036B84B0B6002550C92A4B1643764909C79410970A6A3210D8E06F15614AB50AD95EBFE4577C1849B2766C94C689EF10C512A871D98AF9A9AE9506E5CB2430E0F7794F436CDA79BF3C7AEE1F5A28366ECFEF99D1287622819933B8E6D758AA0E3A2E4D3EE2B76562F155A6A3C881DDF9BFD01AADF914D2AC5805C0741BD42E3860FB46B75BDA169C50376F429C03BEF29A45B49595DDE45A35795AAE036F97484B4B1889C3BF58A4D3E6C8AA724` |
| C13 | `BE5C96CBCFEF77F12A468EBA29AADDC55E4C7D3055DB18C724B0815CD7A2302B52BDA68235A3D2E80FA9741AA02B782BBAB95D50552DB47927389AF964603512D7A3DD67E3AD1E4661466BDC49842EFEA43E2C52229F6DE218737D6C26406F7C252DA31D07CDA8CD00C1F4E46D2564DACCAAC1E7B781D0A71C070BEFFDEC54EF9340B3340725E35CC245EF6C21527E24BC447492CB8987D0F17F3C3FD722B2680530AFFECAA9CFCB462C5ED6E0C1BC92EC8D8130FA0B4BF6C7AAEECCA403122703A1516DC883BED87B10F0EECB5A69D85963C55B181FD899DC40DAD7A9A4CA366AEB6581AA60B964EDF9B09548347D60627CECFD51BC6FB0B22A69A4DDF329353653CB59` | `BE5C96CBCFEF77F12A468EBA29AADDC55E4C7D3055DB18C724B0815CD7A2302B52BDA68235A3D2E80FA9741AA02B782BBAB95D50552DB47927389AF964603512D7A3DD67E3AD1E4661466BDC49842EFEA43E2C52229F6DE218737D6C26406F7C252DA31D07CDA8CD00C1F4E46D2564DACCAAC1E7B781D0A71C070BEFFDEC54EF9340B3340725E35CC245EF6C21527E24BC447492CB8987D0F17F3C3FD722B2680530AFFECAA9CFCB462C5ED6E0C1BC92EC8D8130FA0B4BF6C7AAEECCA403122703A1516DC883BED87B10F0EECB5A69D85963C55B181FD899DC40DAD7A9A4CA366AEB6581AA60B964EDF9B09548347D60627CECFD51BC6FB0B22A69A4DDF329353653CB58` |

Python cryptography AESCCM and Nettle independently agreed on all 14 sealed outputs and rejected all 14 tampered tags. Node also checks these vectors. These tests establish library interoperability for the stated parameters. No acceptance of these particular messages by the sensors is implied.

### E.7 Evidence limits

**Open** is reserved for an actual missing implementation or observation. The application images exclude the Dialog ROM bodies identified in E.2. The address getter at 07FC67DA copies six bytes from the platform path through 07FC0A20. Physical device identities, live flash contents, pairing state and real over-the-air transcripts are not included in this static evidence set. The Telink application code can establish what values are constructed. The downstream send calls at 17404 and 18010 do not demonstrate actual delivery.

**Out of scope.** Factory and destructive history activation bytes, unauthorized replacement-enrollment opcodes and key derivation, real registration transcripts, and peripheral vulnerability or exploit analysis are intentionally omitted from this interoperability specification. D.9 records defensive controller requirements only, and the offline synthetic tests do not verify peripheral security behavior.
