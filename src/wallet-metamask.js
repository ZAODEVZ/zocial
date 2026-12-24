// MetaMask on a phone: opens the MetaMask app to sign, then comes back. Loaded only when it is needed.
import { createEVMClient } from '@metamask/connect-evm';
export async function make({ chainId, rpc, logo }) {
  const id = '0x' + chainId.toString(16);
  const client = await createEVMClient({ dapp: { name: 'Zocial', url: location.origin + location.pathname, iconUrl: logo }, api: { supportedNetworks: { [id]: rpc } }, analytics: { enabled: false }, skipAutoAnnounce: true });
  const inner = client.getProvider();
  return {
    request: async (q) => (q.method === 'eth_requestAccounts' ? (await client.connect({ chainIds: [id] })).accounts : q.method === 'eth_accounts' ? client.accounts : inner.request(q)),
    on: (name, f) => inner.on(name, f), disconnect: () => client.disconnect(),
  };
}
