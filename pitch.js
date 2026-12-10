'use strict';

function makeDetector(sampleRate, frameSize, minimum = 48, tolerance = 0.14) {
  const stride = Math.max(1, Math.floor(sampleRate / 24000));
  const rate = sampleRate / stride;
  const signal = new Float32Array(Math.floor(frameSize / stride));
  const maxLag = Math.ceil(rate / minimum);
  const minLag = Math.floor(rate / 1800);
  const windowSize = signal.length - maxLag - 3;
  const difference = new Float32Array(maxLag + 2);

  return (frame) => {
    let squareSum = 0;
    let mean = 0;
    for (let i = 0; i < signal.length; i++) {
      let sum = 0;
      for (let j = 0; j < stride; j++) sum += frame[i * stride + j];
      signal[i] = sum / stride;
      mean += signal[i];
      squareSum += signal[i] ** 2;
    }
    const rms = Math.sqrt(Math.max(0, squareSum / signal.length - (mean / signal.length) ** 2));
    if (rms < 0.0015) return null;

    // YIN normalized difference: the first convincing minimum is the fundamental period.
    let cumulative = 0;
    difference[0] = 1;
    for (let lag = 1; lag <= maxLag + 1; lag++) {
      let sum = 0;
      for (let i = 0; i < windowSize; i++) sum += (signal[i] - signal[i + lag]) ** 2;
      cumulative += sum;
      difference[lag] = cumulative > 0 ? sum * lag / cumulative : 1;
      const candidate = lag - 1;
      if (candidate < minLag || difference[candidate] > tolerance ||
          difference[candidate] >= difference[candidate - 1] ||
          difference[candidate] > difference[lag]) continue;

      // Refine against the original samples to avoid high-note interpolation bias.
      function loss(period) {
        const shift = Math.floor(period);
        const t = period - shift;
        let cross = 0;
        let power = 0;
        for (let i = 1; i < windowSize * stride; i += stride) {
          const index = i + shift;
          const a = frame[index - 1], b = frame[index];
          const c = frame[index + 1], d = frame[index + 2];
          const interpolated = b + 0.5 * t * (c - a +
            t * (2*a - 5*b + 4*c - d + t * (3*(b-c) + d-a)));
          cross += frame[i] * interpolated;
          power += interpolated ** 2;
        }
        return power > 0 ? -cross / Math.sqrt(power) : 0;
      }
      let low = (candidate - 2) * stride;
      let high = (candidate + 2) * stride;
      for (let iteration = 0; iteration < 22; iteration++) {
        const left = (2 * low + high) / 3;
        const right = (low + 2 * high) / 3;
        if (loss(left) <= loss(right)) high = right;
        else low = left;
      }
      const frequency = sampleRate / ((low + high) / 2);
      return frequency >= minimum && frequency <= 1800 ? frequency : null;
    }
    return null;
  };
}

function makeLiveDetector(sampleRate) {
  // The short window follows individual plucks. The longer window resolves bass periods.
  const shortLength = Math.round(sampleRate * 0.034);
  const longLength = Math.round(sampleRate * 0.078);
  const currentLength = Math.round(sampleRate * 0.010);
  const short = makeDetector(sampleRate, shortLength, 100);
  const long = makeDetector(sampleRate, longLength, 48, 0.10);
  return (frame) => {
    let energy = 0;
    for (let i = frame.length - currentLength; i < frame.length; i++) energy += frame[i] ** 2;
    if (energy / currentLength < 0.0015 ** 2) return null;
    const fast = short(frame.subarray(-shortLength));
    const bass = long(frame.subarray(-longLength));
    if (!fast) return bass;
    if (bass && bass < 100) {
      const ratio = fast / bass;
      if (Math.round(ratio) >= 2 && Math.abs(ratio / Math.round(ratio) - 1) < 0.012) return bass;
    }
    return fast;
  };
}

if (typeof module !== 'undefined') module.exports = { makeDetector, makeLiveDetector };
