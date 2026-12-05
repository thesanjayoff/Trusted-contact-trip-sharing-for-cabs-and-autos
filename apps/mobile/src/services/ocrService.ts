import * as ImagePicker from "expo-image-picker";

/**
 * Local, on-device text recognition for a vehicle-plate or driver-name
 * photo. The photo itself is never uploaded anywhere and is discarded
 * immediately after text extraction unless the traveller explicitly
 * chooses to keep it in their private trip report.
 *
 * KNOWN LIMITATION: this module ships a stub recognizer, not a real OCR
 * engine. Wiring a production-grade on-device model (Android ML Kit Text
 * Recognition, iOS Vision `VNRecognizeTextRequest`) requires a native
 * module that isn't available in Expo's managed-workflow JS runtime
 * without a custom dev client build, which this session could not produce
 * or test on a device. The interface below is the integration point: swap
 * `recognizeTextStub` for a real native call and nothing else in the app
 * needs to change. Until then, the UI always lets the traveller type the
 * value directly instead of relying on this.
 */
export interface OcrResult {
  recognizedText: string | null;
  confidence: number;
}

export async function pickPhotoForOcr(): Promise<string | null> {
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) return null;
  const result = await ImagePicker.launchCameraAsync({
    quality: 0.7,
    allowsEditing: true,
  });
  if (result.canceled || result.assets.length === 0) return null;
  return result.assets[0].uri;
}

export async function recognizeText(_localImageUri: string): Promise<OcrResult> {
  // Stub: see module doc comment. Always returns "not recognized" so the
  // UI falls back to manual entry rather than fabricating a plate number.
  return { recognizedText: null, confidence: 0 };
}
