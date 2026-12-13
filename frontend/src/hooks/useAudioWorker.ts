import { useRef, useCallback, useEffect } from 'react';

interface BufferAnalysis {
  rms: number;
  peak: number;
  zcr: number;
  dbLevel: number;
}

interface UseAudioWorkerReturn {
  analyzeBuffer: (buffer: Float32Array) => Promise<BufferAnalysis>;
  detectSilence: (buffer: Float32Array, threshold?: number) => Promise<boolean>;
  encodeWav: (samples: Float32Array, sampleRate: number, numChannels: number) => Promise<ArrayBuffer>;
  normalizeBuffer: (buffer: Float32Array) => Promise<Float32Array>;
  terminate: () => void;
}

/**
 * useAudioWorker — React hook that manages the audio processing Web Worker.
 * Wraps the Worker's message-passing API in a clean Promise-based interface.
 */
export const useAudioWorker = (): UseAudioWorkerReturn => {
  const workerRef = useRef<Worker | null>(null);
  const pendingRef = useRef<Map<string, { resolve: Function; reject: Function }>>(new Map());

  useEffect(() => {
    // Vite handles ?worker specially — creates a module worker
    workerRef.current = new Worker(
      new URL('../workers/audioProcessor.worker.ts', import.meta.url),
      { type: 'module' }
    );

    workerRef.current.onmessage = (e: MessageEvent) => {
      const { type, payload, id } = e.data;
      const pending = pendingRef.current.get(id || type);
      if (pending) {
        pending.resolve(payload);
        pendingRef.current.delete(id || type);
      }
    };

    workerRef.current.onerror = (err) => {
      console.error('AudioWorker error:', err);
    };

    return () => {
      workerRef.current?.terminate();
    };
  }, []);

  const postMessage = useCallback(<T>(type: string, payload: any, transfer?: Transferable[]): Promise<T> => {
    return new Promise((resolve, reject) => {
      const id = `${type}-${Date.now()}-${Math.random()}`;
      pendingRef.current.set(id, { resolve, reject });
      if (transfer) {
        workerRef.current?.postMessage({ type, payload, id }, transfer);
      } else {
        workerRef.current?.postMessage({ type, payload, id });
      }
      // Timeout after 10s to prevent memory leaks
      setTimeout(() => {
        if (pendingRef.current.has(id)) {
          reject(new Error(`AudioWorker timeout for ${type}`));
          pendingRef.current.delete(id);
        }
      }, 10_000);
    });
  }, []);

  const analyzeBuffer = useCallback((buffer: Float32Array) =>
    postMessage<BufferAnalysis>('ANALYZE_BUFFER', { buffer }),
  [postMessage]);

  const detectSilence = useCallback((buffer: Float32Array, threshold = 0.01) =>
    postMessage<boolean>('DETECT_SILENCE', { buffer, threshold }),
  [postMessage]);

  const encodeWav = useCallback((samples: Float32Array, sampleRate: number, numChannels: number) =>
    postMessage<ArrayBuffer>('ENCODE_WAV', { samples, sampleRate, numChannels }),
  [postMessage]);

  const normalizeBuffer = useCallback((buffer: Float32Array) =>
    postMessage<Float32Array>('NORMALIZE', { buffer }),
  [postMessage]);

  const terminate = useCallback(() => {
    workerRef.current?.terminate();
    workerRef.current = null;
  }, []);

  return { analyzeBuffer, detectSilence, encodeWav, normalizeBuffer, terminate };
};
