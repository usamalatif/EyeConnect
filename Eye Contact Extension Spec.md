# EyeConnect - Chrome Extension Technical Specification

## Project Overview

**Product Name:** EyeConnect (working title)
**Type:** Chrome Browser Extension
**Purpose:** Real-time gaze/eye contact correction for video calls
**Target Platforms:** Google Meet, Zoom Web, Microsoft Teams Web, WebRTC-based calls

---

## Problem Statement

During video calls, users look at the screen (at the other person's face) rather than the camera. This creates a perception that they're not making eye contact. EyeConnect corrects the user's gaze in real-time so they appear to be looking directly at the camera while actually looking at their screen.

---

## Technical Architecture

### High-Level Flow

```
Physical Camera
      ↓
getUserMedia() intercepted by extension
      ↓
Video frames extracted (Canvas API)
      ↓
Face mesh detection (MediaPipe)
      ↓
Eye region extraction
      ↓
Gaze correction (geometric warp)
      ↓
Composited frame
      ↓
Virtual MediaStream created
      ↓
Passed to Google Meet/Zoom/Teams
```

### Architecture Components

```
┌─────────────────────────────────────────────────────────────┐
│                    CHROME EXTENSION                          │
├─────────────────────────────────────────────────────────────┤
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────────────┐  │
│  │  Popup UI   │  │ Background  │  │   Content Script    │  │
│  │  (Toggle)   │  │   Worker    │  │  (Camera Hijack)    │  │
│  └─────────────┘  └─────────────┘  └─────────────────────┘  │
│                                              │               │
│                                              ↓               │
│                          ┌───────────────────────────────┐  │
│                          │    Gaze Processing Engine     │  │
│                          │  ┌─────────┐ ┌─────────────┐  │  │
│                          │  │MediaPipe│ │Eye Corrector│  │  │
│                          │  │FaceMesh │ │  (Warp)     │  │  │
│                          │  └─────────┘ └─────────────┘  │  │
│                          └───────────────────────────────┘  │
└─────────────────────────────────────────────────────────────┘
```

---

## Project Structure

```
eye-connect-extension/
├── manifest.json                 # Extension manifest (v3)
├── package.json                  # Dependencies
├── webpack.config.js             # Build configuration
├── tsconfig.json                 # TypeScript config
│
├── src/
│   ├── background/
│   │   └── service-worker.ts     # Background service worker
│   │
│   ├── content/
│   │   ├── index.ts              # Content script entry
│   │   ├── camera-hijack.ts      # getUserMedia interception
│   │   └── stream-processor.ts   # Video stream handling
│   │
│   ├── processor/
│   │   ├── gaze-engine.ts        # Main processing orchestrator
│   │   ├── face-detector.ts      # MediaPipe face mesh wrapper
│   │   ├── eye-extractor.ts      # Eye region isolation
│   │   ├── gaze-corrector.ts     # Geometric warp logic
│   │   └── frame-compositor.ts   # Final frame assembly
│   │
│   ├── popup/
│   │   ├── popup.html            # Extension popup UI
│   │   ├── popup.ts              # Popup logic
│   │   └── popup.css             # Popup styles
│   │
│   ├── utils/
│   │   ├── performance-monitor.ts # FPS and latency tracking
│   │   ├── device-capability.ts   # Hardware detection
│   │   └── settings-manager.ts    # User preferences
│   │
│   └── types/
│       └── index.ts              # TypeScript type definitions
│
├── assets/
│   ├── icons/                    # Extension icons (16, 48, 128px)
│   └── models/                   # ML model files (if bundled)
│
├── tests/
│   ├── unit/                     # Unit tests
│   └── integration/              # Integration tests
│
└── dist/                         # Build output
```

---

## Core Dependencies

```json
{
  "dependencies": {
    "@mediapipe/face_mesh": "^0.4.1633559619",
    "@mediapipe/camera_utils": "^0.3.1640029074",
    "@mediapipe/drawing_utils": "^0.3.1620248257"
  },
  "devDependencies": {
    "typescript": "^5.0.0",
    "webpack": "^5.88.0",
    "webpack-cli": "^5.1.0",
    "ts-loader": "^9.4.0",
    "copy-webpack-plugin": "^11.0.0",
    "@types/chrome": "^0.0.240"
  }
}
```

---

## Implementation Details

### 1. Manifest.json (Manifest V3)

```json
{
  "manifest_version": 3,
  "name": "EyeConnect - Eye Contact Correction",
  "version": "1.0.0",
  "description": "Real-time eye contact correction for video calls",
  
  "permissions": [
    "activeTab",
    "storage"
  ],
  
  "host_permissions": [
    "https://meet.google.com/*",
    "https://*.zoom.us/*",
    "https://teams.microsoft.com/*",
    "https://teams.live.com/*"
  ],
  
  "background": {
    "service_worker": "background/service-worker.js",
    "type": "module"
  },
  
  "content_scripts": [
    {
      "matches": [
        "https://meet.google.com/*",
        "https://*.zoom.us/*",
        "https://teams.microsoft.com/*"
      ],
      "js": ["content/index.js"],
      "run_at": "document_start",
      "world": "MAIN"
    }
  ],
  
  "action": {
    "default_popup": "popup/popup.html",
    "default_icon": {
      "16": "assets/icons/icon16.png",
      "48": "assets/icons/icon48.png",
      "128": "assets/icons/icon128.png"
    }
  },
  
  "web_accessible_resources": [
    {
      "resources": ["processor/*", "assets/models/*"],
      "matches": ["https://meet.google.com/*", "https://*.zoom.us/*"]
    }
  ]
}
```

### 2. Camera Hijack (camera-hijack.ts)

```typescript
// camera-hijack.ts
// Intercepts getUserMedia to inject processed video stream

interface EyeConnectConfig {
  enabled: boolean;
  intensity: number; // 0-100, how much to correct
  quality: 'low' | 'medium' | 'high';
}

const originalGetUserMedia = navigator.mediaDevices.getUserMedia.bind(
  navigator.mediaDevices
);

let gazeEngine: GazeEngine | null = null;
let config: EyeConnectConfig = {
  enabled: true,
  intensity: 70,
  quality: 'medium'
};

// Override getUserMedia
navigator.mediaDevices.getUserMedia = async function(
  constraints: MediaStreamConstraints
): Promise<MediaStream> {
  
  // Get original stream
  const originalStream = await originalGetUserMedia(constraints);
  
  // If no video requested or extension disabled, return original
  if (!constraints.video || !config.enabled) {
    return originalStream;
  }
  
  // Initialize gaze engine if needed
  if (!gazeEngine) {
    gazeEngine = new GazeEngine(config);
    await gazeEngine.initialize();
  }
  
  // Process and return modified stream
  const processedStream = await gazeEngine.processStream(originalStream);
  
  return processedStream;
};

// Listen for config updates from popup
window.addEventListener('message', (event) => {
  if (event.data.type === 'EYECONNECT_CONFIG_UPDATE') {
    config = { ...config, ...event.data.config };
    if (gazeEngine) {
      gazeEngine.updateConfig(config);
    }
  }
});
```

### 3. Gaze Processing Engine (gaze-engine.ts)

```typescript
// gaze-engine.ts
// Main orchestrator for gaze correction processing

import { FaceMesh, Results } from '@mediapipe/face_mesh';

interface ProcessingStats {
  fps: number;
  latency: number;
  droppedFrames: number;
}

class GazeEngine {
  private faceMesh: FaceMesh;
  private inputCanvas: HTMLCanvasElement;
  private outputCanvas: HTMLCanvasElement;
  private inputCtx: CanvasRenderingContext2D;
  private outputCtx: CanvasRenderingContext2D;
  private config: EyeConnectConfig;
  private isProcessing: boolean = false;
  private stats: ProcessingStats;
  
  // Eye landmark indices from MediaPipe Face Mesh
  // Left eye: 33, 133, 160, 159, 158, 144, 145, 153
  // Right eye: 362, 263, 387, 386, 385, 373, 374, 380
  // Iris landmarks: 468-477 (left), 473-477 (right)
  
  private readonly LEFT_EYE_INDICES = [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246];
  private readonly RIGHT_EYE_INDICES = [362, 382, 381, 380, 374, 373, 390, 249, 263, 466, 388, 387, 386, 385, 384, 398];
  private readonly LEFT_IRIS_INDICES = [468, 469, 470, 471, 472];
  private readonly RIGHT_IRIS_INDICES = [473, 474, 475, 476, 477];

  constructor(config: EyeConnectConfig) {
    this.config = config;
    this.stats = { fps: 0, latency: 0, droppedFrames: 0 };
  }

  async initialize(): Promise<void> {
    // Create processing canvases
    this.inputCanvas = document.createElement('canvas');
    this.outputCanvas = document.createElement('canvas');
    this.inputCtx = this.inputCanvas.getContext('2d')!;
    this.outputCtx = this.outputCanvas.getContext('2d')!;

    // Initialize MediaPipe Face Mesh
    this.faceMesh = new FaceMesh({
      locateFile: (file) => {
        return `https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh/${file}`;
      }
    });

    this.faceMesh.setOptions({
      maxNumFaces: 1,
      refineLandmarks: true, // Needed for iris tracking
      minDetectionConfidence: 0.5,
      minTrackingConfidence: 0.5
    });

    await this.faceMesh.initialize();
  }

  async processStream(inputStream: MediaStream): Promise<MediaStream> {
    const videoTrack = inputStream.getVideoTracks()[0];
    const settings = videoTrack.getSettings();
    
    // Set canvas dimensions based on quality setting
    const scale = this.getQualityScale();
    this.inputCanvas.width = (settings.width || 640) * scale;
    this.inputCanvas.height = (settings.height || 480) * scale;
    this.outputCanvas.width = settings.width || 640;
    this.outputCanvas.height = settings.height || 480;

    // Create video element to capture frames
    const video = document.createElement('video');
    video.srcObject = inputStream;
    video.autoplay = true;
    await video.play();

    // Set up processing callback
    this.faceMesh.onResults((results) => {
      this.onFaceMeshResults(results, video);
    });

    // Start frame processing loop
    this.startProcessingLoop(video);

    // Return processed stream
    return this.outputCanvas.captureStream(30);
  }

  private getQualityScale(): number {
    switch (this.config.quality) {
      case 'low': return 0.5;
      case 'medium': return 0.75;
      case 'high': return 1.0;
      default: return 0.75;
    }
  }

  private startProcessingLoop(video: HTMLVideoElement): void {
    const processFrame = async () => {
      if (!this.isProcessing && this.config.enabled) {
        this.isProcessing = true;
        const startTime = performance.now();
        
        // Draw current frame to input canvas
        this.inputCtx.drawImage(
          video, 
          0, 0, 
          this.inputCanvas.width, 
          this.inputCanvas.height
        );
        
        // Send to MediaPipe for processing
        await this.faceMesh.send({ image: this.inputCanvas });
        
        this.stats.latency = performance.now() - startTime;
        this.isProcessing = false;
      }
      
      requestAnimationFrame(processFrame);
    };
    
    requestAnimationFrame(processFrame);
  }

  private onFaceMeshResults(results: Results, video: HTMLVideoElement): void {
    // Draw original frame first
    this.outputCtx.drawImage(
      video, 
      0, 0, 
      this.outputCanvas.width, 
      this.outputCanvas.height
    );

    if (!results.multiFaceLandmarks || results.multiFaceLandmarks.length === 0) {
      return; // No face detected, use original frame
    }

    const landmarks = results.multiFaceLandmarks[0];
    
    // Process each eye
    this.correctEyeGaze(landmarks, 'left');
    this.correctEyeGaze(landmarks, 'right');
  }

  private correctEyeGaze(
    landmarks: any[], 
    eye: 'left' | 'right'
  ): void {
    const eyeIndices = eye === 'left' ? this.LEFT_EYE_INDICES : this.RIGHT_EYE_INDICES;
    const irisIndices = eye === 'left' ? this.LEFT_IRIS_INDICES : this.RIGHT_IRIS_INDICES;

    // Get eye region bounds
    const eyePoints = eyeIndices.map(i => ({
      x: landmarks[i].x * this.outputCanvas.width,
      y: landmarks[i].y * this.outputCanvas.height
    }));

    // Get iris center
    const irisCenter = {
      x: irisIndices.reduce((sum, i) => sum + landmarks[i].x, 0) / irisIndices.length * this.outputCanvas.width,
      y: irisIndices.reduce((sum, i) => sum + landmarks[i].y, 0) / irisIndices.length * this.outputCanvas.height
    };

    // Calculate eye center
    const eyeCenter = {
      x: eyePoints.reduce((sum, p) => sum + p.x, 0) / eyePoints.length,
      y: eyePoints.reduce((sum, p) => sum + p.y, 0) / eyePoints.length
    };

    // Calculate gaze offset (iris position relative to eye center)
    const gazeOffset = {
      x: irisCenter.x - eyeCenter.x,
      y: irisCenter.y - eyeCenter.y
    };

    // Calculate correction amount based on intensity setting
    const correctionFactor = this.config.intensity / 100;
    const correction = {
      x: -gazeOffset.x * correctionFactor * 0.5, // Move iris toward center
      y: -gazeOffset.y * correctionFactor * 0.3  // Slight vertical correction
    };

    // Apply correction using geometric warp
    this.applyEyeWarp(eyePoints, irisCenter, correction);
  }

  private applyEyeWarp(
    eyePoints: {x: number, y: number}[],
    irisCenter: {x: number, y: number},
    correction: {x: number, y: number}
  ): void {
    // Get bounding box of eye region with padding
    const padding = 5;
    const minX = Math.max(0, Math.min(...eyePoints.map(p => p.x)) - padding);
    const maxX = Math.min(this.outputCanvas.width, Math.max(...eyePoints.map(p => p.x)) + padding);
    const minY = Math.max(0, Math.min(...eyePoints.map(p => p.y)) - padding);
    const maxY = Math.min(this.outputCanvas.height, Math.max(...eyePoints.map(p => p.y)) + padding);

    const width = maxX - minX;
    const height = maxY - minY;

    if (width <= 0 || height <= 0) return;

    // Extract eye region
    const eyeImageData = this.outputCtx.getImageData(minX, minY, width, height);
    const pixels = eyeImageData.data;

    // Create output buffer
    const outputData = new ImageData(width, height);
    const outputPixels = outputData.data;

    // Apply radial warp centered on iris
    const irisLocalX = irisCenter.x - minX;
    const irisLocalY = irisCenter.y - minY;
    const maxRadius = Math.min(width, height) * 0.4;

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const dx = x - irisLocalX;
        const dy = y - irisLocalY;
        const distance = Math.sqrt(dx * dx + dy * dy);
        
        // Calculate warp strength (stronger near iris center)
        const warpStrength = Math.max(0, 1 - distance / maxRadius);
        const smoothWarp = warpStrength * warpStrength * (3 - 2 * warpStrength); // Smoothstep
        
        // Calculate source coordinates
        const srcX = x - correction.x * smoothWarp;
        const srcY = y - correction.y * smoothWarp;

        // Bilinear interpolation
        const sx = Math.floor(srcX);
        const sy = Math.floor(srcY);
        const fx = srcX - sx;
        const fy = srcY - sy;

        if (sx >= 0 && sx < width - 1 && sy >= 0 && sy < height - 1) {
          const idx = (y * width + x) * 4;
          
          for (let c = 0; c < 4; c++) {
            const i00 = (sy * width + sx) * 4 + c;
            const i10 = (sy * width + sx + 1) * 4 + c;
            const i01 = ((sy + 1) * width + sx) * 4 + c;
            const i11 = ((sy + 1) * width + sx + 1) * 4 + c;

            outputPixels[idx + c] = 
              pixels[i00] * (1 - fx) * (1 - fy) +
              pixels[i10] * fx * (1 - fy) +
              pixels[i01] * (1 - fx) * fy +
              pixels[i11] * fx * fy;
          }
        } else {
          // Copy original pixel if out of bounds
          const idx = (y * width + x) * 4;
          const srcIdx = (Math.min(height-1, Math.max(0, Math.round(srcY))) * width + 
                         Math.min(width-1, Math.max(0, Math.round(srcX)))) * 4;
          outputPixels[idx] = pixels[srcIdx];
          outputPixels[idx + 1] = pixels[srcIdx + 1];
          outputPixels[idx + 2] = pixels[srcIdx + 2];
          outputPixels[idx + 3] = pixels[srcIdx + 3];
        }
      }
    }

    // Draw corrected eye region back
    this.outputCtx.putImageData(outputData, minX, minY);
  }

  updateConfig(newConfig: Partial<EyeConnectConfig>): void {
    this.config = { ...this.config, ...newConfig };
  }

  getStats(): ProcessingStats {
    return { ...this.stats };
  }

  destroy(): void {
    this.faceMesh.close();
  }
}

export { GazeEngine, EyeConnectConfig };
```

### 4. Popup UI (popup.html)

```html
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <link rel="stylesheet" href="popup.css">
</head>
<body>
  <div class="container">
    <div class="header">
      <img src="../assets/icons/icon48.png" alt="EyeConnect" class="logo">
      <h1>EyeConnect</h1>
    </div>

    <div class="main-toggle">
      <label class="switch">
        <input type="checkbox" id="enableToggle" checked>
        <span class="slider"></span>
      </label>
      <span id="statusText">Enabled</span>
    </div>

    <div class="settings">
      <div class="setting-group">
        <label for="intensitySlider">Correction Intensity</label>
        <input type="range" id="intensitySlider" min="0" max="100" value="70">
        <span id="intensityValue">70%</span>
      </div>

      <div class="setting-group">
        <label for="qualitySelect">Processing Quality</label>
        <select id="qualitySelect">
          <option value="low">Low (Better Performance)</option>
          <option value="medium" selected>Medium (Balanced)</option>
          <option value="high">High (Better Quality)</option>
        </select>
      </div>
    </div>

    <div class="stats">
      <div class="stat">
        <span class="stat-label">FPS</span>
        <span id="fpsValue" class="stat-value">--</span>
      </div>
      <div class="stat">
        <span class="stat-label">Latency</span>
        <span id="latencyValue" class="stat-value">--</span>
      </div>
    </div>

    <div class="footer">
      <p>Works with: Google Meet, Zoom, Teams</p>
    </div>
  </div>
  <script src="popup.js"></script>
</body>
</html>
```

### 5. Popup Styles (popup.css)

```css
* {
  margin: 0;
  padding: 0;
  box-sizing: border-box;
}

body {
  width: 300px;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  background: linear-gradient(135deg, #1a1a2e 0%, #16213e 100%);
  color: #ffffff;
}

.container {
  padding: 20px;
}

.header {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 24px;
}

.logo {
  width: 40px;
  height: 40px;
}

h1 {
  font-size: 20px;
  font-weight: 600;
}

.main-toggle {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 16px;
  background: rgba(255, 255, 255, 0.05);
  border-radius: 12px;
  margin-bottom: 20px;
}

/* Toggle Switch */
.switch {
  position: relative;
  width: 52px;
  height: 28px;
}

.switch input {
  opacity: 0;
  width: 0;
  height: 0;
}

.slider {
  position: absolute;
  cursor: pointer;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background-color: #404040;
  transition: 0.3s;
  border-radius: 28px;
}

.slider:before {
  position: absolute;
  content: "";
  height: 22px;
  width: 22px;
  left: 3px;
  bottom: 3px;
  background-color: white;
  transition: 0.3s;
  border-radius: 50%;
}

input:checked + .slider {
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
}

input:checked + .slider:before {
  transform: translateX(24px);
}

#statusText {
  font-size: 16px;
  font-weight: 500;
}

.settings {
  margin-bottom: 20px;
}

.setting-group {
  margin-bottom: 16px;
}

.setting-group label {
  display: block;
  font-size: 13px;
  color: #888;
  margin-bottom: 8px;
}

input[type="range"] {
  width: calc(100% - 50px);
  height: 6px;
  border-radius: 3px;
  background: #404040;
  outline: none;
  -webkit-appearance: none;
}

input[type="range"]::-webkit-slider-thumb {
  -webkit-appearance: none;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  cursor: pointer;
}

#intensityValue {
  display: inline-block;
  width: 40px;
  text-align: right;
  font-size: 14px;
  color: #667eea;
}

select {
  width: 100%;
  padding: 10px 12px;
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 8px;
  color: #fff;
  font-size: 14px;
  outline: none;
  cursor: pointer;
}

select:focus {
  border-color: #667eea;
}

.stats {
  display: flex;
  gap: 12px;
  padding: 12px;
  background: rgba(255, 255, 255, 0.05);
  border-radius: 8px;
  margin-bottom: 16px;
}

.stat {
  flex: 1;
  text-align: center;
}

.stat-label {
  display: block;
  font-size: 11px;
  color: #666;
  margin-bottom: 4px;
}

.stat-value {
  font-size: 18px;
  font-weight: 600;
  color: #667eea;
}

.footer {
  text-align: center;
}

.footer p {
  font-size: 11px;
  color: #555;
}
```

### 6. Popup Logic (popup.ts)

```typescript
// popup.ts

interface Config {
  enabled: boolean;
  intensity: number;
  quality: 'low' | 'medium' | 'high';
}

class PopupController {
  private config: Config;

  constructor() {
    this.config = {
      enabled: true,
      intensity: 70,
      quality: 'medium'
    };
    
    this.init();
  }

  private async init(): Promise<void> {
    // Load saved config
    const saved = await chrome.storage.local.get('eyeconnect_config');
    if (saved.eyeconnect_config) {
      this.config = saved.eyeconnect_config;
    }

    // Initialize UI
    this.bindElements();
    this.updateUI();
    this.startStatsPolling();
  }

  private bindElements(): void {
    // Enable toggle
    const enableToggle = document.getElementById('enableToggle') as HTMLInputElement;
    enableToggle.addEventListener('change', (e) => {
      this.config.enabled = (e.target as HTMLInputElement).checked;
      this.updateStatusText();
      this.saveAndBroadcast();
    });

    // Intensity slider
    const intensitySlider = document.getElementById('intensitySlider') as HTMLInputElement;
    intensitySlider.addEventListener('input', (e) => {
      this.config.intensity = parseInt((e.target as HTMLInputElement).value);
      document.getElementById('intensityValue')!.textContent = `${this.config.intensity}%`;
      this.saveAndBroadcast();
    });

    // Quality select
    const qualitySelect = document.getElementById('qualitySelect') as HTMLSelectElement;
    qualitySelect.addEventListener('change', (e) => {
      this.config.quality = (e.target as HTMLSelectElement).value as Config['quality'];
      this.saveAndBroadcast();
    });
  }

  private updateUI(): void {
    (document.getElementById('enableToggle') as HTMLInputElement).checked = this.config.enabled;
    (document.getElementById('intensitySlider') as HTMLInputElement).value = String(this.config.intensity);
    document.getElementById('intensityValue')!.textContent = `${this.config.intensity}%`;
    (document.getElementById('qualitySelect') as HTMLSelectElement).value = this.config.quality;
    this.updateStatusText();
  }

  private updateStatusText(): void {
    document.getElementById('statusText')!.textContent = this.config.enabled ? 'Enabled' : 'Disabled';
  }

  private async saveAndBroadcast(): Promise<void> {
    // Save to storage
    await chrome.storage.local.set({ eyeconnect_config: this.config });

    // Broadcast to active tabs
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tabs[0]?.id) {
      chrome.tabs.sendMessage(tabs[0].id, {
        type: 'EYECONNECT_CONFIG_UPDATE',
        config: this.config
      });
    }
  }

  private startStatsPolling(): void {
    setInterval(async () => {
      const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tabs[0]?.id) {
        try {
          const response = await chrome.tabs.sendMessage(tabs[0].id, {
            type: 'EYECONNECT_GET_STATS'
          });
          if (response) {
            document.getElementById('fpsValue')!.textContent = `${response.fps}`;
            document.getElementById('latencyValue')!.textContent = `${response.latency}ms`;
          }
        } catch (e) {
          // Tab doesn't have content script
        }
      }
    }, 1000);
  }
}

// Initialize
new PopupController();
```

### 7. Service Worker (service-worker.ts)

```typescript
// service-worker.ts

chrome.runtime.onInstalled.addListener(() => {
  console.log('EyeConnect extension installed');
  
  // Set default config
  chrome.storage.local.set({
    eyeconnect_config: {
      enabled: true,
      intensity: 70,
      quality: 'medium'
    }
  });
});

// Handle messages from popup/content scripts
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'GET_CONFIG') {
    chrome.storage.local.get('eyeconnect_config', (result) => {
      sendResponse(result.eyeconnect_config);
    });
    return true; // Keep channel open for async response
  }
});

// Badge indicator for enabled/disabled state
chrome.storage.onChanged.addListener((changes) => {
  if (changes.eyeconnect_config) {
    const config = changes.eyeconnect_config.newValue;
    chrome.action.setBadgeText({ 
      text: config.enabled ? 'ON' : 'OFF' 
    });
    chrome.action.setBadgeBackgroundColor({ 
      color: config.enabled ? '#667eea' : '#666666' 
    });
  }
});
```

---

## Performance Optimization Strategies

### 1. Frame Skipping
```typescript
// Process every Nth frame based on device capability
const frameSkip = deviceCapability === 'low' ? 3 : deviceCapability === 'medium' ? 2 : 1;
let frameCount = 0;

function processFrame() {
  frameCount++;
  if (frameCount % frameSkip !== 0) {
    // Just copy previous processed frame
    return;
  }
  // Full processing
}
```

### 2. Resolution Scaling
```typescript
// Process at lower resolution, upscale output
const processingResolutions = {
  low: { width: 320, height: 240 },
  medium: { width: 480, height: 360 },
  high: { width: 640, height: 480 }
};
```

### 3. Web Worker Processing
```typescript
// Offload heavy computation to Web Worker
const worker = new Worker('gaze-worker.js');
worker.postMessage({ type: 'PROCESS_FRAME', imageData });
worker.onmessage = (e) => {
  if (e.data.type === 'FRAME_PROCESSED') {
    outputCtx.putImageData(e.data.imageData, 0, 0);
  }
};
```

### 4. OffscreenCanvas (if available)
```typescript
// Use OffscreenCanvas for better performance
if (typeof OffscreenCanvas !== 'undefined') {
  const offscreen = new OffscreenCanvas(width, height);
  // Process on offscreen canvas
}
```

---

## Device Capability Detection

```typescript
// device-capability.ts

interface DeviceCapability {
  tier: 'low' | 'medium' | 'high';
  recommendedQuality: 'low' | 'medium' | 'high';
  supportsWebGPU: boolean;
  estimatedFPS: number;
}

async function detectDeviceCapability(): Promise<DeviceCapability> {
  const cores = navigator.hardwareConcurrency || 2;
  const memory = (navigator as any).deviceMemory || 4;
  
  // Check WebGPU support
  const supportsWebGPU = 'gpu' in navigator;
  
  // GPU capability check via WebGL
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
  let gpuTier = 'medium';
  
  if (gl) {
    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
    if (debugInfo) {
      const renderer = gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL);
      // Check for high-end GPUs
      if (/RTX|GTX 10[6-8]0|GTX 20|RX 5[0-9]{3}|Apple M[1-3]/i.test(renderer)) {
        gpuTier = 'high';
      } else if (/Intel|Integrated|UHD 6[0-2]0/i.test(renderer)) {
        gpuTier = 'low';
      }
    }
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
    estimatedFPS: tier === 'high' ? 30 : tier === 'medium' ? 24 : 15
  };
}

export { detectDeviceCapability, DeviceCapability };
```

---

## Testing Strategy

### Unit Tests
```typescript
// tests/unit/gaze-corrector.test.ts
describe('GazeCorrector', () => {
  it('should calculate correct offset for centered iris', () => {
    // Test with iris at eye center
  });
  
  it('should apply stronger correction with higher intensity', () => {
    // Test intensity scaling
  });
  
  it('should handle missing landmarks gracefully', () => {
    // Test error handling
  });
});
```

### Integration Tests
```typescript
// tests/integration/stream-processing.test.ts
describe('Stream Processing', () => {
  it('should intercept getUserMedia correctly', () => {
    // Test camera hijack
  });
  
  it('should produce valid MediaStream output', () => {
    // Test output stream
  });
  
  it('should maintain correct FPS', () => {
    // Test performance
  });
});
```

### Manual Testing Checklist
- [ ] Extension loads without errors
- [ ] Toggle on/off works
- [ ] Intensity slider affects correction
- [ ] Quality settings change processing
- [ ] Works on Google Meet
- [ ] Works on Zoom Web
- [ ] Works on Microsoft Teams
- [ ] Performance acceptable on mid-range laptop
- [ ] No visual artifacts in corrected eyes
- [ ] Stats display correctly

---

## Development Phases

### Phase 1: Foundation (Week 1)
- [ ] Set up project structure with TypeScript + Webpack
- [ ] Create basic Chrome extension scaffold
- [ ] Implement camera hijack (getUserMedia override)
- [ ] Basic popup UI with toggle

### Phase 2: Core Processing (Week 2-3)
- [ ] Integrate MediaPipe Face Mesh
- [ ] Implement eye landmark extraction
- [ ] Build basic gaze correction algorithm
- [ ] Test with static images first

### Phase 3: Real-time Pipeline (Week 3-4)
- [ ] Connect processing to live video stream
- [ ] Optimize for real-time performance
- [ ] Implement quality settings
- [ ] Add frame skipping for low-end devices

### Phase 4: Polish & Testing (Week 5-6)
- [ ] Fine-tune correction algorithm for natural look
- [ ] Test on various webcams and lighting conditions
- [ ] Cross-browser testing (Chrome, Edge)
- [ ] Performance profiling and optimization
- [ ] Bug fixes and edge case handling

### Phase 5: Release Prep (Week 6+)
- [ ] Create Chrome Web Store listing
- [ ] Prepare marketing materials
- [ ] Set up feedback/support channels
- [ ] Plan v1.1 improvements based on user feedback

---

## Build Commands

```bash
# Install dependencies
npm install

# Development build with watch
npm run dev

# Production build
npm run build

# Run tests
npm test

# Load extension in Chrome
# 1. Go to chrome://extensions/
# 2. Enable "Developer mode"
# 3. Click "Load unpacked"
# 4. Select the /dist folder
```

---

## Webpack Configuration

```javascript
// webpack.config.js
const path = require('path');
const CopyPlugin = require('copy-webpack-plugin');

module.exports = {
  mode: process.env.NODE_ENV || 'development',
  devtool: 'source-map',
  
  entry: {
    'content/index': './src/content/index.ts',
    'background/service-worker': './src/background/service-worker.ts',
    'popup/popup': './src/popup/popup.ts',
  },
  
  output: {
    path: path.resolve(__dirname, 'dist'),
    filename: '[name].js',
  },
  
  module: {
    rules: [
      {
        test: /\.ts$/,
        use: 'ts-loader',
        exclude: /node_modules/,
      },
    ],
  },
  
  resolve: {
    extensions: ['.ts', '.js'],
  },
  
  plugins: [
    new CopyPlugin({
      patterns: [
        { from: 'manifest.json', to: 'manifest.json' },
        { from: 'src/popup/popup.html', to: 'popup/popup.html' },
        { from: 'src/popup/popup.css', to: 'popup/popup.css' },
        { from: 'assets', to: 'assets' },
      ],
    }),
  ],
};
```

---

## Known Limitations & Future Improvements

### Current Limitations
- Chrome/Chromium browsers only (initial version)
- Requires modern GPU for smooth performance
- May struggle with extreme lighting conditions
- Single face detection only

### Future Roadmap (v2.0+)
- Firefox support
- WebGPU acceleration for 2x performance
- Improved correction algorithm using GAN-based approach
- Multiple face support (for group calls)
- Auto-adjustment based on camera/screen position
- Keyboard shortcut for quick toggle
- Per-site settings (different intensity for different platforms)

---

## Support & Resources

- MediaPipe Face Mesh: https://developers.google.com/mediapipe/solutions/vision/face_landmarker
- Chrome Extension Docs: https://developer.chrome.com/docs/extensions/mv3/
- WebRTC API: https://developer.mozilla.org/en-US/docs/Web/API/WebRTC_API

---

*Document Version: 1.0*
*Last Updated: January 2025*
