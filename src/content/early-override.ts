// Early Override - Runs in MAIN world at document_start
// This captures getUserMedia BEFORE any other scripts run

console.log('[EyeConnect Early] Installing getUserMedia override...');

// Declare global types
declare global {
  interface Window {
    __eyeConnectOriginalGetUserMedia?: (constraints: MediaStreamConstraints) => Promise<MediaStream>;
    __eyeConnectReady?: boolean;
    __eyeConnectProcessor?: (stream: MediaStream, constraints: MediaStreamConstraints) => Promise<MediaStream>;
  }
}

// Store the ORIGINAL getUserMedia before anyone else can grab it
const originalGetUserMedia = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);

// Store it globally for main.js to access
window.__eyeConnectOriginalGetUserMedia = originalGetUserMedia;

// State
window.__eyeConnectReady = false;
window.__eyeConnectProcessor = undefined;

// Override getUserMedia
navigator.mediaDevices.getUserMedia = async function(
  constraints: MediaStreamConstraints
): Promise<MediaStream> {
  console.log('[EyeConnect Early] getUserMedia intercepted!', constraints);

  // Get original stream first
  const originalStream = await originalGetUserMedia(constraints);
  console.log('[EyeConnect Early] Got original stream');

  // If no video, return original
  if (!constraints || !constraints.video) {
    console.log('[EyeConnect Early] No video requested, returning original');
    return originalStream;
  }

  // If processor is ready, use it
  if (window.__eyeConnectReady && window.__eyeConnectProcessor) {
    console.log('[EyeConnect Early] Processor ready, processing stream...');
    try {
      return await window.__eyeConnectProcessor(originalStream, constraints);
    } catch (e) {
      console.error('[EyeConnect Early] Processing failed:', e);
      return originalStream;
    }
  }

  // Processor not ready yet - wait for it with timeout
  console.log('[EyeConnect Early] Waiting for processor to be ready...');

  return new Promise((resolve) => {
    let attempts = 0;
    const maxAttempts = 50; // 5 seconds max

    const checkReady = () => {
      attempts++;
      if (window.__eyeConnectReady && window.__eyeConnectProcessor) {
        console.log('[EyeConnect Early] Processor now ready, processing...');
        window.__eyeConnectProcessor(originalStream, constraints)
          .then(resolve)
          .catch((e) => {
            console.error('[EyeConnect Early] Processing failed:', e);
            resolve(originalStream);
          });
      } else if (attempts >= maxAttempts) {
        console.warn('[EyeConnect Early] Timeout waiting for processor, returning original');
        resolve(originalStream);
      } else {
        setTimeout(checkReady, 100);
      }
    };

    checkReady();
  });
};

console.log('[EyeConnect Early] getUserMedia override installed!');

export {};
