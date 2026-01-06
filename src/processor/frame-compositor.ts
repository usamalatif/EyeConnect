// Frame Compositor - Combine processed eye regions with original frame
import type { EyeData } from '../types';
import { GazeCorrector } from './gaze-corrector';

export class FrameCompositor {
  private gazeCorrector: GazeCorrector;

  constructor(gazeCorrector: GazeCorrector) {
    this.gazeCorrector = gazeCorrector;
  }

  compositeFrame(
    ctx: CanvasRenderingContext2D,
    eyeData: EyeData
  ): void {
    // Process left eye
    this.processEye(ctx, eyeData.left.region, eyeData.left.iris);

    // Process right eye
    this.processEye(ctx, eyeData.right.region, eyeData.right.iris);
  }

  private processEye(
    ctx: CanvasRenderingContext2D,
    eyeRegion: EyeData['left']['region'],
    irisData: EyeData['left']['iris']
  ): void {
    // Calculate correction needed
    const correctionResult = this.gazeCorrector.calculateCorrection(eyeRegion, irisData);

    if (!correctionResult.corrected) {
      return; // No correction needed
    }

    // Apply warp to correct gaze
    this.gazeCorrector.applyWarp(
      ctx,
      eyeRegion,
      irisData,
      correctionResult.correctionApplied
    );
  }
}
