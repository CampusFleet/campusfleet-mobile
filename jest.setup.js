// Native keyboard module: use the library's Jest mock (docs: react-native-keyboard-controller "jest").
jest.mock("react-native-keyboard-controller", () => require("react-native-keyboard-controller/jest"));
jest.mock("expo-speech", () => ({ speak: jest.fn(), stop: jest.fn(() => Promise.resolve()) }));
jest.mock("expo-updates", () => ({ isEnabled: false, isEmbeddedLaunch: true, updateId: null, useUpdates: () => ({ isUpdatePending: false }), reloadAsync: jest.fn() }));
// Root-layout overlay that fetches the Terms status; route tests only check navigation.
jest.mock("@/components/TermsGate", () => ({ TermsGate: () => null }));
// Home-screen intro video (SecureStore + /api/guides); its own test uses jest.requireActual.
jest.mock("@/components/IntroVideoModal", () => ({ IntroVideoModal: () => null }));
// MapLibre ships untranspiled native component specs that Jest cannot load: screens and the root layout (offline
// map refresh) get a light mock. __tests__/maps-maplibre.test.tsx and offline-map.test.ts use their own.
jest.mock("@maplibre/maplibre-react-native", () => {
  const React = require("react");
  const { View } = require("react-native");
  const Box = ({ children }) => React.createElement(View, null, children);
  return {
    Map: Box,
    Marker: Box,
    ViewAnnotation: Box,
    GeoJSONSource: Box,
    Layer: () => null,
    Camera: () => null,
    OfflineManager: {
      getPacks: jest.fn(() => Promise.resolve([])),
      createPack: jest.fn(),
      deletePack: jest.fn(() => Promise.resolve()),
      setTileCountLimit: jest.fn(),
      addListener: jest.fn(() => Promise.resolve()),
      removeListener: jest.fn(),
    },
  };
});
