// Main Content Script - Runs in MAIN world (injected by injector.ts)
// This script intercepts getUserMedia and processes video

console.log('[EyeConnect Main] ========================================');
console.log('[EyeConnect Main] Content script starting...');
console.log('[EyeConnect Main] URL:', window.location.href);
console.log('[EyeConnect Main] ========================================');

// Import camera hijack module
import './camera-hijack';

console.log('[EyeConnect Main] Camera hijack module loaded');

// Check if MediaPipe is available
if ((window as any).FaceMesh) {
  console.log('[EyeConnect Main] MediaPipe FaceMesh is available');
} else {
  console.warn('[EyeConnect Main] MediaPipe FaceMesh NOT available - face detection will fail');
}

// Log when the page is fully loaded
if (document.readyState === 'complete') {
  console.log('[EyeConnect Main] Page already loaded');
} else {
  window.addEventListener('load', () => {
    console.log('[EyeConnect Main] Page load event fired');
  });
}
