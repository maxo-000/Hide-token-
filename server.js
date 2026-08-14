const express = require("express");

const app = express();
app.use(express.json());

const PORT = process.env.PORT || 3000;

// توکن GitHub را فقط از Environment Variable می‌خواند
const GITHUB_TOKEN = process.env.GITHUB_TOKEN;

if (!GITHUB_TOKEN) {
    console.warn("WARNING: GITHUB_TOKEN is not set.");
}

// GitHub
const REPO = "MAXO-000/PRIME-PANEL";
const FILE_PATH = "MAXO USER";

const API_URL =
    `https://api.github.com/repos/${REPO}/contents/${encodeURIComponent(FILE_PATH)}`;

app.get("/", (req, res) => {
    res.send("MAXO backend is running.");
});

app.post("/api/verify", async (req, res) => {

    const {
        key,
        device_id,
        ip,
        device_model
    } = req.body || {};

    // بررسی ورودی
    if (!key || !device_id) {
        return res.status(400).json({
            error: "key و device_id لازمه"
        });
    }

    try {

        // =========================
        // 1. دریافت فایل از GitHub
        // =========================

        const getResp = await fetch(API_URL, {
            headers: {
                Authorization: `Bearer ${GITHUB_TOKEN}`,
                "User-Agent": "MAXO-Backend",
                Accept: "application/vnd.github+json"
            }
        });

        if (!getResp.ok) {

            const errorText = await getResp.text();

            console.error(
                "GitHub GET Error:",
                getResp.status,
                errorText
            );

            return res.status(502).json({
                error: "خطا در خواندن فایل از گیت‌هاب"
            });
        }

        const fileData = await getResp.json();

        const sha = fileData.sha;

        const decoded =
            Buffer.from(
                fileData.content,
                "base64"
            ).toString("utf-8");

        let users;

        try {

            users = JSON.parse(decoded);

        } catch (e) {

            console.error(
                "MAXO USER JSON Error:",
                e
            );

            return res.status(500).json({
                error: "فرمت فایل MAXO USER اشتباه است"
            });
        }

        if (!Array.isArray(users)) {

            return res.status(500).json({
                error: "MAXO USER باید یک JSON Array باشد"
            });
        }

        // =========================
        // 2. پیدا کردن Key
        // =========================

        const user = users.find(
            (u) => u.key === key
        );

        if (!user) {

            return res.status(200).json({
                status: "wrong_key"
            });
        }

        // =========================
        // 3. بررسی Device ID
        // =========================

        if (user.device_id !== device_id) {

            return res.status(200).json({
                status: "device_mismatch"
            });
        }

        // =========================
        // 4. بررسی تاریخ انقضا
        // فرمت:
        // dd-MM-yyyy
        // =========================

        if (!user.expirydate) {

            return res.status(200).json({
                status: "expired"
            });
        }

        const parts =
            user.expirydate
                .split("-")
                .map(Number);

        if (parts.length !== 3) {

            return res.status(500).json({
                error: "فرمت expirydate اشتباه است"
            });
        }

        const day = parts[0];
        const month = parts[1];
        const year = parts[2];

        const expiryDate =
            new Date(
                year,
                month - 1,
                day,
                23,
                59,
                59,
                999
            );

        const now = new Date();

        if (
            isNaN(expiryDate.getTime()) ||
            now > expiryDate
        ) {

            return res.status(200).json({
                status: "expired"
            });
        }

        // =========================
        // 5. ذخیره IP و مدل دستگاه
        // =========================

        user.last_ip =
            ip || "unknown";

        user.device_model =
            device_model || "unknown";

        // =========================
        // 6. تبدیل دوباره JSON
        // =========================

        const newContent =
            Buffer.from(
                JSON.stringify(
                    users,
                    null,
                    4
                )
            ).toString("base64");

        // =========================
        // 7. آپدیت GitHub
        // =========================

        const putResp =
            await fetch(API_URL, {
                method: "PUT",

                headers: {
                    Authorization:
                        `Bearer ${GITHUB_TOKEN}`,

                    "User-Agent":
                        "MAXO-Backend",

                    "Content-Type":
                        "application/json",

                    Accept:
                        "application/vnd.github+json"
                },

                body: JSON.stringify({

                    message:
                        `Update login info for ${key}`,

                    content:
                        newContent,

                    sha:
                        sha,

                    branch:
                        "main"
                })
            });

        if (!putResp.ok) {

            const errorText =
                await putResp.text();

            console.error(
                "GitHub PUT Error:",
                putResp.status,
                errorText
            );

            // لاگین را خراب نمی‌کنیم؛
            // فقط ذخیره اطلاعات شکست خورده
        }

        // =========================
        // 8. محاسبه روزهای باقی‌مانده
        // =========================

        const diffMs =
            expiryDate.getTime() -
            now.getTime();

        const daysLeft =
            Math.floor(
                diffMs /
                (1000 * 60 * 60 * 24)
            );

        // =========================
        // 9. پاسخ به برنامه
        // =========================

        return res.status(200).json({

            status: "ok",

            days_left:
                daysLeft > 250
                    ? "permanent"
                    : daysLeft,

            country:
                user.country || "نامشخص",

            city:
                user.city || "نامشخص",

            isp:
                user.isp || "نامشخص",

            is_vpn:
                user.is_vpn || "خیر"
        });

    } catch (err) {

        console.error(
            "SERVER ERROR:",
            err
        );

        return res.status(500).json({
            error: "internal_error"
        });
    }
});

app.listen(
    PORT,
    () => {
        console.log(
            `MAXO backend running on port ${PORT}`
        );
    }
);