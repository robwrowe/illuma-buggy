// app.config.js
// Dynamic config — reads EAS secrets from environment at build time

module.exports = ({ config }) => ({
  ...config,
  name: "Illuma Buggy",
  slug: "illuma-buggy",
  version: "1.0.0",
  orientation: "portrait",
  userInterfaceStyle: "dark",
  splash: {
    backgroundColor: "#0a0a0f",
    resizeMode: "contain",
  },
  ios: {
    supportsTablet: false,
    bundleIdentifier: "com.illumabuggy.app",
    infoPlist: {
      NSBluetoothAlwaysUsageDescription:
        "IllumaBuggy uses Bluetooth to control your stroller LEDs and receive MagicBand+ events.",
      NSBluetoothPeripheralUsageDescription:
        "IllumaBuggy uses Bluetooth to control your stroller LEDs.",
      NSLocationWhenInUseUsageDescription:
        "IllumaBuggy uses your location to trigger LED presets based on where you are in the park.",
      NSLocationAlwaysUsageDescription:
        "IllumaBuggy uses your location in the background to trigger LED presets automatically.",
      NSLocalNetworkUsageDescription:
        "IllumaBuggy discovers your stroller's logic board on the local network.",
      NSBonjourServices: ["_http._tcp."],
      UIBackgroundModes: ["location", "bluetooth-central", "bluetooth-peripheral"],
    },
  },
  android: {
    package: "com.illumabuggy.app",
    config: {
      googleMaps: {
        // Injected from EAS secret at build time
        apiKey: process.env.GOOGLE_MAPS_API_KEY,
      },
    },
    permissions: [
      "BLUETOOTH",
      "BLUETOOTH_ADMIN",
      "BLUETOOTH_SCAN",
      "BLUETOOTH_CONNECT",
      "ACCESS_FINE_LOCATION",
      "ACCESS_COARSE_LOCATION",
      "ACCESS_BACKGROUND_LOCATION",
      "FOREGROUND_SERVICE",
      "FOREGROUND_SERVICE_LOCATION",
      "FOREGROUND_SERVICE_CONNECTED_DEVICE",
      "POST_NOTIFICATIONS",
      "android.permission.ACCESS_BACKGROUND_LOCATION",
      "android.permission.FOREGROUND_SERVICE",
      "android.permission.FOREGROUND_SERVICE_LOCATION",
      "android.permission.FOREGROUND_SERVICE_CONNECTED_DEVICE",
      "android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS",
      "android.permission.WAKE_LOCK",
      "android.permission.CHANGE_WIFI_STATE",
      "android.permission.BLUETOOTH",
      "android.permission.BLUETOOTH_ADMIN",
      "android.permission.BLUETOOTH_CONNECT",
      "android.permission.CHANGE_WIFI_MULTICAST_STATE",
      "android.permission.ACCESS_COARSE_LOCATION",
      "android.permission.ACCESS_FINE_LOCATION",
      "android.permission.NFC",
    ],
  },
  plugins: [
    [
      "react-native-ble-plx",
      {
        isBackgroundEnabled: true,
        modes: ["peripheral", "central"],
        bluetoothAlwaysPermission:
          "Allow IllumaBuggy to connect to your stroller controller",
      },
    ],
    [
      "expo-location",
      {
        locationAlwaysAndWhenInUsePermission:
          "IllumaBuggy uses your location in the background to trigger LED presets when you enter park zones.",
        isAndroidBackgroundLocationEnabled: true,
        isAndroidForegroundServiceEnabled: true,
      },
    ],
    "expo-notifications",
    "expo-document-picker",
    [
      "react-native-nfc-manager",
      {
        nfcPermission: "IllumaBuggy reads MagicBand NFC tags to save band IDs.",
        includeNdefEntitlement: false,
      },
    ],
    "./plugins/withConnectedDeviceFgs",
    ["expo-build-properties", { android: { usesCleartextTraffic: true } }],
  ],
  extra: {
    eas: {
      projectId: "e7692aec-8fa3-4506-beb8-2885de76cbf8",
    },
  },
});
