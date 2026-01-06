// EyeConnect Type Definitions

export interface EyeConnectConfig {
  enabled: boolean;
  intensity: number; // 0-100, how much to correct gaze
  quality: 'low' | 'medium' | 'high';
}

export interface ProcessingStats {
  fps: number;
  latency: number;
  droppedFrames: number;
}

export interface DeviceCapability {
  tier: 'low' | 'medium' | 'high';
  recommendedQuality: 'low' | 'medium' | 'high';
  supportsWebGPU: boolean;
  estimatedFPS: number;
}

export interface Point2D {
  x: number;
  y: number;
}

export interface EyeRegion {
  points: Point2D[];
  center: Point2D;
  bounds: {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    width: number;
    height: number;
  };
}

export interface IrisData {
  center: Point2D;
  radius: number;
}

export interface EyeData {
  left: {
    region: EyeRegion;
    iris: IrisData;
  };
  right: {
    region: EyeRegion;
    iris: IrisData;
  };
}

export interface GazeOffset {
  x: number;
  y: number;
}

export interface CorrectionResult {
  corrected: boolean;
  gazeOffset: GazeOffset;
  correctionApplied: GazeOffset;
}

// Message types for communication between popup, background, and content scripts
export type MessageType =
  | 'EYECONNECT_CONFIG_UPDATE'
  | 'EYECONNECT_GET_STATS'
  | 'EYECONNECT_GET_CONFIG'
  | 'EYECONNECT_STATS_RESPONSE';

export interface ConfigUpdateMessage {
  type: 'EYECONNECT_CONFIG_UPDATE';
  config: Partial<EyeConnectConfig>;
}

export interface GetStatsMessage {
  type: 'EYECONNECT_GET_STATS';
}

export interface GetConfigMessage {
  type: 'EYECONNECT_GET_CONFIG';
}

export interface StatsResponseMessage {
  type: 'EYECONNECT_STATS_RESPONSE';
  stats: ProcessingStats;
}

export type EyeConnectMessage =
  | ConfigUpdateMessage
  | GetStatsMessage
  | GetConfigMessage
  | StatsResponseMessage;

// MediaPipe Face Mesh landmark indices
export const FACE_MESH_LANDMARKS = {
  // Left eye contour
  LEFT_EYE: [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246],
  // Right eye contour
  RIGHT_EYE: [362, 382, 381, 380, 374, 373, 390, 249, 263, 466, 388, 387, 386, 385, 384, 398],
  // Left iris (refined landmarks 468-472)
  LEFT_IRIS: [468, 469, 470, 471, 472],
  // Right iris (refined landmarks 473-477)
  RIGHT_IRIS: [473, 474, 475, 476, 477],
} as const;

// Quality settings for processing
export const QUALITY_SETTINGS = {
  low: {
    scale: 0.5,
    targetFPS: 15,
    skipFrames: 2,
  },
  medium: {
    scale: 0.75,
    targetFPS: 24,
    skipFrames: 1,
  },
  high: {
    scale: 1.0,
    targetFPS: 30,
    skipFrames: 0,
  },
} as const;

// Default configuration
export const DEFAULT_CONFIG: EyeConnectConfig = {
  enabled: true,
  intensity: 70,
  quality: 'medium',
};

// Storage keys
export const STORAGE_KEYS = {
  CONFIG: 'eyeconnect_config',
} as const;
