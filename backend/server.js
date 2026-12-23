require("dotenv").config();

const express = require("express");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const crypto = require("crypto");const multer = require("multer");
const fs = require("fs");
const path = require("path");
const startDatabase = require("./database");

const app = express();// RECEIPT UPLOAD CONFIGURATION

const uploadDir = path.join(__dirname, "uploads", "receipts");

if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, uploadDir);
    },

    filename: (req, file, cb) => {
        const uniqueName =
            Date.now() + "-" + crypto.randomBytes(8).toString("hex");

        const extension = path.extname(file.originalname).toLowerCase();

        cb(null, uniqueName + extension);
    }
});

const uploadReceipt = multer({
    storage,
    limits: {
        fileSize: 5 * 1024 * 1024
    },
    fileFilter: (req, file, cb) => {
        const allowed = [
            "image/jpeg",
            "image/png",
            "application/pdf"
        ];

        if (!allowed.includes(file.mimetype)) {
            return cb(new Error("Ana karɓar JPG, PNG ko PDF kawai."));
        }

        cb(null, true);
    }
});

app.use(cors());
app.use(express.json());

let db;
const adminTokens = new Set();
const userTokens = new Map();

function saveDatabase() {
    const fs = require("fs");
    const path = require("path");
    const databaseFile = path.join(__dirname, "investissement.db");

    fs.writeFileSync(databaseFile, Buffer.from(db.export()));
}

function getUser(userId) {
    const statement = db.prepare(
        "SELECT id, fullname, phone, language FROM users WHERE id = ?"
    );

    statement.bind([userId]);

    let user = null;

    if (statement.step()) {
        user = statement.getAsObject();
    }

    statement.free();
    return user;
}

function requireUser(req, res, next) {
    const token = req.headers.authorization;
    const userId = token ? userTokens.get(token) : null;

    if (!userId) {
        return res.status(401).json({
            message: "Da fatan sake shiga asusunka."
        });
    }

    req.userId = userId;
    next();
}

function requireAdmin(req, res, next) {
    const token = req.headers.authorization;

    if (!token || !adminTokens.has(token)) {
        return res.status(401).json({
            message: "Ba ka da izinin shiga Admin"
        });
    }

    req.adminName = "admin";
    next();
}

// HEALTH CHECK
app.get("/", (req, res) => {
    res.json({
        message: "Bienvenue sur APP INVESTISSEMENT",
        status: "Server actif"
    });
});

// ADMIN LOGIN
app.post("/admin/login", (req, res) => {
    const { password } = req.body;

    if (!process.env.ADMIN_PASSWORD) {
        return res.status(500).json({
            message: "ADMIN_PASSWORD bai samu a .env ba"
        });
    }

    if (password !== process.env.ADMIN_PASSWORD) {
        return res.status(401).json({
            message: "Password Admin ba daidai ba"
        });
    }

    const token = crypto.randomBytes(32).toString("hex");
    adminTokens.add(token);

    res.json({
        message: "An shiga Admin cikin nasara!",
        token
    });
});

// ADMIN OVERVIEW
app.get("/admin/overview", requireAdmin, (req, res) => {
    const usersResult = db.exec(
        "SELECT COUNT(*) AS totalUsers FROM users"
    );

    const investmentsResult = db.exec(`
        SELECT
            COUNT(*) AS totalInvestments,
            COALESCE(SUM(amount), 0) AS totalCapital
        FROM investments
    `);

    res.json({
        totalUsers: usersResult[0].values[0][0],
        totalInvestments: investmentsResult[0].values[0][0],
        totalCapital: investmentsResult[0].values[0][1]
    });
});


// ADMIN SETTINGS: KARANTA SAITUNAN APP
app.get("/admin/settings", requireAdmin, (req, res) => {
    const result = db.exec(
        "SELECT setting_key, setting_value FROM app_settings"
    );

    const settings = {};

    if (result.length > 0) {
        for (const row of result[0].values) {
            settings[row[0]] = row[1];
        }
    }

    res.json({ settings });
});

// ADMIN SETTINGS: CANZA SAITUNAN APP
app.put("/admin/settings", requireAdmin, (req, res) => {
    try {
        const settings = req.body.settings;

        if (!settings || typeof settings !== "object" || Array.isArray(settings)) {
            return res.status(400).json({
                message: "Bayanan saituna ba su dace ba"
            });
        }

        const allowedKeys = [
            "min_investment",
            "max_investment",
            "profit_rate",
            "profit_period",
            "nita_name",
            "nita_account",
            "amana_name",
            "amana_account",
            "nita_enabled",
            "amana_enabled"
        ];

        for (const key of Object.keys(settings)) {
            if (!allowedKeys.includes(key)) {
                return res.status(400).json({
                    message: "Ba a yarda da wannan saitin ba: " + key
                });
            }
        }

        const current = db.exec(
            "SELECT setting_key, setting_value FROM app_settings"
        );

        const values = {};

        if (current.length > 0) {
            for (const row of current[0].values) {
                values[row[0]] = row[1];
            }
        }

        const updated = { ...values };

        for (const [key, value] of Object.entries(settings)) {
            if (["min_investment", "max_investment"].includes(key)) {
                const number = Number(value);

                if (!Number.isSafeInteger(number) || number < 1) {
                    return res.status(400).json({
                        message: "Adadin jari bai dace ba"
                    });
                }

                updated[key] = String(number);
            } else if (key === "profit_rate") {
                const rate = Number(value);

                if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
                    return res.status(400).json({
                        message: "Kason riba dole ya kasance tsakanin 0 da 100"
                    });
                }

                updated[key] = String(rate);
            } else if (key === "profit_period") {
                if (!["monthly", "quarterly", "annually"].includes(value)) {
                    return res.status(400).json({
                        message: "Lokacin riba bai dace ba"
                    });
                }

                updated[key] = value;
            } else if (["nita_enabled", "amana_enabled"].includes(key)) {
                if (!["0", "1", 0, 1].includes(value)) {
                    return res.status(400).json({
                        message: "Matsayin hanyar biya bai dace ba"
                    });
                }

                updated[key] = String(value);
            } else {
                if (typeof value !== "string" || value.length > 150) {
                    return res.status(400).json({
                        message: "Bayanan asusu ba su dace ba"
                    });
                }

                updated[key] = value.trim();
            }
        }

        if (
            Number(updated.min_investment) >
            Number(updated.max_investment)
        ) {
            return res.status(400).json({
                message: "Mafi ƙarancin jari ba zai fi mafi girman jari ba"
            });
        }

        for (const [key, value] of Object.entries(settings)) {
            db.run(`
                UPDATE app_settings
                SET setting_value = ?, updated_at = CURRENT_TIMESTAMP
                WHERE setting_key = ?
            `, [updated[key], key]);
        }

        saveDatabase();

        res.json({
            message: "An sabunta saitunan APP INVESTISSEMENT cikin nasara",
            settings: updated
        });

    } catch (error) {
        console.error("ADMIN SETTINGS ERROR:", error);

        res.status(500).json({
            message: "An samu kuskure wajen sabunta saituna"
        });
    }
});
// ADMIN USERS LIST
app.get("/admin/users", requireAdmin, (req, res) => {
    const result = db.exec(`
        SELECT
            users.id,
            users.fullname,
            users.phone,
            users.language,
            COUNT(investments.id) AS investmentCount,
            COALESCE(SUM(investments.amount), 0) AS totalInvestment
        FROM users
        LEFT JOIN investments
        ON users.id = investments.user_id
        GROUP BY users.id
        ORDER BY users.id DESC
    `);

    const users = [];

    if (result.length > 0) {
        const columns = result[0].columns;

        for (const row of result[0].values) {
            const user = {};

            columns.forEach((column, index) => {
                user[column] = row[index];
            });

            users.push(user);
        }
    }

    res.json({ users });
});

// ADMIN USER INVESTMENT HISTORY
app.get("/admin/users/:userId/investments", requireAdmin, (req, res) => {
    const userId = Number(req.params.userId);

    if (!Number.isInteger(userId) || userId <= 0) {
        return res.status(400).json({
            message: "User ID bai dace ba"
        });
    }

    if (!getUser(userId)) {
        return res.status(404).json({
            message: "Ba a sami wannan mai amfani ba"
        });
    }

    const statement = db.prepare(`
        SELECT id, amount, created_at
        FROM investments
        WHERE user_id = ?
        ORDER BY id DESC
    `);

    statement.bind([userId]);

    const investments = [];

    while (statement.step()) {
        investments.push(statement.getAsObject());
    }

    statement.free();

    res.json({ investments });
});

// REGISTER
app.post("/register", async (req, res) => {
    try {
        const { fullname, phone, password, language } = req.body;
        const referralInput = String(req.body.referralCode || "").trim().toUpperCase();

        if (!fullname || !phone || !password) {
            return res.status(400).json({
                message: "Cika dukkan bayanan da ake bukata"
            });
        }

        if (String(password).length < 8) {
            return res.status(400).json({
                message: "Password ya zama a kalla haruffa 8"
            });
        }

        // Ba wa tsoffin masu amfani lambobin gayyata
        db.run(`
            UPDATE users
            SET referral_code = 'AI' || printf('%06d', id)
            WHERE referral_code IS NULL OR referral_code = ''
        `);

        const existing = db.prepare(
            "SELECT id FROM users WHERE phone = ?"
        );
        existing.bind([String(phone).trim()]);
        const phoneExists = existing.step();
        existing.free();

        if (phoneExists) {
            return res.status(409).json({
                message: "Wannan lambar waya tana da asusu"
            });
        }

        let referrerId = null;

        if (referralInput) {
            const referralLookup = db.prepare(
                "SELECT id FROM users WHERE referral_code = ?"
            );
            referralLookup.bind([referralInput]);
            const found = referralLookup.step();
            if (found) {
                referrerId = referralLookup.getAsObject().id;
            }
            referralLookup.free();

            if (referrerId === null) {
                return res.status(400).json({
                    message: "Lambar gayyata ba daidai ba ce"
                });
            }
        }

        const hashedPassword = await bcrypt.hash(password, 10);

        let newReferralCode;
        let codeExists = true;

        while (codeExists) {
            newReferralCode = "AI" + crypto.randomBytes(5).toString("hex").toUpperCase();

            const checkCode = db.prepare(
                "SELECT id FROM users WHERE referral_code = ?"
            );
            checkCode.bind([newReferralCode]);
            codeExists = checkCode.step();
            checkCode.free();
        }

        db.run(
            `INSERT INTO users
             (fullname, phone, password, language, referral_code, referred_by)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [
                String(fullname).trim(),
                String(phone).trim(),
                hashedPassword,
                language || "ha",
                newReferralCode,
                referrerId
            ]
        );

        const newUser = db.exec("SELECT last_insert_rowid() AS id");
        const newUserId = newUser[0].values[0][0];

        db.run(
            "INSERT OR IGNORE INTO wallets (user_id, balance) VALUES (?, 0)",
            [newUserId]
        );

        saveDatabase();

        res.status(201).json({
            message: "An bude asusu cikin nasara!",
            referralCode: newReferralCode
        });

    } catch (error) {
        console.error("REGISTER ERROR:", error);

        res.status(500).json({
            message: "An samu kuskure wajen bude asusu"
        });
    }
});

// USER LOGIN
app.post("/login", async (req, res) => {
    try {
        const { phone, password } = req.body;

        if (!phone || !password) {
            return res.status(400).json({
                message: "Shigar da lambar waya da password"
            });
        }

        const statement = db.prepare(
            "SELECT * FROM users WHERE phone = ?"
        );

        statement.bind([phone]);

        let userRecord = null;

        if (statement.step()) {
            userRecord = statement.getAsObject();
        }

        statement.free();

        if (!userRecord) {
            return res.status(401).json({
                message: "Numéro de téléphone ou mot de passe incorrect."
            });
        }

        const passwordMatch = await bcrypt.compare(
            password,
            userRecord.password
        );

        if (!passwordMatch) {
            return res.status(401).json({
                message: "Numéro de téléphone ou mot de passe incorrect."
            });
        }

        const token = crypto.randomBytes(32).toString("hex");
        userTokens.set(token, userRecord.id);

        let referralCode = userRecord.referral_code;

        if (!referralCode) {
            referralCode = "AI" + crypto.randomBytes(5).toString("hex").toUpperCase();
            db.run(
                "UPDATE users SET referral_code = ? WHERE id = ?",
                [referralCode, userRecord.id]
            );
            saveDatabase();
        }

        res.json({
            token,
            message: "An shiga asusu cikin nasara!",
            user: {
                id: userRecord.id,
                fullname: userRecord.fullname,
                phone: userRecord.phone,
                language: userRecord.language,
                referralCode: referralCode
            }
        });

    } catch (error) {
        console.error("LOGIN ERROR:", error);

        res.status(500).json({
            message: "An samu kuskure wajen shiga asusu"
        });
    }
});

// ADD INVESTMENT - DEMO ONLY
app.post("/investments", (req, res) => {
    try {
        const { userId, amount } = req.body;

        const id = Number(userId);
        const value = Number(amount);

        if (!Number.isInteger(id) || id <= 0 ||
            !Number.isInteger(value) || value <= 0) {
            return res.status(400).json({
                message: "Adadin jari ko User ID bai dace ba"
            });
        }

        if (!getUser(id)) {
            return res.status(404).json({
                message: "Ba a sami mai amfani ba"
            });
        }

        db.run(
            "INSERT INTO investments (user_id, amount) VALUES (?, ?)",
            [id, value]
        );

        saveDatabase();

        res.status(201).json({
            message: "An adana jarin gwaji cikin nasara!",
            amount: value
        });

    } catch (error) {
        console.error("INVESTMENT ERROR:", error);

        res.status(500).json({
            message: "An samu kuskure wajen adana jari"
        });
    }
});

// USER INVESTMENT HISTORY
app.get("/investments/:userId", (req, res) => {
    try {
        const userId = Number(req.params.userId);
        if (!Number.isInteger(userId) || userId <= 0) {
            return res.status(400).json({
                message: "User ID bai dace ba"
            });
        }

        if (!getUser(userId)) {
            return res.status(404).json({
                message: "Ba a sami mai amfani ba"
            });
        }

        const statement = db.prepare(`
            SELECT id, amount, created_at
            FROM investments
            WHERE user_id = ?
            ORDER BY id DESC
        `);

        statement.bind([userId]);

        const investments = [];
        let total = 0;

        while (statement.step()) {
            const investment = statement.getAsObject();
            investments.push(investment);
            total += Number(investment.amount);
        }

        statement.free();

        res.json({ investments, total });

    } catch (error) {
        console.error("HISTORY ERROR:", error);

        res.status(500).json({
            message: "An samu kuskure wajen karanta tarihin jari"
        });
    }
});

// WITHDRAWAL ELIGIBILITY
app.get("/withdrawal-eligibility/:userId", (req, res) => {
  const userId = Number(req.params.userId);

  if (!Number.isInteger(userId) || userId <= 0) {
    return res.status(400).json({
      message: "ID na mai amfani ba daidai ba ne"
    });
  }

  const result = db.exec(
    `SELECT amount, created_at
     FROM investments
     WHERE user_id = ?
     ORDER BY created_at ASC`,
    [userId]
  );

  const investments = result.length
    ? result[0].values.map(row => ({
        amount: Number(row[0]),
        createdAt: row[1]
      }))
    : [];

  if (investments.length === 0) {
    return res.json({
      eligible: false,
      message: "Ba ka da jarin da aka yi rajista"
    });
  }

  const totalInvested = investments.reduce(
    (sum, item) => sum + item.amount, 0
  );

  let waitingDays = 3;

  if (totalInvested >= 100000) {
    waitingDays = 30;
  } else if (totalInvested >= 20000) {
    waitingDays = 7;
  }

  const firstDate = new Date(
    investments[0].createdAt.replace(" ", "T") + "Z"
  );

  const eligibleDate = new Date(
    firstDate.getTime() + waitingDays * 24 * 60 * 60 * 1000
  );

  const now = new Date();

  res.json({
    totalInvested,
    waitingDays,
    eligibleDate: eligibleDate.toISOString(),
    eligible: now >= eligibleDate,
    minimumWithdrawal: 1000
  });
});

console.log("WITHDRAWAL ROUTE LOADED");

// CREATE WITHDRAWAL REQUEST
app.post("/withdrawals", (req, res) => {
    try {
        const { userId, amount, method, accountNumber } = req.body;
        const id = Number(userId);
        const value = Number(amount);

        if (!Number.isInteger(id) || id <= 0 ||
            !Number.isSafeInteger(value) || value < 1000 ||
            !["mobile_money", "bank"].includes(method) ||
            typeof accountNumber !== "string" ||
            accountNumber.trim().length < 5) {
            return res.status(400).json({
                message: "Les informations de retrait sont invalides."
            });
        }

        if (!getUser(id)) {
            return res.status(404).json({
                message: "Utilisateur introuvable."
            });
        }

        const investmentQuery = db.prepare(
            "SELECT amount, created_at FROM investments WHERE user_id = ? ORDER BY created_at ASC"
        );
        investmentQuery.bind([id]);

        const investments = [];
        while (investmentQuery.step()) {
            investments.push(investmentQuery.getAsObject());
        }
        investmentQuery.free();

        if (investments.length === 0) {
            return res.status(403).json({
                message: "Aucun investissement enregistré. Retrait impossible."
            });
        }

        const totalInvested = investments.reduce(
            (sum, item) => sum + Number(item.amount), 0
        );

        let waitingDays = 3;
        if (totalInvested >= 100000) waitingDays = 30;
        else if (totalInvested >= 20000) waitingDays = 7;

        const firstDate = new Date(
            String(investments[0].created_at).replace(" ", "T") + "Z"
        );

        const eligibleDate = new Date(
            firstDate.getTime() + waitingDays * 24 * 60 * 60 * 1000
        );

        if (Number.isNaN(eligibleDate.getTime()) || new Date() < eligibleDate) {
            return res.status(403).json({
                message: "La période d'attente n'est pas encore terminée."
            });
        }

        const walletQuery = db.prepare(
            "SELECT balance FROM wallets WHERE user_id = ?"
        );
        walletQuery.bind([id]);

        let balance = 0;
        if (walletQuery.step()) {
            balance = Number(walletQuery.getAsObject().balance) || 0;
        }
        walletQuery.free();

        const pendingQuery = db.prepare(
            "SELECT COALESCE(SUM(amount), 0) AS total FROM withdrawals WHERE user_id = ? AND status IN ('pending', 'approved')"
        );
        pendingQuery.bind([id]);
        pendingQuery.step();
        const pendingAmount = Number(pendingQuery.getAsObject().total) || 0;
        pendingQuery.free();

        const availableBalance = balance - pendingAmount;

        if (availableBalance < value) {
            return res.status(403).json({
                message: "Solde insuffisant. Votre portefeuille ne contient pas assez de fonds disponibles."
            });
        }

        db.run(`
            INSERT INTO withdrawals
            (user_id, amount, method, account_number)
            VALUES (?, ?, ?, ?)
        `, [id, value, method, accountNumber.trim()]);

        const result = db.exec("SELECT last_insert_rowid() AS id");
        saveDatabase();

        return res.status(201).json({
            message: "Votre demande de retrait a été enregistrée et attend une vérification.",
            withdrawalId: result[0].values[0][0],
            status: "pending",
            demoOnly: true
        });

    } catch (error) {
        console.error("WITHDRAWAL ERROR:", error);
        return res.status(500).json({
            message: "Une erreur est survenue lors de la demande de retrait."
        });
    }
});

// USER WITHDRAWAL HISTORY
app.get("/withdrawals/:userId", (req, res) => {
    try {
        const userId = Number(req.params.userId);

        if (!Number.isInteger(userId) || userId <= 0) {
            return res.status(400).json({
                message: "User ID bai dace ba"
            });
        }

        if (!getUser(userId)) {
            return res.status(404).json({
                message: "Ba a sami mai amfani ba"
            });
        }

        const statement = db.prepare(`
            SELECT id, amount, method, account_number,
                   status, created_at, reviewed_at
            FROM withdrawals
            WHERE user_id = ?
            ORDER BY id DESC
        `);

        statement.bind([userId]);

        const withdrawals = [];

        while (statement.step()) {
            withdrawals.push(statement.getAsObject());
        }

        statement.free();

        res.json({ withdrawals, demoOnly: true });

    } catch (error) {
        console.error("USER WITHDRAWALS ERROR:", error);

        res.status(500).json({
            message: "An samu kuskure wajen karanta bukatun cire kudi"
        });
    }
});

// ADMIN: ALL WITHDRAWAL REQUESTS
app.get("/admin/withdrawals", requireAdmin, (req, res) => {
    try {
        const result = db.exec(`
            SELECT
                withdrawals.id,
                withdrawals.user_id,
                users.fullname,
                users.phone,
                withdrawals.amount,
                withdrawals.method,
                withdrawals.account_number,
                withdrawals.status,
                withdrawals.created_at,
                withdrawals.reviewed_at
            FROM withdrawals
            JOIN users ON users.id = withdrawals.user_id
            ORDER BY withdrawals.id DESC
        `);

        const withdrawals = [];

        if (result.length > 0) {
            const columns = result[0].columns;

            for (const row of result[0].values) {
                const item = {};

                columns.forEach((column, index) => {
                    item[column] = row[index];
                });

                withdrawals.push(item);
            }
        }

        res.json({ withdrawals, demoOnly: true });

    } catch (error) {
        console.error("ADMIN WITHDRAWALS ERROR:", error);

        res.status(500).json({
            message: "An samu kuskure wajen karanta bukatun cire kudi"
        });
    }
});

// ADMIN: REVIEW WITHDRAWAL
app.patch("/admin/withdrawals/:id", requireAdmin, (req, res) => {
    try {
        const withdrawalId = Number(req.params.id);
        const { status, payment_reference } = req.body;

        if (!Number.isInteger(withdrawalId) || withdrawalId <= 0) {
            return res.status(400).json({ message: "Withdrawal ID bai dace ba" });
        }

        if (!["approved", "rejected", "paid"].includes(status)) {
            return res.status(400).json({ message: "Status bai dace ba" });
        }

        if (status === "paid" &&
            (typeof payment_reference !== "string" || !payment_reference.trim())) {
            return res.status(400).json({
                message: "Shigar da payment reference kafin tabbatar da biya"
            });
        }

        const statement = db.prepare(
            "SELECT status FROM withdrawals WHERE id = ?"
        );
        statement.bind([withdrawalId]);

        let withdrawal = null;
        if (statement.step()) withdrawal = statement.getAsObject();
        statement.free();

        if (!withdrawal) {
            return res.status(404).json({ message: "Ba a sami bukatar cire kudin ba" });
        }

        const oldStatus = withdrawal.status;
        const allowed =
            (oldStatus === "pending" && ["approved", "rejected"].includes(status)) ||
            (oldStatus === "approved" && status === "paid");

        if (!allowed) {
            return res.status(409).json({
                message: "Ba za a iya canza wannan matsayin ba"
            });
        }

        if (status === "paid") {
            db.run(`
                UPDATE withdrawals
                SET status = ?, reviewed_at = CURRENT_TIMESTAMP,
                    paid_at = CURRENT_TIMESTAMP, payment_reference = ?
                WHERE id = ? AND status = 'approved'
            `, [status, payment_reference.trim(), withdrawalId]);
        } else {
            db.run(`
                UPDATE withdrawals
                SET status = ?, reviewed_at = CURRENT_TIMESTAMP
                WHERE id = ? AND status = 'pending'
            `, [status, withdrawalId]);
        }

        if (db.getRowsModified() !== 1) {
            return res.status(409).json({
                message: "An riga an canza matsayin wannan bukata"
            });
        }

        db.run(`
            INSERT INTO admin_actions
                (entity_type, entity_id, action, actor, payment_reference)
            VALUES (?, ?, ?, ?, ?)
        `, [
            "withdrawal",
            withdrawalId,
            status,
            req.adminName || "admin",
            status === "paid" ? payment_reference.trim() : null
        ]);

        saveDatabase();

        res.json({
            message: status === "approved"
                ? "An amince da bukatar cire kudi"
                : status === "paid"
                    ? "An adana tabbacin biyan kudi"
                    : "An ki amincewa da bukatar cire kudi",
            withdrawalId,
            status,
            demoOnly: true
        });

    } catch (error) {
        console.error("WITHDRAWAL REVIEW ERROR:", error);
        res.status(500).json({
            message: "An samu kuskure wajen duba bukatar cire kudi"
        });
    }
});


// ADMIN: APPROVE OR REJECT DEPOSIT
app.patch("/admin/deposits/:id", requireAdmin, (req, res) => {
    try {
        const depositId = Number(req.params.id);
        const { status } = req.body;

        if (!Number.isInteger(depositId) || depositId <= 0) {
            return res.status(400).json({
                message: "Deposit ID bai dace ba"
            });
        }

        if (!["approved", "rejected"].includes(status)) {
            return res.status(400).json({
                message: "Status bai dace ba"
            });
        }

        const statement = db.prepare(
            "SELECT status FROM deposits WHERE id = ?"
        );

        statement.bind([depositId]);
        let deposit = null;

        if (statement.step()) {
            deposit = statement.getAsObject();
        }

        statement.free();

        if (!deposit) {
            return res.status(404).json({
                message: "Ba a sami bukatar dépôt ba"
            });
        }

        if (deposit.status !== "pending") {
            return res.status(409).json({
                message: "An riga an duba wannan bukatar"
            });
        }

        db.run(`
            UPDATE deposits
            SET status = ?, reviewed_at = CURRENT_TIMESTAMP
            WHERE id = ?
        `, [status, depositId]);

        saveDatabase();

        res.json({
            message: status === "approved"
                ? "An amince da bukatar dépôt"
                : "An ki amincewa da bukatar dépôt",
            depositId,
            status,
            demoOnly: true,
            walletCredited: false
        });

    } catch (error) {
        console.error("DEPOSIT REVIEW ERROR:", error);
        res.status(500).json({
            message: "An samu kuskure wajen duba bukatar dépôt"
        });
    }
});


// ADMIN: ALL DEPOSIT REQUESTS
app.get("/admin/deposits", requireAdmin, (req, res) => {
    try {
        const result = db.exec(`
            SELECT
                deposits.id,
                deposits.user_id,
                users.fullname,
                users.phone,
                deposits.amount,
                deposits.method,
                deposits.status,
                deposits.receipt_path,
                deposits.created_at,
                deposits.reviewed_at
            FROM deposits
            JOIN users ON users.id = deposits.user_id
            ORDER BY deposits.id DESC
        `);

        const deposits = [];

        if (result.length > 0) {
            const columns = result[0].columns;

            for (const row of result[0].values) {
                const item = {};
                columns.forEach((column, index) => {
                    item[column] = row[index];
                });
                deposits.push(item);
            }
        }

        res.json({ deposits, demoOnly: true });
    } catch (error) {
        console.error("ADMIN DEPOSITS ERROR:", error);
        res.status(500).json({
            message: "An samu kuskure wajen karanta bukatun dépôt"
        });
    }
});


// ADMIN: VIEW DEPOSIT RECEIPT SECURELY
app.get("/admin/deposits/:id/receipt", requireAdmin, (req, res) => {
    try {
        const depositId = Number(req.params.id);

        if (!Number.isInteger(depositId) || depositId <= 0) {
            return res.status(400).json({
                message: "Deposit ID bai dace ba"
            });
        }

        const statement = db.prepare(
            "SELECT receipt_path FROM deposits WHERE id = ?"
        );

        statement.bind([depositId]);

        let deposit = null;

        if (statement.step()) {
            deposit = statement.getAsObject();
        }

        statement.free();

        if (!deposit || !deposit.receipt_path) {
            return res.status(404).json({
                message: "Ba a sami rasit ba"
            });
        }

        const receiptsDirectory = path.resolve(uploadDir);
        const filePath = path.resolve(__dirname, deposit.receipt_path);

        if (!filePath.startsWith(receiptsDirectory + path.sep)) {
            return res.status(403).json({
                message: "Ba a yarda da wannan hanyar fayil ba"
            });
        }

        if (!fs.existsSync(filePath)) {
            return res.status(404).json({
                message: "Fayil ɗin rasit bai wanzu ba"
            });
        }

        res.sendFile(filePath);

    } catch (error) {
        console.error("ADMIN RECEIPT VIEW ERROR:", error);
        res.status(500).json({
            message: "An samu kuskure wajen buɗe rasit"
        });
    }
});

// DEPOSIT ROUTES

app.post("/deposits", (req, res) => {
    try {
        const { userId, amount, method } = req.body;

        const id = Number(userId);
        const value = Number(amount);
        const paymentMethod = String(method || "").toLowerCase();

        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).json({ message: "User ID bai dace ba" });
        }

        if (!Number.isInteger(value) || value < 1000 || value > 1000000) {
            return res.status(400).json({
                message: "Adadin kudin dole ya kasance tsakanin 1,000 da 1,000,000 FCFA"
            });
        }

        if (!["nita", "amana"].includes(paymentMethod)) {
            return res.status(400).json({
                message: "Hanyar biyan kudi ba ta dace ba"
            });
        }

        const userCheck = db.exec(
            "SELECT id FROM users WHERE id = " + id
        );

        if (!userCheck.length || !userCheck[0].values.length) {
            return res.status(404).json({ message: "Ba a sami mai amfani ba" });
        }

        db.run(
            "INSERT INTO deposits (user_id, amount, method) VALUES (?, ?, ?)",
            [id, value, paymentMethod]
        );

        const result = db.exec("SELECT last_insert_rowid() AS id");
        const depositId = result[0].values[0][0];

        saveDatabase();

        res.status(201).json({
            message: "An karbi bukatar saka kudi",
            depositId,
            amount: value,
            method: paymentMethod,
            status: "pending"
        });

    } catch (error) {
        console.error("DEPOSIT ERROR:", error);
        res.status(500).json({ message: "An samu kuskure wajen aika bukatar" });
    }
});


app.get("/test-receipt-route", (req, res) => {
    res.json({
        message: "RECEIPT ROUTE SERVER IS ACTIVE"
    });
});

app.post("/deposits/:depositId/receipt", (req, res) => {
    console.log("UPLOAD RECEIPT ROUTE HIT:", req.params.depositId);
    uploadReceipt.single("receipt")(req, res, (uploadError) => {
        if (uploadError) {
            return res.status(400).json({
                message: uploadError.message || "An kasa karbar reçu."
            });
        }

        try {
            const depositId = Number(req.params.depositId);
            const userId = Number(req.body?.userId);

            if (!Number.isInteger(depositId) || depositId <= 0 ||
                !Number.isInteger(userId) || userId <= 0) {
                if (req.file) fs.unlinkSync(req.file.path);
                return res.status(400).json({
                    message: "Deposit ID ko User ID bai dace ba."
                });
            }

            if (!req.file) {
                return res.status(400).json({
                    message: "Da fatan zaɓi hoton reçu ko PDF."
                });
            }

            const check = db.prepare(
                "SELECT id FROM deposits WHERE id = ? AND user_id = ? AND status = 'pending'"
            );

            check.bind([depositId, userId]);
            const exists = check.step();
            check.free();

            if (!exists) {
                fs.unlinkSync(req.file.path);
                return res.status(404).json({
                    message: "Ba a sami buƙatar dépôt mai jiran dubawa ba."
                });
            }

            const receiptPath = path.relative(__dirname, req.file.path);

            db.run(
                "UPDATE deposits SET receipt_path = ? WHERE id = ? AND user_id = ?",
                [receiptPath, depositId, userId]
            );

            saveDatabase();

            res.json({
                message: "An aika reçu cikin nasara. Ana jiran Admin ya duba.",
                depositId,
                status: "pending"
            });

        } catch (error) {
            if (req.file && fs.existsSync(req.file.path)) {
                fs.unlinkSync(req.file.path);
            }

            console.error("RECEIPT UPLOAD ERROR:", error);
            res.status(500).json({
                message: "An samu matsala wajen adana reçu."
            });
        }
    });
});

app.get("/deposits/:userId", (req, res) => {
    try {
        const userId = Number(req.params.userId);

        if (!Number.isInteger(userId) || userId <= 0) {
            return res.status(400).json({ message: "User ID bai dace ba" });
        }

        const statement = db.prepare(
            "SELECT id, amount, method, status, created_at FROM deposits WHERE user_id = ? ORDER BY id DESC"
        );

        statement.bind([userId]);

        const deposits = [];

        while (statement.step()) {
            deposits.push(statement.getAsObject());
        }

        statement.free();

        res.json({ deposits });

    } catch (error) {
        console.error("DEPOSIT HISTORY ERROR:", error);
        res.status(500).json({ message: "An samu kuskure wajen duba tarihin" });
    }
});

// USER WALLET - READ ONLY
app.get("/wallet", requireUser, (req, res) => {
    try {
        const walletStatement = db.prepare(
            "SELECT id, balance FROM wallets WHERE user_id = ?"
        );

        walletStatement.bind([req.userId]);

        let wallet = null;
        if (walletStatement.step()) {
            wallet = walletStatement.getAsObject();
        }
        walletStatement.free();

        if (!wallet) {
            return res.status(404).json({
                message: "Ba a samu Wallet na wannan asusu ba."
            });
        }

        const totalsStatement = db.prepare(
            `SELECT
                COALESCE(SUM(CASE WHEN direction = 'credit' THEN amount ELSE 0 END), 0) AS total_credits,
                COALESCE(SUM(CASE WHEN direction = 'debit' THEN amount ELSE 0 END), 0) AS total_debits
             FROM wallet_ledger
             WHERE user_id = ?`
        );

        totalsStatement.bind([req.userId]);
        totalsStatement.step();
        const totals = totalsStatement.getAsObject();
        totalsStatement.free();

        const historyStatement = db.prepare(
            `SELECT entry_type, direction, amount, reference_type,
                    reference_id, description, created_at
             FROM wallet_ledger
             WHERE user_id = ?
             ORDER BY id DESC
             LIMIT 50`
        );

        historyStatement.bind([req.userId]);
        const history = [];

        while (historyStatement.step()) {
            history.push(historyStatement.getAsObject());
        }
        historyStatement.free();

        res.json({
            wallet,
            totalCredits: totals.total_credits,
            totalDebits: totals.total_debits,
            history
        });

    } catch (error) {
        console.error("WALLET ERROR:", error);
        res.status(500).json({
            message: "An samu matsala wajen duba Wallet."
        });
    }
});

// JSON ERROR HANDLER
app.use((error, req, res, next) => {
    console.error("SERVER ERROR:", error);

    res.status(500).json({
        message: "An samu kuskure a server"
    });
});

// START SERVER
async function startServer() {
    try {
        db = await startDatabase();

        app.listen(process.env.PORT || 3000, "0.0.0.0", () => {
            console.log(`APP INVESTISSEMENT running on port ${process.env.PORT || 3000}`);
        });

    } catch (error) {
        console.error("SERVER START ERROR:", error);
        process.exit(1);
    }
}

startServer();
