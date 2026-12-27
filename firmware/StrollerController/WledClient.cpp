#include "WledClient.h"
#include "Globals.h"
#include "JsonPsram.h"
#include "StatusDisplay.h"
#include <ArduinoJson.h>

static SemaphoreHandle_t wledHttpMux = nullptr;
static String lastOffSubnetWarnKey;

String wledBaseUrl() {
  return "http://" + wledIp + ":" + String(wledPort);
}

String wledEffectiveHostPort() {
  return wledIp + ":" + String(wledPort);
}

void wledTargetInvalidate() {
  lastOffSubnetWarnKey = "";
}

void wledWarnIfOffSubnet() {
  if (WiFi.status() != WL_CONNECTED) return;
  IPAddress target;
  if (!target.fromString(wledIp)) return;  // hostname — not a literal IPv4
  IPAddress sta = WiFi.localIP();
  IPAddress mask = WiFi.subnetMask();
  if ((uint32_t)sta == 0 || (uint32_t)mask == 0) return;
  if (((uint32_t)target & (uint32_t)mask) == ((uint32_t)sta & (uint32_t)mask)) {
    lastOffSubnetWarnKey = "";
    return;
  }
  String key = wledIp + "|" + sta.toString();
  if (key == lastOffSubnetWarnKey) return;
  lastOffSubnetWarnKey = key;
  Serial.printf("[WLED] WARN target %s is off-subnet (sta=%s mask=%s) — requests will fail\n",
                wledIp.c_str(), sta.toString().c_str(), mask.toString().c_str());
}

void wledHttpMutexInit() {
  if (!wledHttpMux) wledHttpMux = xSemaphoreCreateMutex();
}

static void wledHttpLock() {
  if (wledHttpMux) xSemaphoreTake(wledHttpMux, portMAX_DELAY);
}

static void wledHttpUnlock() {
  if (wledHttpMux) xSemaphoreGive(wledHttpMux);
}

bool sendToWLED(const String& jsonBody, int timeoutMs, int retries) {
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("[WLED] WiFi not connected");
    statusDisplaySetWledOk(false);
    return false;
  }
  wledHttpLock();
  HTTPClient http;
  http.begin(wledBaseUrl() + "/json/state");
  http.addHeader("Content-Type", "application/json");
  http.setTimeout(timeoutMs);
  int code = -1;
  for (int attempt = 0; attempt <= retries; attempt++) {
    code = http.POST(jsonBody);
    if (code == 200) {
      http.end();
      wledHttpUnlock();
      statusDisplaySetWledOk(true);
      return true;
    }
    if (attempt < retries) delay(80);
  }
  Serial.printf("[WLED] POST %s/json/state failed: HTTP %d (%u bytes)\n",
                wledBaseUrl().c_str(), code, (unsigned)jsonBody.length());
  if (jsonBody.length() < 120) {
    Serial.printf("[WLED]   body: %s\n", jsonBody.c_str());
  }
  http.end();
  wledHttpUnlock();
  statusDisplaySetWledOk(false);
  return false;
}

String injectWledTransition(const String& jsonBody, unsigned long transitionMs) {
  return injectWledTransition(jsonBody, transitionMs, -1);
}

String injectWledTransition(const String& jsonBody, unsigned long transitionMs, int blendingStyle) {
  if (jsonBody.length() < 2 || jsonBody.charAt(0) != '{') return jsonBody;

  String prefix = "{";
  // Always inject "transition" explicitly, including 0. Omitting it when
  // transitionMs == 0 does NOT force an instant change — WLED falls back to
  // whatever transition duration is already active on the controller. An
  // explicit "transition":0 is required to guarantee an instant cut.
  unsigned tenths = transitionMs / 100;
  if (transitionMs > 0 && tenths == 0) tenths = 1; // sub-100ms non-zero fade rounds up, not down to instant
  if (tenths > 655) tenths = 655;
  prefix += "\"transition\":" + String(tenths);
  bool needComma = true;

  if (blendingStyle >= 0) {
    prefix += ",\"bs\":" + String(blendingStyle & 0x1F);
    needComma = true;
  }
  prefix += ",";
  return prefix + jsonBody.substring(1);
}

bool sendToWLEDForBleEffect(const String& jsonBody) {
  return sendToWLED(injectWledTransition(jsonBody, bleEffectTransitionMs));
}

bool sendToWLEDForBleSolid(const String& jsonBody) {
  return sendToWLED(injectWledTransition(jsonBody, 0));
}

String getFromWLED(const String& path, int timeoutMs) {
  if (WiFi.status() != WL_CONNECTED) {
    statusDisplaySetWledOk(false);
    return "";
  }
  wledHttpLock();
  HTTPClient http;
  http.begin(wledBaseUrl() + path);
  http.setTimeout(timeoutMs > 0 ? timeoutMs : 5000);
  int code = http.GET();
  String body = "";
  if (code == 200) {
    body = http.getString();
    statusDisplaySetWledOk(true);
  } else {
    Serial.printf("[WLED] GET %s%s failed: %d\n",
                  wledBaseUrl().c_str(), path.c_str(), code);
    statusDisplaySetWledOk(false);
  }
  http.end();
  wledHttpUnlock();
  return body;
}

String fetchWledPaletteCatalog() {
  String palBody = getFromWLED("/json/pal");
  if (palBody.length() == 0) return "";

#if ARDUINOJSON_VERSION_MAJOR >= 7
  JsonDocument palDoc;
  JsonDocument infoDoc;
  JsonDocument outDoc;
#else
  DynamicJsonDocument palDoc(8192);
  DynamicJsonDocument infoDoc(12288);
  DynamicJsonDocument outDoc(8192);
#endif
  if (deserializeJson(palDoc, palBody) || !palDoc.is<JsonArray>()) return "";

  JsonArray out = outDoc.to<JsonArray>();
  JsonArray pals = palDoc.as<JsonArray>();
  for (size_t i = 0; i < pals.size(); i++) {
    JsonObject row = out.createNestedObject();
    if (row.isNull()) return "";
    row["id"] = (int)i;
    row["name"] = pals[i] | "";
  }

  String infoBody = getFromWLED("/json/info", 800);
  int mbPal = -1;
  if (infoBody.length() > 0 && !deserializeJson(infoDoc, infoBody)) {
    JsonObject mb = infoDoc["magicband"].as<JsonObject>();
    if (!mb.isNull()) mbPal = mb["pal"] | -1;
    JsonArray um = infoDoc["umpalnames"].as<JsonArray>();
    if (!um.isNull()) {
      for (size_t i = 0; i < um.size(); i++) {
        const int id = 255 - (int)i;
        const char* rawName = um[i] | "";
        const char* label = (mbPal >= 0 && id == mbPal) ? "magicband" : rawName;
        bool replaced = false;
        for (JsonObject row : out) {
          if ((int)(row["id"] | -1) == id) {
            row["name"] = label;
            replaced = true;
            break;
          }
        }
        if (!replaced) {
          JsonObject row = out.createNestedObject();
          if (row.isNull()) break;
          row["id"] = id;
          row["name"] = label;
        }
      }
    }
  }

  String body;
  serializeJson(outDoc, body);
  return body;
}

String compactWledStateForSave(const String& full) {
  DynamicJsonDocument in(WLED_RESTORE_JSON_CAP);
  if (deserializeJson(in, full) != DeserializationError::Ok) return full;

  DynamicJsonDocument out(WLED_RESTORE_JSON_CAP);
  out["on"] = in["on"] | true;
  if (in.containsKey("bri")) out["bri"] = in["bri"];
  if (in.containsKey("nl")) out["nl"] = in["nl"];
  if (in.containsKey("fp")) out["fp"] = in["fp"];
  if (in.containsKey("ledmap")) out["ledmap"] = in["ledmap"];

  JsonArray inSegs = in["seg"].as<JsonArray>();
  if (!inSegs.isNull() && inSegs.size() > 0) {
    JsonArray outSegs = out.createNestedArray("seg");
    static const char* segKeys[] = {
      "id", "start", "stop", "len", "grp", "spc", "of", "on", "bri",
      "fx", "pal", "sx", "ix", "c1", "c2", "c3", "o1", "o2", "o3",
      "col", "mi", "rev", "sel", "bm",
    };
    for (JsonObject segIn : inSegs) {
      int stop = segIn["stop"] | 0;
      if (stop <= 0) continue;
      JsonObject segOut = outSegs.createNestedObject();
      for (const char* k : segKeys) {
        if (segIn.containsKey(k)) segOut[k] = segIn[k];
      }
      if (!segOut.containsKey("id")) segOut["id"] = outSegs.size() - 1;
    }
  } else {
    static const char* rootKeys[] = {
      "fx", "pal", "sx", "ix", "c1", "c2", "c3", "o1", "o2", "o3", "col",
      "mi", "of", "grp", "spc", "bm", "rev",
    };
    for (const char* k : rootKeys) {
      if (in.containsKey(k)) out[k] = in[k];
    }
  }

  String compact;
  serializeJson(out, compact);
  return compact.length() > 0 ? compact : full;
}

void snapshotWledBaseline() {
  // Short timeout — this runs on loop() and must not stall BLE / ESP-NOW drain.
  String state = getFromWLED("/json/state", 800);
  if (state.length() == 0) {
    Serial.println("[WLED] Baseline snapshot failed (GET /json/state)");
    return;
  }

  baselineWledState = compactWledStateForSave(state);
  liveWledState = baselineWledState;

  DynamicJsonDocument doc(12288);
  DeserializationError err = deserializeJson(doc, state);
  if (!err) {
    if (doc.containsKey("bri")) {
      currentBrightness = doc["bri"].as<int>();
    }
  }

  prefs.begin("config", false);
  prefs.putString("wledBase", baselineWledState);
  prefs.end();

  Serial.printf("[WLED] Baseline snapshot (%u bytes, bri=%d)\n",
                (unsigned)baselineWledState.length(), currentBrightness);
}

void loadWledBaselineFromNvs() {
  prefs.begin("config", true);
  String loaded = prefs.getString("wledBase", "");
  prefs.end();
  if (loaded.length() == 0) return;

  baselineWledState = loaded;
  DynamicJsonDocument doc(12288);
  if (!deserializeJson(doc, loaded)) {
    if (doc.containsKey("bri")) {
      currentBrightness = doc["bri"].as<int>();
    }
  }
  Serial.printf("[WLED] Loaded baseline from NVS (%u bytes, bri=%d)\n",
                (unsigned)baselineWledState.length(), currentBrightness);
}

void ensureWledPowerOn() {
  // Always POST on:true — do not infer live power from baselineWledState (boot
  // snapshot). Mid-session {"on":false} (FTB fallback, etc.) leaves that snapshot
  // stale and would skip the relay restore before the next rule payload.
  sendToWLED("{\"on\":true}");
}

bool refreshCurrentBrightnessFromWled(int timeoutMs) {
  if (WiFi.status() != WL_CONNECTED) return false;
  String state = getFromWLED("/json/si", timeoutMs);
  if (state.length() == 0) {
    state = getFromWLED("/json/state", timeoutMs);
  }
  if (state.length() == 0) return false;
  DynamicJsonDocument doc(12288);
  if (deserializeJson(doc, state)) return false;
  JsonVariant bri = doc["state"]["bri"];
  if (bri.isNull()) bri = doc["bri"];
  if (bri.isNull()) return false;
  currentBrightness = bri.as<int>();
  return true;
}

// ─────────────────────────────────────────────
// WLED EFFECTS — full-strip MagicBand chase / wand solid
// Only PATCH segment 0 — never send stop:0 on other segments (destroys WLED layout)
// ─────────────────────────────────────────────

String buildSeg0JsonBody(const String& seg0Inner) {
  return "\"seg\":[{\"id\":0," + seg0Inner + "}]";
}

