// Compiles TipSplit.sol to TipSplit.json (abi and bytecode). `compile` is also used by the tests.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import solc from 'solc';
const read = (n) => fs.readFileSync(new URL(n, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

export function compile(name) {
  const out = JSON.parse(solc.compile(JSON.stringify({
    language: 'Solidity',
    sources: { [name + '.sol']: { content: read(name + '.sol') } },
    settings: { optimizer: { enabled: true, runs: 200 }, evmVersion: 'paris', outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } } },
  })));
  const said = (out.errors ?? []).map((e) => e.formattedMessage).join('\n');
  if (said) throw new Error(said); // warnings stop the build too
  const c = out.contracts[name + '.sol'][name];
  return { compiler: solc.version(), abi: c.abi, bytecode: '0x' + c.evm.bytecode.object };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const art = compile('TipSplit');
  fs.writeFileSync(new URL('TipSplit.json', import.meta.url), JSON.stringify(art, null, 1) + '\n');
  console.log('built', art.bytecode.length / 2 - 1, 'bytes,', art.compiler);
}
