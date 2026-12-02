const pool = require("../db");
const { getAdminEmails } = require("../services/billingConfig");

async function requireAdmin(req, res, next) {
    const allowedEmails = getAdminEmails();
    if (allowedEmails.length === 0) {
        return res.status(403).json({ success: false, message: "Admin access is not configured" });
    }

    try {
        const result = await pool.query(
            "SELECT email FROM users WHERE id = $1",
            [req.user.id]
        );
        const email = String(result.rows[0]?.email || "").toLowerCase();
        if (!allowedEmails.includes(email)) {
            return res.status(403).json({ success: false, message: "Admin access required" });
        }
        return next();
    } catch (error) {
        console.error("Admin authorization error:", error.message);
        return res.status(500).json({ success: false, message: "Could not verify admin access" });
    }
}

module.exports = requireAdmin;
