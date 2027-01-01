const { Pool, Client } = require("pg");

if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is required for PostgreSQL.");
}

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
    Client,
    max: 5,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 20000,
    application_name: "app-investissement"
});

pool.on("error", (error) => {
    console.error("Unexpected PostgreSQL pool error:", error);
});

async function query(text, params = []) {
    return pool.query(text, params);
}

async function withTransaction(callback) {
    const client = await pool.connect();

    try {
        await client.query("BEGIN");
        const result = await callback(client);
        await client.query("COMMIT");
        return result;
    } catch (error) {
        try {
            await client.query("ROLLBACK");
        } catch (rollbackError) {
            console.error("PostgreSQL rollback error:", rollbackError);
        }
        throw error;
    } finally {
        client.release();
    }
}

async function healthCheck() {
    const result = await pool.query(
        "SELECT current_database() AS database, current_timestamp AS server_time"
    );
    return result.rows[0];
}

async function close() {
    await pool.end();
}

module.exports = {
    pool,
    query,
    withTransaction,
    healthCheck,
    close
};
