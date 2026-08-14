const express = require("express");
const app = express();
app.use(express.json());

const PORT = process.env.PORT || 3000;
const GITHUB_TOKEN = process.env.GITHUB_TOKEN;

if (!GITHUB_TOKEN) {
  console.warn("WARNING: GITHUB_TOKEN is not set.");
}

const REPO = "MAXO-000/PRIME-PANEL";
const FILE_PATH = "MAXO USER";
const API_URL = `https://api.github.com/repos/${REPO}/contents/${encodeURIComponent(FILE_PATH)}`;

// تابع تشخیص هوشمند اپراتورهای ایرانی
function detectIranianOperator(ispName) {
  if (!ispName) return "نامشخص";
  const name = ispName.toLowerCase();

  if (name.includes("irancell") || name.includes("mtn")) return "ایرانسل (Irancell)";
  if (name.includes("mci") || name.includes("mobile telecommunication company of iran") || name.includes("hamrah")) return "همراه اول (MCI)";
  if (name.includes("rightel")) return "رایتل (Rightel)";
  if (name.includes("shatel")) return "شاتل (Shatel)";
  if (name.includes("aptel")) return "آپتل (Aptel)";
  if (name.includes("asiatech")) return "آسیاتک (Asiatech)";
  if (name.includes("pars online") || name.includes("parsonline")) return "پارس آنلاین";
  if (name.includes("pishgaman")) return "پیشگامان";
  if (name.includes("hiweb")) return "های‌وب (HiWeb)";
  if (name.includes("samannet") || name.includes("samantel")) return "سامانتل";
  if (name.includes("mobinnet") || name.includes("mobin net")) return "مبین‌نت (Mobinnet)";
  if (name.includes("tci") || name.includes("telecommunication company") || name.includes("telecommunicationcompany")) return "مخابرات ایران (TCI / اینترنت خانگی)";
  if (name.includes("zitel")) return "زیتل (Zitel)";
  if (name.includes("datak")) return "داتک";
  if (name.includes("rasana")) return "رسانه افزار";

  return ispName;
}

app.get("/", (req, res) => {
  res.send("MAXO backend is running.");
});

app.post("/api/verify", async (req, res) => {
  const { key, device_id, ip, device_model } = req.body || {};

  if (!key || !device_id) {
    return res.status(400).json({ error: "key و device_id لازمه" });
  }

  try {
    // 1. استعلام اطلاعات IP و اپراتور
    let country = "نامشخص";
    let city = "نامشخص";
    let isp = "نامشخص";
    let isVpn = "خیر";

    if (ip && ip !== "unknown") {
      try {
        const ipRes = await fetch(`http://ip-api.com/json/${ip}?fields=status,country,city,isp,org,mobile,proxy,hosting`);
        if (ipRes.ok) {
          const ipData = await ipRes.json();
          if (ipData.status === "success") {
            country = ipData.country || "نامشخص";
            city = ipData.city || "نامشخص";
            const rawIsp = ipData.isp || ipData.org || "";
            isp = detectIranianOperator(rawIsp);
            if (ipData.proxy === true || ipData.hosting === true) {
              isVpn = "بله (فیلترشکن / پروکسی)";
            }
          }
        }
      } catch (err) {
        console.error("خطا در دریافت اطلاعات IP:", err);
      }
    }

    // 2. دریافت فایل از GitHub
    const getResp = await fetch(API_URL, {
      headers: {
        Authorization: `token ${GITHUB_TOKEN}`,
        "User-Agent": "MAXO-Backend",
        Accept: "application/vnd.github+json"
      }
    });

    if (!getResp.ok) {
      console.error("GitHub GET Error:", getResp.status, await getResp.text());
      return res.status(502).json({ error: "خطا در خواندن فایل از گیت‌هاب" });
    }

    const fileData = await getResp.json();
    const sha = fileData.sha;
    const decoded = Buffer.from(fileData.content, "base64").toString("utf-8");
    let users = JSON.parse(decoded);

    // 3. پیدا کردن کاربر و بررسی سلامت
    const user = users.find((u) => u.key === key);
    if (!user) return res.status(200).json({ status: "wrong_key" });
    if (user.device_id !== device_id) return res.status(200).json({ status: "device_mismatch" });

    if (!user.expirydate) return res.status(200).json({ status: "expired" });

    const parts = user.expirydate.split("-").map(Number);
    const expiryDate = new Date(parts[2], parts[1] - 1, parts[0], 23, 59, 59, 999);
    const now = new Date();

    if (isNaN(expiryDate.getTime()) || now > expiryDate) {
      return res.status(200).json({ status: "expired" });
    }

    // 4. ذخیره اطلاعات کامل جدید روی کاربر
    user.last_ip = ip || "unknown";
    user.device_model = device_model || "unknown";
    user.country = country;
    user.city = city;
    user.isp = isp;
    user.is_vpn = isVpn;

    // 5. آپدیت مجدد روی GitHub
    const newContent = Buffer.from(JSON.stringify(users, null, 4)).toString("base64");
    await fetch(API_URL, {
      method: "PUT",
      headers: {
        Authorization: `token ${GITHUB_TOKEN}`,
        "User-Agent": "MAXO-Backend",
        "Content-Type": "application/json",
        Accept: "application/vnd.github+json"
      },
      body: JSON.stringify({
        message: `Update login info for ${key}`,
        content: newContent,
        sha: sha,
        branch: "main"
      })
    });

    // 6. محاسبه روزهای باقی‌مانده و پاسخ نهایی
    const diffMs = expiryDate.getTime() - now.getTime();
    const daysLeft = Math.floor(diffMs / (1000 * 60 * 60 * 24));

    return res.status(200).json({
      status: "ok",
      days_left: daysLeft > 250 ? "permanent" : daysLeft,
      country,
      city,
      isp,
      is_vpn: isVpn
    });

  } catch (err) {
    console.error("SERVER ERROR:", err);
    return res.status(500).json({ error: "internal_error" });
  }
});

app.listen(PORT, () => {
  console.log(`MAXO backend running on port ${PORT}`);
});
