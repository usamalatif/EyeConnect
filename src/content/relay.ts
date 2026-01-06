// Relay Script - Runs in ISOLATED world to bridge MAIN world to chrome.runtime
// This allows the MAIN world scripts to communicate with the service worker

console.log('[EyeConnect Relay] Starting...');

// Listen for messages from MAIN world (window.postMessage)
window.addEventListener('message', async (event) => {
  // Only accept messages from same window
  if (event.source !== window) return;

  const { type, id, data } = event.data || {};

  // Relay init request to service worker
  if (type === 'EYECONNECT_RELAY_INIT') {
    console.log('[EyeConnect Relay] Relaying init request');
    try {
      const response = await chrome.runtime.sendMessage({ type: 'EYECONNECT_INIT_OFFSCREEN' });
      window.postMessage({ type: 'EYECONNECT_RELAY_INIT_RESPONSE', id, ...response }, '*');
    } catch (error) {
      console.error('[EyeConnect Relay] Init error:', error);
      window.postMessage({ type: 'EYECONNECT_RELAY_INIT_RESPONSE', id, success: false, error: String(error) }, '*');
    }
  }

  // Relay detection request to service worker
  if (type === 'EYECONNECT_RELAY_DETECT') {
    try {
      const response = await chrome.runtime.sendMessage({ type: 'EYECONNECT_DETECT', data });
      window.postMessage({ type: 'EYECONNECT_RELAY_DETECT_RESPONSE', id, ...response }, '*');
    } catch (error) {
      console.error('[EyeConnect Relay] Detection error:', error);
      window.postMessage({ type: 'EYECONNECT_RELAY_DETECT_RESPONSE', id, landmarks: null, error: String(error) }, '*');
    }
  }
});

console.log('[EyeConnect Relay] Message listener registered');
