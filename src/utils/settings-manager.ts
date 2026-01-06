// Settings Manager - Centralized configuration management
import { DEFAULT_CONFIG, STORAGE_KEYS, type EyeConnectConfig } from '../types';

type ConfigChangeListener = (config: EyeConnectConfig) => void;

class SettingsManager {
  private config: EyeConnectConfig;
  private listeners: Set<ConfigChangeListener>;
  private initialized: boolean = false;

  constructor() {
    this.config = { ...DEFAULT_CONFIG };
    this.listeners = new Set();
  }

  async initialize(): Promise<EyeConnectConfig> {
    if (this.initialized) {
      return this.config;
    }

    try {
      // Try to load from chrome.storage if available
      if (typeof chrome !== 'undefined' && chrome.storage) {
        const result = await chrome.storage.local.get(STORAGE_KEYS.CONFIG);
        if (result[STORAGE_KEYS.CONFIG]) {
          this.config = { ...DEFAULT_CONFIG, ...result[STORAGE_KEYS.CONFIG] };
        }
      }
    } catch (e) {
      console.warn('Could not load settings from storage:', e);
    }

    this.initialized = true;
    return this.config;
  }

  getConfig(): EyeConnectConfig {
    return { ...this.config };
  }

  async updateConfig(updates: Partial<EyeConnectConfig>): Promise<EyeConnectConfig> {
    this.config = { ...this.config, ...updates };

    // Save to storage
    try {
      if (typeof chrome !== 'undefined' && chrome.storage) {
        await chrome.storage.local.set({ [STORAGE_KEYS.CONFIG]: this.config });
      }
    } catch (e) {
      console.warn('Could not save settings to storage:', e);
    }

    // Notify listeners
    this.notifyListeners();

    return this.config;
  }

  addListener(listener: ConfigChangeListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  removeListener(listener: ConfigChangeListener): void {
    this.listeners.delete(listener);
  }

  private notifyListeners(): void {
    const config = this.getConfig();
    this.listeners.forEach((listener) => {
      try {
        listener(config);
      } catch (e) {
        console.error('Error in settings listener:', e);
      }
    });
  }

  isEnabled(): boolean {
    return this.config.enabled;
  }

  getIntensity(): number {
    return this.config.intensity;
  }

  getQuality(): 'low' | 'medium' | 'high' {
    return this.config.quality;
  }
}

// Singleton instance
let settingsInstance: SettingsManager | null = null;

export function getSettingsManager(): SettingsManager {
  if (!settingsInstance) {
    settingsInstance = new SettingsManager();
  }
  return settingsInstance;
}

export { SettingsManager };
