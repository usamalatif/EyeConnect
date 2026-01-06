// Gaze Engine - Main orchestrator for gaze correction processing
import type { EyeConnectConfig, ProcessingStats } from '../types';
import { FaceDetector, type FaceLandmarks } from './face-detector';
import { EyeExtractor } from './eye-extractor';
import { GazeCorrector } from './gaze-corrector';
import { FrameCompositor } from './frame-compositor';
import { PerformanceMonitor } from '../utils/performance-monitor';
import { getQualityScale, getFrameSkip } from '../utils/device-capability';

export class GazeEngine {
  private faceDetector: FaceDetector;
  private eyeExtractor: EyeExtractor;
  private gazeCorrector: GazeCorrector;
  private frameCompositor: FrameCompositor;
  private performanceMonitor: PerformanceMonitor;

  private inputCanvas: HTMLCanvasElement;
  private outputCanvas: HTMLCanvasElement;
  private inputCtx: CanvasRenderingContext2D;
  private outputCtx: CanvasRenderingContext2D;

  private config: EyeConnectConfig;
  private isProcessing: boolean = false;
  private isInitialized: boolean = false;
  private animationFrameId: number | null = null;
  private frameCount: number = 0;
  private frameSkip: number = 1;

  private video: HTMLVideoElement | null = null;
  private lastLandmarks: FaceLandmarks | null = null;

  constructor(config: EyeConnectConfig) {
    console.log('[EyeConnect] GazeEngine constructor called');
    this.config = config;

    this.faceDetector = new FaceDetector();
    this.eyeExtractor = new EyeExtractor();
    this.gazeCorrector = new GazeCorrector();
    this.frameCompositor = new FrameCompositor(this.gazeCorrector);
    this.performanceMonitor = new PerformanceMonitor();

    // Create processing canvases
    this.inputCanvas = document.createElement('canvas');
    this.outputCanvas = document.createElement('canvas');
    this.inputCtx = this.inputCanvas.getContext('2d', { willReadFrequently: true })!;
    this.outputCtx = this.outputCanvas.getContext('2d', { willReadFrequently: true })!;

    // Apply initial config
    this.gazeCorrector.setIntensity(config.intensity);
    this.frameSkip = getFrameSkip(config.quality);
    console.log('[EyeConnect] GazeEngine created, frameSkip:', this.frameSkip);
  }

  async initialize(): Promise<void> {
    if (this.isInitialized) {
      console.log('[EyeConnect] GazeEngine already initialized');
      return;
    }

    console.log('[EyeConnect] GazeEngine.initialize starting...');

    // Initialize face detector
    await this.faceDetector.initialize();

    // Set up results callback
    this.faceDetector.setOnResults((landmarks) => {
      this.lastLandmarks = landmarks;
    });

    this.isInitialized = true;
    console.log('[EyeConnect] GazeEngine.initialize completed');
  }

  async processStream(inputStream: MediaStream): Promise<MediaStream> {
    console.log('[EyeConnect] GazeEngine.processStream called');

    const videoTrack = inputStream.getVideoTracks()[0];
    if (!videoTrack) {
      throw new Error('No video track in input stream');
    }

    const settings = videoTrack.getSettings();
    console.log('[EyeConnect] Video track settings:', settings);

    // Set canvas dimensions based on quality setting
    const scale = getQualityScale(this.config.quality);
    const inputWidth = Math.round((settings.width || 640) * scale);
    const inputHeight = Math.round((settings.height || 480) * scale);
    const outputWidth = settings.width || 640;
    const outputHeight = settings.height || 480;

    console.log('[EyeConnect] Canvas dimensions:', {
      input: `${inputWidth}x${inputHeight}`,
      output: `${outputWidth}x${outputHeight}`,
    });

    this.inputCanvas.width = inputWidth;
    this.inputCanvas.height = inputHeight;
    this.outputCanvas.width = outputWidth;
    this.outputCanvas.height = outputHeight;

    // Create video element to capture frames
    this.video = document.createElement('video');
    this.video.srcObject = inputStream;
    this.video.autoplay = true;
    this.video.playsInline = true;
    this.video.muted = true;

    console.log('[EyeConnect] Waiting for video to play...');
    await this.video.play();
    console.log('[EyeConnect] Video playing');

    // Start processing loop
    this.startProcessingLoop();

    // Return processed stream
    const stream = this.outputCanvas.captureStream(30);
    console.log('[EyeConnect] Captured output stream');
    return stream;
  }

  private startProcessingLoop(): void {
    console.log('[EyeConnect] Starting processing loop');
    let lastLogTime = 0;

    const processFrame = async () => {
      const now = performance.now();

      // Log status every 5 seconds
      if (now - lastLogTime > 5000) {
        console.log('[EyeConnect] Processing loop status:', {
          enabled: this.config.enabled,
          hasVideo: !!this.video,
          frameCount: this.frameCount,
          hasLandmarks: !!this.lastLandmarks,
          stats: this.performanceMonitor.getStats(),
        });
        lastLogTime = now;
      }

      if (!this.video || !this.config.enabled) {
        // If disabled, just copy original frame
        if (this.video) {
          this.outputCtx.drawImage(
            this.video,
            0,
            0,
            this.outputCanvas.width,
            this.outputCanvas.height
          );
        }
        this.animationFrameId = requestAnimationFrame(processFrame);
        return;
      }

      this.frameCount++;

      // Frame skipping for performance
      if (this.frameSkip > 0 && this.frameCount % (this.frameSkip + 1) !== 0) {
        // Use previous result, just redraw
        if (this.lastLandmarks) {
          this.renderWithLandmarks(this.lastLandmarks);
        } else {
          this.outputCtx.drawImage(
            this.video,
            0,
            0,
            this.outputCanvas.width,
            this.outputCanvas.height
          );
        }
        this.animationFrameId = requestAnimationFrame(processFrame);
        return;
      }

      if (!this.isProcessing) {
        this.isProcessing = true;
        const startTime = this.performanceMonitor.startFrame();

        try {
          // Draw current frame to input canvas (potentially scaled)
          this.inputCtx.drawImage(
            this.video,
            0,
            0,
            this.inputCanvas.width,
            this.inputCanvas.height
          );

          // Send to face detector
          await this.faceDetector.detect(this.inputCanvas);

          // Render with detected landmarks
          this.renderWithLandmarks(this.lastLandmarks);

          this.performanceMonitor.endFrame(startTime);
        } catch (e) {
          console.error('[EyeConnect] Frame processing error:', e);
          // Fall back to original frame
          this.outputCtx.drawImage(
            this.video,
            0,
            0,
            this.outputCanvas.width,
            this.outputCanvas.height
          );
        }

        this.isProcessing = false;
      } else {
        this.performanceMonitor.recordDroppedFrame();
      }

      this.animationFrameId = requestAnimationFrame(processFrame);
    };

    this.animationFrameId = requestAnimationFrame(processFrame);
  }

  private renderWithLandmarks(landmarks: FaceLandmarks | null): void {
    if (!this.video) return;

    // Draw original frame to output
    this.outputCtx.drawImage(
      this.video,
      0,
      0,
      this.outputCanvas.width,
      this.outputCanvas.height
    );

    if (!landmarks) {
      return; // No face detected, use original frame
    }

    // Extract eye data
    const eyeData = this.eyeExtractor.extractEyeData(
      landmarks,
      this.outputCanvas.width,
      this.outputCanvas.height
    );

    // Apply gaze correction
    this.frameCompositor.compositeFrame(this.outputCtx, eyeData);
  }

  updateConfig(newConfig: Partial<EyeConnectConfig>): void {
    console.log('[EyeConnect] GazeEngine.updateConfig:', newConfig);
    this.config = { ...this.config, ...newConfig };

    if (newConfig.intensity !== undefined) {
      this.gazeCorrector.setIntensity(newConfig.intensity);
    }

    if (newConfig.quality !== undefined) {
      this.frameSkip = getFrameSkip(newConfig.quality);
    }
  }

  getStats(): ProcessingStats {
    return this.performanceMonitor.getStats();
  }

  isEnabled(): boolean {
    return this.config.enabled;
  }

  destroy(): void {
    console.log('[EyeConnect] GazeEngine.destroy called');

    if (this.animationFrameId !== null) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }

    if (this.video) {
      this.video.pause();
      this.video.srcObject = null;
      this.video = null;
    }

    this.faceDetector.destroy();
    this.isInitialized = false;
  }
}
