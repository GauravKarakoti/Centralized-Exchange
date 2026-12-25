import crypto from "crypto";
import express from "express";
import { HDNodeWallet } from "ethers6";
import { MNEMONICS, DATABASE_URL } from "./config.js";
import { mnemonicToSeedSync } from "bip39";
import cors from "cors";
import { Pool } from "pg";

if (!MNEMONICS) {
  throw new Error("Missing MNEMONICS in config");
}

const pool = new Pool({ connectionString: DATABASE_URL });
const seed = mnemonicToSeedSync(MNEMONICS);
const rootWallet = HDNodeWallet.fromSeed(seed);

const app = express();
app.use(express.json());
app.use(cors());

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

app.post("/signup", async (req, res) => {
  const username =
    typeof req.body?.username === "string" ? req.body.username.trim() : "";
  const password =
    typeof req.body?.password === "string" ? req.body.password : "";

  if (!username || !password) {
    return res
      .status(400)
      .json({ error: "username and password are required" });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const existing = await client.query<{ id: number }>(
      `SELECT id FROM exchangeusers WHERE LOWER(username) = LOWER($1)`,
      [username]
    );
    if (existing.rows.length > 0) {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: "username already exists" });
    }

    const passwordHash = hashPassword(password);

    const insertResult = await client.query<{ id: number }>(
      `INSERT INTO exchangeusers (username, password, depositaddress, privatekey, balance)
       VALUES ($1, $2, '', '', '0')
       RETURNING id`,
      [username, passwordHash]
    );

    const userId = insertResult.rows[0]?.id;
    const derivationPath = `m/44'/60'/${userId}'/0`;
    const child = rootWallet.derivePath(derivationPath);

    // Note: in production, avoid storing raw private keys in the app DB
    await client.query(
      `UPDATE exchangeusers
       SET depositaddress = $1, privatekey = $2
       WHERE id = $3`,
      [child.address.toLowerCase(), child.privateKey, userId]
    );

    await client.query("COMMIT");

    return res.status(201).json({
      userId,
      depositAddress: child.address,
    });
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    console.error("Signup error:", err);
    return res.status(500).json({ error: "Failed to create user" });
  } finally {
    client.release();
  }
});

app.get("/depositAddress/:userId", async (req, res) => {
  const userId = Number(req.params.userId);
  if (!Number.isInteger(userId) || userId <= 0) {
    return res.status(400).json({ error: "Invalid userId" });
  }

  try {
    const result = await pool.query<{
      id: number;
      depositaddress: string;
    }>(
      `SELECT id, depositaddress FROM exchangeusers WHERE id = $1`,
      [userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: "User not found" });
    }

    return res.json({
      userId: result.rows[0]?.id,
      depositAddress: result.rows[0]?.depositaddress,
    });
  } catch (err) {
    console.error("Fetch deposit address error:", err);
    return res.status(500).json({ error: "Failed to fetch deposit address" });
  }
});

app.listen(3000, () => {
  console.log("Server is running on port 3000");
});