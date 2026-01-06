// Device Capability Detection
import type { DeviceCapability } from '../types';

export async function detectDeviceCapability(): Promise<DeviceCapability> {
  const cores = navigator.hardwareConcurrency || 2;
  const memory = (navigator as unknown as { deviceMemory?: number }).deviceMemory || 4;

  // Check WebGPU support
  const supportsWebGPU = 'gpu' in navigator;

  // GPU capability check via WebGL
  let gpuTier: 'low' | 'medium' | 'high' = 'medium';

  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');

    if (gl) {
      const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
      if (debugInfo) {
        const renderer = gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) as string;
        // Check for high-end GPUs
        if (/RTX|GTX 10[6-8]0|GTX 20|GTX 30|GTX 40|RX 5[0-9]{3}|RX 6[0-9]{3}|RX 7[0-9]{3}|Apple M[1-4]/i.test(renderer)) {
          gpuTier = 'high';
        } else if (/Intel|Integrated|UHD 6[0-2]0|HD Graphics/i.test(renderer)) {
          gpuTier = 'low';
        }
      }
    }
  } catch (e) {
    console.warn('Could not detect GPU capability:', e);
  }

  // Calculate overall tier
  let tier: DeviceCapability['tier'];
  if (cores >= 8 && memory >= 8 && gpuTier === 'high') {
    tier = 'high';
  } else if (cores >= 4 && memory >= 4) {
    tier = 'medium';
  } else {
    tier = 'low';
  }

  return {
    tier,
    recommendedQuality: tier,
    supportsWebGPU,
    estimatedFPS: tier === 'high' ? 30 : tier === 'medium' ? 24 : 15,
  };
}

export function getQualityScale(quality: 'low' | 'medium' | 'high'): number {
  switch (quality) {
    case 'low':
      return 0.5;
    case 'medium':
      return 0.75;
    case 'high':
      return 1.0;
    default:
      return 0.75;
  }
}

export function getFrameSkip(quality: 'low' | 'medium' | 'high'): number {
  switch (quality) {
    case 'low':
      return 2; // Process every 3rd frame
    case 'medium':
      return 1; // Process every 2nd frame
    case 'high':
      return 0; // Process every frame
    default:
      return 1;
  }
}
