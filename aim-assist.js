// Soft Aim Assist - Color-based target detection and magnetic aim
// Uses screen capture to find targets and smoothly pulls cursor towards them

const koffi = require('koffi');

class AimAssist {
  constructor() {
    try {
      // Load Windows GDI32 for screen capture
      this.gdi32 = koffi.load('gdi32.dll');
      this.user32 = koffi.load('user32.dll');

      // Define Windows API functions
      this.GetDC = this.user32.func('void* GetDC(void* hWnd)');
      this.ReleaseDC = this.user32.func('int ReleaseDC(void* hWnd, void* hDC)');
      this.GetPixel = this.gdi32.func('uint GetPixel(void* hdc, int x, int y)');

      const POINT_AIM = koffi.struct('POINT_AIM', {
        x: 'long',
        y: 'long'
      });
      this.GetCursorPos = this.user32.func('bool GetCursorPos(POINT_AIM *lpPoint)');

      this.POINT_AIM = POINT_AIM;
      this.isNative = true;
      this.scanCache = new Map();

      console.log('✓ Aim assist initialized');
    } catch (error) {
      console.error('Failed to initialize aim assist:', error);
      this.isNative = false;
    }
  }

  /**
   * Get pixel color at specific screen coordinates
   * @param {number} x - Screen X coordinate
   * @param {number} y - Screen Y coordinate
   * @param {object} [hdc] - Optional device context to reuse
   * @returns {object|null} RGB color object or null
   */
  getPixelColor(x, y, hdc = null) {
    if (!this.isNative) return null;

    let deviceContext = hdc;
    let shouldRelease = false;

    try {
      if (!deviceContext) {
        deviceContext = this.GetDC(null); // Get desktop DC once
        shouldRelease = true;
      }

      const color = this.GetPixel(deviceContext, Math.round(x), Math.round(y));

      // Convert Windows COLORREF to RGB
      const r = color & 0xFF;
      const g = (color >> 8) & 0xFF;
      const b = (color >> 16) & 0xFF;

      return { r, g, b };
    } catch (error) {
      console.error('GetPixelColor error:', error);
      return null;
    } finally {
      if (shouldRelease && deviceContext) {
        this.ReleaseDC(null, deviceContext);
      }
    }
  }

  /**
   * Check if a color matches target criteria (bright/saturated colors)
   * This detects enemy outlines, health bars, name tags, etc.
   * @param {object} rgb - RGB color object
   * @returns {boolean} True if color looks like a target
   */
  isTargetColor(rgb) {
    if (!rgb) return false;

    const { r, g, b } = rgb;

    // Calculate brightness and saturation
    const brightness = (r + g + b) / 3;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const saturation = max === 0 ? 0 : (max - min) / max;

    // Detect bright, saturated colors (red outlines, yellow names, etc.)
    // Most games use bright colors for enemies/UI elements
    if (brightness > 120 && saturation > 0.4) {
      return true;
    }

    // Detect specific color ranges common in games
    // Red enemies (high red, low green/blue)
    if (r > 150 && g < 100 && b < 100) {
      return true;
    }

    // Yellow/Orange names (high red+green, low blue)
    if (r > 150 && g > 100 && b < 80) {
      return true;
    }

    return false;
  }

  /**
   * Scan area around cursor for potential targets
   * Uses cached polar sampling to minimize per-frame math
   * @param {number} centerX - Center X coordinate
   * @param {number} centerY - Center Y coordinate
   * @param {number} radius - Scan radius in pixels
   * @param {object} hdc - Device context for screen reads
   * @returns {object|null} Closest target position or null
   */
  findNearestTarget(centerX, centerY, radius, hdc) {
    if (!this.isNative || !hdc) return null;

    const scanPattern = this.getScanPattern(radius);

    for (const point of scanPattern) {
      const x = centerX + point.dx;
      const y = centerY + point.dy;

      const color = this.getPixelColor(x, y, hdc);

      if (this.isTargetColor(color)) {
        return {
          x,
          y,
          distance: Math.sqrt(point.distanceSq)
        };
      }
    }

    return null;
  }

  /**
   * Build or retrieve a cached spiral scan pattern for the given radius
   * @param {number} radius
   * @returns {Array<{dx:number, dy:number, distanceSq:number}>}
   */
  getScanPattern(radius) {
    const clampedRadius = Math.max(10, Math.min(radius, 400));
    const step = 8; // Pixel spacing between samples
    const cacheKey = `${clampedRadius}-${step}`;

    if (this.scanCache.has(cacheKey)) {
      return this.scanCache.get(cacheKey);
    }

    const points = [{ dx: 0, dy: 0, distanceSq: 0 }]; // Start at crosshair
    const seen = new Set(['0,0']);

    for (let dist = step; dist <= clampedRadius; dist += step) {
      // Slightly denser angular sampling at close range
      const angleStep = 0.2 + (dist / clampedRadius) * 0.1;

      for (let angle = 0; angle < Math.PI * 2; angle += angleStep) {
        const dx = Math.round(Math.cos(angle) * dist);
        const dy = Math.round(Math.sin(angle) * dist);
        const key = `${dx},${dy}`;

        if (seen.has(key)) continue;
        seen.add(key);

        points.push({
          dx,
          dy,
          distanceSq: dx * dx + dy * dy
        });
      }
    }

    // Sort once so we always check closest pixels first
    points.sort((a, b) => a.distanceSq - b.distanceSq);
    this.scanCache.set(cacheKey, points);
    return points;
  }

  /**
   * Calculate smooth aim adjustment towards target
   * @param {number} currentX - Current cursor X
   * @param {number} currentY - Current cursor Y
   * @param {number} targetX - Target X
   * @param {number} targetY - Target Y
   * @param {number} strength - Assist strength (0-100)
   * @returns {object} Adjusted position {x, y}
   */
  calculateSoftAim(currentX, currentY, targetX, targetY, strength) {
    const clampedStrength = Math.max(0, Math.min(strength, 100));

    // Calculate vector to target
    const dx = targetX - currentX;
    const dy = targetY - currentY;
    const distance = Math.hypot(dx, dy);

    if (distance < 3) {
      // Already on target
      return { x: currentX, y: currentY };
    }

    // Strength factor (0.18 to 0.5)
    const factor = 0.18 + (clampedStrength / 100) * 0.32;

    // Smooth easing - stronger when further, weaker when closer
    const easing = 1 - Math.exp(-distance / 90);

    // Calculate pull amount and clamp to avoid big jumps
    const pullX = dx * factor * easing;
    const pullY = dy * factor * easing;
    const maxStep = Math.max(2, Math.min(14, distance * 0.5));

    const nextX = currentX + Math.max(-maxStep, Math.min(maxStep, pullX));
    const nextY = currentY + Math.max(-maxStep, Math.min(maxStep, pullY));

    // Add slight randomness for human-like movement
    const jitterScale = 0.6 + (1 - clampedStrength / 100) * 0.8;
    const jitterX = (Math.random() - 0.5) * jitterScale;
    const jitterY = (Math.random() - 0.5) * jitterScale;

    return {
      x: nextX + jitterX,
      y: nextY + jitterY
    };
  }

  /**
   * Main aim assist function - call this regularly when enabled
   * @param {number} strength - Assist strength (10-100)
   * @param {number} range - Detection range in pixels (50-300)
   * @returns {object|null} New cursor position or null if no adjustment
   */
  assist(strength, range) {
    if (!this.isNative) return null;

    const hdc = this.GetDC(null);
    if (!hdc) return null;

    try {
      // Get current cursor position
      const point = {};
      this.GetCursorPos(point);
      const { x: cursorX, y: cursorY } = point;

      // Find nearest target
      const clampedRange = Math.max(10, Math.min(range, 400));
      const target = this.findNearestTarget(cursorX, cursorY, clampedRange, hdc);

      if (!target) {
        // No target found
        return null;
      }

      // Calculate soft aim adjustment
      const newPos = this.calculateSoftAim(
        cursorX,
        cursorY,
        target.x,
        target.y,
        strength
      );

      return newPos;
    } catch (error) {
      console.error('Aim assist error:', error);
      return null;
    } finally {
      this.ReleaseDC(null, hdc);
    }
  }

  cleanup() {
    // Koffi handles cleanup automatically
  }
}

module.exports = new AimAssist();
