/**
 * Central configuration — BLE UUIDs match ESP32 firmware (include/config.h),
 * API base points to the FastAPI backend, contract addresses match deploy.js.
 */

// ── BLE UUIDs (must match ESP32 firmware exactly) ────────────────────
export const BLE = {
  DEVICE_NAME: 'P2P_Meter',

  SERVICE_UUID:        '12345678-1234-5678-1234-56789abcdef0',

  CHAR_VOLTAGE_UUID:   '12345678-1234-5678-1234-56789abcdef1',
  CHAR_CURRENT_UUID:   '12345678-1234-5678-1234-56789abcdef2',
  CHAR_POWER_UUID:     '12345678-1234-5678-1234-56789abcdef3',
  CHAR_ENERGY_UUID:    '12345678-1234-5678-1234-56789abcdef4',
  CHAR_RELAY_UUID:     '12345678-1234-5678-1234-56789abcdef5',
  CHAR_SOC_UUID:       '12345678-1234-5678-1234-56789abcdef6',

  /** Scan timeout in ms */
  SCAN_TIMEOUT_MS: 10_000,
} as const;

// ── FastAPI backend ──────────────────────────────────────────────────
export const API = {
  /** Android emulator → host; physical device → your LAN IP */
  BASE_URL: 'http://10.0.2.2:8000',
  WS_URL:   'ws://10.0.2.2:8000/ws/prices',
} as const;

// ── Blockchain / Ganache ─────────────────────────────────────────────
export const CHAIN = {
  RPC_URL: 'http://10.0.2.2:7545',
  CHAIN_ID: 1337,
  CONTRACTS: {
    token:          '0xYOUR_TOKEN_ADDRESS',
    market:         '0xYOUR_MARKET_ADDRESS',
    demandResponse: '0xYOUR_DR_ADDRESS',
  },
} as const;

// ── Grid constants (display only) ────────────────────────────────────
export const GRID = {
  NOMINAL_VOLTAGE: 230,
  CURRENCY_SYMBOL: '$',
} as const;
