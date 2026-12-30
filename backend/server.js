require("dotenv").config();

const express = require("express");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const crypto = require("crypto");const multer = require("multer");
const fs = require("fs");
const path = require("path");
const startDatabase = require("./database");

const app = express();

// SECURITY HEADERS
app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "no-referrer");
    next();
});
// RECEIPT UPLOAD CONFIGURATION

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

        cb(null, uniqueName);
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
            return cb(new Error("Seuls les fichiers JPG, PNG ou PDF sont acceptés."));
        }

        cb(null, true);
    }
});

function detectReceiptType(filePath) {
    const buffer = fs.readFileSync(filePath);

    if (
        buffer.length >= 3 &&
        buffer[0] === 0xFF &&
        buffer[1] === 0xD8 &&
        buffer[2] === 0xFF
    ) {
        return { extension: ".jpg" };
    }

    if (
        buffer.length >= 8 &&
        buffer.subarray(0, 8).equals(
            Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])
        )
    ) {
        return { extension: ".png" };
    }

    if (buffer.length >= 5 && buffer.subarray(0, 5).toString() === "%PDF-") {
        return { extension: ".pdf" };
    }

    return null;
}

app.use((req, res, next) => {
    console.log(
        "INCOMING REQUEST:",
        req.method,
        req.path,
        "ORIGIN:",
        req.headers.origin || "none"
    );
    next();
});

const allowedOrigins = new Set([
    "https://app-investissement-web.onrender.com",
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "https://localhost",
    "http://localhost",
    "capacitor://localhost"
]);

app.use(cors({
    origin: (origin, callback) => {
        // Buƙatun native da curl ba su da Origin.
        if (!origin || allowedOrigins.has(origin)) {
            return callback(null, true);
        }

        return callback(new Error("Origine non autorisée par CORS."));
    },
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    optionsSuccessStatus: 204
}));
app.use(express.json());


let db;
const adminTokens = new Map();
const userTokens = new Map();
const adminLoginAttempts = new Map();
const registrationAttempts = new Map();
const loginAttempts = new Map();

const ADMIN_MAX_ATTEMPTS = 5;
const ADMIN_LOCK_TIME = 15 * 60 * 1000;
const REGISTER_MAX_ATTEMPTS = 10;
const REGISTER_WINDOW = 15 * 60 * 1000;

function saveDatabase() {
    const fs = require("fs");
    const path = require("path");
    const databaseFile = path.join(__dirname, "investissement.db");
    const temporaryFile = databaseFile + ".tmp";

    try {
        fs.writeFileSync(temporaryFile, Buffer.from(db.export()));
        fs.renameSync(temporaryFile, databaseFile);
    } catch (error) {
        if (fs.existsSync(temporaryFile)) {
            fs.unlinkSync(temporaryFile);
        }
        throw error;
    }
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

app.post("/logout", (req, res) => {
    const token = req.headers.authorization;

    if (token) {
        userTokens.delete(token);
    }

    return res.json({
        message: "Déconnexion réussie."
    });
});

function requireUser(req, res, next) {
    const token = req.headers.authorization;
    const session = token ? userTokens.get(token) : null;

    if (!session || Date.now() >= session.expiresAt) {
        if (token) userTokens.delete(token);
        return res.status(401).json({
            message: "Zaman shiga ya ƙare. Ka sake shiga asusunka."
        });
    }

    req.userId = session.userId;
    next();
}

function requireAdmin(req, res, next) {
    const token = req.headers.authorization;
    const expiresAt = token ? adminTokens.get(token) : null;

    if (!expiresAt || Date.now() >= expiresAt) {
        if (token) adminTokens.delete(token);
        return res.status(401).json({
            message: "Zaman Admin ya ƙare. Ka sake shiga."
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
    const clientKey = req.ip || "unknown";
    const now = Date.now();

    const attempts = adminLoginAttempts.get(clientKey);

    if (attempts && attempts.lockedUntil > now) {
        return res.status(429).json({
            message: "An kulle kokarin shiga. Ka jira minti 15."
        });
    }

    if (attempts && attempts.lockedUntil && attempts.lockedUntil <= now) {
        adminLoginAttempts.delete(clientKey);
    }

    if (!process.env.ADMIN_PASSWORD) {
        return res.status(500).json({
            message: "ADMIN_PASSWORD bai samu a .env ba"
        });
    }

    const suppliedPasswordHash = crypto
        .createHash("sha256")
        .update(typeof password === "string" ? password : "")
        .digest();

    const configuredPasswordHash = crypto
        .createHash("sha256")
        .update(process.env.ADMIN_PASSWORD)
        .digest();

    const passwordIsValid =
        typeof password === "string" &&
        crypto.timingSafeEqual(
            suppliedPasswordHash,
            configuredPasswordHash
        );

    if (!passwordIsValid) {
        const current = adminLoginAttempts.get(clientKey) || {
            count: 0,
            lockedUntil: 0
        };

        current.count += 1;

        if (current.count >= ADMIN_MAX_ATTEMPTS) {
            current.lockedUntil = now + ADMIN_LOCK_TIME;
        }

        adminLoginAttempts.set(clientKey, current);

        return res.status(
            current.lockedUntil > now ? 429 : 401
        ).json({
            message: current.lockedUntil > now
                ? "An kulle kokarin shiga. Ka jira minti 15."
                : "Password Admin ba daidai ba"
        });
    }

    adminLoginAttempts.delete(clientKey);

    const token = crypto.randomBytes(32).toString("hex");
    adminTokens.set(token, Date.now() + (2 * 60 * 60 * 1000));

    res.json({
        message: "Connexion administrateur réussie !",
        token
    });
});

app.post("/admin/logout", (req, res) => {
    const token = req.headers.authorization;

    if (!token || !adminTokens.has(token)) {
        return res.status(401).json({
            message: "Session administrateur invalide ou expirée."
        });
    }

    adminTokens.delete(token);

    return res.json({
        message: "Déconnexion administrateur réussie."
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

// PUBLIC INVESTMENT RATES: show admin-configured rates to users
app.get("/investment-rates", (req, res) => {
    try {
        const result = db.exec(
            "SELECT setting_key, setting_value FROM app_settings WHERE setting_key IN ('p1_profit_rate', 'p2_profit_rate', 'p3_profit_rate')"
        );
        const rates = {
            p1_profit_rate: "0",
            p2_profit_rate: "0",
            p3_profit_rate: "0"
        };
        if (result.length > 0) {
            for (const row of result[0].values) {
                rates[row[0]] = row[1];
            }
        }
        res.json({ rates, profitUnit: "per_completed_week", demoOnly: true });
    } catch (error) {
        console.error("PUBLIC INVESTMENT RATES ERROR:", error);
        res.status(500).json({
            message: "Impossible de charger les taux d'investissement."
        });
    }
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
            "p1_profit_rate", "p2_profit_rate", "p3_profit_rate",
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
            } else if (["p1_profit_rate", "p2_profit_rate", "p3_profit_rate"].includes(key)) {
                const rate = Number(value);
                if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
                    return res.status(400).json({
                        message: "Le taux hebdomadaire doit être compris entre 0 et 100."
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
                message: "Le montant minimum ne peut pas dépasser le montant maximum."
            });
        }

        let transactionStarted = false;

        try {
            db.run("BEGIN IMMEDIATE TRANSACTION");
            transactionStarted = true;

            for (const [key, value] of Object.entries(settings)) {
                db.run(`
                    UPDATE app_settings
                    SET setting_value = ?, updated_at = CURRENT_TIMESTAMP
                    WHERE setting_key = ?
                `, [updated[key], key]);

                if (db.getRowsModified() !== 1) {
                    throw new Error("Setting not found: " + key);
                }
            }

            db.run("COMMIT");
            transactionStarted = false;

            saveDatabase();
        } catch (error) {
            if (transactionStarted) {
                db.run("ROLLBACK");
            }
            throw error;
        }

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
        const clientKey = req.ip || "unknown";
        const now = Date.now();
        const attempts = registrationAttempts.get(clientKey);

        if (attempts && now - attempts.startedAt < REGISTER_WINDOW &&
            attempts.count >= REGISTER_MAX_ATTEMPTS) {
            return res.status(429).json({
                message: "An kai iyakar rajista. Ka sake gwadawa daga baya."
            });
        }

        if (!attempts || now - attempts.startedAt >= REGISTER_WINDOW) {
            registrationAttempts.set(clientKey, {
                count: 1,
                startedAt: now
            });
        } else {
            attempts.count += 1;
        }

        const { fullname, phone, password, language } = req.body;
        const referralInput = String(req.body.referralCode || "").trim().toUpperCase();

        if (!fullname || !phone || !password) {
            return res.status(400).json({
                message: "Cika dukkan bayanan da ake bukata"
            });
        }

        if (
            typeof fullname !== "string" ||
            fullname.trim().length < 2 ||
            fullname.trim().length > 80
        ) {
            return res.status(400).json({
                message: "Sunan mai amfani ya kasance tsakanin haruffa 2 zuwa 80."
            });
        }

        if (
            typeof phone !== "string" ||
            phone.trim().length < 6 ||
            phone.trim().length > 20
        ) {
            return res.status(400).json({
                message: "Lambar waya ba ta da inganci."
            });
        }

        if (
            typeof password !== "string" ||
            password.length < 8 ||
            password.length > 72
        ) {
            return res.status(400).json({
                message: "Password ya kasance tsakanin haruffa 8 zuwa 72."
            });
        }

        const allowedLanguages = ["ha", "fr", "ar"];
        const selectedLanguage = allowedLanguages.includes(language)
            ? language
            : "fr";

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
                    message: "Le code de parrainage est invalide."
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
                selectedLanguage,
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
        const phone = String(req.body?.phone || "").trim();
        const password = req.body?.password;

        if (!phone || typeof password !== "string" || !password) {
            return res.status(400).json({
                message: "Shigar da lambar waya da password"
            });
        }

        const clientKey = (req.ip || "unknown") + ":" + phone;
        const now = Date.now();
        const windowMs = 15 * 60 * 1000;
        const maxAttempts = 5;

        let attempt = loginAttempts.get(clientKey);

        if (attempt && now - attempt.startedAt >= windowMs) {
            loginAttempts.delete(clientKey);
            attempt = null;
        }

        if (attempt && attempt.count >= maxAttempts) {
            return res.status(429).json({
                message: "An dakatar da ƙoƙarin shiga na ɗan lokaci. Ka sake gwadawa bayan minti 15."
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

        let passwordMatch = false;

        if (userRecord) {
            passwordMatch = await bcrypt.compare(
                password,
                userRecord.password
            );
        }

        if (!userRecord || !passwordMatch) {
            if (!attempt) {
                attempt = { count: 0, startedAt: now };
            }
            attempt.count += 1;
            loginAttempts.set(clientKey, attempt);

            return res.status(401).json({
                message: "Numéro de téléphone ou mot de passe incorrect."
            });
        }

        loginAttempts.delete(clientKey);

        const token = crypto.randomBytes(32).toString("hex");
        userTokens.set(token, {
            userId: userRecord.id,
            expiresAt: Date.now() + (24 * 60 * 60 * 1000)
        });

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
            message: "Connexion réussie !",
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


function readInvestmentSetting(key, fallback) {
    const st = db.prepare(
        "SELECT setting_value FROM app_settings WHERE setting_key = ?"
    );
    st.bind([key]);
    let value = fallback;
    if (st.step()) value = st.getAsObject().setting_value;
    st.free();
    return value;
}


// Calculate when investment principal becomes withdrawable.
// P1: 21 days, P2: 42 days, P3: 2 calendar months.
function calculatePrincipalUnlockAt(tier, createdAt) {
    const raw = String(createdAt || "");
    const created = new Date(
        raw.includes("T") ? raw : raw.replace(" ", "T") + "Z"
    );

    if (Number.isNaN(created.getTime())) return null;

    if (tier === "P1") {
        created.setUTCDate(created.getUTCDate() + 21);
    } else if (tier === "P2") {
        created.setUTCDate(created.getUTCDate() + 42);
    } else if (tier === "P3") {
        const day = created.getUTCDate();
        const targetMonth = created.getUTCMonth() + 2;
        const targetYear = created.getUTCFullYear() +
            Math.floor(targetMonth / 12);
        const month = targetMonth % 12;
        const lastDay = new Date(
            Date.UTC(targetYear, month + 1, 0)
        ).getUTCDate();

        created.setUTCFullYear(targetYear, month, Math.min(day, lastDay));
    } else {
        return null;
    }

    return created.toISOString();
}

// CREATE INVESTMENT
app.post("/investments", requireUser, (req, res) => {
    let transactionStarted = false;

    try {
        const userId = Number(req.userId);
        const amount = Number(req.body.amount);

        if (!Number.isSafeInteger(amount) || amount <= 0) {
            return res.status(400).json({
                message: "Montant invalide."
            });
        }

        const min = Number(readInvestmentSetting("min_investment", "2000"));
        const max = Math.min(1000000,
            Number(readInvestmentSetting("max_investment", "1000000"))
        );

        const allowedAmounts = new Set([
            2000, 5000, 10000, 20000, 50000, 70000, 80000, 100000,
            100001, 150000, 200000, 250000, 300000, 350000, 400000, 500000,
            500001, 600000, 700000, 750000, 800000, 850000, 900000, 1000000
        ]);

        if (amount < min || amount > max || !allowedAmounts.has(amount)) {
            return res.status(400).json({
                message: "Da fatan zaɓi ɗaya daga cikin adadin jarin da aka amince da su."
            });
        }

        const walletQuery = db.prepare(
            "SELECT id, balance FROM wallets WHERE user_id = ?"
        );
        walletQuery.bind([userId]);

        let wallet = null;
        if (walletQuery.step()) wallet = walletQuery.getAsObject();
        walletQuery.free();

        if (!wallet) {
            return res.status(404).json({
                message: "Wallet introuvable."
            });
        }

        if (wallet.balance < amount) {
            return res.status(400).json({
                message: "Kuɗin Wallet bai isa ba. Da fatan ka ƙara kuɗi kafin saka jari."
            });
        }

        let tier, durationDays, rateKey;

        if (amount <= 100000) {
            tier = "P1";
            durationDays = 7;
            rateKey = "p1_profit_rate";
        } else if (amount <= 500000) {
            tier = "P2";
            durationDays = 14;
            rateKey = "p2_profit_rate";
        } else {
            tier = "P3";
            durationDays = 30;
            rateKey = "p3_profit_rate";
        }

        const weeklyRate = Number(readInvestmentSetting(rateKey, "0"));

        if (!Number.isFinite(weeklyRate) || weeklyRate < 0 || weeklyRate > 100) {
            return res.status(500).json({
                message: "Le taux de profit configuré est invalide."
            });
        }

        const now = new Date();
        const maturityDate = new Date(
            now.getTime() + durationDays * 24 * 60 * 60 * 1000
        ).toISOString();

        const principalUnlockAt = calculatePrincipalUnlockAt(
            tier,
            now.toISOString()
        );

        db.run("BEGIN TRANSACTION");
        transactionStarted = true;

        db.run(
            "UPDATE wallets SET balance = balance - ? WHERE user_id = ? AND balance >= ?",
            [amount, userId, amount]
        );

        if (db.getRowsModified() !== 1) {
            throw new Error("WALLET_BALANCE_CHANGED");
        }

        db.run(`
            INSERT INTO investments
            (user_id, amount, tier, duration_days, weekly_profit_rate,
             maturity_date, principal_unlock_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        `, [
            userId, amount, tier, durationDays,
            weeklyRate, maturityDate, principalUnlockAt
        ]);

        const investmentResult = db.exec(
            "SELECT last_insert_rowid() AS id"
        );
        const investmentId = investmentResult[0].values[0][0];

        db.run(`
            INSERT INTO wallet_ledger
            (wallet_id, user_id, entry_type, direction, amount,
             reference_type, reference_id, idempotency_key, description)
            VALUES (?, ?, 'investment', 'debit', ?, 'investment', ?, ?, ?)
        `, [
            wallet.id,
            userId,
            amount,
            investmentId,
            `investment:${investmentId}:debit`,
            "Kuɗin saka jari"
        ]);

        db.run("COMMIT");
        transactionStarted = false;
        saveDatabase();

        res.status(201).json({
            message: "Investissement enregistré avec succès.",
            amount,
            tier,
            durationDays,
            weeklyProfitRate: weeklyRate,
            expectedWeeklyProfit: Math.round(amount * weeklyRate / 100),
            maturityDate,
            principalUnlockAt,
            walletBalance: wallet.balance - amount,
            demoOnly: true
        });

    } catch (error) {
        if (transactionStarted) {
            try { db.run("ROLLBACK"); } catch (_) {}
        }

        console.error("CREATE INVESTMENT ERROR:", error);

        res.status(error.message === "WALLET_BALANCE_CHANGED" ? 400 : 500).json({
            message: error.message === "WALLET_BALANCE_CHANGED"
                ? "Kuɗin Wallet bai isa ba."
                : "Erreur lors de la création de l'investissement."
        });
    }
});

// INVESTMENT HISTORY + WEEKLY SIMULATED PROFIT ACCRUAL
app.get("/investments/:userId", requireUser, (req, res) => {
    try {
        const userId = Number(req.userId);

        if (!Number.isInteger(userId) || userId <= 0 || !getUser(userId)) {
            return res.status(404).json({ message: "Utilisateur introuvable." });
        }

        const st = db.prepare(`
            SELECT id, amount, created_at, tier, duration_days,
                   weekly_profit_rate, maturity_date, principal_withdrawn_at,
                   principal_withdrawal_id, principal_unlock_at
            FROM investments
            WHERE user_id = ?
            ORDER BY id DESC
        `);
        st.bind([userId]);

        const investments = [];
        while (st.step()) investments.push(st.getAsObject());
        st.free();

        for (const inv of investments) {
            if (!inv.principal_unlock_at && inv.tier) {
                inv.principal_unlock_at = calculatePrincipalUnlockAt(
                    inv.tier,
                    inv.created_at
                );
            }
        }

        const weekMs = 7 * 24 * 60 * 60 * 1000;
        const now = Date.now();

        for (const inv of investments) {
            // Old investments without tier data remain unchanged.
            if (!inv.tier || inv.weekly_profit_rate === null ||
                inv.weekly_profit_rate === undefined || inv.principal_withdrawn_at || inv.principal_withdrawal_id) {
                continue;
            }

            const rawDate = String(inv.created_at || "");
            const createdDate = new Date(
                rawDate.includes("T") ? rawDate : rawDate.replace(" ", "T") + "Z"
            );

            if (Number.isNaN(createdDate.getTime())) continue;

            const completedWeeks = Math.floor((now - createdDate.getTime()) / weekMs);
            const weeklyAmount = Math.round(
                Number(inv.amount) * Number(inv.weekly_profit_rate) / 100
            );

            for (let period = 1; period <= completedWeeks; period++) {
                db.run(`
                    INSERT OR IGNORE INTO investment_profit_periods
                    (investment_id, user_id, period_number, amount, status)
                    VALUES (?, ?, ?, ?, 'available')
                `, [inv.id, userId, period, weeklyAmount]);
            }
        }

        const profitStatement = db.prepare(`
            SELECT id, investment_id, period_number, amount, status, created_at
            FROM investment_profit_periods
            WHERE user_id = ?
            ORDER BY id DESC
        `);
        profitStatement.bind([userId]);

        const profitHistory = [];
        let availableProfit = 0;

        while (profitStatement.step()) {
            const item = profitStatement.getAsObject();
            profitHistory.push(item);
            if (item.status === "available") {
                availableProfit += Number(item.amount);
            }
        }
        profitStatement.free();

        saveDatabase();

        const total = investments.reduce(
            (sum, item) => sum + Number(item.amount), 0
        );

        res.json({
            investments,
            total,
            availableProfit,
            profitHistory,
            demoOnly: true
        });
    } catch (error) {
        console.error("INVESTMENT HISTORY ERROR:", error);
        res.status(500).json({
            message: "Erreur lors du chargement de l'historique."
        });
    }
});

app.get("/withdrawal-eligibility/:userId", requireUser, (req, res) => {
  const userId = Number(req.userId);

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

// REQUEST WEEKLY PROFIT WITHDRAWAL (DEMO ONLY)
app.post("/profit-withdrawals", requireUser, (req, res) => {
    try {
        const userId = Number(req.userId);
        const method = req.body.method;
        const accountNumber = String(req.body.accountNumber || "").trim();

        if (!Number.isInteger(userId) || userId <= 0 || !getUser(userId)) {
            return res.status(404).json({ message: "Utilisateur introuvable." });
        }

        if (!["mobile_money", "bank"].includes(method) || accountNumber.length < 5) {
            return res.status(400).json({ message: "Informations de retrait invalides." });
        }

        const profitRows = db.exec(`
            SELECT COALESCE(SUM(amount), 0)
            FROM investment_profit_periods
            WHERE user_id = ${userId} AND status = 'available'
        `);

        const amount = Number(profitRows[0].values[0][0] || 0);

        if (!Number.isSafeInteger(amount) || amount <= 0) {
            return res.status(400).json({
                message: "Aucun profit hebdomadaire disponible."
            });
        }

        db.run("BEGIN TRANSACTION");

        db.run(`
            INSERT INTO withdrawals
            (user_id, amount, method, account_number, status, withdrawal_type)
            VALUES (?, ?, ?, ?, 'pending', 'profit')
        `, [userId, amount, method, accountNumber]);

        const withdrawalId = db.exec(
            "SELECT last_insert_rowid()"
        )[0].values[0][0];

        db.run(`
            UPDATE investment_profit_periods
            SET status = 'pending', withdrawal_id = ?
            WHERE user_id = ? AND status = 'available'
        `, [withdrawalId, userId]);

        db.run("COMMIT");
        saveDatabase();

        res.status(201).json({
            message: "Demande de retrait du profit enregistrée.",
            withdrawalId,
            amount,
            status: "pending",
            demoOnly: true
        });
    } catch (error) {
        try { db.run("ROLLBACK"); } catch (_) {}
        console.error("PROFIT WITHDRAWAL ERROR:", error);
        res.status(500).json({
            message: "Erreur lors de la demande de retrait."
        });
    }
});


// REQUEST MATURED PRINCIPAL + UNCLAIMED PROFITS (DEMO ONLY)
app.post("/principal-withdrawals", requireUser, (req, res) => {
    try {
        const userId = Number(req.userId);
        const method = req.body.method;
        const accountNumber = String(req.body.accountNumber || "").trim();

        if (!Number.isInteger(userId) || userId <= 0 || !getUser(userId)) {
            return res.status(404).json({ message: "Utilisateur introuvable." });
        }

        if (!["mobile_money", "bank"].includes(method) || accountNumber.length < 5) {
            return res.status(400).json({ message: "Informations de retrait invalides." });
        }

        const now = new Date();
        const nowIso = now.toISOString();
        const weekMs = 7 * 24 * 60 * 60 * 1000;

        const query = db.prepare(`
            SELECT id, amount, created_at, tier, weekly_profit_rate,
                   maturity_date, principal_withdrawn_at, principal_withdrawal_id,
                   principal_unlock_at
            FROM investments
            WHERE user_id = ?
              AND tier IS NOT NULL
              AND maturity_date IS NOT NULL
              AND principal_withdrawn_at IS NULL
              AND principal_withdrawal_id IS NULL
            ORDER BY id ASC
        `);
        query.bind([userId]);

        const eligible = [];
        while (query.step()) {
            const inv = query.getAsObject();
            const unlockAt = inv.principal_unlock_at ||
                calculatePrincipalUnlockAt(inv.tier, inv.created_at);
            const unlockDate = unlockAt ? new Date(unlockAt) : null;

            if (
                unlockDate &&
                !Number.isNaN(unlockDate.getTime()) &&
                unlockDate <= now
            ) {
                eligible.push(inv);
            }
        }
        query.free();

        if (eligible.length === 0) {
            return res.status(400).json({
                message: "Aucun investissement P1/P2/P3 n'a atteint sa date de déblocage du capital."
            });
        }

        db.run("BEGIN TRANSACTION");

        let totalAmount = 0;

        for (const inv of eligible) {
            const createdRaw = String(inv.created_at || "");
            const created = new Date(
                createdRaw.includes("T") ? createdRaw : createdRaw.replace(" ", "T") + "Z"
            );

            if (Number.isNaN(created.getTime())) {
                throw new Error("Date d'investissement invalide.");
            }

            const completedWeeks = Math.floor((now.getTime() - created.getTime()) / weekMs);
            const weeklyAmount = Math.round(
                Number(inv.amount) * Number(inv.weekly_profit_rate || 0) / 100
            );

            for (let period = 1; period <= completedWeeks; period++) {
                db.run(`
                    INSERT OR IGNORE INTO investment_profit_periods
                    (investment_id, user_id, period_number, amount, status)
                    VALUES (?, ?, ?, ?, 'available')
                `, [inv.id, userId, period, weeklyAmount]);
            }

            const pending = db.exec(`
                SELECT COUNT(*) FROM investment_profit_periods
                WHERE investment_id = ${Number(inv.id)}
                  AND status = 'pending'
            `)[0].values[0][0];

            if (Number(pending) > 0) {
                throw new Error("Akwai buƙatar cire riba da ke jiran amincewar admin. Jira a kammala ta kafin cire babban jari.");
            }

            const profits = db.exec(`
                SELECT COALESCE(SUM(amount), 0)
                FROM investment_profit_periods
                WHERE investment_id = ${Number(inv.id)}
                  AND status = 'available'
            `)[0].values[0][0];

            totalAmount += Number(inv.amount) + Number(profits);
        }

        if (!Number.isSafeInteger(totalAmount) || totalAmount <= 0) {
            throw new Error("Montant de retrait invalide.");
        }

        db.run(`
            INSERT INTO withdrawals
            (user_id, amount, method, account_number, status, withdrawal_type)
            VALUES (?, ?, ?, ?, 'pending', 'principal')
        `, [userId, totalAmount, method, accountNumber]);

        const withdrawalId = db.exec(
            "SELECT last_insert_rowid()"
        )[0].values[0][0];

        for (const inv of eligible) {
            db.run(`
                INSERT INTO withdrawal_investments
                (withdrawal_id, investment_id, user_id)
                VALUES (?, ?, ?)
            `, [withdrawalId, inv.id, userId]);

            db.run(`
                UPDATE investments
                SET principal_withdrawal_id = ?
                WHERE id = ? AND user_id = ?
                  AND principal_withdrawn_at IS NULL
                  AND principal_withdrawal_id IS NULL
            `, [withdrawalId, inv.id, userId]);

            if (db.getRowsModified() !== 1) {
                throw new Error("An riga an kulle wannan jarin a wata bukata.");
            }

            db.run(`
                UPDATE investment_profit_periods
                SET status = 'pending', withdrawal_id = ?
                WHERE investment_id = ? AND status = 'available'
            `, [withdrawalId, inv.id]);
        }

        db.run("COMMIT");
        saveDatabase();

        return res.status(201).json({
            message: "Demande de retrait du capital et des profits non réclamés enregistrée.",
            withdrawalId,
            amount: totalAmount,
            investmentsCount: eligible.length,
            status: "pending",
            demoOnly: true
        });
    } catch (error) {
        try { db.run("ROLLBACK"); } catch (_) {}
        console.error("PRINCIPAL WITHDRAWAL ERROR:", error);
        return res.status(400).json({
            message: error.message || "Erreur lors de la demande de retrait du capital."
        });
    }
});

app.post("/withdrawals", requireUser, (req, res) => {
    try {
        const { amount, method, accountNumber } = req.body;
        const id = Number(req.userId);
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

        // Reserve wallet funds atomically when the withdrawal is requested.
        const walletRows = db.exec(
            "SELECT id, balance FROM wallets WHERE user_id = " + id
        );

        if (!walletRows.length || !walletRows[0].values.length) {
            return res.status(403).json({
                message: "Portefeuille introuvable."
            });
        }

        const walletId = Number(walletRows[0].values[0][0]);

        const legacyRows = db.exec(`
            SELECT COALESCE(SUM(amount), 0)
            FROM withdrawals
            WHERE user_id = ${id}
              AND status IN ('pending', 'approved')
              AND withdrawal_type = 'general'
              AND wallet_debited_at IS NULL
        `);

        const legacyPending = Number(legacyRows[0].values[0][0]) || 0;
        const balance = Number(walletRows[0].values[0][1]) || 0;

        if (balance - legacyPending < value) {
            return res.status(403).json({
                message: "Solde insuffisant. Votre portefeuille ne contient pas assez de fonds disponibles."
            });
        }

        db.run("BEGIN IMMEDIATE TRANSACTION");

        try {
            db.run(
                "UPDATE wallets SET balance = balance - ? WHERE id = ? AND balance >= ?",
                [value, walletId, value + legacyPending]
            );

            if (db.getRowsModified() !== 1) {
                throw new Error("Solde insuffisant ou portefeuille modifié.");
            }

            db.run(`
                INSERT INTO withdrawals
                (user_id, amount, method, account_number, wallet_debited_at)
                VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
            `, [id, value, method, accountNumber.trim()]);

            const result = db.exec("SELECT last_insert_rowid() AS id");
            const withdrawalId = Number(result[0].values[0][0]);

            db.run(`
                INSERT INTO wallet_ledger
                (wallet_id, user_id, entry_type, direction, amount,
                 reference_type, reference_id, idempotency_key, description)
                VALUES (?, ?, 'withdrawal', 'debit', ?, 'withdrawal', ?, ?, ?)
            `, [
                walletId,
                id,
                value,
                withdrawalId,
                `withdrawal:${withdrawalId}:debit`,
                "Réservation pour demande de retrait"
            ]);

            db.run("COMMIT");
            saveDatabase();

            return res.status(201).json({
                message: "Votre demande de retrait a été enregistrée et attend une vérification.",
                withdrawalId,
                status: "pending",
                demoOnly: true
            });
        } catch (transactionError) {
            db.run("ROLLBACK");
            throw transactionError;
        }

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
app.get("/withdrawals/:userId", requireUser, (req, res) => {
    try {
        const userId = Number(req.userId);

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

        const rows = db.exec(`
            SELECT id, user_id, amount, status, withdrawal_type,
                   wallet_debited_at, wallet_refunded_at
            FROM withdrawals WHERE id = ${withdrawalId}
        `);

        if (!rows.length || !rows[0].values.length) {
            return res.status(404).json({ message: "Ba a sami bukatar cire kudin ba" });
        }

        const columns = rows[0].columns;
        const values = rows[0].values[0];
        const withdrawal = Object.fromEntries(columns.map((key, i) => [key, values[i]]));

        const oldStatus = withdrawal.status;
        const allowed =
            (oldStatus === "pending" && ["approved", "rejected"].includes(status)) ||
            (oldStatus === "approved" && status === "paid");

        if (!allowed) {
            return res.status(409).json({
                message: "Ba za a iya canza wannan matsayin ba"
            });
        }

        const isWalletWithdrawal = withdrawal.withdrawal_type === "general";
        const amount = Number(withdrawal.amount);
        const userId = Number(withdrawal.user_id);

        db.run("BEGIN IMMEDIATE TRANSACTION");

        try {
            // Legacy requests are debited once when approved or paid.
            if (isWalletWithdrawal &&
                status !== "rejected" &&
                !withdrawal.wallet_debited_at) {

                const walletRows = db.exec(
                    "SELECT id, balance FROM wallets WHERE user_id = " + userId
                );

                if (!walletRows.length || !walletRows[0].values.length ||
                    Number(walletRows[0].values[0][1]) < amount) {
                    throw new Error("WALLET_INSUFFICIENT");
                }

                const walletId = Number(walletRows[0].values[0][0]);

                db.run(
                    "UPDATE wallets SET balance = balance - ? WHERE id = ? AND balance >= ?",
                    [amount, walletId, amount]
                );

                if (db.getRowsModified() !== 1) {
                    throw new Error("WALLET_INSUFFICIENT");
                }

                db.run(`
                    INSERT INTO wallet_ledger
                    (wallet_id, user_id, entry_type, direction, amount,
                     reference_type, reference_id, idempotency_key, description)
                    VALUES (?, ?, 'withdrawal', 'debit', ?, 'withdrawal', ?, ?, ?)
                `, [
                    walletId, userId, amount, withdrawalId,
                    `withdrawal:${withdrawalId}:debit`,
                    "Débit ancien retrait"
                ]);

                db.run(
                    "UPDATE withdrawals SET wallet_debited_at = CURRENT_TIMESTAMP WHERE id = ?",
                    [withdrawalId]
                );
            }

            // Refund a new wallet withdrawal once if rejected.
            if (isWalletWithdrawal &&
                status === "rejected" &&
                withdrawal.wallet_debited_at &&
                !withdrawal.wallet_refunded_at) {

                const walletRows = db.exec(
                    "SELECT id FROM wallets WHERE user_id = " + userId
                );

                if (!walletRows.length || !walletRows[0].values.length) {
                    throw new Error("WALLET_NOT_FOUND");
                }

                const walletId = Number(walletRows[0].values[0][0]);

                db.run(
                    "UPDATE wallets SET balance = balance + ? WHERE id = ?",
                    [amount, walletId]
                );

                if (db.getRowsModified() !== 1) {
                    throw new Error("WALLET_NOT_FOUND");
                }

                db.run(`
                    INSERT INTO wallet_ledger
                    (wallet_id, user_id, entry_type, direction, amount,
                     reference_type, reference_id, idempotency_key, description)
                    VALUES (?, ?, 'withdrawal_refund', 'credit', ?, 'withdrawal', ?, ?, ?)
                `, [
                    walletId, userId, amount, withdrawalId,
                    `withdrawal:${withdrawalId}:refund`,
                    "Remboursement retrait refusé"
                ]);

                db.run(
                    "UPDATE withdrawals SET wallet_refunded_at = CURRENT_TIMESTAMP WHERE id = ?",
                    [withdrawalId]
                );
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
                throw new Error("STATUS_CHANGED");
            }

            if (withdrawal.withdrawal_type === "principal") {
                if (status === "rejected") {
                    db.run(
                        "UPDATE investments SET principal_withdrawal_id = NULL WHERE principal_withdrawal_id = ?",
                        [withdrawalId]
                    );
                    db.run(`
                        UPDATE investment_profit_periods
                        SET status = 'available', withdrawal_id = NULL
                        WHERE withdrawal_id = ? AND status = 'pending'
                    `, [withdrawalId]);
                } else if (status === "paid") {
                    db.run(`
                        UPDATE investments
                        SET principal_withdrawn_at = CURRENT_TIMESTAMP,
                            principal_withdrawal_id = NULL
                        WHERE principal_withdrawal_id = ?
                    `, [withdrawalId]);
                    db.run(`
                        UPDATE investment_profit_periods
                        SET status = 'paid', claimed_at = CURRENT_TIMESTAMP
                        WHERE withdrawal_id = ? AND status = 'pending'
                    `, [withdrawalId]);
                }
            }

            db.run(`
                INSERT INTO admin_actions
                (entity_type, entity_id, action, actor, payment_reference)
                VALUES (?, ?, ?, ?, ?)
            `, [
                "withdrawal", withdrawalId, status,
                req.adminName || "admin",
                status === "paid" ? payment_reference.trim() : null
            ]);

            db.run("COMMIT");
            saveDatabase();

            return res.json({
                message: status === "approved"
                    ? "An amince da bukatar cire kudi"
                    : status === "paid"
                        ? "An adana tabbacin biyan kudi"
                        : "An ki amincewa da bukatar cire kudi",
                withdrawalId,
                status,
                demoOnly: true
            });

        } catch (transactionError) {
            db.run("ROLLBACK");

            if (transactionError.message === "WALLET_INSUFFICIENT") {
                return res.status(409).json({
                    message: "Solde insuffisant pour valider cet ancien retrait."
                });
            }

            throw transactionError;
        }
    } catch (error) {
        console.error("WITHDRAWAL REVIEW ERROR:", error);
        return res.status(500).json({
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
            "SELECT id, user_id, amount, status FROM deposits WHERE id = ?"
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

        db.run("BEGIN TRANSACTION");

        try {
            db.run(`
                UPDATE deposits
                SET status = ?, reviewed_at = CURRENT_TIMESTAMP
                WHERE id = ? AND status = 'pending'
            `, [status, depositId]);

            if (db.getRowsModified() !== 1) {
                throw new Error("An riga an canza matsayin deposit");
            }

            if (status === "approved") {
                db.run(
                    "INSERT OR IGNORE INTO wallets (user_id, balance) VALUES (?, 0)",
                    [deposit.user_id]
                );

                const walletStatement = db.prepare(
                    "SELECT id FROM wallets WHERE user_id = ?"
                );
                walletStatement.bind([deposit.user_id]);

                let wallet = null;
                if (walletStatement.step()) {
                    wallet = walletStatement.getAsObject();
                }
                walletStatement.free();

                if (!wallet) {
                    throw new Error("Ba a sami Wallet na mai amfani ba");
                }

                db.run(
                    "UPDATE wallets SET balance = balance + ? WHERE id = ?",
                    [deposit.amount, wallet.id]
                );

                if (db.getRowsModified() !== 1) {
                    throw new Error("WALLET_CREDIT_FAILED");
                }

                db.run(`
                    INSERT INTO wallet_ledger
                    (wallet_id, user_id, entry_type, direction, amount,
                     reference_type, reference_id, idempotency_key, description)
                    VALUES (?, ?, 'deposit', 'credit', ?, 'deposit', ?, ?, ?)
                `, [
                    wallet.id,
                    deposit.user_id,
                    deposit.amount,
                    depositId,
                    "deposit:" + depositId + ":credit",
                    "Deposit da Admin ya amince da shi"
                ]);
            }

            db.run("COMMIT");
            saveDatabase();
        } catch (transactionError) {
            try {
                db.run("ROLLBACK");
            } catch (_) {}
            throw transactionError;
        }

        res.json({
            message: status === "approved"
                ? "An amince da bukatar dépôt kuma an saka kuɗin a Wallet"
                : "An ki amincewa da bukatar dépôt",
            depositId,
            status,
            demoOnly: true,
            walletCredited: status === "approved"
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
                message: "Le fichier du reçu n’existe pas."
            });
        }

        res.sendFile(filePath);

    } catch (error) {
        console.error("ADMIN RECEIPT VIEW ERROR:", error);
        res.status(500).json({
            message: "Une erreur est survenue lors de l’ouverture du reçu."
        });
    }
});

// DEPOSIT ROUTES

app.post("/deposits", requireUser, (req, res) => {
    try {
        const id = req.userId;
        const value = Number(req.body.amount);
        const paymentMethod = String(req.body.method || "").toLowerCase();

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
        res.status(500).json({
            message: "An samu kuskure wajen aika bukatar"
        });
    }
});



app.post("/deposits/:depositId/receipt", requireUser, (req, res) => {
    console.log("UPLOAD RECEIPT ROUTE HIT:", req.params.depositId);

    uploadReceipt.single("receipt")(req, res, (uploadError) => {
        if (uploadError) {
            return res.status(400).json({
                message: uploadError.message || "An kasa karbar reçu."
            });
        }

        try {
            const depositId = Number(req.params.depositId);
            const userId = req.userId;

            if (!Number.isInteger(depositId) || depositId <= 0) {
                if (req.file) fs.unlinkSync(req.file.path);
                return res.status(400).json({
                    message: "Deposit ID bai dace ba."
                });
            }

            if (!req.file) {
                return res.status(400).json({
                    message: "Veuillez sélectionner une image de reçu ou un fichier PDF."
                });
            }

            const receiptType = detectReceiptType(req.file.path);

            if (!receiptType) {
                fs.unlinkSync(req.file.path);
                return res.status(400).json({
                    message: "Fayil ɗin ba ingantaccen JPG, PNG ko PDF ba ne."
                });
            }

            const verifiedPath = req.file.path + receiptType.extension;
            fs.renameSync(req.file.path, verifiedPath);
            req.file.path = verifiedPath;

            const check = db.prepare(
                "SELECT id FROM deposits WHERE id = ? AND user_id = ? AND status = 'pending'"
            );
            check.bind([depositId, userId]);
            const exists = check.step();
            check.free();

            if (!exists) {
                if (req.file && fs.existsSync(req.file.path)) {
                    fs.unlinkSync(req.file.path);
                }
                return res.status(404).json({
                    message: "Aucune demande de dépôt en attente de vérification n’a été trouvée."
                });
            }

            const receiptPath = path.relative(__dirname, req.file.path);
            db.run(
                "UPDATE deposits SET receipt_path = ? WHERE id = ? AND user_id = ? AND status = 'pending'",
                [receiptPath, depositId, userId]
            );

            if (db.getRowsModified() !== 1) {
                if (fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
                return res.status(409).json({
                    message: "Cette demande de dépôt a déjà été modifiée."
                });
            }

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

app.get("/deposits/:userId", requireUser, (req, res) => {
    try {
        const userId = req.userId;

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
        res.status(500).json({
            message: "An samu kuskure wajen duba tarihin"
        });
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
                message: "Aucun portefeuille n’a été trouvé pour ce compte."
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


// REFERRAL COUNT - AUTHENTICATED USER ONLY
app.get("/referrals", requireUser, (req, res) => {
    try {
        const st = db.prepare(
            "SELECT COUNT(*) AS total FROM users WHERE referred_by = ?"
        );
        st.bind([Number(req.userId)]);

        let total = 0;
        if (st.step()) {
            total = Number(st.getAsObject().total || 0);
        }
        st.free();

        res.json({ total });
    } catch (error) {
        console.error("REFERRAL COUNT ERROR:", error);
        res.status(500).json({
            message: "Impossible de charger les invitations."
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
