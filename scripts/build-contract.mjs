// Compiles contract/Zsocial.sol to contract/Zsocial.json (abi and bytecode).
import fs from 'node:fs';
import solc from 'solc';
const dir = new URL('../contract/', import.meta.url);
const input = {
  language: 'Solidity',
  sources: { 'Zsocial.sol': { content: fs.readFileSync(new URL('Zsocial.sol', dir), 'utf8').replace(/\r\n/g, '\n') } },
  settings: { optimizer: { enabled: true, runs: 200 }, evmVersion: 'paris', outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } } },
};
const out = JSON.parse(solc.compile(JSON.stringify(input)));
for (const e of out.errors ?? []) console.log(e.formattedMessage);
if ((out.errors ?? []).some((e) => e.severity === 'error')) process.exit(1);
const c = out.contracts['Zsocial.sol'].Zsocial;
fs.writeFileSync(new URL('Zsocial.json', dir), JSON.stringify({ compiler: solc.version(), abi: c.abi, bytecode: '0x' + c.evm.bytecode.object }, null, 1) + '\n');
console.log('built', c.evm.bytecode.object.length / 2, 'bytes,', solc.version());
