import { JsonRpcProvider, toBeHex } from "ethers";
import axios from "axios";
import { Pool, type PoolClient } from "pg";
import "dotenv/config";

const rpcUrl = process.env.RPC_PROVIDER;
const dbUrl = process.env.DATABASE_URL;

if (!rpcUrl) throw new Error("Missing RPC_PROVIDER environment variable");
if (!dbUrl) throw new Error("Missing DATABASE_URL environment variable");

const CONFIRMATIONS = 6;
const POLL_INTERVAL_MS = 12000;
const MAX_BATCH_SIZE = 25;
const START_BLOCK = 21695414;

const provider = new JsonRpcProvider(rpcUrl);
const pool = new Pool({ connectionString: dbUrl });

let stopping = false;

interface TransactionReceipt {
  transactionHash: string;
  from: string;
  to: string | null;
  status?: string;
}

interface JsonRpcResponse<T> {
  jsonrpc: string;
  id: number;
  result?: T;
  error?: { code: number; message: string };
}

interface DepositRecord {
  txHash: string;
  blockNumber: number;
  from: string;
  to: string;
  valueWei: bigint;
}

async function getDepositAddressMap(client: PoolClient): Promise<Map<string, number>> {
  const { rows } = await client.query<{ id: number; depositaddress: string }>(
    `SELECT id, LOWER(depositaddress) AS depositaddress FROM exchangeusers`
  );
  const map = new Map<string, number>();
  for (const row of rows) {
    map.set(row.depositaddress, row.id);
  }
  return map;
}

async function getLastProcessedBlock(client: PoolClient): Promise<number> {
  const { rows } = await client.query<{ last_processed_block: string }>(
    `SELECT last_processed_block FROM indexer_state WHERE id = 1`
  );
  if (rows.length === 0) {
    await client.query(
      `INSERT INTO indexer_state (id, last_processed_block) VALUES (1, $1) ON CONFLICT (id) DO NOTHING`,
      [START_BLOCK - 1]
    );
    return START_BLOCK - 1;
  }
  return Number(rows[0]?.last_processed_block);
}

async function getTransactionReceipts(blockNumber: number): Promise<TransactionReceipt[]> {
  const payload = {
    id: 1,
    jsonrpc: "2.0",
    method: "eth_getBlockReceipts",
    params: [toBeHex(blockNumber)],
  };

  const response = await axios.post<JsonRpcResponse<TransactionReceipt[]>>(
    rpcUrl!,
    payload,
    {
      maxBodyLength: Infinity,
      headers: {
        accept: "application/json",
        "content-type": "application/json",
      },
    }
  );

  if (response.data.error) {
    throw new Error(
      `RPC error (${response.data.error.code}): ${response.data.error.message}`
    );
  }

  return response.data.result ?? [];
}

async function processBlock(blockNumber: number): Promise<void> {
  const client = await pool.connect();
  try {
    const addressToUserId = await getDepositAddressMap(client);
    const receipts = await getTransactionReceipts(blockNumber);

    const interestedReceipts = receipts.filter(
      (r) =>
        r.to &&
        addressToUserId.has(r.to.toLowerCase()) &&
        (r.status === undefined || r.status === "0x1")
    );

    const deposits: DepositRecord[] = [];
    for (const receipt of interestedReceipts) {
      const txn = await provider.getTransaction(receipt.transactionHash);
      if (txn && txn.to && txn.value > 0n) {
        deposits.push({
          txHash: txn.hash.toLowerCase(),
          blockNumber: txn.blockNumber ?? blockNumber,
          from: txn.from.toLowerCase(),
          to: txn.to.toLowerCase(),
          valueWei: txn.value,
        });
      }
    }

    await client.query("BEGIN");

    for (const dep of deposits) {
      const userId = addressToUserId.get(dep.to);
      if (!userId) continue;

      const inserted = await client.query<{ id: number }>(
        `
        INSERT INTO deposits (tx_hash, block_number, user_id, from_address, to_address, amount_wei, status)
        VALUES ($1, $2, $3, $4, $5, $6, 'CONFIRMED')
        ON CONFLICT (tx_hash) DO NOTHING
        RETURNING id
        `,
        [dep.txHash, dep.blockNumber, userId, dep.from, dep.to, dep.valueWei.toString()]
      );

      if (inserted.rowCount && inserted.rowCount > 0) {
        // Lock user row before updating VARCHAR balance safely
        const userRow = await client.query<{ balance: string }>(
          `SELECT balance FROM exchangeusers WHERE id = $1 FOR UPDATE`,
          [userId]
        );
        const currentBalance = BigInt(userRow.rows[0]?.balance ?? "0");
        const nextBalance = (currentBalance + dep.valueWei).toString();

        await client.query(
          `UPDATE exchangeusers SET balance = $1 WHERE id = $2`,
          [nextBalance, userId]
        );
      }
    }

    await client.query(
      `UPDATE indexer_state SET last_processed_block = $1, updated_at = NOW() WHERE id = 1`,
      [blockNumber]
    );

    await client.query("COMMIT");

    if (deposits.length > 0) {
      console.log(`Block ${blockNumber}: credited ${deposits.length} deposit(s).`);
    }
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

async function tick(): Promise<void> {
  const latestBlock = await provider.getBlockNumber();
  const safeHead = Math.max(0, latestBlock - CONFIRMATIONS);

  const client = await pool.connect();
  let lastProcessed: number;
  try {
    lastProcessed = await getLastProcessedBlock(client);
  } finally {
    client.release();
  }

  if (lastProcessed >= safeHead) {
    return;
  }

  const targetBlock = Math.min(safeHead, lastProcessed + MAX_BATCH_SIZE);
  for (let block = lastProcessed + 1; block <= targetBlock && !stopping; block++) {
    await processBlock(block);
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main(): Promise<void> {
  const shutdown = () => {
    stopping = true;
    console.log("Shutting down indexer...");
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);

  console.log(
    `Indexer started (confirmations=${CONFIRMATIONS}, poll=${POLL_INTERVAL_MS}ms, batch=${MAX_BATCH_SIZE}).`
  );

  while (!stopping) {
    try {
      await tick();
    } catch (err) {
      console.error("Indexer tick error:", err);
    }
    if (!stopping) {
      await sleep(POLL_INTERVAL_MS);
    }
  }

  await pool.end();
}

main().catch(async (err) => {
  console.error("Fatal indexer error:", err);
  await pool.end().catch(() => {});
  process.exitCode = 1;
});