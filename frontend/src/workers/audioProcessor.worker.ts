/**
 * audioProcessor.worker.ts
 * Web Worker for CPU-intensive audio processing tasks off the main thread.
 *
 * Handles:
 *  - Audio buffer analysis (RMS level for visualisation)
 *  - Silence detection (for auto-pause)
 *  - Audio format conversion (raw PCM chunks → WAV blob data)
 *  - Peak normalization
 */

self.onmessage = (e: MessageEvent) => {
  const { type, payload } = e.data;

  switch (type) {
    case 'ANALYZE_BUFFER': {
      const buffer: Float32Array = payload.buffer;
      const result = analyzeBuffer(buffer);
      self.postMessage({ type: 'BUFFER_ANALYSIS', payload: result });
      break;
    }

    case 'DETECT_SILENCE': {
      const buffer: Float32Array = payload.buffer;
      const threshold: number = payload.threshold ?? 0.01;
      const isSilent = detectSilence(buffer, threshold);
      self.postMessage({ type: 'SILENCE_RESULT', payload: { isSilent } });
      break;
    }

    case 'ENCODE_WAV': {
      const { samples, sampleRate, numChannels } = payload;
      const wavBuffer = encodeWav(samples, sampleRate, numChannels);
      // Transfer ownership of the buffer (zero-copy)
      self.postMessage({ type: 'WAV_ENCODED', payload: { wavBuffer } }, { transfer: [wavBuffer] });
      break;
    }

    case 'NORMALIZE': {
      const buffer: Float32Array = payload.buffer;
      const normalized = normalize(buffer);
      self.postMessage({ type: 'NORMALIZED', payload: { buffer: normalized } }, { transfer: [normalized.buffer] });
      break;
    }

    default:
      self.postMessage({ type: 'ERROR', payload: { message: `Unknown message type: ${type}` } });
  }
};

// ─── Helpers ────────────────────────────────────────────────────────────────

function analyzeBuffer(buffer: Float32Array) {
  let sum = 0;
  let peak = 0;
  let zeroCrossings = 0;

  for (let i = 0; i < buffer.length; i++) {
    const abs = Math.abs(buffer[i]);
    sum += abs * abs;
    if (abs > peak) peak = abs;
    if (i > 0 && buffer[i] * buffer[i - 1] < 0) zeroCrossings++;
  }

  const rms = Math.sqrt(sum / buffer.length);
  const zcr = zeroCrossings / buffer.length; // zero-crossing rate

  return { rms, peak, zcr, dbLevel: 20 * Math.log10(rms + 1e-10) };
}

function detectSilence(buffer: Float32Array, threshold: number): boolean {
  const { rms } = analyzeBuffer(buffer);
  return rms < threshold;
}

/**
 * Encodes interleaved Float32 PCM samples into a WAV ArrayBuffer.
 * Returns raw binary data suitable for Blob construction.
 */
function encodeWav(
  samples: Float32Array,
  sampleRate: number,
  numChannels: number
): ArrayBuffer {
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataSize = samples.length * 2; // 16-bit = 2 bytes per sample
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  // RIFF chunk descriptor
  writeString(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(view, 8, 'WAVE');
  // fmt sub-chunk
  writeString(view, 12, 'fmt ');
  view.setUint32(16, 16, true);          // subchunk1 size
  view.setUint16(20, 1, true);           // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  // data sub-chunk
  writeString(view, 36, 'data');
  view.setUint32(40, dataSize, true);

  // Convert Float32 → Int16
  let offset = 44;
  for (let i = 0; i < samples.length; i++, offset += 2) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
  }

  return buffer;
}

function normalize(buffer: Float32Array): Float32Array {
  const { peak } = analyzeBuffer(buffer);
  if (peak === 0) return buffer;
  const factor = 1.0 / peak;
  const out = new Float32Array(buffer.length);
  for (let i = 0; i < buffer.length; i++) {
    out[i] = buffer[i] * factor;
  }
  return out;
}

function writeString(view: DataView, offset: number, str: string) {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}
