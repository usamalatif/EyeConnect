// Gaze Corrector - Apply geometric warp to correct eye gaze
import type { EyeRegion, IrisData, Point2D, CorrectionResult } from '../types';

export class GazeCorrector {
  private intensity: number = 70;

  setIntensity(intensity: number): void {
    this.intensity = Math.max(0, Math.min(100, intensity));
  }

  getIntensity(): number {
    return this.intensity;
  }

  calculateCorrection(
    eyeRegion: EyeRegion,
    irisData: IrisData
  ): CorrectionResult {
    // Calculate gaze offset (iris position relative to eye center)
    const gazeOffset: Point2D = {
      x: irisData.center.x - eyeRegion.center.x,
      y: irisData.center.y - eyeRegion.center.y,
    };

    // Calculate correction amount based on intensity setting
    const correctionFactor = this.intensity / 100;

    // Move iris toward center to simulate looking at camera
    const correctionApplied: Point2D = {
      x: -gazeOffset.x * correctionFactor * 0.5, // Horizontal correction
      y: -gazeOffset.y * correctionFactor * 0.3, // Smaller vertical correction
    };

    return {
      corrected: Math.abs(gazeOffset.x) > 1 || Math.abs(gazeOffset.y) > 1,
      gazeOffset,
      correctionApplied,
    };
  }

  applyWarp(
    ctx: CanvasRenderingContext2D,
    eyeRegion: EyeRegion,
    irisData: IrisData,
    correction: Point2D
  ): void {
    const { bounds } = eyeRegion;
    const padding = 5;

    // Calculate bounding box with padding
    const minX = Math.max(0, bounds.minX - padding);
    const maxX = Math.min(ctx.canvas.width, bounds.maxX + padding);
    const minY = Math.max(0, bounds.minY - padding);
    const maxY = Math.min(ctx.canvas.height, bounds.maxY + padding);

    const width = Math.floor(maxX - minX);
    const height = Math.floor(maxY - minY);

    if (width <= 0 || height <= 0) return;

    // Extract eye region
    const eyeImageData = ctx.getImageData(minX, minY, width, height);
    const pixels = eyeImageData.data;

    // Create output buffer
    const outputData = new ImageData(width, height);
    const outputPixels = outputData.data;

    // Calculate iris position in local coordinates
    const irisLocalX = irisData.center.x - minX;
    const irisLocalY = irisData.center.y - minY;
    const maxRadius = Math.min(width, height) * 0.4;

    // Apply radial warp centered on iris
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const dx = x - irisLocalX;
        const dy = y - irisLocalY;
        const distance = Math.sqrt(dx * dx + dy * dy);

        // Calculate warp strength (stronger near iris center)
        const warpStrength = Math.max(0, 1 - distance / maxRadius);
        // Smoothstep for natural falloff
        const smoothWarp = warpStrength * warpStrength * (3 - 2 * warpStrength);

        // Calculate source coordinates
        const srcX = x - correction.x * smoothWarp;
        const srcY = y - correction.y * smoothWarp;

        // Bilinear interpolation for smooth results
        this.bilinearSample(pixels, width, height, srcX, srcY, outputPixels, (y * width + x) * 4);
      }
    }

    // Draw corrected eye region back
    ctx.putImageData(outputData, minX, minY);
  }

  private bilinearSample(
    source: Uint8ClampedArray,
    width: number,
    height: number,
    srcX: number,
    srcY: number,
    output: Uint8ClampedArray,
    outIdx: number
  ): void {
    const sx = Math.floor(srcX);
    const sy = Math.floor(srcY);
    const fx = srcX - sx;
    const fy = srcY - sy;

    if (sx >= 0 && sx < width - 1 && sy >= 0 && sy < height - 1) {
      // Bilinear interpolation
      for (let c = 0; c < 4; c++) {
        const i00 = (sy * width + sx) * 4 + c;
        const i10 = (sy * width + sx + 1) * 4 + c;
        const i01 = ((sy + 1) * width + sx) * 4 + c;
        const i11 = ((sy + 1) * width + sx + 1) * 4 + c;

        output[outIdx + c] =
          source[i00] * (1 - fx) * (1 - fy) +
          source[i10] * fx * (1 - fy) +
          source[i01] * (1 - fx) * fy +
          source[i11] * fx * fy;
      }
    } else {
      // Clamp to edge and copy original pixel
      const clampedX = Math.min(width - 1, Math.max(0, Math.round(srcX)));
      const clampedY = Math.min(height - 1, Math.max(0, Math.round(srcY)));
      const srcIdx = (clampedY * width + clampedX) * 4;

      output[outIdx] = source[srcIdx];
      output[outIdx + 1] = source[srcIdx + 1];
      output[outIdx + 2] = source[srcIdx + 2];
      output[outIdx + 3] = source[srcIdx + 3];
    }
  }
}
