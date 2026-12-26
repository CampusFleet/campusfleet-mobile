const { withProjectBuildGradle } = require("expo/config-plugins");
const MARKER = "// CampusFleet: JitPack for usb-serial-for-android (plugins/withJitpack.js)";
const JITPACK = "maven { url 'https://www.jitpack.io' }";
/** Index of the `}` that closes the block whose `{` is at `open`, or -1. */
function closingBrace(src, open) {
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}" && --depth === 0) return i;
  }
  return -1;
}
/**
 * modules/cf-usb-serial needs com.github.mik3y:usb-serial-for-android, which is published on JitPack only.
 * Adds JitPack as the last repository of `allprojects { repositories { … } }` in android/build.gradle (after google()
 * and mavenCentral(), so other libraries still come from there) unless a JitPack repository is already listed (Expo's
 * template has one today). Idempotent: running prebuild again changes nothing.
 */
function addJitpack(src) {
  if (/jitpack\.io/.test(src)) return src;
  const m = /allprojects\s*\{\s*repositories\s*\{/.exec(src);
  const end = m ? closingBrace(src, m.index + m[0].length - 1) : -1;
  if (m && end > 0) {
    const head = src.slice(0, end).replace(/[ \t]*$/, "");
    return `${head}${head.endsWith("\n") ? "" : "\n"}    ${MARKER}\n    ${JITPACK}\n  ${src.slice(end)}`;
  }
  return `${src.replace(/\s*$/, "")}\n\n${MARKER}\nallprojects {\n  repositories {\n    ${JITPACK}\n  }\n}\n`;
}
module.exports = function withJitpack(config) {
  return withProjectBuildGradle(config, (cfg) => {
    if (cfg.modResults.language !== "groovy") {
      throw new Error("withJitpack: android/build.gradle must be Groovy to add the JitPack repository");
    }
    cfg.modResults.contents = addJitpack(cfg.modResults.contents);
    return cfg;
  });
};
module.exports.addJitpack = addJitpack;
