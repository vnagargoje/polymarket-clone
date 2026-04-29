import { createPublicClient, http, getAddress } from 'viem';
import { polygon } from 'viem/chains';

const EOA    = '0xd0F587b999725b6cEeDCbfb39149Cd046fF99699';
const SAFE   = '0x7eae7065Af9D877145d368E9Bc04e64856103216';
const POLY_FACTORY = '0xaacFeEa03eb1561C4e67d661e40682Bd20E3541b';
const USDC_E       = '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174';
const CTF_EX_V2    = '0xE111180000d2663C0091e4f400237545B87B996B';
const NEG_CTF_V2   = '0xe2222d279d744050d28e00520010520000310F59';
const CTF          = '0x4D97DCd97eC945f40cF65F87097ACe5EA0476045';

const rpc = process.env.RELAYER_RPC_URL || process.env.RPC_URL || 'https://rpc.ankr.com/polygon';
const client = createPublicClient({ chain: polygon, transport: http(rpc) });

// 1. What Polymarket factory predicts for this EOA
const predicted = await client.readContract({
  address: POLY_FACTORY,
  abi: [{ name:'computeProxyAddress', type:'function', stateMutability:'view', inputs:[{name:'user',type:'address'}], outputs:[{name:'',type:'address'}] }],
  functionName: 'computeProxyAddress',
  args: [getAddress(EOA)],
});
console.log('=== SAFE ADDRESS DIAGNOSIS ===');
console.log('Polymarket factory predicted Safe:', predicted);
console.log('Current maker sent in order:      ', SAFE);
console.log('Addresses match?', predicted.toLowerCase() === SAFE.toLowerCase());

// 2. Is old Safe deployed?
const code = await client.getCode({ address: getAddress(SAFE) });
console.log('\nOld Safe deployed?', code && code !== '0x' ? 'YES' : 'NO');

// 3. USDC.e allowances on old Safe
const [allowCtf, allowNeg, usdcBal] = await Promise.all([
  client.readContract({ address: USDC_E, abi:[{name:'allowance',type:'function',stateMutability:'view',inputs:[{name:'o',type:'address'},{name:'s',type:'address'}],outputs:[{name:'',type:'uint256'}]}], functionName:'allowance', args:[SAFE, CTF_EX_V2] }),
  client.readContract({ address: USDC_E, abi:[{name:'allowance',type:'function',stateMutability:'view',inputs:[{name:'o',type:'address'},{name:'s',type:'address'}],outputs:[{name:'',type:'uint256'}]}], functionName:'allowance', args:[SAFE, NEG_CTF_V2] }),
  client.readContract({ address: USDC_E, abi:[{name:'balanceOf',type:'function',stateMutability:'view',inputs:[{name:'a',type:'address'}],outputs:[{name:'',type:'uint256'}]}], functionName:'balanceOf', args:[SAFE] }),
]);
console.log('\n--- Old Safe (0x7eae...3216) ---');
console.log('USDC.e balance:            ', (Number(usdcBal)/1e6).toFixed(6));
console.log('Allow → CTF_EX_V2:         ', allowCtf.toString() === '0' ? '0 ❌ NOT APPROVED' : 'approved ✅');
console.log('Allow → NEG_CTF_V2:        ', allowNeg.toString() === '0' ? '0 ❌ NOT APPROVED' : 'approved ✅');

// 4. CTF approvals
const [ctfAppr, ctfApprNeg] = await Promise.all([
  client.readContract({ address: CTF, abi:[{name:'isApprovedForAll',type:'function',stateMutability:'view',inputs:[{name:'a',type:'address'},{name:'o',type:'address'}],outputs:[{name:'',type:'bool'}]}], functionName:'isApprovedForAll', args:[SAFE, CTF_EX_V2] }),
  client.readContract({ address: CTF, abi:[{name:'isApprovedForAll',type:'function',stateMutability:'view',inputs:[{name:'a',type:'address'},{name:'o',type:'address'}],outputs:[{name:'',type:'bool'}]}], functionName:'isApprovedForAll', args:[SAFE, NEG_CTF_V2] }),
]);
console.log('CTF approval → CTF_EX_V2:  ', ctfAppr ? 'approved ✅' : '❌ NOT APPROVED');
console.log('CTF approval → NEG_CTF_V2: ', ctfApprNeg ? 'approved ✅' : '❌ NOT APPROVED');

// 5. Predicted Safe (Polymarket factory)
console.log('\n--- Predicted Safe (', predicted, ') ---');
const predictedCode = await client.getCode({ address: predicted });
console.log('Deployed?', predictedCode && predictedCode !== '0x' ? 'YES ✅' : 'NO ❌ (never created)');
if (predictedCode && predictedCode !== '0x') {
  const [predBal, predAllow] = await Promise.all([
    client.readContract({ address: USDC_E, abi:[{name:'balanceOf',type:'function',stateMutability:'view',inputs:[{name:'a',type:'address'}],outputs:[{name:'',type:'uint256'}]}], functionName:'balanceOf', args:[predicted] }),
    client.readContract({ address: USDC_E, abi:[{name:'allowance',type:'function',stateMutability:'view',inputs:[{name:'o',type:'address'},{name:'s',type:'address'}],outputs:[{name:'',type:'uint256'}]}], functionName:'allowance', args:[predicted, CTF_EX_V2] }),
  ]);
  console.log('USDC.e balance:', (Number(predBal)/1e6).toFixed(6));
  console.log('Allow → CTF_EX_V2:', predAllow.toString() === '0' ? '0 ❌' : 'approved ✅');
}
