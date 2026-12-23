import { API_BASE_URL } from "@/lib/config";
/**
 * Terms and Conditions version, copied from the web (platform src/lib/terms.ts). The onboarding API
 * rejects any other version, so bump this together with the web. The full text lives at /terms.
 */
export const TERMS_VERSION = "TERMS-2026-v1";
export const TERMS_URL = `${API_BASE_URL}/terms`;
export const FACE_PRIVACY_URL = `${API_BASE_URL}/privacy/biometrics`;
