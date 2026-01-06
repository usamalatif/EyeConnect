// EyeConnect Background Service Worker
import { DEFAULT_CONFIG, STORAGE_KEYS, type EyeConnectConfig } from '../types';

let creatingOffscreen: Promise<void> | null = null;

// Set up extension on install
chrome.runtime.onInstalled.addListener(() => {
  console.log('EyeConnect extension installed');

  // Set default config
  chrome.storage.local.set({
    [STORAGE_KEYS.CONFIG]: DEFAULT_CONFIG,
  });

  // Set initial badge
  updateBadge(DEFAULT_CONFIG.enabled);
});

// Create offscreen document for MediaPipe processing
async function ensureOffscreenDocument(): Promise<void> {
  const offscreenUrl = 'offscreen/processor.html';

  // Check if offscreen document already exists
  const existingContexts = await chrome.runtime.getContexts({
    contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
    documentUrls: [chrome.runtime.getURL(offscreenUrl)],
  });

  if (existingContexts.length > 0) {
    console.log('[EyeConnect SW] Offscreen document already exists');
    return;
  }

  // Prevent multiple creation attempts
  if (creatingOffscreen) {
    await creatingOffscreen;
    return;
  }

  console.log('[EyeConnect SW] Creating offscreen document...');

  creatingOffscreen = chrome.offscreen.createDocument({
    url: offscreenUrl,
    reasons: [chrome.offscreen.Reason.WORKERS],
    justification: 'MediaPipe face detection processing',
  });

  await creatingOffscreen;
  creatingOffscreen = null;
  console.log('[EyeConnect SW] Offscreen document created');
}

// Handle messages from popup/content scripts
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'EYECONNECT_GET_CONFIG') {
    chrome.storage.local.get(STORAGE_KEYS.CONFIG, (result) => {
      sendResponse(result[STORAGE_KEYS.CONFIG] || DEFAULT_CONFIG);
    });
    return true;
  }

  // Handle offscreen document initialization request
  if (message.type === 'EYECONNECT_INIT_OFFSCREEN') {
    console.log('[EyeConnect SW] Init offscreen request received');
    ensureOffscreenDocument()
      .then(() => {
        // Forward init to offscreen document
        return chrome.runtime.sendMessage({ type: 'EYECONNECT_INIT' });
      })
      .then((response) => {
        sendResponse(response);
      })
      .catch((error) => {
        console.error('[EyeConnect SW] Offscreen init error:', error);
        sendResponse({ success: false, error: String(error) });
      });
    return true;
  }

  // Handle face detection request - forward to offscreen document
  if (message.type === 'EYECONNECT_DETECT') {
    ensureOffscreenDocument()
      .then(() => {
        return chrome.runtime.sendMessage({
          type: 'EYECONNECT_PROCESS',
          data: message.data,
        });
      })
      .then((response) => {
        sendResponse(response);
      })
      .catch((error) => {
        console.error('[EyeConnect SW] Detection error:', error);
        sendResponse({ landmarks: null, error: String(error) });
      });
    return true;
  }

  // Handle response from offscreen document
  if (message.type === 'EYECONNECT_INIT_RESPONSE' || message.type === 'EYECONNECT_PROCESS_RESPONSE') {
    // This is already handled by the sendResponse in the offscreen document
    return false;
  }

  return false;
});

// Update badge when config changes
chrome.storage.onChanged.addListener((changes) => {
  if (changes[STORAGE_KEYS.CONFIG]) {
    const config = changes[STORAGE_KEYS.CONFIG].newValue as EyeConnectConfig;
    updateBadge(config.enabled);
  }
});

// Update the extension badge
function updateBadge(enabled: boolean): void {
  chrome.action.setBadgeText({
    text: enabled ? 'ON' : 'OFF',
  });
  chrome.action.setBadgeBackgroundColor({
    color: enabled ? '#667eea' : '#666666',
  });
}

// Keep service worker alive for message handling
self.addEventListener('activate', () => {
  console.log('EyeConnect service worker activated');
});
