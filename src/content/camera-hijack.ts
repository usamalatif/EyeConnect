// Camera Hijack - Intercept getUserMedia to inject processed video stream
import { DEFAULT_CONFIG, STORAGE_KEYS, type EyeConnectConfig, type ProcessingStats } from '../types';
import { StreamProcessor } from './stream-processor';

console.log('[EyeConnect] Camera hijack module loading...');

// Declare global types for the early override
declare global {
  interface Window {
    __eyeConnectOriginalGetUserMedia?: (constraints: MediaStreamConstraints) => Promise<MediaStream>;
    __eyeConnectReady?: boolean;
    __eyeConnectProcessor?: (stream: MediaStream, constraints: MediaStreamConstraints) => Promise<MediaStream>;
  }
}

// Track active processors
const activeProcessors: Map<string, StreamProcessor> = new Map();

// Current configuration
let currentConfig: EyeConnectConfig = { ...DEFAULT_CONFIG };

// Load config from storage
function loadConfig(): void {
  try {
    const storedConfig = localStorage.getItem(STORAGE_KEYS.CONFIG);
    if (storedConfig) {
      currentConfig = { ...DEFAULT_CONFIG, ...JSON.parse(storedConfig) };
      console.log('[EyeConnect] Loaded config from localStorage:', currentConfig);
    } else {
      console.log('[EyeConnect] Using default config:', currentConfig);
    }
  } catch (e) {
    console.warn('[EyeConnect] Could not load config:', e);
  }
}

// Generate unique ID for stream tracking
function generateStreamId(): string {
  return `eyeconnect-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
}

// Process stream function - called by the early override
async function processStream(
  originalStream: MediaStream,
  constraints: MediaStreamConstraints
): Promise<MediaStream> {
  console.log('[EyeConnect] processStream called');
  console.log('[EyeConnect] Current config:', currentConfig);

  // If extension disabled, return original
  if (!currentConfig.enabled) {
    console.log('[EyeConnect] Extension disabled, returning original stream');
    return originalStream;
  }

  try {
    console.log('[EyeConnect] Creating stream processor...');

    // Create stream processor
    const streamId = generateStreamId();
    const processor = new StreamProcessor(currentConfig);

    // Process the stream with timeout
    console.log('[EyeConnect] Processing stream...');

    // Add timeout to prevent hanging
    const timeoutPromise = new Promise<MediaStream>((_, reject) => {
      setTimeout(() => reject(new Error('Stream processing timeout')), 10000);
    });

    const processedStream = await Promise.race([
      processor.processStream(originalStream),
      timeoutPromise
    ]);

    console.log('[EyeConnect] Stream processed successfully');

    // Store processor for later updates
    activeProcessors.set(streamId, processor);
    console.log('[EyeConnect] Active processors:', activeProcessors.size);

    // Clean up when stream ends
    processedStream.getVideoTracks().forEach((track) => {
      track.addEventListener('ended', () => {
        console.log('[EyeConnect] Video track ended, cleaning up');
        const proc = activeProcessors.get(streamId);
        if (proc) {
          proc.destroy();
          activeProcessors.delete(streamId);
        }
      });
    });

    console.log('[EyeConnect] Returning processed stream');
    return processedStream;
  } catch (e) {
    console.error('[EyeConnect] Error processing stream:', e);
    console.warn('[EyeConnect] Face detection unavailable on this site (strict CSP). Returning original stream.');
    // Fall back to original stream on error
    return originalStream;
  }
}

// Register the processor with the early override
window.__eyeConnectProcessor = processStream;
window.__eyeConnectReady = true;

console.log('[EyeConnect] Processor registered and ready!');

// Handle config updates via postMessage
window.addEventListener('message', (event) => {
  // Only accept messages from same origin
  if (event.origin !== window.location.origin) return;

  const data = event.data;

  if (data && data.type === 'EYECONNECT_CONFIG_UPDATE') {
    console.log('[EyeConnect] Received config update:', data.config);
    currentConfig = { ...currentConfig, ...data.config };

    // Save to localStorage for persistence
    try {
      localStorage.setItem(STORAGE_KEYS.CONFIG, JSON.stringify(currentConfig));
    } catch (e) {
      console.warn('[EyeConnect] Could not save config:', e);
    }

    // Update all active processors
    activeProcessors.forEach((processor, id) => {
      console.log('[EyeConnect] Updating processor:', id);
      processor.updateConfig(data.config);
    });
  }

  if (data && data.type === 'EYECONNECT_GET_STATS') {
    // Find an active processor and get stats
    let stats: ProcessingStats | null = null;
    for (const processor of activeProcessors.values()) {
      stats = processor.getStats();
      if (stats) break;
    }

    // Send stats back
    window.postMessage(
      {
        type: 'EYECONNECT_STATS_RESPONSE',
        stats: stats || { fps: 0, latency: 0, droppedFrames: 0 },
      },
      '*'
    );
  }
});

// Initialize
loadConfig();

console.log('[EyeConnect] Camera hijack initialized and ready');

// Export for testing
export { activeProcessors, currentConfig };
