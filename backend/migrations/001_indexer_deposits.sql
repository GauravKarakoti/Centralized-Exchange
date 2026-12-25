-- Track the highest block safely indexed (with confirmation buffer)
CREATE TABLE IF NOT EXISTS indexer_state (
    id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    last_processed_block BIGINT NOT NULL DEFAULT 21695413,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO indexer_state (id, last_processed_block)
VALUES (1, 21695413)
ON CONFLICT (id) DO NOTHING;

-- Idempotent deposit ledger to prevent double-credits on retries/restarts
CREATE TABLE IF NOT EXISTS deposits (
    id SERIAL PRIMARY KEY,
    tx_hash VARCHAR(66) NOT NULL UNIQUE,
    block_number BIGINT NOT NULL,
    user_id INTEGER NOT NULL REFERENCES exchangeusers(id),
    from_address VARCHAR(255) NOT NULL,
    to_address VARCHAR(255) NOT NULL,
    amount_wei NUMERIC(78, 0) NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'CONFIRMED',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_exchangeusers_depositaddress_lower
    ON exchangeusers (LOWER(depositaddress));

CREATE INDEX IF NOT EXISTS idx_deposits_block_number
    ON deposits (block_number);
