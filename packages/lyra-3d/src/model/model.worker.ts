import { inspectTypedArray, viewTypedArray } from '../core/typed-arrays.js';
import { ModelAdmissionError } from './admission.js';
import { MODEL_LIMITS as LIMIT } from './limits.js';
import { modelAdmissionCheck } from './model-admission-policy.js';
import { decodeOwnedModel, decodePreparedModel } from './model-preparation-kernel.js';
import type { OwnedModelInput } from './model-prepared-types.js';
import { createModelTransferWork, type ModelWorkerScope, type ModelWorkerStart } from './model-worker-protocol.js';
import { runModelWork } from './model-work-runner.js';

function ownedWorkerInput(input: OwnedModelInput): OwnedModelInput {
  modelAdmissionCheck(['gltf', 'glb', 'stl', 'obj', 'ply', 'xyz', 'pcd'].includes(input.format), 'unsupported');
  const checked = inspectTypedArray(input.bytes, ['Uint8Array']);
  modelAdmissionCheck(checked !== null);
  modelAdmissionCheck(checked.byteLength <= LIMIT.encodedBytes, 'limit');
  return { format: input.format, bytes: viewTypedArray(checked) };
}

export function serveModelPreparation(scope: ModelWorkerScope): void {
  let started = false;
  scope.addEventListener('message', (event) => {
    if (started) return;
    const message = event.data as Partial<ModelWorkerStart> | null;
    if (!message || message.protocol !== 1 || message.type !== 'start' || !Number.isSafeInteger(message.job) || message.job! <= 0) return;
    started = true; const job = message.job!;
    scope.postMessage({ protocol: 1, job, type: 'ready' }, []);
    const execute = async (): Promise<void> => {
      try {
        const descriptor = message.admitted
          ? await decodePreparedModel(message.admitted)
          : message.input
            ? await decodeOwnedModel(ownedWorkerInput(message.input))
            : (() => { throw new ModelAdmissionError('invalid'); })();
        const transfers = await runModelWork(createModelTransferWork(descriptor));
        scope.postMessage({ protocol: 1, job, type: 'result', descriptor }, transfers);
      } catch (error) {
        scope.postMessage({ protocol: 1, job, type: 'error', code: error instanceof ModelAdmissionError ? error.code : 'invalid' }, []);
      }
    };
    void execute();
  });
}

if (typeof document === 'undefined' && typeof globalThis.addEventListener === 'function' && typeof globalThis.postMessage === 'function') serveModelPreparation(globalThis as unknown as ModelWorkerScope);
