export { readCompletionInput } from './completion-data.mjs';
export { createSceneCompletionOwner } from './completion.mjs';
export { createSceneCompletionObservation } from './completion-observation.mjs';
export {
  captureNativeFrameAuthority,
  loseNativeFrameContext,
  readNativeFrameAuthority,
  registerNativeFrameDemand
} from './native-frame-authority.mjs';
export { isCompletionScopeAdmitted } from './validation.mjs';
