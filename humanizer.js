// Human-like click randomization system
// Adds natural variance to click timing and duration so automated clicks
// do not fire at a perfectly constant interval. Combines Perlin-style noise
// (smooth long-term drift), a Box-Muller Gaussian (short-term jitter), and
// occasional micro-pauses.

class ClickHumanizer {
  constructor() {
    this.perlinTime = 0;
    this.perlinSeed = Math.random() * 1000;
  }

  // Simple 1D Perlin-like noise implementation
  perlinNoise(x) {
    const X = Math.floor(x) & 255;
    x -= Math.floor(x);
    const u = this.fade(x);

    const a = this.grad(this.p[X], x);
    const b = this.grad(this.p[X + 1], x - 1);

    return this.lerp(u, a, b);
  }

  fade(t) {
    return t * t * t * (t * (t * 6 - 15) + 10);
  }

  lerp(t, a, b) {
    return a + t * (b - a);
  }

  grad(hash, x) {
    return (hash & 1) === 0 ? x : -x;
  }

  // Initialize permutation table for Perlin noise
  get p() {
    if (!this._p) {
      this._p = [];
      for (let i = 0; i < 256; i++) {
        this._p[i] = Math.floor(Math.random() * 256);
      }
      this._p = this._p.concat(this._p); // Duplicate for wrapping
    }
    return this._p;
  }

  // Box-Muller transform for Gaussian/Normal distribution
  boxMuller(mean = 0, stdDev = 1) {
    let u1 = 0, u2 = 0;
    while (u1 === 0) u1 = Math.random(); // Converting [0,1) to (0,1)
    while (u2 === 0) u2 = Math.random();

    const z0 = Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
    return z0 * stdDev + mean;
  }

  /**
   * Calculate humanized click interval
   * Uses layered randomization: Perlin noise for long-term variance + Gaussian for short-term jitter
   * @param {number} baseIntervalMs - Target interval in milliseconds
   * @returns {number} Humanized interval in milliseconds
   */
  getClickInterval(baseIntervalMs) {
    // Long-term smooth variance using Perlin noise (35% of base interval)
    const perlinVariance = this.perlinNoise(this.perlinTime + this.perlinSeed) * (baseIntervalMs * 0.35);
    this.perlinTime += 0.1; // Controls smoothness of long-term trends

    // Short-term jitter using Gaussian distribution (15% std dev)
    const shortJitter = this.boxMuller(0, baseIntervalMs * 0.15);

    // Micro-burst pattern - occasionally click slightly faster (simulates finger twitches)
    let microBurst = 0;
    if (Math.random() < 0.08) { // 8% chance
      microBurst = -baseIntervalMs * 0.2; // 20% faster
    }

    // Combine for final interval
    let interval = baseIntervalMs + perlinVariance + shortJitter + microBurst;

    // Clamp to reasonable bounds (prevent negative or extremely long delays)
    interval = Math.max(10, Math.min(baseIntervalMs * 3, interval));

    return Math.round(interval);
  }

  /**
   * Get humanized click duration (how long mouse button is held)
   * Average human click: ~100ms with 30ms standard deviation
   * @returns {number} Click duration in milliseconds
   */
  getClickDuration() {
    const duration = this.boxMuller(100, 30);

    // Clamp to realistic human range: 50-250ms
    return Math.round(Math.max(50, Math.min(250, duration)));
  }

  /**
   * Occasionally add a short pause to simulate a human losing focus,
   * adjusting grip, etc. Fires on roughly 0.5% of clicks.
   * @returns {number} Additional pause time in ms (0 if no pause)
   */
  getOccasionalPause() {
    if (Math.random() < 0.005) {
      // Small pause centred on ~100ms
      return Math.max(0, Math.round(this.boxMuller(100, 25)));
    }

    return 0;
  }

  /**
   * Reset Perlin noise timeline (useful when changing settings)
   */
  reset() {
    this.perlinTime = 0;
    this.perlinSeed = Math.random() * 1000;
    this._p = null; // Reset permutation table
  }
}

module.exports = ClickHumanizer;
