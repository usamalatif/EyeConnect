// Offscreen Processor - Runs MediaPipe in isolated offscreen document (no page CSP)
// This is an OffscreenDocument - completely isolated from any page context

console.log('[EyeConnect Processor] Starting in offscreen document...');

// MediaPipe types
interface FaceMeshResults {
  multiFaceLandmarks?: Array<Array<{ x: number; y: number; z: number }>>;
}

interface FaceMeshInstance {
  setOptions(options: {
    maxNumFaces: number;
    refineLandmarks: boolean;
    minDetectionConfidence: number;
    minTrackingConfidence: number;
  }): void;
  onResults(callback: (results: FaceMeshResults) => void): void;
  send(input: { image: HTMLCanvasElement | ImageBitmap }): Promise<void>;
  close(): void;
}

interface FaceMeshConstructor {
  new (config: { locateFile: (file: string) => string }): FaceMeshInstance;
}

const getWindow = () => window as Window & { FaceMesh?: FaceMeshConstructor };

let faceMesh: FaceMeshInstance | null = null;
let isInitialized = false;
let isInitializing = false;
let isWarmupComplete = false;
let pendingResolve: ((landmarks: any) => void) | null = null;
const canvas = document.getElementById('canvas') as HTMLCanvasElement;
const ctx = canvas?.getContext('2d', { willReadFrequently: true });

// Load script dynamically
function loadScript(url: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = url;
    script.onload = () => {
      console.log('[EyeConnect Processor] Script loaded:', url);
      resolve();
    };
    script.onerror = (e) => {
      console.error('[EyeConnect Processor] Script load failed:', url, e);
      reject(new Error(`Failed to load script: ${url}`));
    };
    document.head.appendChild(script);
  });
}

// Warmup the model by sending a blank frame - this ensures all WASM/assets are loaded
async function warmupFaceMesh(): Promise<void> {
  if (!faceMesh || !ctx) return;

  console.log('[EyeConnect Processor] Warming up FaceMesh...');

  // Create a small test canvas for warmup
  const warmupCanvas = document.createElement('canvas');
  warmupCanvas.width = 64;
  warmupCanvas.height = 64;
  const warmupCtx = warmupCanvas.getContext('2d');
  if (!warmupCtx) return;

  // Fill with a solid color
  warmupCtx.fillStyle = '#808080';
  warmupCtx.fillRect(0, 0, 64, 64);

  // Try warmup with retries
  const maxRetries = 5;
  for (let i = 0; i < maxRetries; i++) {
    try {
      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => {
          reject(new Error('Warmup timeout'));
        }, 10000);

        const originalResolve = pendingResolve;
        pendingResolve = () => {
          clearTimeout(timeout);
          pendingResolve = originalResolve;
          resolve();
        };

        faceMesh!.send({ image: warmupCanvas }).catch((e) => {
          clearTimeout(timeout);
          pendingResolve = originalResolve;
          reject(e);
        });
      });

      console.log('[EyeConnect Processor] Warmup successful');
      isWarmupComplete = true;
      return;
    } catch (error) {
      console.warn(`[EyeConnect Processor] Warmup attempt ${i + 1}/${maxRetries} failed:`, error);
      // Wait before retry with exponential backoff
      await new Promise(resolve => setTimeout(resolve, 500 * (i + 1)));
    }
  }

  // If warmup fails, we'll still mark it complete and try real frames
  console.warn('[EyeConnect Processor] Warmup failed after retries, proceeding anyway');
  isWarmupComplete = true;
}

// Initialize FaceMesh
async function initializeFaceMesh(): Promise<boolean> {
  if (isInitialized && isWarmupComplete) {
    console.log('[EyeConnect Processor] Already initialized');
    return true;
  }

  if (isInitializing) {
    console.log('[EyeConnect Processor] Already initializing, waiting...');
    while (isInitializing) {
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    return isInitialized && isWarmupComplete;
  }

  isInitializing = true;
  console.log('[EyeConnect Processor] Initializing FaceMesh...');

  try {
    // Load MediaPipe from extension assets (bundled with extension)
    const extensionUrl = chrome.runtime.getURL('');
    await loadScript(`${extensionUrl}assets/mediapipe/face_mesh.js`);

    const win = getWindow();
    if (!win.FaceMesh) {
      throw new Error('FaceMesh not available after loading script');
    }

    console.log('[EyeConnect Processor] Creating FaceMesh instance...');

    faceMesh = new win.FaceMesh({
      locateFile: (file: string) => {
        // Load all files from extension assets
        const url = `${extensionUrl}assets/mediapipe/${file}`;
        console.log('[EyeConnect Processor] Loading:', file);
        return url;
      },
    });

    faceMesh!.setOptions({
      maxNumFaces: 1,
      refineLandmarks: true,
      minDetectionConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });

    faceMesh!.onResults((results: FaceMeshResults) => {
      if (pendingResolve) {
        const resolve = pendingResolve;
        pendingResolve = null;

        if (results.multiFaceLandmarks && results.multiFaceLandmarks.length > 0) {
          resolve(results.multiFaceLandmarks[0]);
        } else {
          resolve(null);
        }
      }
    });

    isInitialized = true;
    console.log('[EyeConnect Processor] FaceMesh instance created successfully');

    // Warmup the model to ensure all assets are loaded
    await warmupFaceMesh();

    console.log('[EyeConnect Processor] FaceMesh fully initialized and warmed up');
    return true;
  } catch (error) {
    console.error('[EyeConnect Processor] Initialization failed:', error);
    return false;
  } finally {
    isInitializing = false;
  }
}

// Process frame - receives ImageData, returns landmarks
async function processFrame(imageDataArray: number[], width: number, height: number): Promise<any> {
  if (!faceMesh || !isInitialized || !ctx) {
    console.error('[EyeConnect Processor] Not initialized');
    return null;
  }

  try {
    // Reconstruct ImageData from array
    const imageData = new ImageData(new Uint8ClampedArray(imageDataArray), width, height);

    // Draw to canvas
    canvas.width = width;
    canvas.height = height;
    ctx.putImageData(imageData, 0, 0);

    // Process with FaceMesh - with retry logic
    const maxRetries = 3;
    for (let attempt = 0; attempt < maxRetries; attempt++) {
      try {
        const result = await new Promise((resolve, reject) => {
          pendingResolve = resolve;

          // Timeout after 5 seconds
          const timeout = setTimeout(() => {
            if (pendingResolve === resolve) {
              pendingResolve = null;
              reject(new Error('Timeout'));
            }
          }, 5000);

          faceMesh!.send({ image: canvas }).catch((e) => {
            clearTimeout(timeout);
            if (pendingResolve === resolve) {
              pendingResolve = null;
              reject(e);
            }
          });
        });
        return result;
      } catch (error) {
        if (attempt < maxRetries - 1) {
          console.warn(`[EyeConnect Processor] Send attempt ${attempt + 1}/${maxRetries} failed, retrying...`);
          await new Promise(resolve => setTimeout(resolve, 100));
        } else {
          console.error('[EyeConnect Processor] Send error after retries:', error);
          return null;
        }
      }
    }
    return null;
  } catch (error) {
    console.error('[EyeConnect Processor] Process error:', error);
    return null;
  }
}

// Handle messages via chrome.runtime
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  console.log('[EyeConnect Processor] Received message:', message.type);

  if (message.type === 'EYECONNECT_INIT') {
    initializeFaceMesh()
      .then((success) => {
        sendResponse({ success, error: success ? null : 'Initialization failed' });
      })
      .catch((error) => {
        sendResponse({ success: false, error: String(error) });
      });
    return true;
  }

  if (message.type === 'EYECONNECT_PROCESS') {
    const { imageDataArray, width, height } = message.data || {};

    if (!imageDataArray || !width || !height) {
      sendResponse({ landmarks: null, error: 'Invalid data' });
      return true;
    }

    processFrame(imageDataArray, width, height)
      .then((landmarks) => {
        sendResponse({ landmarks });
      })
      .catch((error) => {
        sendResponse({ landmarks: null, error: String(error) });
      });
    return true;
  }

  return false;
});

console.log('[EyeConnect Processor] Message listener registered');
