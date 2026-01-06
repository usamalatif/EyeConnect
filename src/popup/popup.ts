// EyeConnect Popup Controller
import { DEFAULT_CONFIG, STORAGE_KEYS, type EyeConnectConfig, type ProcessingStats } from '../types';

class PopupController {
  private config: EyeConnectConfig;
  private statsInterval: number | null = null;

  constructor() {
    this.config = { ...DEFAULT_CONFIG };
    this.init();
  }

  private async init(): Promise<void> {
    // Load saved config
    await this.loadConfig();

    // Initialize UI
    this.bindElements();
    this.updateUI();
    this.startStatsPolling();
  }

  private async loadConfig(): Promise<void> {
    try {
      const result = await chrome.storage.local.get(STORAGE_KEYS.CONFIG);
      if (result[STORAGE_KEYS.CONFIG]) {
        this.config = { ...DEFAULT_CONFIG, ...result[STORAGE_KEYS.CONFIG] };
      }
    } catch (e) {
      console.warn('Could not load config:', e);
    }
  }

  private bindElements(): void {
    // Enable toggle
    const enableToggle = document.getElementById('enableToggle') as HTMLInputElement;
    enableToggle.addEventListener('change', (e) => {
      this.config.enabled = (e.target as HTMLInputElement).checked;
      this.updateStatusText();
      this.updateBodyClass();
      this.saveAndBroadcast();
    });

    // Intensity slider
    const intensitySlider = document.getElementById('intensitySlider') as HTMLInputElement;
    intensitySlider.addEventListener('input', (e) => {
      this.config.intensity = parseInt((e.target as HTMLInputElement).value, 10);
      this.updateIntensityDisplay();
      this.saveAndBroadcast();
    });

    // Quality select
    const qualitySelect = document.getElementById('qualitySelect') as HTMLSelectElement;
    qualitySelect.addEventListener('change', (e) => {
      this.config.quality = (e.target as HTMLSelectElement).value as EyeConnectConfig['quality'];
      this.saveAndBroadcast();
    });
  }

  private updateUI(): void {
    const enableToggle = document.getElementById('enableToggle') as HTMLInputElement;
    const intensitySlider = document.getElementById('intensitySlider') as HTMLInputElement;
    const qualitySelect = document.getElementById('qualitySelect') as HTMLSelectElement;

    enableToggle.checked = this.config.enabled;
    intensitySlider.value = String(this.config.intensity);
    qualitySelect.value = this.config.quality;

    this.updateIntensityDisplay();
    this.updateStatusText();
    this.updateBodyClass();
  }

  private updateIntensityDisplay(): void {
    const intensityValue = document.getElementById('intensityValue');
    if (intensityValue) {
      intensityValue.textContent = `${this.config.intensity}%`;
    }
  }

  private updateStatusText(): void {
    const statusText = document.getElementById('statusText');
    if (statusText) {
      statusText.textContent = this.config.enabled ? 'Enabled' : 'Disabled';
    }
  }

  private updateBodyClass(): void {
    if (this.config.enabled) {
      document.body.classList.remove('disabled');
    } else {
      document.body.classList.add('disabled');
    }
  }

  private async saveAndBroadcast(): Promise<void> {
    // Save to storage
    try {
      await chrome.storage.local.set({ [STORAGE_KEYS.CONFIG]: this.config });
    } catch (e) {
      console.warn('Could not save config:', e);
    }

    // Broadcast to active tabs
    try {
      const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tabs[0]?.id) {
        // Execute script to post message to page (since content script runs in MAIN world)
        await chrome.scripting.executeScript({
          target: { tabId: tabs[0].id },
          func: (config: EyeConnectConfig) => {
            window.postMessage(
              {
                type: 'EYECONNECT_CONFIG_UPDATE',
                config,
              },
              '*'
            );
          },
          args: [this.config],
          world: 'MAIN',
        });
      }
    } catch (e) {
      // Tab might not have permission or be a special page
      console.warn('Could not broadcast config:', e);
    }
  }

  private startStatsPolling(): void {
    const pollStats = async () => {
      if (!this.config.enabled) {
        this.updateStats({ fps: 0, latency: 0, droppedFrames: 0 });
        return;
      }

      try {
        const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
        if (tabs[0]?.id) {
          // Set up one-time listener for stats response
          const responsePromise = new Promise<ProcessingStats>((resolve) => {
            const listener = (message: unknown) => {
              const msg = message as { type?: string; stats?: ProcessingStats };
              if (msg?.type === 'EYECONNECT_STATS_RESPONSE' && msg.stats) {
                chrome.runtime.onMessage.removeListener(listener);
                resolve(msg.stats);
              }
            };
            chrome.runtime.onMessage.addListener(listener);

            // Timeout after 500ms
            setTimeout(() => {
              chrome.runtime.onMessage.removeListener(listener);
              resolve({ fps: 0, latency: 0, droppedFrames: 0 });
            }, 500);
          });

          // Request stats from content script
          await chrome.scripting.executeScript({
            target: { tabId: tabs[0].id },
            func: () => {
              // Listen for response and relay to extension
              const handler = (event: MessageEvent) => {
                if (event.data?.type === 'EYECONNECT_STATS_RESPONSE') {
                  window.removeEventListener('message', handler);
                  // Can't directly send to extension from MAIN world, so we use a different approach
                }
              };
              window.addEventListener('message', handler);
              window.postMessage({ type: 'EYECONNECT_GET_STATS' }, '*');
            },
            world: 'MAIN',
          });

          const stats = await responsePromise;
          this.updateStats(stats);
        }
      } catch (e) {
        // Silently fail - tab might not be a video call page
      }
    };

    // Poll every second
    this.statsInterval = window.setInterval(pollStats, 1000);
    pollStats(); // Initial poll
  }

  private updateStats(stats: ProcessingStats): void {
    const fpsValue = document.getElementById('fpsValue');
    const latencyValue = document.getElementById('latencyValue');

    if (fpsValue) {
      fpsValue.textContent = stats.fps > 0 ? String(stats.fps) : '--';
    }
    if (latencyValue) {
      latencyValue.textContent = stats.latency > 0 ? `${stats.latency}ms` : '--';
    }
  }

  destroy(): void {
    if (this.statsInterval !== null) {
      clearInterval(this.statsInterval);
      this.statsInterval = null;
    }
  }
}

// Initialize popup
const popup = new PopupController();

// Cleanup on unload
window.addEventListener('unload', () => {
  popup.destroy();
});
