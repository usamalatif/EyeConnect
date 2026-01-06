// Injector Script - Runs in ISOLATED world to inject MediaPipe and main.js
// early-override.js runs first in MAIN world to capture getUserMedia

console.log('[EyeConnect Injector] Starting...');

// Function to inject external script (async)
function injectScript(url: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = url;
    script.onload = () => {
      console.log('[EyeConnect Injector] Script loaded:', url);
      resolve();
    };
    script.onerror = (e) => {
      console.error('[EyeConnect Injector] Script failed:', url, e);
      reject(e);
    };
    (document.head || document.documentElement).appendChild(script);
  });
}

// Note: Trusted Types policy is now loaded via manifest.json in MAIN world

// Inject MediaPipe and all its dependencies from extension resources
async function injectMediaPipe(): Promise<void> {
  try {
    // List of MediaPipe files to inject (in order)
    const mediaPipeFiles = [
      'face_mesh.js',
      'face_mesh_solution_packed_assets_loader.js',
      'face_mesh_solution_simd_wasm_bin.js',
      'face_mesh_solution_wasm_bin.js',
    ];

    for (const file of mediaPipeFiles) {
      const url = chrome.runtime.getURL(`assets/mediapipe/${file}`);
      console.log('[EyeConnect Injector] Injecting MediaPipe file:', file);
      try {
        await injectScript(url);
      } catch (e) {
        // Some files might fail if browser doesn't support SIMD, that's ok
        console.warn('[EyeConnect Injector] Could not load:', file, e);
      }
    }

    console.log('[EyeConnect Injector] MediaPipe files injected');
  } catch (e) {
    console.error('[EyeConnect Injector] Failed to inject MediaPipe:', e);
  }
}

// Store extension URL in the page for MAIN world access
function storeExtensionUrl(): void {
  const extensionUrl = chrome.runtime.getURL('');
  // Use a custom attribute on documentElement
  document.documentElement.setAttribute('data-eyeconnect-extension-url', extensionUrl);
  console.log('[EyeConnect Injector] Extension URL stored:', extensionUrl);
}

// Inject the main content script
async function injectMainScript(): Promise<void> {
  try {
    const mainScriptUrl = chrome.runtime.getURL('content/main.js');
    console.log('[EyeConnect Injector] Injecting main script from:', mainScriptUrl);
    await injectScript(mainScriptUrl);
    console.log('[EyeConnect Injector] Main script injected successfully');
  } catch (e) {
    console.error('[EyeConnect Injector] Failed to inject main script:', e);
  }
}

// Main execution
async function main(): Promise<void> {
  console.log('[EyeConnect Injector] Initializing...');
  console.log('[EyeConnect Injector] Note: trusted-types-policy.js and early-override.js already ran in MAIN world');

  // Store extension URL for MAIN world scripts to access
  storeExtensionUrl();

  // Inject MediaPipe (Trusted Types policy is already loaded via manifest)
  await injectMediaPipe();

  // Small delay to ensure MediaPipe is fully initialized
  await new Promise(resolve => setTimeout(resolve, 100));

  // Inject main content script (camera hijack processor)
  await injectMainScript();

  console.log('[EyeConnect Injector] All scripts injected');
}

// Run immediately
main();
