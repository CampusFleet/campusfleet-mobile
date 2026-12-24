// Native keyboard module: use the library's Jest mock (docs: react-native-keyboard-controller "jest").
jest.mock("react-native-keyboard-controller", () => require("react-native-keyboard-controller/jest"));
jest.mock("expo-speech", () => ({ speak: jest.fn(), stop: jest.fn(() => Promise.resolve()) }));
jest.mock("expo-updates", () => ({ isEnabled: false, isEmbeddedLaunch: true, updateId: null, useUpdates: () => ({ isUpdatePending: false }), reloadAsync: jest.fn() }));
// Root-layout overlay that fetches the Terms status; route tests only check navigation.
jest.mock("@/components/TermsGate", () => ({ TermsGate: () => null }));
