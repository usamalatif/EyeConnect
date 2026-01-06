// Face Detector - Uses OffscreenDocument via relay for CSP-free MediaPipe execution
import type { Point2D } from '../types';

export type FaceLandmarks = Array<{ x: number; y: number; z: number }>;

export class FaceDetector {
  private isInitialized: boolean = false;
  private isInitializing: boolean = false;
  private onResultsCallback: ((landmarks: FaceLandmarks | null) => void) | null = null;
  private messageId: number = 0;
  private pendingRequests: Map<number, (response: any) => void> = new Map();
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;

  constructor() {
    // Create canvas for extracting image data
    this.canvas = document.createElement('canvas');
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true })!;

    // Set up message listener for responses from relay
    window.addEventListener('message', this.handleMessage.bind(this));
  }

  async initialize(): Promise<void> {
    if (this.isInitialized) {
      console.log('[EyeConnect] FaceDetector already initialized');
      return;
    }

    if (this.isInitializing) {
      console.log('[EyeConnect] FaceDetector initialization in progress, waiting...');
      while (this.isInitializing) {
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      return;
    }

    this.isInitializing = true;
    console.log('[EyeConnect] Initializing FaceDetector (offscreen mode)...');

    try {
      // Request initialization via relay
      const response = await this.sendRelayMessage('EYECONNECT_RELAY_INIT', {});

      if (!response.success) {
        throw new Error(response.error || 'Initialization failed');
      }

      this.isInitialized = true;
      console.log('[EyeConnect] FaceDetector initialized successfully (offscreen mode)');
    } catch (error) {
      console.error('[EyeConnect] FaceDetector initialization failed:', error);
      throw error;
    } finally {
      this.isInitializing = false;
    }
  }

  private handleMessage(event: MessageEvent): void {
    if (event.source !== window) return;

    const { type, id } = event.data || {};

    if (type === 'EYECONNECT_RELAY_INIT_RESPONSE' || type === 'EYECONNECT_RELAY_DETECT_RESPONSE') {
      const resolve = this.pendingRequests.get(id);
      if (resolve) {
        this.pendingRequests.delete(id);
        resolve(event.data);
      }
    }
  }

  private sendRelayMessage(type: string, data: any): Promise<any> {
    return new Promise((resolve) => {
      const id = this.messageId++;
      this.pendingRequests.set(id, resolve);

      // Timeout after 30 seconds
      setTimeout(() => {
        if (this.pendingRequests.has(id)) {
          this.pendingRequests.delete(id);
          resolve({ success: false, error: 'Timeout' });
        }
      }, 30000);

      window.postMessage({ type, id, data }, '*');
    });
  }

  setOnResults(callback: (landmarks: FaceLandmarks | null) => void): void {
    this.onResultsCallback = callback;
  }

  async detect(image: HTMLCanvasElement | HTMLVideoElement): Promise<void> {
    if (!this.isInitialized) {
      throw new Error('FaceDetector not initialized');
    }

    try {
      // Get dimensions
      const width = image instanceof HTMLVideoElement ? image.videoWidth : image.width;
      const height = image instanceof HTMLVideoElement ? image.videoHeight : image.height;

      if (width === 0 || height === 0) {
        if (this.onResultsCallback) {
          this.onResultsCallback(null);
        }
        return;
      }

      // Draw to canvas and extract image data
      this.canvas.width = width;
      this.canvas.height = height;
      this.ctx.drawImage(image, 0, 0);
      const imageData = this.ctx.getImageData(0, 0, width, height);

      // Convert to array for transfer (can't transfer ImageData directly via postMessage to extension)
      const imageDataArray = Array.from(imageData.data);

      // Send to relay for processing
      const response = await this.sendRelayMessage('EYECONNECT_RELAY_DETECT', {
        imageDataArray,
        width,
        height,
      });

      if (this.onResultsCallback) {
        this.onResultsCallback(response.landmarks || null);
      }
    } catch (error) {
      console.error('[EyeConnect] Detection error:', error);
      if (this.onResultsCallback) {
        this.onResultsCallback(null);
      }
    }
  }

  getLandmarkPoint(landmarks: FaceLandmarks, index: number, width: number, height: number): Point2D {
    const landmark = landmarks[index];
    return {
      x: landmark.x * width,
      y: landmark.y * height,
    };
  }

  getIsInitialized(): boolean {
    return this.isInitialized;
  }

  destroy(): void {
    window.removeEventListener('message', this.handleMessage.bind(this));
    this.isInitialized = false;
    this.onResultsCallback = null;
    this.pendingRequests.clear();
    console.log('[EyeConnect] FaceDetector destroyed');
  }
}
