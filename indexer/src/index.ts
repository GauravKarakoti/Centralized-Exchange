import { JsonRpcProvider } from "ethers";
import axios from "axios";
import "dotenv/config";
const CURRENT_BLOCK_NUMBER = 21695414;
const provider = new JsonRpcProvider(process.env.RPC_PROVIDER);
async function main() {
    // get the interested addresses from the DB
    const interestedAddress = [''];
    const transactions = await getTransactionReceipt(CURRENT_BLOCK_NUMBER.toString());
    const interestedTransactions = transactions?.result.filter(x => interestedAddress.includes(x.to));
    const fullTxn = await Promise.all(interestedTransactions.map(async ({ transactionHash }) => {
        const txn = await provider.getTransaction(transactionHash);
        return txn;
    }));
    console.log(fullTxn);
    // Bad Approach => Update the balance in the database
}
interface TransactionReceipt {
    transactionHash: string;
    from: string;
    to: string;
}
interface TransactionReceiptResponse {
    result: TransactionReceipt[]
}
async function getTransactionReceipt(blockNumber: string): Promise<TransactionReceiptResponse> {
    let data = JSON.stringify({
        'id': 1,
        'jsonrpc': '2.0',
        'method': 'eth_getBlockReceipts',
        'params': [
            '0x14B0BB7'  // TODO: Add block number here
        ]
    });
    let config = {
        method: 'post',
        maxBodyLength: Infinity,
        url: process.env.RPC_PROVIDER!,
        headers: {
            'accept': 'application/json',
            'content-type': 'application/json',
        },
        data: data
    }
    const response = await axios.request(config);
    return response.data;
}
main();