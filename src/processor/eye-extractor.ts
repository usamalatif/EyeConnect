// Eye Extractor - Extract eye regions from face landmarks
import { FACE_MESH_LANDMARKS, type EyeRegion, type IrisData, type EyeData, type Point2D } from '../types';
import type { FaceLandmarks } from './face-detector';

export class EyeExtractor {
  extractEyeData(landmarks: FaceLandmarks, canvasWidth: number, canvasHeight: number): EyeData {
    return {
      left: {
        region: this.extractEyeRegion(landmarks, 'left', canvasWidth, canvasHeight),
        iris: this.extractIrisData(landmarks, 'left', canvasWidth, canvasHeight),
      },
      right: {
        region: this.extractEyeRegion(landmarks, 'right', canvasWidth, canvasHeight),
        iris: this.extractIrisData(landmarks, 'right', canvasWidth, canvasHeight),
      },
    };
  }

  private extractEyeRegion(
    landmarks: FaceLandmarks,
    eye: 'left' | 'right',
    width: number,
    height: number
  ): EyeRegion {
    const indices = eye === 'left' ? FACE_MESH_LANDMARKS.LEFT_EYE : FACE_MESH_LANDMARKS.RIGHT_EYE;

    const points: Point2D[] = indices.map((i) => ({
      x: landmarks[i].x * width,
      y: landmarks[i].y * height,
    }));

    const xs = points.map((p) => p.x);
    const ys = points.map((p) => p.y);

    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);

    const center: Point2D = {
      x: points.reduce((sum, p) => sum + p.x, 0) / points.length,
      y: points.reduce((sum, p) => sum + p.y, 0) / points.length,
    };

    return {
      points,
      center,
      bounds: {
        minX,
        maxX,
        minY,
        maxY,
        width: maxX - minX,
        height: maxY - minY,
      },
    };
  }

  private extractIrisData(
    landmarks: FaceLandmarks,
    eye: 'left' | 'right',
    width: number,
    height: number
  ): IrisData {
    const indices = eye === 'left' ? FACE_MESH_LANDMARKS.LEFT_IRIS : FACE_MESH_LANDMARKS.RIGHT_IRIS;

    // Calculate iris center (average of all iris landmarks)
    const irisPoints: Point2D[] = indices.map((i) => ({
      x: landmarks[i].x * width,
      y: landmarks[i].y * height,
    }));

    const center: Point2D = {
      x: irisPoints.reduce((sum, p) => sum + p.x, 0) / irisPoints.length,
      y: irisPoints.reduce((sum, p) => sum + p.y, 0) / irisPoints.length,
    };

    // Calculate radius (average distance from center to iris points)
    const radius =
      irisPoints.reduce((sum, p) => {
        const dx = p.x - center.x;
        const dy = p.y - center.y;
        return sum + Math.sqrt(dx * dx + dy * dy);
      }, 0) / irisPoints.length;

    return { center, radius };
  }

  calculateGazeOffset(eyeRegion: EyeRegion, irisData: IrisData): Point2D {
    // Calculate how far the iris is from the eye center
    // Positive x = looking right, negative x = looking left
    // Positive y = looking down, negative y = looking up
    return {
      x: irisData.center.x - eyeRegion.center.x,
      y: irisData.center.y - eyeRegion.center.y,
    };
  }
}
