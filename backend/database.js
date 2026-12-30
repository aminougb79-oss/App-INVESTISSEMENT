
const initSqlJs = require("sql.js");
const fs = require("fs");
const path = require("path");

async function startDatabase() {
    const SQL = await initSqlJs();

    const databaseFile = path.join(__dirname, "investissement.db");

    const db = fs.existsSync(databaseFile)
        ? new SQL.Database(fs.readFileSync(databaseFile))
        : new SQL.Database();

    db.run("PRAGMA foreign_keys = ON");

    db.run(`
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            fullname TEXT NOT NULL,
            phone TEXT UNIQUE NOT NULL,
            password TEXT NOT NULL,
            language TEXT DEFAULT 'ha'
        )
    `);


    // REFERRAL SYSTEM: safe database migration
    const userColumns = db.exec("PRAGMA table_info(users)")[0].values.map(row => row[1]);

    if (!userColumns.includes("referral_code")) {
        db.run("ALTER TABLE users ADD COLUMN referral_code TEXT");
    }

    if (!userColumns.includes("referred_by")) {
        db.run("ALTER TABLE users ADD COLUMN referred_by INTEGER");
    }

    db.run("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_referral_code ON users(referral_code)");

    db.run(`
        CREATE TABLE IF NOT EXISTS referral_rewards (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            referrer_user_id INTEGER NOT NULL,
            referred_user_id INTEGER NOT NULL UNIQUE,
            investment_id INTEGER UNIQUE,
            investment_amount INTEGER NOT NULL,
            reward_amount INTEGER NOT NULL,
            status TEXT DEFAULT 'demo',
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (referrer_user_id) REFERENCES users(id),
            FOREIGN KEY (referred_user_id) REFERENCES users(id),
            FOREIGN KEY (investment_id) REFERENCES investments(id)
        )
    `);

    db.run(`
        CREATE TABLE IF NOT EXISTS investments (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            amount INTEGER NOT NULL,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(id)
        )
    `);

    db.run(`
        CREATE TABLE IF NOT EXISTS deposits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    amount INTEGER NOT NULL,
    method TEXT NOT NULL,
    status TEXT DEFAULT 'pending',
    receipt_path TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    reviewed_at TEXT,
    FOREIGN KEY (user_id) REFERENCES users(id)
)
    `);

    const depositColumns = db.exec("PRAGMA table_info(deposits)")[0].values.map(row => row[1]);

    if (!depositColumns.includes("receipt_path")) {
        db.run("ALTER TABLE deposits ADD COLUMN receipt_path TEXT");
        console.log("receipt_path column added successfully!");
    }

    db.run(`
        CREATE TABLE IF NOT EXISTS withdrawals (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            amount INTEGER NOT NULL,
            method TEXT NOT NULL,
            account_number TEXT NOT NULL,
            status TEXT DEFAULT 'pending',
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            reviewed_at TEXT,
            paid_at TEXT,
            payment_reference TEXT,
            payment_proof TEXT,
            reviewed_by INTEGER,
            FOREIGN KEY (user_id) REFERENCES users(id)
        )
    `);

    const withdrawalColumns = db.exec(
        "PRAGMA table_info(withdrawals)"
    )[0].values.map(row => row[1]);

    const newWithdrawalColumns = [
        ["paid_at", "TEXT"],
        ["payment_reference", "TEXT"],
        ["payment_proof", "TEXT"],
        ["reviewed_by", "INTEGER"]
    ];

    for (const [column, type] of newWithdrawalColumns) {
        if (!withdrawalColumns.includes(column)) {
            db.run(`ALTER TABLE withdrawals ADD COLUMN ${column} ${type}`);
            console.log(`${column} column added successfully!`);
        }
    }

    // SAFE INVESTMENT MIGRATIONS
    const investmentColumns = db.exec(
        "PRAGMA table_info(investments)"
    )[0].values.map(row => row[1]);

    const investmentMigrations = [
        ["tier", "TEXT"],
        ["duration_days", "INTEGER"],
        ["weekly_profit_rate", "REAL"],
        ["maturity_date", "TEXT"],
        ["principal_withdrawn_at", "TEXT"],
        ["principal_withdrawal_id", "INTEGER"],
        ["principal_unlock_at", "TEXT"]
    ];

    for (const [column, type] of investmentMigrations) {
        if (!investmentColumns.includes(column)) {
            db.run(`ALTER TABLE investments ADD COLUMN ${column} ${type}`);
        }
    }

    const extraWithdrawalColumns = [
        ["withdrawal_type", "TEXT DEFAULT 'general'"],
        ["investment_id", "INTEGER"],
        ["wallet_debited_at", "TEXT"],
        ["wallet_refunded_at", "TEXT"]
    ];

    const existingWithdrawalColumns = db.exec(
        "PRAGMA table_info(withdrawals)"
    )[0].values.map(row => row[1]);

    for (const [column, type] of extraWithdrawalColumns) {
        if (!existingWithdrawalColumns.includes(column)) {
            db.run(`ALTER TABLE withdrawals ADD COLUMN ${column} ${type}`);
        }
    }

    // Each investment can earn each weekly period only once.
    db.run(`
        CREATE TABLE IF NOT EXISTS investment_profit_periods (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            investment_id INTEGER NOT NULL,
            user_id INTEGER NOT NULL,
            period_number INTEGER NOT NULL,
            amount INTEGER NOT NULL CHECK(amount >= 0),
            status TEXT NOT NULL DEFAULT 'available',
            withdrawal_id INTEGER,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            claimed_at TEXT,
            UNIQUE(investment_id, period_number),
            FOREIGN KEY (investment_id) REFERENCES investments(id),
            FOREIGN KEY (user_id) REFERENCES users(id)
        )
    `);

    db.run(`
        CREATE TABLE IF NOT EXISTS withdrawal_investments (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            withdrawal_id INTEGER NOT NULL,
            investment_id INTEGER NOT NULL UNIQUE,
            user_id INTEGER NOT NULL,
            FOREIGN KEY (withdrawal_id) REFERENCES withdrawals(id),
            FOREIGN KEY (investment_id) REFERENCES investments(id),
            FOREIGN KEY (user_id) REFERENCES users(id)
        )
    `);

    db.run(`
        CREATE INDEX IF NOT EXISTS idx_profit_periods_user_status
        ON investment_profit_periods(user_id, status)
    `);

    db.run(`
        CREATE TABLE IF NOT EXISTS wallets (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL UNIQUE,
            balance INTEGER NOT NULL DEFAULT 0 CHECK(balance >= 0),
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(id)
        )
    `);

    db.run(`
        CREATE TABLE IF NOT EXISTS wallet_ledger (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            wallet_id INTEGER NOT NULL,
            user_id INTEGER NOT NULL,
            entry_type TEXT NOT NULL,
            direction TEXT NOT NULL CHECK(direction IN ('credit', 'debit')),
            amount INTEGER NOT NULL CHECK(amount > 0),
            reference_type TEXT,
            reference_id INTEGER,
            idempotency_key TEXT UNIQUE,
            description TEXT,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (wallet_id) REFERENCES wallets(id),
            FOREIGN KEY (user_id) REFERENCES users(id)
        )
    `);

    db.run(`
        INSERT OR IGNORE INTO wallets (user_id)
        SELECT id FROM users
    `);

    db.run(`
        CREATE TABLE IF NOT EXISTS admin_actions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            entity_type TEXT NOT NULL,
            entity_id INTEGER NOT NULL,
            action TEXT NOT NULL,
            actor TEXT NOT NULL,
            payment_reference TEXT,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP
        )
    `);

    db.run(`
        CREATE TABLE IF NOT EXISTS app_settings (
            setting_key TEXT PRIMARY KEY,
            setting_value TEXT NOT NULL,
            updated_at TEXT DEFAULT CURRENT_TIMESTAMP
        )
    `);

    const defaultSettings = [
        ["min_investment", "2000"],
        ["max_investment", "1000000"],
        ["profit_rate", "0"],
        ["profit_period", "monthly"],
        ["p1_profit_rate", "0"],
        ["p2_profit_rate", "0"],
        ["p3_profit_rate", "0"],
        ["nita_name", ""],
        ["nita_account", ""],
        ["amana_name", ""],
        ["amana_account", ""],
        ["nita_enabled", "1"],
        ["amana_enabled", "1"]
    ];

    for (const [key, value] of defaultSettings) {
        db.run(
            "INSERT OR IGNORE INTO app_settings (setting_key, setting_value) VALUES (?, ?)",
            [key, value]
        );
    }


    const temporaryFile = databaseFile + ".tmp";
    fs.writeFileSync(temporaryFile, Buffer.from(db.export()));
    fs.renameSync(temporaryFile, databaseFile);

    console.log("Database connected successfully!");

    return db;
}

module.exports = startDatabase;

if (require.main === module) {
    startDatabase();
}
