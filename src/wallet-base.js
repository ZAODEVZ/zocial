// Base Account: signs in a small window of its own with a face, a finger or a passkey. Loaded only when it is needed.
import { createBaseAccountSDK } from '@base-org/account';
export function make({ chainId, logo }) {
  return createBaseAccountSDK({ appName: 'Zocial', appLogoUrl: logo, appChainIds: [chainId], preference: { telemetry: false } }).getProvider();
}
