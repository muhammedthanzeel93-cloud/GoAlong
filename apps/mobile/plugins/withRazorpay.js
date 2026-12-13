/* eslint-disable @typescript-eslint/no-var-requires */
const { withAndroidManifest, withInfoPlist } = require('expo/config-plugins');

const UPI_URL_SCHEMES = ['tez', 'phonepe', 'paytmmp', 'bhim', 'upi'];

/**
 * Expo config plugin for react-native-razorpay:
 * - Registers UPI intent query schemes on Android 11+ (AndroidManifest.xml)
 * - Registers LSApplicationQueriesSchemes on iOS (Info.plist) so Razorpay Checkout can launch UPI apps
 * Note: Requires a Development Build / prebuild (`npx expo prebuild`); does not run inside Expo Go.
 */
function withRazorpay(config) {
  config = withInfoPlist(config, (mod) => {
    const existing = Array.isArray(mod.modResults.LSApplicationQueriesSchemes)
      ? mod.modResults.LSApplicationQueriesSchemes
      : [];
    const merged = Array.from(new Set([...existing, ...UPI_URL_SCHEMES]));
    mod.modResults.LSApplicationQueriesSchemes = merged;
    return mod;
  });

  config = withAndroidManifest(config, (mod) => {
    const manifest = mod.modResults.manifest;
    if (!Array.isArray(manifest.queries)) {
      manifest.queries = [{}];
    }
    const queryEntry = manifest.queries[0];
    if (!Array.isArray(queryEntry.intent)) {
      queryEntry.intent = [];
    }

    const existingSchemes = new Set(
      queryEntry.intent.map((item) => item?.data?.[0]?.$?.['android:scheme']).filter(Boolean)
    );

    for (const scheme of UPI_URL_SCHEMES) {
      if (!existingSchemes.has(scheme)) {
        queryEntry.intent.push({
          action: [{ $: { 'android:name': 'android.intent.action.VIEW' } }],
          data: [{ $: { 'android:scheme': scheme } }],
        });
      }
    }

    return mod;
  });

  return config;
}

module.exports = withRazorpay;
