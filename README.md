# lywsd02-atlas
Web Bluetooth controller and firmware-verified GATT ICD for Xiaomi Mijia / Miaomiaoce LYWSD02 &amp; LYWSD02MMC (t1, o2, t8).

## Supported Hardware

Behind a single retail product—the **Xiaomi Mijia Temperature & Humidity Monitor Pro (`LYWSD02MMC`)**—lie two silicon platforms and three distinct regional and era revisions:

* **`t1` — Original China edition (2019, discontinued):** The original mainland China release built on imported Dialog (DA14585) silicon and the legacy Mi Home protocol (advertises as `LYWSD02`).
* **`o2` — Global edition (early 2022, active):** Redesigned for international markets and compliance, migrating to Telink (TC32) silicon and the Mi Home encrypted architecture (advertises as `LYWSD02MMC`).
* **`t8` — Revised China edition (late 2022, active):** Brought `o2`’s Telink platform back to mainland China as a drop-in silicon replacement for `t1`, and remains the current China retail version.

All three generations have been verified on physical units for consumer operations (discovery, live readings, battery, display settings, clock sync, and indexed archive downloads):

| Model & Edition | Platform & Reference Build | PID | Live `S.CCC1` | Clock `S.CCB7` | History Scale & Capacity | Notable Firmware Traits |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`miaomiaoce.sensor_ht.t1`**<br>China · 2019 *(Discontinued)* | Dialog DA14585 (Cortex-M0)<br>`1.1.2_0097` | `0x045B` | 3 bytes (`°C`, `RH`) | 5B R/W<br>Whole hours (`−12..+12`) | `°C × 100`<br>Up to 4,864 records | Fixed 24h display; `S.CCBE` maps non-`0x01` writes to `0xFF`; `S.CCBB` is 16B with duplicated high RH; legacy RC4 login; 10-day startup archive wipe |
| **`miaomiaoce.sensor_ht.o2`**<br>Global · Early 2022 *(Active)* | Telink TC32<br>`2.0.1_0060` | `0x16E4` | 5 bytes (`°C`, `RH`, raw supply) | 7B R / 6B W + 7B mode<br>15-min steps (`−12..+14`) | `°C × 10`<br>Up to 3,840 records | 12/24h mode toggle; read-only comfort limits `S.CCD7`; configurable battery report interval `S.CCA3`; standard MiBLE ECDH/HKDF + RXFER |
| **`miaomiaoce.sensor_ht.t8`**<br>China · Late 2022 *(Active)* | Telink TC32<br>`2.0.1_0021` | `0x2542` | 5 bytes (`°C`, `RH`, raw supply) | 7B R / 6B W + 7B mode<br>15-min steps (`−12..+14`) | `°C × 10`<br>Up to 3,840 records | Everything in `o2`, plus 22-byte RTC auto-calibration record on `S.CCA5` |
