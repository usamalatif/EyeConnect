// Stream Processor - Handle video stream processing
import type { EyeConnectConfig, ProcessingStats } from '../types';
import { GazeEngine } from '../processor/gaze-engine';

export class StreamProcessor {
  private gazeEngine: GazeEngine | null = null;
  private originalStream: MediaStream | null = null;
  private processedStream: MediaStream | null = null;
  private config: EyeConnectConfig;

  constructor(config: EyeConnectConfig) {
    this.config = config;
    console.log('[EyeConnect] StreamProcessor created with config:', config);
  }

  async processStream(originalStream: MediaStream): Promise<MediaStream> {
    console.log('[EyeConnect] StreamProcessor.processStream called');
    this.originalStream = originalStream;

    // If disabled, return original stream
    if (!this.config.enabled) {
      console.log('[EyeConnect] StreamProcessor disabled, returning original');
      return originalStream;
    }

    try {
      // Initialize gaze engine
      console.log('[EyeConnect] Creating GazeEngine...');
      this.gazeEngine = new GazeEngine(this.config);

      console.log('[EyeConnect] Initializing GazeEngine...');
      await this.gazeEngine.initialize();
      console.log('[EyeConnect] GazeEngine initialized');

      // Process the stream
      console.log('[EyeConnect] Starting stream processing...');
      this.processedStream = await this.gazeEngine.processStream(originalStream);
      console.log('[EyeConnect] Stream processing started');

      // Copy audio tracks if present
      const audioTracks = originalStream.getAudioTracks();
      console.log('[EyeConnect] Copying', audioTracks.length, 'audio tracks');
      audioTracks.forEach((track) => {
        this.processedStream!.addTrack(track);
      });

      return this.processedStream;
    } catch (error) {
      console.error('[EyeConnect] StreamProcessor error:', error);
      // Return original stream on error
      return originalStream;
    }
  }

  updateConfig(newConfig: Partial<EyeConnectConfig>): void {
    console.log('[EyeConnect] StreamProcessor.updateConfig:', newConfig);
    this.config = { ...this.config, ...newConfig };

    if (this.gazeEngine) {
      this.gazeEngine.updateConfig(newConfig);
    }
  }

  getStats(): ProcessingStats | null {
    if (this.gazeEngine) {
      return this.gazeEngine.getStats();
    }
    return null;
  }

  getOriginalStream(): MediaStream | null {
    return this.originalStream;
  }

  getProcessedStream(): MediaStream | null {
    return this.processedStream;
  }

  isProcessing(): boolean {
    return this.gazeEngine !== null && this.config.enabled;
  }

  destroy(): void {
    console.log('[EyeConnect] StreamProcessor.destroy called');
    if (this.gazeEngine) {
      this.gazeEngine.destroy();
      this.gazeEngine = null;
    }

    this.originalStream = null;
    this.processedStream = null;
  }
}
