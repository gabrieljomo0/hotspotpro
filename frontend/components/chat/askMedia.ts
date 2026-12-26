/** Asks the browser for the microphone, or the camera with it. Gives the stream, or words that say what to do. */
export async function askMedia(want: "audio" | "video"): Promise<MediaStream | string> {
  const what = want === "audio" ? "microphone" : "camera";
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") return "This browser can't record. Open HotspotPro in Chrome or Safari and try again.";
  try {
    return await navigator.mediaDevices.getUserMedia(want === "audio" ? { audio: true } : { audio: true, video: { width: 640, height: 480 } });
  } catch (e) {
    const name = (e as DOMException)?.name;
    if (name === "NotFoundError") return want === "audio" ? "No microphone was found on this device." : "No camera with a microphone was found on this device.";
    if (name === "NotReadableError") return `Another app is using the ${what}. Close it and try again.`;
    return `The ${what} is blocked. Tap the lock next to the web address, allow the ${what}, then try again.`;
  }
}
