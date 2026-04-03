/**
 * BLE service for communicating with the ESP32 P2P Energy Meter.
 *
 * Uses react-native-ble-plx to:
 *   - Scan for devices advertising the P2P_Meter service UUID
 *   - Connect and discover characteristics
 *   - Read / subscribe to V, I, P, E, SOC
 *   - Write relay_state (0x00 OFF, 0x01 ON)
 */

import { BleManager, Device, Characteristic, Subscription } from 'react-native-ble-plx';
import { Platform, PermissionsAndroid } from 'react-native';
import { Buffer } from 'buffer';
import { BLE } from '../config/Config';
import type { MeterReading, BleConnectionState } from '../types';

// ═══════════════════════════════════════════════════════════════════════
//  Singleton BLE manager
// ═══════════════════════════════════════════════════════════════════════

let manager: BleManager | null = null;

function getManager(): BleManager {
  if (!manager) {
    manager = new BleManager();
  }
  return manager;
}

export function destroyManager(): void {
  manager?.destroy();
  manager = null;
}

// ═══════════════════════════════════════════════════════════════════════
//  Permission handling (Android 12+)
// ═══════════════════════════════════════════════════════════════════════

export async function requestBlePermissions(): Promise<boolean> {
  if (Platform.OS === 'ios') return true;

  if (Platform.OS === 'android' && Platform.Version >= 31) {
    const results = await PermissionsAndroid.requestMultiple([
      PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
      PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
      PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
    ]);
    return Object.values(results).every(
      (r) => r === PermissionsAndroid.RESULTS.GRANTED,
    );
  }

  // Android < 12
  const loc = await PermissionsAndroid.request(
    PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
  );
  return loc === PermissionsAndroid.RESULTS.GRANTED;
}

// ═══════════════════════════════════════════════════════════════════════
//  Scan for P2P_Meter devices
// ═══════════════════════════════════════════════════════════════════════

export interface ScanCallbacks {
  onDeviceFound: (device: Device) => void;
  onStateChange: (state: BleConnectionState) => void;
  onError: (error: string) => void;
}

export function startScan(cb: ScanCallbacks): () => void {
  const mgr = getManager();
  cb.onStateChange('scanning');

  const timeout = setTimeout(() => {
    mgr.stopDeviceScan();
    cb.onStateChange('idle');
  }, BLE.SCAN_TIMEOUT_MS);

  mgr.startDeviceScan(
    [BLE.SERVICE_UUID],
    { allowDuplicates: false },
    (error, device) => {
      if (error) {
        cb.onError(error.message);
        cb.onStateChange('error');
        clearTimeout(timeout);
        return;
      }
      if (device?.name === BLE.DEVICE_NAME || device?.localName === BLE.DEVICE_NAME) {
        cb.onDeviceFound(device);
      }
    },
  );

  // Return cleanup function
  return () => {
    clearTimeout(timeout);
    mgr.stopDeviceScan();
  };
}

export function stopScan(): void {
  getManager().stopDeviceScan();
}

// ═══════════════════════════════════════════════════════════════════════
//  Connect + discover services
// ═══════════════════════════════════════════════════════════════════════

export async function connectToDevice(deviceId: string): Promise<Device> {
  const mgr = getManager();
  mgr.stopDeviceScan();

  const device = await mgr.connectToDevice(deviceId, {
    requestMTU: 185,
    timeout: 10_000,
  });

  await device.discoverAllServicesAndCharacteristics();
  return device;
}

export async function disconnectDevice(deviceId: string): Promise<void> {
  const mgr = getManager();
  await mgr.cancelDeviceConnection(deviceId);
}

// ═══════════════════════════════════════════════════════════════════════
//  Read individual characteristics
// ═══════════════════════════════════════════════════════════════════════

function decodeFloat(characteristic: Characteristic): number {
  if (!characteristic.value) return 0;
  const decoded = Buffer.from(characteristic.value, 'base64').toString('utf-8');
  return parseFloat(decoded) || 0;
}

function decodeBool(characteristic: Characteristic): boolean {
  if (!characteristic.value) return false;
  const buf = Buffer.from(characteristic.value, 'base64');
  return buf[0] !== 0;
}

export async function readVoltage(deviceId: string): Promise<number> {
  const c = await getManager().readCharacteristicForDevice(
    deviceId, BLE.SERVICE_UUID, BLE.CHAR_VOLTAGE_UUID,
  );
  return decodeFloat(c);
}

export async function readCurrent(deviceId: string): Promise<number> {
  const c = await getManager().readCharacteristicForDevice(
    deviceId, BLE.SERVICE_UUID, BLE.CHAR_CURRENT_UUID,
  );
  return decodeFloat(c);
}

export async function readPower(deviceId: string): Promise<number> {
  const c = await getManager().readCharacteristicForDevice(
    deviceId, BLE.SERVICE_UUID, BLE.CHAR_POWER_UUID,
  );
  return decodeFloat(c);
}

export async function readEnergy(deviceId: string): Promise<number> {
  const c = await getManager().readCharacteristicForDevice(
    deviceId, BLE.SERVICE_UUID, BLE.CHAR_ENERGY_UUID,
  );
  return decodeFloat(c);
}

export async function readSOC(deviceId: string): Promise<number> {
  const c = await getManager().readCharacteristicForDevice(
    deviceId, BLE.SERVICE_UUID, BLE.CHAR_SOC_UUID,
  );
  return decodeFloat(c);
}

export async function readRelayState(deviceId: string): Promise<boolean> {
  const c = await getManager().readCharacteristicForDevice(
    deviceId, BLE.SERVICE_UUID, BLE.CHAR_RELAY_UUID,
  );
  return decodeBool(c);
}

/** Read all characteristics in one shot. */
export async function readAllMetrics(deviceId: string): Promise<MeterReading> {
  const [voltage, current, power, energy, soc, relayState] = await Promise.all([
    readVoltage(deviceId),
    readCurrent(deviceId),
    readPower(deviceId),
    readEnergy(deviceId),
    readSOC(deviceId),
    readRelayState(deviceId),
  ]);

  return { voltage, current, power, energy, soc, relayState, timestamp: Date.now() };
}

// ═══════════════════════════════════════════════════════════════════════
//  Subscribe to notify characteristics (V, I, P, E, SOC)
// ═══════════════════════════════════════════════════════════════════════

export interface MeterSubscriptions {
  unsubscribeAll: () => void;
}

export function subscribeToMeter(
  deviceId: string,
  onUpdate: (partial: Partial<MeterReading>) => void,
  onError: (error: string) => void,
): MeterSubscriptions {
  const mgr = getManager();
  const subs: Subscription[] = [];

  const monitorChar = (
    charUUID: string,
    key: keyof MeterReading,
    decoder: (c: Characteristic) => number | boolean,
  ) => {
    const sub = mgr.monitorCharacteristicForDevice(
      deviceId,
      BLE.SERVICE_UUID,
      charUUID,
      (error, characteristic) => {
        if (error) {
          onError(`${key}: ${error.message}`);
          return;
        }
        if (characteristic) {
          onUpdate({ [key]: decoder(characteristic), timestamp: Date.now() });
        }
      },
    );
    subs.push(sub);
  };

  monitorChar(BLE.CHAR_VOLTAGE_UUID, 'voltage',    decodeFloat);
  monitorChar(BLE.CHAR_CURRENT_UUID, 'current',    decodeFloat);
  monitorChar(BLE.CHAR_POWER_UUID,   'power',      decodeFloat);
  monitorChar(BLE.CHAR_ENERGY_UUID,  'energy',     decodeFloat);
  monitorChar(BLE.CHAR_SOC_UUID,     'soc',        decodeFloat);

  return {
    unsubscribeAll: () => subs.forEach((s) => s.remove()),
  };
}

// ═══════════════════════════════════════════════════════════════════════
//  Write relay state
// ═══════════════════════════════════════════════════════════════════════

export async function writeRelayState(
  deviceId: string,
  on: boolean,
): Promise<void> {
  const value = Buffer.from([on ? 0x01 : 0x00]).toString('base64');
  await getManager().writeCharacteristicWithResponseForDevice(
    deviceId,
    BLE.SERVICE_UUID,
    BLE.CHAR_RELAY_UUID,
    value,
  );
}

// ═══════════════════════════════════════════════════════════════════════
//  Connection state monitoring
// ═══════════════════════════════════════════════════════════════════════

export function onDeviceDisconnected(
  deviceId: string,
  callback: () => void,
): Subscription {
  return getManager().onDeviceDisconnected(deviceId, () => {
    callback();
  });
}
