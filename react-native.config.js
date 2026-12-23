// Native Google sign-in is Android-only (Credential Manager). iOS uses the secure browser sheet, so the Nitro
// libraries are not linked into the iOS app (no extra pods, no URL scheme or SceneDelegate changes).
module.exports = {
  dependencies: {
    "react-native-nitro-google-signin": { platforms: { ios: null } },
    "react-native-nitro-modules": { platforms: { ios: null } },
  },
};
