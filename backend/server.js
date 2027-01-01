require("dotenv").config();

const express = require("express");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const crypto = require("crypto");const multer = require("multer");
const fs = require("fs");
const path = require("path");

const postgres = require("./postgres");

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


const adminTokens = new Map();
const userTokens = new Map();
const adminLoginAttempts = new Map();
const registrationAttempts = new Map();
const loginAttempts = new Map();

const ADMIN_MAX_ATTEMPTS = 5;
const ADMIN_LOCK_TIME = 15 * 60 * 1000;
const REGISTER_MAX_ATTEMPTS = 10;
const REGISTER_WINDOW = 15 * 60 * 1000;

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


// ADMIN OVERVIEW - POSTGRESQL
app.get("/admin/overview", requireAdmin, async (req, res) => {
    try {
        const usersResult = await postgres.query(
            "SELECT COUNT(*) AS total FROM users"
        );

        const investmentsResult = await postgres.query(`
            SELECT
                COUNT(*) AS total_investments,
                COALESCE(SUM(amount), 0) AS total_capital
            FROM investments
        `);

        res.json({
            totalUsers: Number(usersResult.rows[0].total),
            totalInvestments: Number(investmentsResult.rows[0].total_investments),
            totalCapital: Number(investmentsResult.rows[0].total_capital)
        });
    } catch (error) {
        console.error("ADMIN OVERVIEW ERROR:", error);
        res.status(500).json({
            message: "Impossible de charger le tableau de bord."
        });
    }
});

// ADMIN SETTINGS GET - POSTGRESQL
app.get("/admin/settings", requireAdmin, async (req, res) => {
    try {
        const result = await postgres.query(
            "SELECT setting_key, setting_value FROM app_settings"
        );

        const settings = {};
        for (const row of result.rows) {
            settings[row.setting_key] = row.setting_value;
        }

        res.json({ settings });
    } catch (error) {
        console.error("ADMIN SETTINGS GET ERROR:", error);
        res.status(500).json({
            message: "Impossible de charger les paramètres."
        });
    }
});

// PUBLIC INVESTMENT RATES - POSTGRESQL
app.get("/investment-rates", async (req, res) => {
    try {
        const result = await postgres.query(`
            SELECT setting_key, setting_value
            FROM app_settings
            WHERE setting_key IN (
                'p1_profit_rate',
                'p2_profit_rate',
                'p3_profit_rate'
            )
        `);

        const rates = {
            p1_profit_rate: "0",
            p2_profit_rate: "0",
            p3_profit_rate: "0"
        };

        for (const row of result.rows) {
            rates[row.setting_key] = row.setting_value;
        }

        res.json({
            rates,
            profitUnit: "per_completed_week",
            demoOnly: true
        });
    } catch (error) {
        console.error("PUBLIC INVESTMENT RATES ERROR:", error);
        res.status(500).json({
            message: "Impossible de charger les taux d'investissement."
        });
    }
});

// ADMIN SETTINGS PUT - POSTGRESQL
app.put("/admin/settings", requireAdmin, async (req, res) => {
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
            "p1_profit_rate",
            "p2_profit_rate",
            "p3_profit_rate",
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

        const current = await postgres.query(
            "SELECT setting_key, setting_value FROM app_settings"
        );

        const values = {};
        for (const row of current.rows) {
            values[row.setting_key] = row.setting_value;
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

        await postgres.withTransaction(async (client) => {
            for (const [key, value] of Object.entries(settings)) {
                const result = await client.query(`
                    UPDATE app_settings
                    SET setting_value = $1,
                        updated_at = CURRENT_TIMESTAMP
                    WHERE setting_key = $2
                `, [updated[key], key]);

                if (result.rowCount !== 1) {
                    throw new Error("Setting not found: " + key);
                }
            }
        });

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


// ADMIN USERS LIST - POSTGRESQL
app.get("/admin/users", requireAdmin, async (req, res) => {
    try {
        const result = await postgres.query(`
            SELECT
                users.id,
                users.fullname,
                users.phone,
                users.language,
                COUNT(investments.id)::int AS "investmentCount",
                COALESCE(SUM(investments.amount), 0) AS "totalInvestment"
            FROM users
            LEFT JOIN investments
                ON users.id = investments.user_id
            GROUP BY users.id
            ORDER BY users.id DESC
        `);

        const users = result.rows.map(user => ({
            ...user,
            id: Number(user.id),
            investmentCount: Number(user.investmentCount),
            totalInvestment: Number(user.totalInvestment)
        }));

        res.json({ users });
    } catch (error) {
        console.error("ADMIN USERS ERROR:", error);
        res.status(500).json({
            message: "Impossible de charger la liste des utilisateurs."
        });
    }
});

// ADMIN USER INVESTMENT HISTORY - POSTGRESQL
app.get("/admin/users/:userId/investments", requireAdmin, async (req, res) => {
    try {
        const userId = Number(req.params.userId);

        if (!Number.isInteger(userId) || userId <= 0) {
            return res.status(400).json({
                message: "User ID bai dace ba"
            });
        }

        const userResult = await postgres.query(
            "SELECT id FROM users WHERE id = $1",
            [userId]
        );

        if (userResult.rowCount === 0) {
            return res.status(404).json({
                message: "Ba a sami wannan mai amfani ba"
            });
        }

        const result = await postgres.query(`
            SELECT id, amount, created_at
            FROM investments
            WHERE user_id = $1
            ORDER BY id DESC
        `, [userId]);

        const investments = result.rows.map(row => ({
            ...row,
            id: Number(row.id),
            amount: Number(row.amount)
        }));

        res.json({ investments });

    } catch (error) {
        console.error("ADMIN USER INVESTMENTS ERROR:", error);
        res.status(500).json({
            message: "Impossible de charger l'historique des investissements."
        });
    }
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
                message: "Vous avez atteint la limite d’inscription. Réessayez plus tard."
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
                message: "Veuillez remplir tous les champs obligatoires."
            });
        }

        if (typeof fullname !== "string" ||
            fullname.trim().length < 2 ||
            fullname.trim().length > 80) {
            return res.status(400).json({
                message: "Le nom doit contenir entre 2 et 80 caractères."
            });
        }

        if (typeof phone !== "string" ||
            phone.trim().length < 6 ||
            phone.trim().length > 20) {
            return res.status(400).json({
                message: "Le numéro de téléphone est invalide."
            });
        }

        if (typeof password !== "string" ||
            password.length < 8 ||
            password.length > 72) {
            return res.status(400).json({
                message: "Le mot de passe doit contenir entre 8 et 72 caractères."
            });
        }

        const allowedLanguages = ["ha", "fr", "ar"];
        const selectedLanguage = allowedLanguages.includes(language)
            ? language
            : "fr";

        const cleanPhone = phone.trim();
        const hashedPassword = await bcrypt.hash(password, 10);

        const result = await postgres.withTransaction(async (client) => {
            const existing = await client.query(
                "SELECT id FROM users WHERE phone = $1",
                [cleanPhone]
            );

            if (existing.rows.length > 0) {
                const error = new Error("PHONE_EXISTS");
                error.code = "PHONE_EXISTS";
                throw error;
            }

            let referrerId = null;

            if (referralInput) {
                const referralLookup = await client.query(
                    "SELECT id FROM users WHERE UPPER(referral_code) = $1",
                    [referralInput]
                );

                if (referralLookup.rows.length === 0) {
                    const error = new Error("INVALID_REFERRAL");
                    error.code = "INVALID_REFERRAL";
                    throw error;
                }

                referrerId = referralLookup.rows[0].id;
            }

            let newReferralCode;
            let codeExists = true;

            while (codeExists) {
                newReferralCode =
                    "AI" + crypto.randomBytes(5).toString("hex").toUpperCase();

                const checkCode = await client.query(
                    "SELECT id FROM users WHERE referral_code = $1",
                    [newReferralCode]
                );

                codeExists = checkCode.rows.length > 0;
            }

            const insertedUser = await client.query(
                `INSERT INTO users
                 (fullname, phone, password, language, referral_code, referred_by)
                 VALUES ($1, $2, $3, $4, $5, $6)
                 RETURNING id`,
                [
                    fullname.trim(),
                    cleanPhone,
                    hashedPassword,
                    selectedLanguage,
                    newReferralCode,
                    referrerId
                ]
            );

            const newUserId = insertedUser.rows[0].id;

            await client.query(
                `INSERT INTO wallets (user_id, balance)
                 VALUES ($1, 0)
                 ON CONFLICT (user_id) DO NOTHING`,
                [newUserId]
            );

            // REFERRAL_WALLET_CREATED_ON_REGISTER
            await client.query(
                `INSERT INTO referral_wallets (user_id, balance)
                 VALUES ($1, 0)
                 ON CONFLICT (user_id) DO NOTHING`,
                [newUserId]
            );

            return { referralCode: newReferralCode };
        });

        return res.status(201).json({
            message: "Compte créé avec succès !",
            referralCode: result.referralCode
        });

    } catch (error) {
        if (error.code === "PHONE_EXISTS") {
            return res.status(409).json({
                message: "Ce numéro de téléphone possède déjà un compte."
            });
        }

        if (error.code === "INVALID_REFERRAL") {
            return res.status(400).json({
                message: "Le code de parrainage est invalide."
            });
        }

        if (error.code === "23505") {
            return res.status(409).json({
                message: "Ce numéro ou code existe déjà. Réessayez."
            });
        }

        console.error("REGISTER ERROR:", error);

        return res.status(500).json({
            message: "Une erreur est survenue lors de la création du compte."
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
                message: "Veuillez saisir votre numéro de téléphone et votre mot de passe."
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
                message: "Trop de tentatives. Réessayez dans 15 minutes."
            });
        }

        const result = await postgres.query(
            `SELECT id, fullname, phone, password, language, referral_code
             FROM users
             WHERE phone = $1`,
            [phone]
        );

        const userRecord = result.rows[0] || null;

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
            referralCode =
                "AI" + crypto.randomBytes(5).toString("hex").toUpperCase();

            await postgres.query(
                `UPDATE users
                 SET referral_code = $1
                 WHERE id = $2 AND (referral_code IS NULL OR referral_code = '')`,
                [referralCode, userRecord.id]
            );
        }

        return res.json({
            token,
            message: "Connexion réussie !",
            user: {
                id: userRecord.id,
                fullname: userRecord.fullname,
                phone: userRecord.phone,
                language: userRecord.language,
                referralCode
            }
        });

    } catch (error) {
        console.error("LOGIN ERROR:", error);

        return res.status(500).json({
            message: "Une erreur est survenue lors de la connexion."
        });
    }
});

// ADD INVESTMENT - DEMO ONLY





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


// CREATE INVESTMENT - NEON POSTGRESQL
app.post("/investments", requireUser, async (req, res) => {
    try {
        const userId = Number(req.userId);
        const amount = Number(req.body.amount);

        if (!Number.isInteger(userId) || userId <= 0) {
            return res.status(400).json({ message: "Utilisateur invalide." });
        }

        if (!Number.isSafeInteger(amount) || amount <= 0) {
            return res.status(400).json({
                message: "Montant invalide."
            });
        }

        const getSetting = async (key, fallback) => {
            const result = await postgres.query(
                "SELECT setting_value FROM app_settings WHERE setting_key = $1",
                [key]
            );
            return result.rows[0]?.setting_value ?? fallback;
        };

        const [minValue, maxValue] = await Promise.all([
            getSetting("min_investment", "2000"),
            getSetting("max_investment", "1000000")
        ]);

        const min = Number(minValue);
        const max = Math.min(1000000, Number(maxValue));

        if (!Number.isFinite(min) || !Number.isFinite(max) || min > max) {
            throw new Error("INVALID_INVESTMENT_SETTINGS");
        }

        const allowedAmounts = new Set([
            2000, 5000, 10000, 20000, 50000, 70000, 80000, 100000,
            100001, 150000, 200000, 250000, 300000, 350000, 400000,
            500000, 500001, 600000, 700000, 750000, 800000, 850000,
            900000, 1000000
        ]);

        if (amount < min || amount > max || !allowedAmounts.has(amount)) {
            return res.status(400).json({
                message: "Da fatan zaɓi ɗaya daga cikin adadin jarin da aka amince da su."
            });
        }

        let tier;
        let durationDays;
        let rateKey;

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

        const weeklyRate = Number(await getSetting(rateKey, "0"));

        if (!Number.isFinite(weeklyRate) || weeklyRate < 0 || weeklyRate > 100) {
            throw new Error("INVALID_PROFIT_RATE");
        }

        const now = new Date();
        const createdAt = now.toISOString();
        const maturityDate = new Date(
            now.getTime() + durationDays * 24 * 60 * 60 * 1000
        ).toISOString();

        const principalUnlockAt = calculatePrincipalUnlockAt(
            tier,
            createdAt
        );

        const result = await postgres.withTransaction(async (client) => {
            const walletResult = await client.query(
                "SELECT id, balance FROM wallets WHERE user_id = $1 FOR UPDATE",
                [userId]
            );

            const wallet = walletResult.rows[0];

            if (!wallet) {
                throw new Error("WALLET_NOT_FOUND");
            }

            if (Number(wallet.balance) < amount) {
                throw new Error("WALLET_BALANCE_CHANGED");
            }

            const debitResult = await client.query(
                `UPDATE wallets
                 SET balance = balance - $1
                 WHERE user_id = $2 AND balance >= $1
                 RETURNING balance`,
                [amount, userId]
            );

            if (debitResult.rowCount !== 1) {
                throw new Error("WALLET_BALANCE_CHANGED");
            }

            const investmentResult = await client.query(
                `INSERT INTO investments
                 (user_id, amount, created_at, tier, duration_days,
                  weekly_profit_rate, maturity_date, principal_unlock_at)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
                 RETURNING id`,
                [
                    userId,
                    amount,
                    createdAt,
                    tier,
                    durationDays,
                    weeklyRate,
                    maturityDate,
                    principalUnlockAt
                ]
            );

            const investmentId = investmentResult.rows[0].id;

            await client.query(
                `INSERT INTO wallet_ledger
                 (wallet_id, user_id, entry_type, direction, amount,
                  reference_type, reference_id, idempotency_key,
                  description, created_at)
                 VALUES ($1, $2, 'investment', 'debit', $3,
                         'investment', $4, $5, $6, $7)`,
                [
                    wallet.id,
                    userId,
                    amount,
                    investmentId,
                    `investment:${investmentId}:debit`,
                    "Kuɗin saka jari",
                    createdAt
                ]
            );

            return {
                investmentId,
                walletBalance: Number(debitResult.rows[0].balance)
            };
        });

        return res.status(201).json({
            message: "Investissement enregistré avec succès.",
            amount,
            tier,
            durationDays,
            weeklyProfitRate: weeklyRate,
            expectedWeeklyProfit: Math.round(amount * weeklyRate / 100),
            maturityDate,
            principalUnlockAt,
            walletBalance: result.walletBalance,
            demoOnly: true
        });

    } catch (error) {
        console.error("CREATE INVESTMENT ERROR:", error);

        if (error.message === "WALLET_NOT_FOUND") {
            return res.status(404).json({
                message: "Wallet introuvable."
            });
        }

        if (error.message === "WALLET_BALANCE_CHANGED") {
            return res.status(400).json({
                message: "Kuɗin Wallet bai isa ba."
            });
        }

        return res.status(500).json({
            message: "Erreur lors de la création de l'investissement."
        });
    }
});


// INVESTMENT HISTORY + WEEKLY SIMULATED PROFIT ACCRUAL - NEON
app.get("/investments/:userId", requireUser, async (req, res) => {
    try {
        const userId = Number(req.userId);

        if (!Number.isInteger(userId) || userId <= 0) {
            return res.status(404).json({
                message: "Utilisateur introuvable."
            });
        }

        const result = await postgres.withTransaction(async (client) => {
            const userResult = await client.query(
                "SELECT id FROM users WHERE id = $1",
                [userId]
            );

            if (userResult.rowCount === 0) {
                throw new Error("USER_NOT_FOUND");
            }

            const investmentResult = await client.query(
                `SELECT id, amount, created_at, tier, duration_days,
                        weekly_profit_rate, maturity_date,
                        principal_withdrawn_at, principal_withdrawal_id,
                        principal_unlock_at
                 FROM investments
                 WHERE user_id = $1
                 ORDER BY id DESC`,
                [userId]
            );

            const investments = investmentResult.rows.map(inv => ({
                ...inv,
                id: Number(inv.id),
                amount: Number(inv.amount),
                duration_days: inv.duration_days === null ? null : Number(inv.duration_days),
                weekly_profit_rate: inv.weekly_profit_rate === null
                    ? null : Number(inv.weekly_profit_rate)
            }));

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
                if (
                    !inv.tier ||
                    inv.weekly_profit_rate === null ||
                    inv.weekly_profit_rate === undefined ||
                    inv.principal_withdrawn_at ||
                    inv.principal_withdrawal_id
                ) {
                    continue;
                }

                const rawDate = String(inv.created_at || "");
                const createdDate = new Date(
                    rawDate.includes("T")
                        ? rawDate
                        : rawDate.replace(" ", "T") + "Z"
                );

                if (Number.isNaN(createdDate.getTime())) continue;

                const completedWeeks = Math.floor(
                    (now - createdDate.getTime()) / weekMs
                );

                const weeklyAmount = Math.round(
                    Number(inv.amount) * Number(inv.weekly_profit_rate) / 100
                );

                for (let period = 1; period <= completedWeeks; period++) {
                    await client.query(
                        `INSERT INTO investment_profit_periods
                         (investment_id, user_id, period_number, amount, status)
                         VALUES ($1, $2, $3, $4, 'available')
                         ON CONFLICT (investment_id, period_number) DO NOTHING`,
                        [inv.id, userId, period, weeklyAmount]
                    );
                }
            }

            const profitResult = await client.query(
                `SELECT id, investment_id, period_number, amount, status, created_at
                 FROM investment_profit_periods
                 WHERE user_id = $1
                 ORDER BY id DESC`,
                [userId]
            );

            const profitHistory = profitResult.rows.map(item => ({
                ...item,
                id: Number(item.id),
                investment_id: Number(item.investment_id),
                period_number: Number(item.period_number),
                amount: Number(item.amount)
            }));

            const availableProfit = profitHistory.reduce(
                (sum, item) => sum + (
                    item.status === "available" ? Number(item.amount) : 0
                ),
                0
            );

            const total = investments.reduce(
                (sum, item) => sum + Number(item.amount),
                0
            );

            return {
                investments,
                total,
                availableProfit,
                profitHistory
            };
        });

        return res.json({
            ...result,
            demoOnly: true
        });

    } catch (error) {
        if (error.message === "USER_NOT_FOUND") {
            return res.status(404).json({
                message: "Utilisateur introuvable."
            });
        }

        console.error("INVESTMENT HISTORY ERROR:", error);

        return res.status(500).json({
            message: "Erreur lors du chargement de l'historique."
        });
    }
});


app.get("/withdrawal-eligibility/:userId", requireUser, async (req, res) => {
    try {
        const userId = Number(req.userId);

        if (!Number.isInteger(userId) || userId <= 0) {
            return res.status(400).json({
                message: "ID na mai amfani ba daidai ba ne"
            });
        }

        const result = await postgres.query(
            `SELECT amount, created_at
             FROM investments
             WHERE user_id = $1
             ORDER BY created_at ASC`,
            [userId]
        );

        const investments = result.rows.map(row => ({
            amount: Number(row.amount),
            createdAt: row.created_at
        }));

        if (investments.length === 0) {
            return res.json({
                eligible: false,
                message: "Ba ka da jarin da aka yi rajista"
            });
        }

        const totalInvested = investments.reduce(
            (sum, item) => sum + item.amount,
            0
        );

        let waitingDays = 3;

        if (totalInvested >= 100000) {
            waitingDays = 30;
        } else if (totalInvested >= 20000) {
            waitingDays = 7;
        }

        const rawDate = String(investments[0].createdAt || "");
        const firstDate = new Date(
            rawDate.includes("T")
                ? rawDate
                : rawDate.replace(" ", "T") + "Z"
        );

        if (Number.isNaN(firstDate.getTime())) {
            throw new Error("INVALID_INVESTMENT_DATE");
        }

        const eligibleDate = new Date(
            firstDate.getTime() + waitingDays * 24 * 60 * 60 * 1000
        );

        const now = new Date();

        return res.json({
            totalInvested,
            waitingDays,
            eligibleDate: eligibleDate.toISOString(),
            eligible: now >= eligibleDate,
            minimumWithdrawal: 1000
        });

    } catch (error) {
        console.error("WITHDRAWAL ELIGIBILITY ERROR:", error);

        return res.status(500).json({
            message: "Erreur lors de la vérification du retrait."
        });
    }
});

console.log("WITHDRAWAL ROUTE LOADED");

// CREATE WITHDRAWAL REQUEST

// REQUEST WEEKLY PROFIT WITHDRAWAL (DEMO ONLY)

app.post("/profit-withdrawals", requireUser, async (req, res) => {
    try {
        const userId = Number(req.userId);
        const method = req.body.method;
        const accountNumber = String(req.body.accountNumber || "").trim();

        if (!Number.isInteger(userId) || userId <= 0) {
            return res.status(404).json({ message: "Utilisateur introuvable." });
        }

        if (!["mobile_money", "bank"].includes(method) || accountNumber.length < 5) {
            return res.status(400).json({
                message: "Informations de retrait invalides."
            });
        }

        const result = await postgres.withTransaction(async (client) => {
            const user = await client.query(
                "SELECT id FROM users WHERE id = $1",
                [userId]
            );

            if (user.rowCount === 0) {
                const error = new Error("USER_NOT_FOUND");
                throw error;
            }

            const profitRows = await client.query(
                `SELECT id, amount
                 FROM investment_profit_periods
                 WHERE user_id = $1 AND status = 'available'
                 ORDER BY id ASC
                 FOR UPDATE`,
                [userId]
            );

            const amount = profitRows.rows.reduce(
                (sum, row) => sum + Number(row.amount),
                0
            );

            if (!Number.isSafeInteger(amount) || amount <= 0) {
                const error = new Error("NO_AVAILABLE_PROFIT");
                throw error;
            }

            const withdrawal = await client.query(
                `INSERT INTO withdrawals
                    (user_id, amount, method, account_number, status, withdrawal_type)
                 VALUES ($1, $2, $3, $4, 'pending', 'profit')
                 RETURNING id`,
                [userId, amount, method, accountNumber]
            );

            const withdrawalId = Number(withdrawal.rows[0].id);
            const profitIds = profitRows.rows.map(row => row.id);

            const updated = await client.query(
                `UPDATE investment_profit_periods
                 SET status = 'pending', withdrawal_id = $1
                 WHERE user_id = $2
                   AND status = 'available'
                   AND id = ANY($3::bigint[])`,
                [withdrawalId, userId, profitIds]
            );

            if (updated.rowCount !== profitIds.length) {
                throw new Error("PROFIT_PERIOD_UPDATE_MISMATCH");
            }

            return { withdrawalId, amount };
        });

        return res.status(201).json({
            message: "Demande de retrait du profit enregistrée.",
            withdrawalId: result.withdrawalId,
            amount: result.amount,
            status: "pending",
            demoOnly: true
        });

    } catch (error) {
        if (error.message === "USER_NOT_FOUND") {
            return res.status(404).json({
                message: "Utilisateur introuvable."
            });
        }

        if (error.message === "NO_AVAILABLE_PROFIT") {
            return res.status(400).json({
                message: "Aucun profit hebdomadaire disponible."
            });
        }

        console.error("PROFIT WITHDRAWAL ERROR:", error);

        return res.status(500).json({
            message: "Erreur lors de la demande de retrait."
        });
    }
});

// REQUEST MATURED PRINCIPAL + UNCLAIMED PROFITS (DEMO ONLY)

app.post("/principal-withdrawals", requireUser, async (req, res) => {
    try {
        const userId = Number(req.userId);
        const method = req.body.method;
        const accountNumber = String(req.body.accountNumber || "").trim();

        if (!Number.isInteger(userId) || userId <= 0) {
            return res.status(404).json({
                message: "Utilisateur introuvable."
            });
        }

        if (!["mobile_money", "bank"].includes(method) || accountNumber.length < 5) {
            return res.status(400).json({
                message: "Informations de retrait invalides."
            });
        }

        const result = await postgres.withTransaction(async (client) => {
            const user = await client.query(
                "SELECT id FROM users WHERE id = $1",
                [userId]
            );

            if (user.rowCount === 0) {
                throw new Error("USER_NOT_FOUND");
            }

            const investmentsResult = await client.query(
                `SELECT id, amount, created_at, tier, weekly_profit_rate,
                        maturity_date, principal_withdrawn_at,
                        principal_withdrawal_id, principal_unlock_at
                 FROM investments
                 WHERE user_id = $1
                   AND tier IS NOT NULL
                   AND maturity_date IS NOT NULL
                   AND principal_withdrawn_at IS NULL
                   AND principal_withdrawal_id IS NULL
                 ORDER BY id ASC
                 FOR UPDATE`,
                [userId]
            );

            const now = new Date();
            const weekMs = 7 * 24 * 60 * 60 * 1000;
            const eligible = [];

            for (const inv of investmentsResult.rows) {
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

            if (eligible.length === 0) {
                throw new Error("NO_ELIGIBLE_INVESTMENTS");
            }

            let totalAmount = 0;
            const eligibleDetails = [];

            for (const inv of eligible) {
                const created = inv.created_at instanceof Date
                    ? inv.created_at
                    : new Date(
                        String(inv.created_at || "").includes("T")
                            ? inv.created_at
                            : String(inv.created_at || "").replace(" ", "T") + "Z"
                    );

                if (Number.isNaN(created.getTime())) {
                    throw new Error("INVALID_INVESTMENT_DATE");
                }

                const completedWeeks = Math.floor(
                    (now.getTime() - created.getTime()) / weekMs
                );

                const weeklyAmount = Math.round(
                    Number(inv.amount) *
                    Number(inv.weekly_profit_rate || 0) / 100
                );

                for (let period = 1; period <= completedWeeks; period++) {
                    await client.query(
                        `INSERT INTO investment_profit_periods
                            (investment_id, user_id, period_number, amount, status)
                         VALUES ($1, $2, $3, $4, 'available')
                         ON CONFLICT (investment_id, period_number) DO NOTHING`,
                        [inv.id, userId, period, weeklyAmount]
                    );
                }

                const periodsResult = await client.query(
                    `SELECT id, amount, status
                     FROM investment_profit_periods
                     WHERE investment_id = $1
                       AND user_id = $2
                       AND status IN ('available', 'pending')
                     ORDER BY id ASC
                     FOR UPDATE`,
                    [inv.id, userId]
                );

                const pending = periodsResult.rows.filter(
                    row => row.status === "pending"
                );

                if (pending.length > 0) {
                    throw new Error("PENDING_PROFIT_WITHDRAWAL");
                }

                const availableProfit = periodsResult.rows
                    .filter(row => row.status === "available")
                    .reduce((sum, row) => sum + Number(row.amount), 0);

                const investmentAmount = Number(inv.amount);

                if (
                    !Number.isSafeInteger(investmentAmount) ||
                    !Number.isSafeInteger(availableProfit)
                ) {
                    throw new Error("INVALID_WITHDRAWAL_AMOUNT");
                }

                totalAmount += investmentAmount + availableProfit;

                eligibleDetails.push({
                    id: inv.id,
                    profit: availableProfit
                });
            }

            if (!Number.isSafeInteger(totalAmount) || totalAmount <= 0) {
                throw new Error("INVALID_WITHDRAWAL_AMOUNT");
            }

            const withdrawalResult = await client.query(
                `INSERT INTO withdrawals
                    (user_id, amount, method, account_number, status, withdrawal_type)
                 VALUES ($1, $2, $3, $4, 'pending', 'principal')
                 RETURNING id`,
                [userId, totalAmount, method, accountNumber]
            );

            const withdrawalId = withdrawalResult.rows[0].id;

            for (const inv of eligibleDetails) {
                await client.query(
                    `INSERT INTO withdrawal_investments
                        (withdrawal_id, investment_id, user_id)
                     VALUES ($1, $2, $3)`,
                    [withdrawalId, inv.id, userId]
                );

                const updatedInvestment = await client.query(
                    `UPDATE investments
                     SET principal_withdrawal_id = $1
                     WHERE id = $2
                       AND user_id = $3
                       AND principal_withdrawn_at IS NULL
                       AND principal_withdrawal_id IS NULL`,
                    [withdrawalId, inv.id, userId]
                );

                if (updatedInvestment.rowCount !== 1) {
                    throw new Error("INVESTMENT_ALREADY_LOCKED");
                }

                await client.query(
                    `UPDATE investment_profit_periods
                     SET status = 'pending', withdrawal_id = $1
                     WHERE investment_id = $2
                       AND user_id = $3
                       AND status = 'available'`,
                    [withdrawalId, inv.id, userId]
                );
            }

            return {
                withdrawalId,
                amount: totalAmount,
                investmentsCount: eligibleDetails.length
            };
        });

        return res.status(201).json({
            message: "Demande de retrait du capital et des profits non réclamés enregistrée.",
            withdrawalId: result.withdrawalId,
            amount: result.amount,
            investmentsCount: result.investmentsCount,
            status: "pending",
            demoOnly: true
        });

    } catch (error) {
        if (error.message === "USER_NOT_FOUND") {
            return res.status(404).json({
                message: "Utilisateur introuvable."
            });
        }

        if (error.message === "NO_ELIGIBLE_INVESTMENTS") {
            return res.status(400).json({
                message: "Aucun investissement P1/P2/P3 n'a atteint sa date de déblocage du capital."
            });
        }

        if (error.message === "PENDING_PROFIT_WITHDRAWAL") {
            return res.status(400).json({
                message: "Une demande de retrait de profit est déjà en attente. Veuillez attendre sa validation."
            });
        }

        if (error.message === "INVALID_INVESTMENT_DATE") {
            return res.status(400).json({
                message: "Date d'investissement invalide."
            });
        }

        if (
            error.message === "INVALID_WITHDRAWAL_AMOUNT" ||
            error.message === "INVESTMENT_ALREADY_LOCKED"
        ) {
            return res.status(400).json({
                message: "Le montant du retrait est invalide ou cet investissement est déjà engagé dans une demande."
            });
        }

        console.error("PRINCIPAL WITHDRAWAL ERROR:", error);

        return res.status(500).json({
            message: "Erreur lors de la demande de retrait du capital."
        });
    }
});



app.post("/withdrawals", requireUser, async (req, res) => {
    try {
        const { amount, method, accountNumber } = req.body;
        const userId = Number(req.userId);
        const value = Number(amount);

        if (
            !Number.isInteger(userId) || userId <= 0 ||
            !Number.isSafeInteger(value) || value < 1000 ||
            !["mobile_money", "bank"].includes(method) ||
            typeof accountNumber !== "string" ||
            accountNumber.trim().length < 5
        ) {
            return res.status(400).json({
                message: "Les informations de retrait sont invalides."
            });
        }

        const result = await postgres.withTransaction(async (client) => {
            const user = await client.query(
                "SELECT id FROM users WHERE id = $1",
                [userId]
            );
            if (user.rowCount === 0) throw new Error("USER_NOT_FOUND");

            const investments = await client.query(
                `SELECT amount, created_at FROM investments
                 WHERE user_id = $1 ORDER BY created_at ASC`,
                [userId]
            );
            if (investments.rows.length === 0) {
                throw new Error("NO_INVESTMENTS");
            }

            const totalInvested = investments.rows.reduce(
                (sum, item) => sum + Number(item.amount), 0
            );

            let waitingDays = 3;
            if (totalInvested >= 100000) waitingDays = 30;
            else if (totalInvested >= 20000) waitingDays = 7;

            const firstDate = investments.rows[0].created_at instanceof Date
                ? investments.rows[0].created_at
                : new Date(
                    String(investments.rows[0].created_at).includes("T")
                        ? investments.rows[0].created_at
                        : String(investments.rows[0].created_at).replace(" ", "T") + "Z"
                );

            const eligibleDate = new Date(
                firstDate.getTime() + waitingDays * 86400000
            );

            if (
                Number.isNaN(eligibleDate.getTime()) ||
                new Date() < eligibleDate
            ) {
                throw new Error("WAITING_PERIOD_NOT_FINISHED");
            }

            // Lock main wallet first.
            const mainResult = await client.query(
                `SELECT id, balance FROM wallets
                 WHERE user_id = $1 FOR UPDATE`,
                [userId]
            );
            if (mainResult.rowCount !== 1) {
                throw new Error("WALLET_NOT_FOUND");
            }

            // Ensure referral wallet exists, then lock it.
            await client.query(
                `INSERT INTO referral_wallets (user_id, balance)
                 VALUES ($1, 0)
                 ON CONFLICT (user_id) DO NOTHING`,
                [userId]
            );

            const refResult = await client.query(
                `SELECT id, balance FROM referral_wallets
                 WHERE user_id = $1 FOR UPDATE`,
                [userId]
            );
            if (refResult.rowCount !== 1) {
                throw new Error("REFERRAL_WALLET_NOT_FOUND");
            }

            const mainId = mainResult.rows[0].id;
            const refId = refResult.rows[0].id;
            const mainBalance = Number(mainResult.rows[0].balance) || 0;
            const refBalance = Number(refResult.rows[0].balance) || 0;

            // Reserve funds for old pending withdrawals not yet debited.
            const legacy = await client.query(
                `SELECT COALESCE(SUM(amount), 0) AS total
                 FROM withdrawals
                 WHERE user_id = $1
                   AND status IN ('pending', 'approved')
                   AND withdrawal_type = 'general'
                   AND wallet_debited_at IS NULL
                   AND wallet_debit_amount = 0
                   AND referral_debit_amount = 0`,
                [userId]
            );

            const reserved = Number(legacy.rows[0].total) || 0;
            const availableMain = Math.max(0, mainBalance - reserved);

            // Main wallet first; referral wallet pays the remainder.
            const mainDebit = Math.min(availableMain, value);
            const referralDebit = value - mainDebit;

            if (refBalance < referralDebit) {
                throw new Error("INSUFFICIENT_BALANCE");
            }

            if (mainDebit > 0) {
                const debit = await client.query(
                    `UPDATE wallets SET balance = balance - $1
                     WHERE id = $2 AND user_id = $3 AND balance >= $1
                     RETURNING id`,
                    [mainDebit, mainId, userId]
                );
                if (debit.rowCount !== 1) {
                    throw new Error("INSUFFICIENT_BALANCE");
                }
            }

            if (referralDebit > 0) {
                const debit = await client.query(
                    `UPDATE referral_wallets SET balance = balance - $1
                     WHERE id = $2 AND user_id = $3 AND balance >= $1
                     RETURNING id`,
                    [referralDebit, refId, userId]
                );
                if (debit.rowCount !== 1) {
                    throw new Error("INSUFFICIENT_BALANCE");
                }
            }

            const inserted = await client.query(
                `INSERT INTO withdrawals
                    (user_id, amount, method, account_number,
                     wallet_debited_at, referral_debited_at,
                     wallet_debit_amount, referral_debit_amount)
                 VALUES (
                    $1, $2, $3, $4,
                    CASE WHEN $5 > 0 THEN CURRENT_TIMESTAMP::text ELSE NULL END,
                    CASE WHEN $6 > 0 THEN CURRENT_TIMESTAMP::text ELSE NULL END,
                    $5, $6
                 )
                 RETURNING id`,
                [userId, value, method, accountNumber.trim(),
                 mainDebit, referralDebit]
            );

            const withdrawalId = inserted.rows[0].id;

            if (mainDebit > 0) {
                await client.query(
                    `INSERT INTO wallet_ledger
                     (wallet_id, user_id, entry_type, direction, amount,
                      reference_type, reference_id, idempotency_key, description)
                     VALUES ($1, $2, 'withdrawal', 'debit', $3,
                             'withdrawal', $4, $5, $6)`,
                    [mainId, userId, mainDebit, withdrawalId,
                     `withdrawal:${withdrawalId}:debit`,
                     "Réservation pour demande de retrait"]
                );
            }

            if (referralDebit > 0) {
                await client.query(
                    `INSERT INTO referral_ledger
                     (referral_wallet_id, user_id, entry_type, direction,
                      amount, reference_type, reference_id,
                      idempotency_key, description)
                     VALUES ($1, $2, 'withdrawal', 'debit', $3,
                             'withdrawal', $4, $5, $6)`,
                    [refId, userId, referralDebit, withdrawalId,
                     `unified_withdrawal:${withdrawalId}:debit`,
                     "Réservation pour demande de retrait"]
                );
            }

            return { withdrawalId };
        });

        return res.status(201).json({
            message: "Votre demande de retrait a été enregistrée et attend une vérification.",
            withdrawalId: result.withdrawalId,
            status: "pending",
            demoOnly: true
        });

    } catch (error) {
        if (error.message === "USER_NOT_FOUND") {
            return res.status(404).json({ message: "Utilisateur introuvable." });
        }
        if (error.message === "NO_INVESTMENTS") {
            return res.status(403).json({
                message: "Aucun investissement enregistré. Retrait impossible."
            });
        }
        if (error.message === "WAITING_PERIOD_NOT_FINISHED") {
            return res.status(403).json({
                message: "La période d'attente n'est pas encore terminée."
            });
        }
        if (error.message === "WALLET_NOT_FOUND") {
            return res.status(403).json({ message: "Portefeuille introuvable." });
        }
        if (error.message === "REFERRAL_WALLET_NOT_FOUND") {
            return res.status(403).json({
                message: "Portefeuille de parrainage introuvable."
            });
        }
        if (error.message === "INSUFFICIENT_BALANCE") {
            return res.status(403).json({
                message: "Solde insuffisant. Vos portefeuilles ne contiennent pas assez de fonds disponibles."
            });
        }

        console.error("WITHDRAWAL ERROR:", error);
        return res.status(500).json({
            message: "Une erreur est survenue lors de la demande de retrait."
        });
    }
});

// USER WITHDRAWAL HISTORY

app.get("/withdrawals/:userId", requireUser, async (req, res) => {
    try {
        const userId = Number(req.userId);

        if (!Number.isInteger(userId) || userId <= 0) {
            return res.status(400).json({
                message: "User ID bai dace ba"
            });
        }

        const user = await postgres.query(
            "SELECT id FROM users WHERE id = $1",
            [userId]
        );

        if (user.rowCount === 0) {
            return res.status(404).json({
                message: "Ba a sami mai amfani ba"
            });
        }

        const result = await postgres.query(
            `SELECT id, amount, method, account_number,
                    status, created_at, reviewed_at
             FROM withdrawals
             WHERE user_id = $1
             ORDER BY id DESC`,
            [userId]
        );

        const withdrawals = result.rows.map(row => ({
            ...row,
            id: Number(row.id),
            amount: Number(row.amount)
        }));

        return res.json({
            withdrawals,
            demoOnly: true
        });

    } catch (error) {
        console.error("USER WITHDRAWALS ERROR:", error);

        return res.status(500).json({
            message: "An samu kuskure wajen karanta bukatun cire kudi"
        });
    }
});

// ADMIN: ALL WITHDRAWAL REQUESTS

app.get("/admin/withdrawals", requireAdmin, async (req, res) => {
    try {
        const result = await postgres.query(
            `SELECT
                withdrawals.id,
                withdrawals.user_id,
                users.fullname,
                users.phone,
                withdrawals.amount,
                withdrawals.method,
                withdrawals.account_number,
                withdrawals.status,
                withdrawals.withdrawal_type,
                withdrawals.created_at,
                withdrawals.reviewed_at
             FROM withdrawals
             JOIN users ON users.id = withdrawals.user_id
             ORDER BY withdrawals.id DESC`
        );

        const withdrawals = result.rows.map(row => ({
            ...row,
            id: Number(row.id),
            user_id: Number(row.user_id),
            amount: Number(row.amount)
        }));

        return res.json({
            withdrawals,
            demoOnly: true
        });

    } catch (error) {
        console.error("ADMIN WITHDRAWALS ERROR:", error);

        return res.status(500).json({
            message: "An samu kuskure wajen karanta bukatun cire kudi"
        });
    }
});

// ADMIN: REVIEW WITHDRAWAL
app.patch("/admin/withdrawals/:id", requireAdmin, async (req, res) => {
    const withdrawalId = Number(req.params.id);
    const { status, payment_reference } = req.body;

    if (!Number.isInteger(withdrawalId) || withdrawalId <= 0) {
        return res.status(400).json({ message: "Withdrawal ID bai dace ba" });
    }

    if (!["approved", "rejected", "paid"].includes(status)) {
        return res.status(400).json({ message: "Status bai dace ba" });
    }

    if (
        status === "paid" &&
        (typeof payment_reference !== "string" || !payment_reference.trim())
    ) {
        return res.status(400).json({
            message: "Shigar da payment reference kafin tabbatar da biya"
        });
    }

    try {
        await postgres.withTransaction(async (client) => {
            const result = await client.query(
                `SELECT id, user_id, amount, status, withdrawal_type,
                        wallet_debited_at, wallet_refunded_at,
                        referral_debited_at, referral_refunded_at,
                        wallet_debit_amount, referral_debit_amount
                 FROM withdrawals
                 WHERE id = $1
                 FOR UPDATE`,
                [withdrawalId]
            );

            if (result.rows.length === 0) {
                const error = new Error("WITHDRAWAL_NOT_FOUND");
                error.code = "WITHDRAWAL_NOT_FOUND";
                throw error;
            }

            const withdrawal = result.rows[0];
            const oldStatus = withdrawal.status;

            const allowed =
                (oldStatus === "pending" &&
                    ["approved", "rejected"].includes(status)) ||
                (oldStatus === "approved" && status === "paid") ||
                (oldStatus === "approved" && status === "rejected" &&
                 withdrawal.withdrawal_type === "referral");

            if (!allowed) {
                const error = new Error("STATUS_CHANGED");
                error.code = "STATUS_CHANGED";
                throw error;
            }

            const isWalletWithdrawal =
                withdrawal.withdrawal_type === "general";

            const amount = Number(withdrawal.amount);
            const userId = Number(withdrawal.user_id);


            const mainRecorded = Number(withdrawal.wallet_debit_amount || 0);
            const referralRecorded = Number(withdrawal.referral_debit_amount || 0);

            // Ancien retrait: débiter le wallet principal une seule fois.
            // Les nouveaux retraits sont déjà débités lors de la demande.
            if (
                isWalletWithdrawal &&
                status !== "rejected" &&
                !withdrawal.wallet_debited_at &&
                mainRecorded === 0 &&
                referralRecorded === 0
            ) {
                const walletResult = await client.query(
                    `SELECT id, balance
                     FROM wallets
                     WHERE user_id = $1
                     FOR UPDATE`,
                    [userId]
                );

                if (
                    walletResult.rows.length === 0 ||
                    Number(walletResult.rows[0].balance) < amount
                ) {
                    const error = new Error("WALLET_INSUFFICIENT");
                    error.code = "WALLET_INSUFFICIENT";
                    throw error;
                }

                const walletId = Number(walletResult.rows[0].id);

                const debit = await client.query(
                    `UPDATE wallets
                     SET balance = balance - $1
                     WHERE id = $2 AND balance >= $1
                     RETURNING id`,
                    [amount, walletId]
                );

                if (debit.rowCount !== 1) {
                    const error = new Error("WALLET_INSUFFICIENT");
                    error.code = "WALLET_INSUFFICIENT";
                    throw error;
                }

                await client.query(
                    `INSERT INTO wallet_ledger
                     (wallet_id, user_id, entry_type, direction, amount,
                      reference_type, reference_id, idempotency_key, description)
                     VALUES ($1, $2, 'withdrawal', 'debit', $3,
                             'withdrawal', $4, $5, $6)`,
                    [
                        walletId, userId, amount, withdrawalId,
                        `withdrawal:${withdrawalId}:debit`,
                        "Débit ancien retrait"
                    ]
                );

                await client.query(
                    `UPDATE withdrawals
                     SET wallet_debited_at = CURRENT_TIMESTAMP::text,
                         wallet_debit_amount = $2
                     WHERE id = $1`,
                    [withdrawalId, amount]
                );
            }

            // Remboursement du montant réellement débité du wallet principal.
            if (
                isWalletWithdrawal &&
                status === "rejected" &&
                !withdrawal.wallet_refunded_at &&
                (mainRecorded > 0 || withdrawal.wallet_debited_at)
            ) {
                const refundAmount = mainRecorded > 0 ? mainRecorded : amount;

                const walletResult = await client.query(
                    `SELECT id FROM wallets
                     WHERE user_id = $1
                     FOR UPDATE`,
                    [userId]
                );

                if (walletResult.rows.length !== 1) {
                    const error = new Error("WALLET_NOT_FOUND");
                    error.code = "WALLET_NOT_FOUND";
                    throw error;
                }

                const walletId = Number(walletResult.rows[0].id);

                const refundLedger = await client.query(
                    `INSERT INTO wallet_ledger
                     (wallet_id, user_id, entry_type, direction, amount,
                      reference_type, reference_id, idempotency_key, description)
                     VALUES ($1, $2, 'withdrawal_refund', 'credit', $3,
                             'withdrawal', $4, $5, $6)
                     ON CONFLICT (idempotency_key) DO NOTHING
                     RETURNING id`,
                    [
                        walletId, userId, refundAmount, withdrawalId,
                        `withdrawal:${withdrawalId}:refund`,
                        "Remboursement retrait refusé"
                    ]
                );

                if (refundLedger.rowCount === 1) {
                    await client.query(
                        `UPDATE wallets
                         SET balance = balance + $1
                         WHERE id = $2`,
                        [refundAmount, walletId]
                    );
                }

                await client.query(
                    `UPDATE withdrawals
                     SET wallet_refunded_at = CURRENT_TIMESTAMP::text
                     WHERE id = $1`,
                    [withdrawalId]
                );
            }

            // Remboursement du wallet de parrainage:
            // nouveau retrait unifié ou ancien retrait referral.
            const isUnifiedReferralRefund =
                isWalletWithdrawal && referralRecorded > 0;

            const isLegacyReferralRefund =
                withdrawal.withdrawal_type === "referral" &&
                Boolean(withdrawal.referral_debited_at);

            if (
                status === "rejected" &&
                !withdrawal.referral_refunded_at &&
                (isUnifiedReferralRefund || isLegacyReferralRefund)
            ) {
                const refundAmount = isUnifiedReferralRefund
                    ? referralRecorded
                    : amount;

                const referralWalletResult = await client.query(
                    `SELECT id FROM referral_wallets
                     WHERE user_id = $1
                     FOR UPDATE`,
                    [userId]
                );

                if (referralWalletResult.rows.length !== 1) {
                    const error = new Error("REFERRAL_WALLET_NOT_FOUND");
                    error.code = "REFERRAL_WALLET_NOT_FOUND";
                    throw error;
                }

                const referralWalletId =
                    Number(referralWalletResult.rows[0].id);

                const refundKey = isUnifiedReferralRefund
                    ? `unified_withdrawal:${withdrawalId}:refund`
                    : `referral_withdrawal:${withdrawalId}:refund`;

                const refundLedger = await client.query(
                    `INSERT INTO referral_ledger
                     (referral_wallet_id, user_id, entry_type, direction,
                      amount, reference_type, reference_id, idempotency_key, description)
                     VALUES ($1, $2, 'referral_withdrawal_refund', 'credit',
                             $3, 'withdrawal', $4, $5, $6)
                     ON CONFLICT (idempotency_key) DO NOTHING
                     RETURNING id`,
                    [
                        referralWalletId, userId, refundAmount,
                        withdrawalId, refundKey,
                        "Remboursement retrait de parrainage refusé"
                    ]
                );

                if (refundLedger.rowCount === 1) {
                    await client.query(
                        `UPDATE referral_wallets
                         SET balance = balance + $1
                         WHERE id = $2`,
                        [refundAmount, referralWalletId]
                    );
                }

                await client.query(
                    `UPDATE withdrawals
                     SET referral_refunded_at = CURRENT_TIMESTAMP::text
                     WHERE id = $1`,
                    [withdrawalId]
                );
            }

            let updated;

            if (status === "paid") {
                updated = await client.query(
                    `UPDATE withdrawals
                     SET status = $1,
                         reviewed_at = CURRENT_TIMESTAMP::text,
                         paid_at = CURRENT_TIMESTAMP::text,
                         payment_reference = $2
                     WHERE id = $3 AND status = 'approved'
                     RETURNING id`,
                    [status, payment_reference.trim(), withdrawalId]
                );
            } else {
                updated = await client.query(
                    `UPDATE withdrawals
                     SET status = $1,
                         reviewed_at = CURRENT_TIMESTAMP::text
                     WHERE id = $2
                       AND (
                           status = 'pending'
                           OR (status = 'approved' AND withdrawal_type = 'referral')
                       )
                     RETURNING id`,
                    [status, withdrawalId]
                );
            }

            if (updated.rowCount !== 1) {
                const error = new Error("STATUS_CHANGED");
                error.code = "STATUS_CHANGED";
                throw error;
            }

            // Traitement du principal et des bénéfices associés.
            if (withdrawal.withdrawal_type === "principal") {
                if (status === "rejected") {
                    await client.query(
                        `UPDATE investments
                         SET principal_withdrawal_id = NULL
                         WHERE principal_withdrawal_id = $1`,
                        [withdrawalId]
                    );

                    await client.query(
                        `UPDATE investment_profit_periods
                         SET status = 'available',
                             withdrawal_id = NULL
                         WHERE withdrawal_id = $1
                           AND status = 'pending'`,
                        [withdrawalId]
                    );
                } else if (status === "paid") {
                    await client.query(
                        `UPDATE investments
                         SET principal_withdrawn_at = CURRENT_TIMESTAMP::text,
                             principal_withdrawal_id = NULL
                         WHERE principal_withdrawal_id = $1`,
                        [withdrawalId]
                    );

                    await client.query(
                        `UPDATE investment_profit_periods
                         SET status = 'paid',
                             claimed_at = CURRENT_TIMESTAMP::text
                         WHERE withdrawal_id = $1
                           AND status = 'pending'`,
                        [withdrawalId]
                    );
                }
            }

            await client.query(
                `INSERT INTO admin_actions
                 (entity_type, entity_id, action, actor, payment_reference)
                 VALUES ($1, $2, $3, $4, $5)`,
                [
                    "withdrawal",
                    withdrawalId,
                    status,
                    req.adminName || "admin",
                    status === "paid" ? payment_reference.trim() : null
                ]
            );
        });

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

    } catch (error) {
        console.error("WITHDRAWAL REVIEW ERROR:", error);

        if (error.code === "WITHDRAWAL_NOT_FOUND") {
            return res.status(404).json({
                message: "Ba a sami bukatar cire kudin ba"
            });
        }

        if (error.code === "STATUS_CHANGED") {
            return res.status(409).json({
                message: "Ba za a iya canza wannan matsayin ba"
            });
        }

        if (error.code === "WALLET_INSUFFICIENT") {
            return res.status(409).json({
                message: "Solde insuffisant pour valider cet ancien retrait."
            });
        }

        if (error.code === "WALLET_NOT_FOUND") {
            return res.status(409).json({
                message: "An kasa samun wallet domin mayar da kudin."
            });
        }

        if (error.code === "REFERRAL_WALLET_NOT_FOUND") {
            return res.status(409).json({
                message: "An kasa samun wallet na parrainage domin mayar da kudin."
            });
        }

        return res.status(500).json({
            message: "An samu kuskure wajen duba bukatar cire kudi"
        });
    }
});

// ADMIN: APPROVE OR REJECT DEPOSIT
// ADMIN: APPROVE OR REJECT DEPOSIT
app.patch("/admin/deposits/:id", requireAdmin, async (req, res) => {
    const depositId = Number(req.params.id);
    const { status } = req.body;

    if (!Number.isInteger(depositId) || depositId <= 0) {
        return res.status(400).json({ message: "Deposit ID bai dace ba" });
    }

    if (!["approved", "rejected"].includes(status)) {
        return res.status(400).json({ message: "Status bai dace ba" });
    }

    try {
        await postgres.withTransaction(async (client) => {
            const result = await client.query(
                `SELECT id, user_id, amount, status
                 FROM deposits
                 WHERE id = $1
                 FOR UPDATE`,
                [depositId]
            );

            if (result.rows.length === 0) {
                const error = new Error("DEPOSIT_NOT_FOUND");
                error.code = "DEPOSIT_NOT_FOUND";
                throw error;
            }

            const deposit = result.rows[0];

            if (deposit.status !== "pending") {
                const error = new Error("DEPOSIT_ALREADY_REVIEWED");
                error.code = "DEPOSIT_ALREADY_REVIEWED";
                throw error;
            }

            const updated = await client.query(
                `UPDATE deposits
                 SET status = $1,
                     reviewed_at = CURRENT_TIMESTAMP::text
                 WHERE id = $2 AND status = 'pending'
                 RETURNING id`,
                [status, depositId]
            );

            if (updated.rowCount !== 1) {
                const error = new Error("DEPOSIT_ALREADY_REVIEWED");
                error.code = "DEPOSIT_ALREADY_REVIEWED";
                throw error;
            }

            if (status === "approved") {
                await client.query(
                    `INSERT INTO wallets (user_id, balance)
                     VALUES ($1, 0)
                     ON CONFLICT (user_id) DO NOTHING`,
                    [deposit.user_id]
                );

                const walletResult = await client.query(
                    `SELECT id
                     FROM wallets
                     WHERE user_id = $1
                     FOR UPDATE`,
                    [deposit.user_id]
                );

                if (walletResult.rows.length === 0) {
                    const error = new Error("WALLET_NOT_FOUND");
                    error.code = "WALLET_NOT_FOUND";
                    throw error;
                }

                const walletId = Number(walletResult.rows[0].id);

                const existingCredit = await client.query(
                    `SELECT id
                     FROM wallet_ledger
                     WHERE idempotency_key = $1`,
                    [`deposit:${depositId}:credit`]
                );

                if (existingCredit.rows.length === 0) {
                    const credit = await client.query(
                        `UPDATE wallets
                         SET balance = balance + $1
                         WHERE id = $2
                         RETURNING id`,
                        [deposit.amount, walletId]
                    );

                    if (credit.rowCount !== 1) {
                        const error = new Error("WALLET_CREDIT_FAILED");
                        error.code = "WALLET_CREDIT_FAILED";
                        throw error;
                    }

                    await client.query(
                        `INSERT INTO wallet_ledger
                         (wallet_id, user_id, entry_type, direction, amount,
                          reference_type, reference_id, idempotency_key, description)
                         VALUES ($1, $2, 'deposit', 'credit', $3,
                                 'deposit', $4, $5, $6)`,
                        [
                            walletId,
                            deposit.user_id,
                            deposit.amount,
                            depositId,
                            `deposit:${depositId}:credit`,
                            "Deposit da Admin ya amince da shi"
                        ]
                    );
                }

                // REFERRAL_FIRST_DEPOSIT_REWARD
                const referredUser = await client.query(
                    `SELECT referred_by
                     FROM users
                     WHERE id = $1
                     FOR UPDATE`,
                    [deposit.user_id]
                );

                const referrerId = referredUser.rows[0]?.referred_by;
                const amount = Number(deposit.amount);

                if (referrerId && amount >= 2000) {
                    let rate = 0;

                    if (amount < 15000) rate = 0.05;
                    else if (amount < 20000) rate = 0.10;
                    else if (amount < 25000) rate = 0.15;
                    else rate = 0.20;

                    const rewardAmount = Math.round(amount * rate);

                    await client.query(
                        `INSERT INTO referral_wallets (user_id, balance)
                         VALUES ($1, 0)
                         ON CONFLICT (user_id) DO NOTHING`,
                        [referrerId]
                    );

                    const reward = await client.query(
                        `INSERT INTO referral_rewards
                         (referrer_user_id, referred_user_id,
                          deposit_id, deposit_amount, investment_amount,
                          reward_amount, reward_rate, status)
                         VALUES ($1, $2, $3, $4, $4, $5, $6, 'credited')
                         ON CONFLICT (referred_user_id) DO NOTHING
                         RETURNING id`,
                        [
                            referrerId,
                            deposit.user_id,
                            depositId,
                            amount,
                            rewardAmount,
                            rate
                        ]
                    );

                    if (reward.rowCount === 1) {
                        const refWallet = await client.query(
                            `SELECT id FROM referral_wallets
                             WHERE user_id = $1 FOR UPDATE`,
                            [referrerId]
                        );

                        if (refWallet.rowCount !== 1) {
                            throw new Error("REFERRAL_WALLET_NOT_FOUND");
                        }

                        const refWalletId = refWallet.rows[0].id;

                        const ledgerEntry = await client.query(
                            `INSERT INTO referral_ledger
                             (referral_wallet_id, user_id, entry_type,
                              direction, amount, reference_type,
                              reference_id, idempotency_key, description)
                             VALUES ($1, $2, 'referral_reward', 'credit',
                                     $3, 'deposit', $4, $5, $6)
                             ON CONFLICT (idempotency_key) DO NOTHING
                             RETURNING id`,
                            [
                                refWalletId,
                                referrerId,
                                rewardAmount,
                                depositId,
                                `referral_reward:${depositId}`,
                                "Ladan parrainage bayan amincewa da deposit na farko"
                            ]
                        );

                        if (ledgerEntry.rowCount === 1) {
                            await client.query(
                                `UPDATE referral_wallets
                                 SET balance = balance + $1
                                 WHERE id = $2`,
                                [rewardAmount, refWalletId]
                            );
                        }
                    }
                }
            }
        });

        return res.json({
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

        if (error.code === "DEPOSIT_NOT_FOUND") {
            return res.status(404).json({
                message: "Ba a sami bukatar dépôt ba"
            });
        }

        if (error.code === "DEPOSIT_ALREADY_REVIEWED") {
            return res.status(409).json({
                message: "An riga an duba wannan bukatar"
            });
        }

        if (error.code === "WALLET_NOT_FOUND" ||
            error.code === "WALLET_CREDIT_FAILED") {
            return res.status(500).json({
                message: "An kasa sabunta Wallet."
            });
        }

        return res.status(500).json({
            message: "An samu kuskure wajen duba bukatar dépôt"
        });
    }
});

// ADMIN: ALL DEPOSIT REQUESTS
app.get("/admin/deposits", requireAdmin, async (req, res) => {
    try {
        const result = await postgres.query(
            `SELECT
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
             ORDER BY deposits.id DESC`
        );

        const deposits = result.rows.map((row) => ({
            ...row,
            id: Number(row.id),
            user_id: Number(row.user_id),
            amount: Number(row.amount)
        }));

        return res.json({ deposits, demoOnly: true });

    } catch (error) {
        console.error("ADMIN DEPOSITS ERROR:", error);
        return res.status(500).json({
            message: "An samu kuskure wajen karanta bukatun dépôt"
        });
    }
});

// ADMIN: VIEW DEPOSIT RECEIPT SECURELY
app.get("/admin/deposits/:id/receipt", requireAdmin, async (req, res) => {
    try {
        const depositId = Number(req.params.id);

        if (!Number.isInteger(depositId) || depositId <= 0) {
            return res.status(400).json({
                message: "Deposit ID bai dace ba"
            });
        }

        const result = await postgres.query(
            "SELECT receipt_path FROM deposits WHERE id = $1",
            [depositId]
        );

        const deposit = result.rows[0];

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

        return res.sendFile(filePath);

    } catch (error) {
        console.error("ADMIN RECEIPT VIEW ERROR:", error);
        return res.status(500).json({
            message: "Une erreur est survenue lors de l’ouverture du reçu."
        });
    }
});


// DEPOSIT ROUTES - NEON POSTGRESQL

app.post("/deposits", requireUser, async (req, res) => {
    try {
        const userId = Number(req.userId);
        const value = Number(req.body.amount);
        const paymentMethod = String(req.body.method || "").toLowerCase();

        if (!Number.isInteger(value) || value < 1000 || value > 1000000) {
            return res.status(400).json({
                message: "Le montant doit être compris entre 1 000 et 1 000 000 FCFA."
            });
        }

        if (!["nita", "amana"].includes(paymentMethod)) {
            return res.status(400).json({
                message: "Le mode de paiement sélectionné est invalide."
            });
        }

        const result = await postgres.query(
            `INSERT INTO deposits (user_id, amount, method)
             VALUES ($1, $2, $3)
             RETURNING id`,
            [userId, value, paymentMethod]
        );

        const depositId = Number(result.rows[0].id);

        return res.status(201).json({
            message: "Votre demande de dépôt a été enregistrée.",
            depositId,
            amount: value,
            method: paymentMethod,
            status: "pending"
        });
    } catch (error) {
        console.error("DEPOSIT ERROR:", error);
        return res.status(500).json({
            message: "Une erreur est survenue lors de l'envoi de votre demande."
        });
    }
});


app.post("/deposits/:depositId/receipt", requireUser, (req, res) => {
    console.log("UPLOAD RECEIPT ROUTE HIT:", req.params.depositId);

    uploadReceipt.single("receipt")(req, res, async (uploadError) => {
        if (uploadError) {
            return res.status(400).json({
                message: uploadError.message || "Impossible de recevoir le reçu."
            });
        }

        const removeUploadedFile = () => {
            if (req.file && req.file.path && fs.existsSync(req.file.path)) {
                try {
                    fs.unlinkSync(req.file.path);
                } catch (fileError) {
                    console.error("RECEIPT CLEANUP ERROR:", fileError);
                }
            }
        };

        try {
            const depositId = Number(req.params.depositId);
            const userId = Number(req.userId);

            if (!Number.isInteger(depositId) || depositId <= 0) {
                removeUploadedFile();
                return res.status(400).json({
                    message: "L'identifiant du dépôt est invalide."
                });
            }

            if (!req.file) {
                return res.status(400).json({
                    message: "Veuillez sélectionner une image de reçu ou un fichier PDF."
                });
            }

            const receiptType = detectReceiptType(req.file.path);

            if (!receiptType) {
                removeUploadedFile();
                return res.status(400).json({
                    message: "Le fichier doit être un JPG, PNG ou PDF valide."
                });
            }

            const verifiedPath = req.file.path + receiptType.extension;
            fs.renameSync(req.file.path, verifiedPath);
            req.file.path = verifiedPath;

            const check = await postgres.query(
                `SELECT id
                 FROM deposits
                 WHERE id = $1
                   AND user_id = $2
                   AND status = 'pending'`,
                [depositId, userId]
            );

            if (check.rows.length === 0) {
                removeUploadedFile();
                return res.status(404).json({
                    message: "Aucune demande de dépôt en attente de vérification n'a été trouvée."
                });
            }

            const receiptPath = path.relative(__dirname, req.file.path);

            const updated = await postgres.query(
                `UPDATE deposits
                 SET receipt_path = $1
                 WHERE id = $2
                   AND user_id = $3
                   AND status = 'pending'
                 RETURNING id`,
                [receiptPath, depositId, userId]
            );

            if (updated.rows.length !== 1) {
                removeUploadedFile();
                return res.status(409).json({
                    message: "Cette demande de dépôt a déjà été modifiée."
                });
            }

            return res.json({
                message: "Votre reçu a été envoyé avec succès. En attente de vérification par l'administrateur.",
                depositId,
                status: "pending"
            });
        } catch (error) {
            removeUploadedFile();
            console.error("RECEIPT UPLOAD ERROR:", error);
            return res.status(500).json({
                message: "Une erreur est survenue lors de l'enregistrement du reçu."
            });
        }
    });
});


app.get("/deposits/:userId", requireUser, async (req, res) => {
    try {
        const userId = Number(req.userId);

        const result = await postgres.query(
            `SELECT id, amount, method, status, created_at
             FROM deposits
             WHERE user_id = $1
             ORDER BY id DESC`,
            [userId]
        );

        const deposits = result.rows.map(row => ({
            ...row,
            id: Number(row.id),
            amount: Number(row.amount)
        }));

        return res.json({ deposits });
    } catch (error) {
        console.error("DEPOSIT HISTORY ERROR:", error);
        return res.status(500).json({
            message: "Une erreur est survenue lors du chargement de l'historique."
        });
    }
});


// USER WALLET - READ ONLY - NEON POSTGRESQL
app.get("/wallet", requireUser, async (req, res) => {
    try {
        const userId = Number(req.userId);

        const walletResult = await postgres.query(
            "SELECT id, balance FROM wallets WHERE user_id = $1",
            [userId]
        );

        if (walletResult.rows.length === 0) {
            return res.status(404).json({
                message: "Aucun portefeuille n'a été trouvé pour ce compte."
            });
        }

        const wallet = {
            id: Number(walletResult.rows[0].id),
            balance: Number(walletResult.rows[0].balance)
        };

        const totalsResult = await postgres.query(
            `SELECT
                COALESCE(SUM(CASE WHEN direction = 'credit' THEN amount ELSE 0 END), 0) AS total_credits,
                COALESCE(SUM(CASE WHEN direction = 'debit' THEN amount ELSE 0 END), 0) AS total_debits
             FROM wallet_ledger
             WHERE user_id = $1`,
            [userId]
        );

        const historyResult = await postgres.query(
            `SELECT entry_type, direction, amount, reference_type,
                    reference_id, description, created_at
             FROM wallet_ledger
             WHERE user_id = $1
             ORDER BY id DESC
             LIMIT 50`,
            [userId]
        );

        const totals = totalsResult.rows[0];

        const history = historyResult.rows.map(row => ({
            ...row,
            amount: Number(row.amount),
            reference_id: row.reference_id === null
                ? null
                : Number(row.reference_id)
        }));

        return res.json({
            wallet,
            totalCredits: Number(totals.total_credits),
            totalDebits: Number(totals.total_debits),
            history
        });
    } catch (error) {
        console.error("WALLET ERROR:", error);
        return res.status(500).json({
            message: "Une erreur est survenue lors du chargement du portefeuille."
        });
    }
});



// REFERRAL WALLET - BALANCE AND HISTORY
app.get("/referral-wallet", requireUser, async (req, res) => {
    try {
        const userId = Number(req.userId);

        const walletResult = await postgres.query(
            `SELECT id, balance
             FROM referral_wallets
             WHERE user_id = $1`,
            [userId]
        );

        if (walletResult.rows.length !== 1) {
            return res.status(404).json({
                message: "Portefeuille de parrainage introuvable."
            });
        }

        const wallet = walletResult.rows[0];

        const totalsResult = await postgres.query(
            `SELECT
                COALESCE(SUM(amount) FILTER (WHERE direction = 'credit'), 0) AS credits,
                COALESCE(SUM(amount) FILTER (WHERE direction = 'debit'), 0) AS debits
             FROM referral_ledger
             WHERE user_id = $1`,
            [userId]
        );

        const historyResult = await postgres.query(
            `SELECT id, entry_type, direction, amount,
                    reference_type, reference_id, description, created_at
             FROM referral_ledger
             WHERE user_id = $1
             ORDER BY id DESC
             LIMIT 50`,
            [userId]
        );

        return res.json({
            wallet: {
                id: Number(wallet.id),
                balance: Number(wallet.balance)
            },
            totalCredits: Number(totalsResult.rows[0].credits),
            totalDebits: Number(totalsResult.rows[0].debits),
            history: historyResult.rows
        });
    } catch (error) {
        console.error("REFERRAL WALLET ERROR:", error);
        return res.status(500).json({
            message: "Impossible de charger le portefeuille de parrainage."
        });
    }
});


// REFERRAL WITHDRAWAL - SEPARATE FROM GENERAL WALLET
app.post("/referral-withdrawals", requireUser, (req, res) => {
    return res.status(410).json({
        message: "Cette méthode de retrait n'est plus disponible. Utilisez le formulaire de retrait principal."
    });
});

// REFERRAL COUNT - AUTHENTICATED USER ONLY - NEON POSTGRESQL
app.get("/referrals", requireUser, async (req, res) => {
    try {
        const result = await postgres.query(
            "SELECT COUNT(*) AS total FROM users WHERE referred_by = $1",
            [Number(req.userId)]
        );

        return res.json({
            total: Number(result.rows[0].total || 0)
        });
    } catch (error) {
        console.error("REFERRAL COUNT ERROR:", error);
        return res.status(500).json({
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
        const databaseInfo = await postgres.healthCheck();

        console.log("Neon PostgreSQL connected successfully!");
        console.log("Database:", databaseInfo.database);

        app.listen(process.env.PORT || 3000, "0.0.0.0", () => {
            console.log(`APP INVESTISSEMENT running on port ${process.env.PORT || 3000}`);
        });
    } catch (error) {
        console.error("NEON DATABASE CONNECTION ERROR:", error);
        process.exit(1);
    }
}

startServer();
