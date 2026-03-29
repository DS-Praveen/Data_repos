/*
 * P2P Hardware Simulation – ESP32 Energy Meter Firmware
 *
 * Reads SCT-013-030 CT sensor via ADS1115, computes RMS current / power / energy,
 * exposes values over BLE GATT, falls back to MQTT if no BLE client connects
 * for 60 s, and buffers up to 100 readings on SPIFFS when offline.
 */

#include <Arduino.h>
#include <Wire.h>
#include <Adafruit_ADS1X15.h>

#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLEUtils.h>
#include <BLE2902.h>

#include <WiFi.h>
#include <PubSubClient.h>
#include <SPIFFS.h>

#include "config.h"

// ═══════════════════════════════════════════════════════════════════════
//  Global objects
// ═══════════════════════════════════════════════════════════════════════
Adafruit_ADS1115 ads;

// BLE
BLEServer        *pServer        = nullptr;
BLECharacteristic *pCharVoltage  = nullptr;
BLECharacteristic *pCharCurrent  = nullptr;
BLECharacteristic *pCharPower    = nullptr;
BLECharacteristic *pCharEnergy   = nullptr;
BLECharacteristic *pCharRelay    = nullptr;
BLECharacteristic *pCharSOC      = nullptr;

// MQTT
WiFiClient   wifiClient;
PubSubClient mqttClient(wifiClient);

// ═══════════════════════════════════════════════════════════════════════
//  Measurement state
// ═══════════════════════════════════════════════════════════════════════
static float g_voltage     = GRID_VOLTAGE;   // assumed constant
static float g_currentRMS  = 0.0f;
static float g_powerW      = 0.0f;
static float g_energyWh    = 0.0f;
static float g_soc         = 100.0f;         // placeholder – updated externally
static bool  g_relayState  = false;

static bool     g_bleClientConnected = false;
static uint32_t g_lastBleClientMs    = 0;
static bool     g_mqttFallbackActive = false;

// ═══════════════════════════════════════════════════════════════════════
//  SPIFFS buffered reading record
// ═══════════════════════════════════════════════════════════════════════
struct __attribute__((packed)) Reading {
    uint32_t timestamp;   // millis()
    float    current;
    float    power;
    float    energy;
};

// ═══════════════════════════════════════════════════════════════════════
//  Forward declarations
// ═══════════════════════════════════════════════════════════════════════
void setupADS();
void setupBLE();
void setupRelay();
void setupSPIFFS();
float measureRMSCurrent();
void updateBLECharacteristics();
void publishMQTT();
void connectWiFi();
void connectMQTT();
void bufferReadingToSPIFFS();
void flushSPIFFSToMQTT();
void mqttCallback(char *topic, byte *payload, unsigned int length);

// ═══════════════════════════════════════════════════════════════════════
//  BLE Callbacks
// ═══════════════════════════════════════════════════════════════════════
class ServerCallbacks : public BLEServerCallbacks {
    void onConnect(BLEServer *) override {
        g_bleClientConnected = true;
        g_lastBleClientMs    = millis();
        g_mqttFallbackActive = false;
        Serial.println("[BLE] Client connected");
    }
    void onDisconnect(BLEServer *s) override {
        g_bleClientConnected = false;
        Serial.println("[BLE] Client disconnected – advertising");
        s->startAdvertising();
    }
};

class RelayWriteCallback : public BLECharacteristicCallbacks {
    void onWrite(BLECharacteristic *pChar) override {
        String val = pChar->getValue();
        if (val.length() > 0) {
            uint8_t cmd = val[0];
            g_relayState = (cmd != 0);
            digitalWrite(RELAY_PIN, g_relayState ? HIGH : LOW);
            Serial.printf("[BLE] Relay set to %s\n", g_relayState ? "ON" : "OFF");
        }
    }
};

// ═══════════════════════════════════════════════════════════════════════
//  setup()
// ═══════════════════════════════════════════════════════════════════════
void setup() {
    Serial.begin(115200);
    delay(500);
    Serial.println("\n=== P2P Energy Meter – boot ===");

    setupRelay();
    setupADS();
    setupSPIFFS();
    setupBLE();

    g_lastBleClientMs = millis();   // grace period from boot
}

// ═══════════════════════════════════════════════════════════════════════
//  loop()  – 1 Hz tick
// ═══════════════════════════════════════════════════════════════════════
static uint32_t lastMeasureMs = 0;

void loop() {
    uint32_t now = millis();
    if (now - lastMeasureMs < 1000) return;
    lastMeasureMs = now;

    // ── 1. Measure ───────────────────────────────────────────────────
    g_currentRMS = measureRMSCurrent();
    g_powerW     = g_voltage * g_currentRMS;
    g_energyWh  += g_powerW / 3600.0f;       // 1-second slice → Wh

    Serial.printf("[MEAS] I=%.3f A  P=%.1f W  E=%.2f Wh\n",
                  g_currentRMS, g_powerW, g_energyWh);

    // ── 2. Update connected BLE client ───────────────────────────────
    if (g_bleClientConnected) {
        g_lastBleClientMs = now;
        updateBLECharacteristics();
    }

    // ── 3. MQTT fallback logic ───────────────────────────────────────
    if (!g_bleClientConnected && (now - g_lastBleClientMs > BLE_TIMEOUT_MS)) {
        if (!g_mqttFallbackActive) {
            Serial.println("[MQTT] BLE timeout – activating MQTT fallback");
            g_mqttFallbackActive = true;
            connectWiFi();
        }
        if (WiFi.status() == WL_CONNECTED) {
            if (!mqttClient.connected()) connectMQTT();
            if (mqttClient.connected()) {
                mqttClient.loop();
                publishMQTT();
                flushSPIFFSToMQTT();
            } else {
                bufferReadingToSPIFFS();
            }
        } else {
            bufferReadingToSPIFFS();
        }
    }

    // If BLE is connected but we were in MQTT mode, disconnect WiFi
    if (g_bleClientConnected && g_mqttFallbackActive) {
        g_mqttFallbackActive = false;
        mqttClient.disconnect();
        WiFi.disconnect(true);
        Serial.println("[MQTT] BLE reconnected – WiFi off");
    }
}

// ═══════════════════════════════════════════════════════════════════════
//  Hardware init
// ═══════════════════════════════════════════════════════════════════════
void setupRelay() {
    pinMode(RELAY_PIN, OUTPUT);
    digitalWrite(RELAY_PIN, LOW);
    g_relayState = false;
}

void setupADS() {
    Wire.begin();
    if (!ads.begin(ADS1115_ADDR)) {
        Serial.println("[ADS] FATAL – ADS1115 not found!");
        while (true) delay(1000);
    }
    ads.setGain(ADS_GAIN);
    Serial.println("[ADS] ADS1115 ready");
}

void setupSPIFFS() {
    if (!SPIFFS.begin(true)) {
        Serial.println("[SPIFFS] Mount failed – formatting");
    }
    Serial.println("[SPIFFS] Mounted");
}

// ═══════════════════════════════════════════════════════════════════════
//  BLE GATT setup
// ═══════════════════════════════════════════════════════════════════════
void setupBLE() {
    BLEDevice::init(BLE_DEVICE_NAME);
    pServer = BLEDevice::createServer();
    pServer->setCallbacks(new ServerCallbacks());

    BLEService *pService = pServer->createService(SERVICE_UUID);

    // Helper lambda: create a read+notify characteristic
    auto makeReadNotify = [&](const char *uuid) -> BLECharacteristic* {
        BLECharacteristic *c = pService->createCharacteristic(
            uuid,
            BLECharacteristic::PROPERTY_READ | BLECharacteristic::PROPERTY_NOTIFY
        );
        c->addDescriptor(new BLE2902());
        return c;
    };

    pCharVoltage = makeReadNotify(CHAR_VOLTAGE_UUID);
    pCharCurrent = makeReadNotify(CHAR_CURRENT_UUID);
    pCharPower   = makeReadNotify(CHAR_POWER_UUID);
    pCharEnergy  = makeReadNotify(CHAR_ENERGY_UUID);
    pCharSOC     = makeReadNotify(CHAR_SOC_UUID);

    // Relay: read + write
    pCharRelay = pService->createCharacteristic(
        CHAR_RELAY_UUID,
        BLECharacteristic::PROPERTY_READ | BLECharacteristic::PROPERTY_WRITE
    );
    pCharRelay->setCallbacks(new RelayWriteCallback());

    pService->start();

    BLEAdvertising *pAdv = BLEDevice::getAdvertising();
    pAdv->addServiceUUID(SERVICE_UUID);
    pAdv->setScanResponse(true);
    pAdv->setMinPreferred(0x06);
    BLEDevice::startAdvertising();

    Serial.println("[BLE] GATT server advertising");
}

// ═══════════════════════════════════════════════════════════════════════
//  ADC → RMS current
// ═══════════════════════════════════════════════════════════════════════
float measureRMSCurrent() {
    float sumSq = 0.0f;
    int   n     = 0;

    // Collect RMS_SAMPLES differential readings (A0–A1)
    for (int i = 0; i < RMS_SAMPLES; i++) {
        int16_t raw = ads.readADC_Differential_0_1();
        float voltageMV = raw * ADS_GAIN_MV;       // millivolts
        float voltageV  = voltageMV / 1000.0f;     // volts across burden
        float iSensor   = voltageV / BURDEN_RESISTOR;
        float iPrimary  = iSensor * CT_RATIO;
        sumSq += iPrimary * iPrimary;
        n++;
        delayMicroseconds(SAMPLE_INTERVAL_US);
    }

    return sqrtf(sumSq / (float)n);
}

// ═══════════════════════════════════════════════════════════════════════
//  BLE characteristic updates
// ═══════════════════════════════════════════════════════════════════════
static void setFloatChar(BLECharacteristic *c, float v) {
    char buf[16];
    snprintf(buf, sizeof(buf), "%.3f", v);
    c->setValue(buf);
    c->notify();
}

void updateBLECharacteristics() {
    setFloatChar(pCharVoltage, g_voltage);
    setFloatChar(pCharCurrent, g_currentRMS);
    setFloatChar(pCharPower,   g_powerW);
    setFloatChar(pCharEnergy,  g_energyWh);
    setFloatChar(pCharSOC,     g_soc);

    uint8_t r = g_relayState ? 1 : 0;
    pCharRelay->setValue(&r, 1);
}

// ═══════════════════════════════════════════════════════════════════════
//  MQTT helpers
// ═══════════════════════════════════════════════════════════════════════
void connectWiFi() {
    if (WiFi.status() == WL_CONNECTED) return;
    Serial.printf("[WiFi] Connecting to %s", WIFI_SSID);
    WiFi.begin(WIFI_SSID, WIFI_PASS);
    int tries = 0;
    while (WiFi.status() != WL_CONNECTED && tries < 20) {
        delay(500);
        Serial.print('.');
        tries++;
    }
    if (WiFi.status() == WL_CONNECTED) {
        Serial.printf("\n[WiFi] Connected – IP %s\n", WiFi.localIP().toString().c_str());
    } else {
        Serial.println("\n[WiFi] Connection failed");
    }
}

void connectMQTT() {
    mqttClient.setServer(MQTT_BROKER, MQTT_PORT);
    mqttClient.setCallback(mqttCallback);
    String clientId = "P2P_Meter_" + String((uint32_t)ESP.getEfuseMac(), HEX);
    if (mqttClient.connect(clientId.c_str(), MQTT_USER, MQTT_PASS)) {
        Serial.println("[MQTT] Connected");
        // Subscribe to relay control topic
        String relayTopic = String(MQTT_TOPIC_PFX) + "relay/set";
        mqttClient.subscribe(relayTopic.c_str());
    } else {
        Serial.printf("[MQTT] Connect failed, rc=%d\n", mqttClient.state());
    }
}

void mqttCallback(char *topic, byte *payload, unsigned int length) {
    String msg;
    for (unsigned int i = 0; i < length; i++) msg += (char)payload[i];

    String relayTopic = String(MQTT_TOPIC_PFX) + "relay/set";
    if (String(topic) == relayTopic) {
        g_relayState = (msg == "1" || msg == "on" || msg == "ON");
        digitalWrite(RELAY_PIN, g_relayState ? HIGH : LOW);
        Serial.printf("[MQTT] Relay → %s\n", g_relayState ? "ON" : "OFF");
    }
}

void publishMQTT() {
    char buf[16];
    auto pub = [&](const char *sub, float v) {
        String t = String(MQTT_TOPIC_PFX) + sub;
        snprintf(buf, sizeof(buf), "%.3f", v);
        mqttClient.publish(t.c_str(), buf, true);
    };

    pub("voltage",  g_voltage);
    pub("current",  g_currentRMS);
    pub("power",    g_powerW);
    pub("energy",   g_energyWh);
    pub("soc",      g_soc);

    String rt = String(MQTT_TOPIC_PFX) + "relay";
    mqttClient.publish(rt.c_str(), g_relayState ? "1" : "0", true);
}

// ═══════════════════════════════════════════════════════════════════════
//  SPIFFS ring buffer (100 records)
// ═══════════════════════════════════════════════════════════════════════
void bufferReadingToSPIFFS() {
    File f = SPIFFS.open(SPIFFS_LOG_PATH, FILE_APPEND);
    if (!f) {
        Serial.println("[SPIFFS] Failed to open log for append");
        return;
    }

    // Enforce max records – if file already at limit, truncate oldest
    size_t fileSize    = f.size();
    size_t recordSize  = sizeof(Reading);
    size_t recordCount = fileSize / recordSize;

    if (recordCount >= SPIFFS_MAX_RECORDS) {
        f.close();
        // Read all, drop oldest, rewrite
        File rf = SPIFFS.open(SPIFFS_LOG_PATH, FILE_READ);
        if (!rf) return;
        // Skip the first record
        rf.seek(recordSize);
        size_t remaining = fileSize - recordSize;
        uint8_t *tmp = (uint8_t *)malloc(remaining);
        if (!tmp) { rf.close(); return; }
        rf.read(tmp, remaining);
        rf.close();

        File wf = SPIFFS.open(SPIFFS_LOG_PATH, FILE_WRITE);
        if (!wf) { free(tmp); return; }
        wf.write(tmp, remaining);
        free(tmp);
        f = wf;   // append new record below
    }

    Reading r;
    r.timestamp = millis();
    r.current   = g_currentRMS;
    r.power     = g_powerW;
    r.energy    = g_energyWh;
    f.write((uint8_t *)&r, sizeof(r));
    f.close();

    Serial.println("[SPIFFS] Reading buffered");
}

void flushSPIFFSToMQTT() {
    if (!SPIFFS.exists(SPIFFS_LOG_PATH)) return;

    File f = SPIFFS.open(SPIFFS_LOG_PATH, FILE_READ);
    if (!f || f.size() == 0) { f.close(); return; }

    Reading r;
    char buf[128];
    int flushed = 0;

    while (f.read((uint8_t *)&r, sizeof(r)) == sizeof(r)) {
        snprintf(buf, sizeof(buf),
                 "{\"ts\":%u,\"I\":%.3f,\"P\":%.1f,\"E\":%.2f}",
                 r.timestamp, r.current, r.power, r.energy);
        String topic = String(MQTT_TOPIC_PFX) + "buffered";
        if (!mqttClient.publish(topic.c_str(), buf)) break;
        flushed++;
        mqttClient.loop();
    }
    f.close();

    if (flushed > 0) {
        SPIFFS.remove(SPIFFS_LOG_PATH);
        Serial.printf("[SPIFFS] Flushed %d buffered readings to MQTT\n", flushed);
    }
}
