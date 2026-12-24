#include "Globals.h"

WifiNetInfo getWifiNetInfo() {
  WifiNetInfo info;
  if (WiFi.status() == WL_CONNECTED) {
    info.ip      = WiFi.localIP().toString();
    info.gateway = WiFi.gatewayIP().toString();
    info.subnet  = WiFi.subnetMask().toString();
  }
  return info;
}

String wledSsid = "KyLan Ren";
String wledPass = "tigers2016";
String wledIp   = "wled.local";
int    wledPort = 80;
const char* BLE_NAME    = "IllumaBuggy";

const char* MB_SEG_KEYS[] = {
  "all", "inner", "outer", "topLeft", "topRight", "bottomLeft", "bottomRight", "center",
  "band0", "band1", "band2", "band3", "band4", "band5", "band6", "band7"
};

const uint8_t MB_DEFAULT_COLORS[32][3] = {
  {0x64,0xC8,0xFF},{0x44,0x89,0xFF},{0x10,0x50,0xFD},{0x28,0x00,0xFF},
  {0x00,0x00,0xFF},{0xB7,0x4D,0xFF},{0xD7,0x99,0xFF},{0x60,0x09,0xE3},
  {0xAF,0x00,0xFF},{0xF3,0x61,0xF3},{0xC3,0x36,0xC3},{0xC1,0x0B,0xC1},
  {0xFF,0x00,0xE8},{0xFF,0x00,0xC8},{0xFF,0x00,0x0A},{0xFF,0x82,0x05},
  {0xFF,0xA0,0x20},{0xFF,0x8C,0x05},{0xFF,0xFF,0x00},{0xFF,0x64,0x00},
  {0xFF,0x32,0x00},{0xFF,0x00,0x00},{0x00,0xFF,0xFF},{0x32,0xFF,0xC8},
  {0x00,0xC8,0x78},{0x00,0xFF,0x00},{0x6E,0xFF,0x00},{0xE6,0xE6,0xFF},
  {0xFF,0xFF,0xFF},{0x00,0x00,0x00},{0xFF,0x99,0x33},{0xFF,0x00,0xFF}
};

const uint8_t WAND_IDLE_PAYLOAD[19] = {
  0x0F, 0x11, 0x01, 0x4B, 0x72, 0x99, 0x08, 0x83, 0x0A, 0x66,
  0xD4, 0x85, 0xCD, 0x9F, 0x95, 0x75, 0xA8, 0xA3, 0x21
};
const uint8_t WAND_CAST_SIG[6] = {0xCF, 0x0B, 0x00, 0xC4, 0x20, 0x22};

Preferences prefs;

NimBLEServer*         bleServer    = nullptr;
NimBLECharacteristic* notifyChar   = nullptr;
bool                  bleConnected = false;

char*  cmdChunkBuffer = nullptr;
size_t cmdChunkBufferLen = 0;
size_t cmdChunkBufferCap = 0;
int    cmdChunkNextSeq = 0;

OverrideSource currentOverride    = NONE;
bool           overrideKillOnZone = false;
unsigned long  overrideTimestamp  = 0;

ShowType  showModeType  = SHOW_NONE;
ShowPhase showModePhase = PHASE_NONE;
OverrideSource overrideBeforeInterrupt = NONE;

String showLookParadePre     = "";
String showLookParadeLive    = "";
String showLookFireworksPre  = "";
String showLookFireworksLive = "__BLACK__";
String showLookFireworksPost = "";
String mbFadeToBlackPresetId = "";  // "" = fall back to {"on":false}

int    currentBrightness = 128;
String currentPresetId   = "";
String currentPresetName = "";

bool          starlightEnabled    = true;
unsigned long starlightTimeoutMs  = 15000;
bool          magicBandEnabled    = true;
bool          mbDeferToApp        = false;
unsigned long magicBandTimeoutMs  = 15000;
unsigned long bleEffectTransitionMs = 700;
bool          bleScanLogEnabled   = true;
bool          rulesPaused         = false;

unsigned long mbEventTimestamp = 0;
bool          lastMatchedRuleWasWand = false;
unsigned long swDebugLastNotify = 0;
uint8_t       lastLogBytes[48];
size_t        lastLogLen      = 0;
uint32_t      scanRepeatCount = 0;
unsigned long scanRepeatSummaryMs = 0;

uint8_t       lastWandCastPayload[16];
size_t        lastWandCastLen     = 0;
unsigned long lastWandCastMs      = 0;

uint8_t       lastMbEffectPayload[48];
size_t        lastMbEffectLen = 0;
uint8_t       lastEphemeralR = 0, lastEphemeralG = 0, lastEphemeralB = 0;
bool          lastEphemeralValid = false;
const uint8_t* pendingMbEffectPayload = nullptr;
size_t        pendingMbEffectPayloadLen = 0;

unsigned long bleSniffUntilMs = 0;

bool          bleCaptureToApp     = false;
unsigned long bleCaptureUntilMs   = 0;
unsigned long bleCaptureLastNotifyMs = 0;
uint16_t      bleCaptureNotifyCount  = 0;
char          captureLabel[24]    = "";

bool          wandTxBeacon    = false;
unsigned long wandTxCastUntil = 0;
uint8_t       wandTxCastPalette = 4;
unsigned long wandTxLastAdvMs = 0;

String savedWledState   = "";
String lastShowCueWled  = "";
String savedRestorePresetId = "";
OverrideSource savedRestoreOverride = NONE;
String liveWledState    = "";
unsigned long lastLiveStatePollMs = 0;
String baselineWledState  = "";
String mbMappingJson = "";
String mbRulesJson = "";
bool   mbMappingLoadedFromNvs = false;
bool   mbRulesFsDegraded = false;
String bleDefaultPresetId = "";
bool   wledWasConnected   = false;
bool   wledHttpOk         = false;

bool          mbUnmatchedLogEnabled = false;

bool          paradeDetectEnabled = false;
char          paradeBeaconPrefix[16] = "cd07";
int           paradeRssiThreshold = -70;
unsigned long paradeCooldownMs = 30000;
unsigned long paradeLastBeaconMs = 0;

MbRulePhase        mbRulePhase = MB_RULE_IDLE;
unsigned long      mbRulePhaseDeadlineMs = 0;
unsigned long      mbRuleFadeMs = 0;
unsigned long      mbRuleCooldownMs = 10000;
MbCooldownResetMode mbActiveRuleCooldownMode = MB_COOLDOWN_ON_MATCH;
char               mbActiveRuleId[MB_RULE_ID_LEN] = "";

PendingRestoreKind pendingRestoreKind = PENDING_RESTORE_NONE;
unsigned long      pendingRestoreDeadlineMs = 0;
unsigned long      pendingRestoreFadeMs = 0;
int                pendingRestoreBlendingStyle = -1;
String             pendingRestoreSnapshot = "";
String             pendingRestorePresetId = "";
OverrideSource     pendingRestoreAfterOverride = NONE;


DisneyPayloadJob disneyJob = {};
portMUX_TYPE disneyJobMux = portMUX_INITIALIZER_UNLOCKED;

uint8_t mbWledColors[32][3];
uint8_t mbRandomPool[MB_MAX_RANDOM_POOL];
uint8_t mbRandomPoolCount = 0;
uint8_t mbRandomCustom[MB_MAX_RANDOM_CUSTOM][3];
uint8_t mbRandomCustomCount = 0;

bool mbCalibrationEnabled = false;
uint8_t mbCalCurveR[256];
uint8_t mbCalCurveG[256];
uint8_t mbCalCurveB[256];

MbSegmentLayout mbLayouts[MB_MAX_LAYOUTS];
uint8_t mbLayoutCount = 0;
uint8_t mbActiveLayoutIdx = 0;
String  mbLayoutsJson = "";
unsigned long lastWifiRetry = 0;
volatile bool wifiConnectInProgress = false;
volatile bool wledNetApplyPending = false;

QueueHandle_t cmdQueue;
QueueHandle_t bleCmdQueue = nullptr;
