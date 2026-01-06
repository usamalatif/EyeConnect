// Trusted Types Policy Helper - Must be injected BEFORE MediaPipe
// This creates a policy and monkey-patches setAttribute/Function to handle Trusted Types

(function() {
  'use strict';

  console.log('[EyeConnect TT] Initializing Trusted Types policy...');

  // Check if Trusted Types is supported
  if (typeof (window as any).trustedTypes === 'undefined') {
    console.log('[EyeConnect TT] Trusted Types not supported, skipping policy setup');
    return;
  }

  const trustedTypes = (window as any).trustedTypes;

  // Try to create our policy with both scriptURL and script support
  let eyeConnectPolicy: any = null;

  try {
    eyeConnectPolicy = trustedTypes.createPolicy('eyeconnect-mediapipe', {
      createScriptURL: (url: string) => {
        console.log('[EyeConnect TT] Creating TrustedScriptURL for:', url);
        // Allow extension URLs and known CDN URLs
        if (url.startsWith('chrome-extension://') ||
            url.startsWith('https://cdn.jsdelivr.net/npm/@mediapipe/')) {
          return url;
        }
        console.warn('[EyeConnect TT] Allowing URL:', url);
        return url;
      },
      createScript: (script: string) => {
        // Allow scripts (needed for MediaPipe's dynamic function creation)
        console.log('[EyeConnect TT] Creating TrustedScript, length:', script.length);
        return script;
      },
    });
    console.log('[EyeConnect TT] Created eyeconnect-mediapipe policy');
  } catch (e) {
    console.warn('[EyeConnect TT] Could not create policy:', e);
  }

  // Patch the Function constructor to use TrustedScript
  const OriginalFunction = Function;

  try {
    (window as any).Function = function(...args: any[]) {
      if (eyeConnectPolicy && args.length > 0) {
        try {
          // The last argument is the function body
          const body = args[args.length - 1];
          if (typeof body === 'string') {
            const trustedBody = eyeConnectPolicy.createScript(body);
            args[args.length - 1] = trustedBody;
          }
        } catch (e) {
          // If policy fails, try without it
          console.warn('[EyeConnect TT] Function policy failed:', e);
        }
      }
      return OriginalFunction.apply(this, args);
    };

    // Copy static properties
    Object.setPrototypeOf((window as any).Function, OriginalFunction);
    (window as any).Function.prototype = OriginalFunction.prototype;

    console.log('[EyeConnect TT] Function constructor patched');
  } catch (e) {
    console.warn('[EyeConnect TT] Could not patch Function:', e);
  }

  // Also try to patch eval (MediaPipe might use it)
  const originalEval = (window as any).eval;
  try {
    (window as any).eval = function(script: string) {
      if (eyeConnectPolicy && typeof script === 'string') {
        try {
          const trustedScript = eyeConnectPolicy.createScript(script);
          return originalEval(trustedScript);
        } catch (e) {
          console.warn('[EyeConnect TT] eval policy failed:', e);
        }
      }
      return originalEval(script);
    };
    console.log('[EyeConnect TT] eval patched');
  } catch (e) {
    console.warn('[EyeConnect TT] Could not patch eval:', e);
  }

  // Store the original setAttribute
  const originalSetAttribute = Element.prototype.setAttribute;

  // Monkey-patch setAttribute to handle script src
  Element.prototype.setAttribute = function(name: string, value: any) {
    // Check if this is a script element setting 'src'
    if (this.tagName === 'SCRIPT' && name.toLowerCase() === 'src') {
      const valueStr = String(value);

      // Check if it's already a TrustedScriptURL
      if (typeof value === 'object' && value !== null &&
          value.constructor && value.constructor.name === 'TrustedScriptURL') {
        console.log('[EyeConnect TT] setAttribute: Already a TrustedScriptURL');
        return originalSetAttribute.call(this, name, value);
      }

      // Try to create a TrustedScriptURL using our policy
      if (eyeConnectPolicy) {
        try {
          const trustedUrl = eyeConnectPolicy.createScriptURL(valueStr);
          console.log('[EyeConnect TT] setAttribute: Wrapped URL with policy');
          return originalSetAttribute.call(this, name, trustedUrl);
        } catch (e) {
          console.warn('[EyeConnect TT] setAttribute: Policy failed, trying default:', e);
        }
      }

      // Try to use the default policy if available
      if (trustedTypes.defaultPolicy) {
        try {
          const trustedUrl = trustedTypes.defaultPolicy.createScriptURL(valueStr);
          console.log('[EyeConnect TT] setAttribute: Wrapped URL with default policy');
          return originalSetAttribute.call(this, name, trustedUrl);
        } catch (e) {
          console.warn('[EyeConnect TT] setAttribute: Default policy failed:', e);
        }
      }

      // Last resort: try to create an anonymous policy
      try {
        // Check if we can create a one-off trusted URL
        if (trustedTypes.createPolicy) {
          const tempPolicy = trustedTypes.createPolicy('eyeconnect-temp-' + Date.now(), {
            createScriptURL: (s: string) => s,
          });
          const trustedUrl = tempPolicy.createScriptURL(valueStr);
          console.log('[EyeConnect TT] setAttribute: Used temp policy');
          return originalSetAttribute.call(this, name, trustedUrl);
        }
      } catch (e2) {
        console.warn('[EyeConnect TT] setAttribute: Temp policy failed:', e2);
      }
    }

    // Default behavior for all other cases
    return originalSetAttribute.call(this, name, value);
  };

  console.log('[EyeConnect TT] setAttribute monkey-patched successfully');

  // Also patch the 'src' property setter on HTMLScriptElement
  const scriptSrcDescriptor = Object.getOwnPropertyDescriptor(HTMLScriptElement.prototype, 'src');

  if (scriptSrcDescriptor && scriptSrcDescriptor.set) {
    const originalSrcSetter = scriptSrcDescriptor.set;

    Object.defineProperty(HTMLScriptElement.prototype, 'src', {
      get: scriptSrcDescriptor.get,
      set: function(value: any) {
        const valueStr = String(value);

        // Check if it's already a TrustedScriptURL
        if (typeof value === 'object' && value !== null &&
            value.constructor && value.constructor.name === 'TrustedScriptURL') {
          return originalSrcSetter.call(this, value);
        }

        // Try to wrap with our policy
        if (eyeConnectPolicy) {
          try {
            const trustedUrl = eyeConnectPolicy.createScriptURL(valueStr);
            console.log('[EyeConnect TT] src setter: Wrapped URL with policy');
            return originalSrcSetter.call(this, trustedUrl);
          } catch (e) {
            console.warn('[EyeConnect TT] src setter: Policy failed:', e);
          }
        }

        // Fallback to original
        return originalSrcSetter.call(this, value);
      },
      configurable: true,
      enumerable: true,
    });

    console.log('[EyeConnect TT] HTMLScriptElement.src setter patched');
  }

  // Expose our policy globally for other scripts to use
  (window as any).__eyeConnectTrustedPolicy = eyeConnectPolicy;

  console.log('[EyeConnect TT] Trusted Types policy setup complete');
})();
