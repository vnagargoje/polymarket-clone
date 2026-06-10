
const { createPublicClient, http, parseAbi, keccak256, encodeAbiParameters, parseAbiParameters, getAddress } = require('viem');
const { polygon } = require('viem/chains');

const USDC_E = getAddress('0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174');
const PUSD = getAddress('0xC011a7E12a19f7B1f670d46F03B03f3342E82DFB');
const CTF = getAddress('0x4D97Dcd97eA39149403463a0f12B43329D0307B6');

const user = getAddress('0x4e3ebc6ac7957c71d09e1888a6da9d434343da26');
const conditionId = "0xd340b320c2ac02e5766cdf7d48eafc159f7916453061799d16f65a9cceee09ef";

const client = createPublicClient({ chain: polygon, transport: http() });
const abi = parseAbi(['function balanceOf(address account, uint256 id) external view returns (uint256)']);

function getCollectionId(condId, indexSet) {
    return keccak256(encodeAbiParameters(
        parseAbiParameters('bytes32, bytes32, uint256'),
        ['0x' + '0'.repeat(64), condId, indexSet]
    ));
}

function getPositionId(collateralToken, collId) {
    return BigInt(keccak256(encodeAbiParameters(
        parseAbiParameters('address, bytes32'),
        [collateralToken, collId]
    )));
}

async function run() {
    const collaterals = [{ name: 'USDC_E', addr: USDC_E }, { name: 'PUSD', addr: PUSD }];
    const indexSets = [1n, 2n];
    
    for (const coll of collaterals) {
        for (const is of indexSets) {
            const id = getPositionId(coll.addr, getCollectionId(conditionId, is));
            const bal = await client.readContract({ address: CTF, abi, functionName: 'balanceOf', args: [user, id] });
            console.log(`${coll.name} IndexSet ${is} ID: ${id.toString(16)} Balance: ${bal.toString()}`);
            if (id.toString() === "26071779411873019703061248386849375990258846465179963114163240086958385280415") {
                console.log("MATCH FOUND FOR ID 2607...");
            }
        }
    }
}

run();
