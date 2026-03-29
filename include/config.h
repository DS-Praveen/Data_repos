#pragma once

// ── Wi-Fi / MQTT credentials ────────────────────────────────────────
#define WIFI_SSID       "YOUR_SSID"
#define WIFI_PASS       "YOUR_PASSWORD"
#define MQTT_BROKER     "192.168.1.100"
#define MQTT_PORT       1883
#define MQTT_USER       ""
#define MQTT_PASS       ""
#define MQTT_TOPIC_PFX  "p2p/meter/"

// ── Hardware pins ────────────────────────────────────────────────────
#define RELAY_PIN       26
#define ADS1115_ADDR    0x48      // ADDR → GND

// ── Measurement constants ────────────────────────────────────────────
#define GRID_VOLTAGE    230.0f    // nominal RMS voltage
#define CT_RATIO        1800      // SCT-013-030: 30A / 16.67mA ≈ 1800
#define BURDEN_RESISTOR 33.0f    // burden resistor in ohms
#define ADS_GAIN        GAIN_FOUR // ±1.024 V (0.03125 mV/bit)
#define ADS_GAIN_MV     0.03125f
#define RMS_SAMPLES     128       // samples per 1-Hz measurement cycle
#define SAMPLE_INTERVAL_US 1000   // ~1 kHz sample rate (128 samples ≈ 128 ms)

// ── BLE ──────────────────────────────────────────────────────────────
#define BLE_DEVICE_NAME "P2P_Meter"
// Custom 128-bit UUIDs
#define SERVICE_UUID            "12345678-1234-5678-1234-56789abcdef0"
#define CHAR_VOLTAGE_UUID       "12345678-1234-5678-1234-56789abcdef1"
#define CHAR_CURRENT_UUID       "12345678-1234-5678-1234-56789abcdef2"
#define CHAR_POWER_UUID         "12345678-1234-5678-1234-56789abcdef3"
#define CHAR_ENERGY_UUID        "12345678-1234-5678-1234-56789abcdef4"
#define CHAR_RELAY_UUID         "12345678-1234-5678-1234-56789abcdef5"
#define CHAR_SOC_UUID           "12345678-1234-5678-1234-56789abcdef6"

// ── MQTT fallback ────────────────────────────────────────────────────
#define BLE_TIMEOUT_MS  60000     // switch to MQTT after 60 s without BLE client

// ── SPIFFS buffer ────────────────────────────────────────────────────
#define SPIFFS_LOG_PATH "/readings.bin"
#define SPIFFS_MAX_RECORDS 100
