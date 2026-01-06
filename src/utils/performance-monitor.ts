// Performance Monitoring Utility
import type { ProcessingStats } from '../types';

export class PerformanceMonitor {
  private frameCount: number = 0;
  private droppedFrames: number = 0;
  private lastFpsUpdate: number = 0;
  private lastFrameTime: number = 0;
  private latencySum: number = 0;
  private latencyCount: number = 0;
  private currentFps: number = 0;
  private currentLatency: number = 0;

  constructor() {
    this.reset();
  }

  reset(): void {
    this.frameCount = 0;
    this.droppedFrames = 0;
    this.lastFpsUpdate = performance.now();
    this.lastFrameTime = performance.now();
    this.latencySum = 0;
    this.latencyCount = 0;
    this.currentFps = 0;
    this.currentLatency = 0;
  }

  startFrame(): number {
    return performance.now();
  }

  endFrame(startTime: number): void {
    const now = performance.now();
    const frameLatency = now - startTime;

    this.latencySum += frameLatency;
    this.latencyCount++;
    this.frameCount++;

    // Update FPS every second
    const timeSinceLastUpdate = now - this.lastFpsUpdate;
    if (timeSinceLastUpdate >= 1000) {
      this.currentFps = Math.round((this.frameCount * 1000) / timeSinceLastUpdate);
      this.currentLatency = Math.round(this.latencySum / this.latencyCount);

      // Reset counters
      this.frameCount = 0;
      this.latencySum = 0;
      this.latencyCount = 0;
      this.lastFpsUpdate = now;
    }

    this.lastFrameTime = now;
  }

  recordDroppedFrame(): void {
    this.droppedFrames++;
  }

  getStats(): ProcessingStats {
    return {
      fps: this.currentFps,
      latency: this.currentLatency,
      droppedFrames: this.droppedFrames,
    };
  }

  getFps(): number {
    return this.currentFps;
  }

  getLatency(): number {
    return this.currentLatency;
  }

  getDroppedFrames(): number {
    return this.droppedFrames;
  }
}

// Singleton instance for global access
let monitorInstance: PerformanceMonitor | null = null;

export function getPerformanceMonitor(): PerformanceMonitor {
  if (!monitorInstance) {
    monitorInstance = new PerformanceMonitor();
  }
  return monitorInstance;
}
