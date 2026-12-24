// Publishes the contract's source on Sourcify (free, no key), so anyone can read it: node scripts/verify-source.mjs <address> [chain]
import fs from 'node:fs'; import solc from 'solc';
const [address, chain = '8453'] = process.argv.slice(2), api = 'https://sourcify.dev/server/v2/verify/';
const stdJsonInput = { language: 'Solidity', sources: { 'Zocial.sol': { content: fs.readFileSync(new URL('../contract/Zocial.sol', import.meta.url), 'utf8').replace(/\r\n/g, '\n') } }, settings: { optimizer: { enabled: true, runs: 200 }, evmVersion: 'paris', outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } } } };
const j = await (await fetch(`${api}${chain}/${address}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ stdJsonInput, compilerVersion: solc.version().replace('.Emscripten.clang', ''), contractIdentifier: 'Zocial.sol:Zocial' }) })).json();
console.log(JSON.stringify(j).slice(0, 300));
for (let i = 0; j.verificationId && i < 10; i++) { await new Promise((z) => setTimeout(z, 5000)); const s = await (await fetch(api + j.verificationId)).json(); if (s.isJobCompleted) { console.log(JSON.stringify(s.contract || s.error).slice(0, 400)); break; } }
