const $ = (i) => document.getElementById(i), say = (t) => { $('say').textContent = t; }, key = () => (info.name === 'Zocial' ? 'zocial.launch.tx' : 'zocial.tips.launch.tx');
let provider = window.ethereum, account, info;
addEventListener('eip6963:announceProvider', (e) => { if (e.detail?.info?.rdns === 'io.metamask') provider = e.detail.provider; });
dispatchEvent(new Event('eip6963:requestProvider'));
const ask = (method, params) => provider.request({ method, params });
function finished(address) { $('go').hidden = true; say(''); const a = Object.assign(document.createElement('a'), { href: 'https://basescan.org/address/' + address, textContent: address, target: '_blank', rel: 'noopener' }); $('say').append(info.name + ' is on Base. You can go back to the chat. ', a); }
async function wait(tx) {
  $('go').disabled = true;
  for (let i = 0; i < 60; i++) {
    say('Sent. Checking it on Base...');
    const r = await fetch('/check', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ tx }) }).then((x) => x.json()).catch(() => ({}));
    if (r.address) { localStorage.removeItem(key()); return finished(r.address); }
    if (r.failed) { localStorage.removeItem(key()); $('go').disabled = false; return say(r.failed); }
    await new Promise((z) => setTimeout(z, 3000));
  }
  say('Sent, but not confirmed yet. Do not launch again. Reload this page in a minute.');
}
$('go').onclick = async () => {
  $('go').disabled = true;
  try {
    if (!provider) throw new Error('No wallet found in this browser.');
    if (!account) {
      [account] = await ask('eth_requestAccounts');
      if (Number(await ask('eth_chainId')) !== 8453) await ask('wallet_switchEthereumChain', [{ chainId: '0x2105' }]);
      say('Connected: ' + account); $('go').textContent = 'Launch ' + info.name + ' on Base'; $('go').disabled = false; return;
    }
    [account] = await ask('eth_accounts');
    if (!account) { $('go').textContent = 'Connect wallet'; throw new Error('Your wallet disconnected. Connect again.'); }
    if (Number(await ask('eth_chainId')) !== 8453) throw new Error('Switch your wallet to Base, then press again.');
    if (BigInt(await ask('eth_getBalance', [account, 'latest'])) < BigInt(info.feeWei)) throw new Error('This wallet does not have enough ETH on Base for the network fee.');
    say('Check it in your wallet, then confirm.');
    const tx = await ask('eth_sendTransaction', [{ from: account, value: '0x0', data: info.bytecode }]);
    localStorage.setItem(key(), tx); await wait(tx);
  } catch (e) { $('go').disabled = false; say(e.code === 4001 ? 'Cancelled. Nothing was sent.' : e.code === -32002 ? 'Your wallet is already asking you something. Open it and finish that first.' : String(e.message || e).slice(0, 200)); }
};
fetch('/info').then((r) => r.json()).then((i) => {
  info = i; if (i.name) { document.title = 'Launch ' + i.name; document.querySelectorAll('.name').forEach((n) => { n.textContent = i.name; }); }
  if (i.error) { $('go').hidden = true; return say(i.error); }
  $('fee').textContent = i.fee;
  if (i.address) return finished(i.address);
  const old = localStorage.getItem(key()); if (old) return wait(old);
  $('go').disabled = false;
}).catch(() => say('The launch page lost its helper. Ask for it to be opened again.'));
