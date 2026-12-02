const UPI_ID_PATTERN = /^[a-zA-Z0-9._-]+@[a-zA-Z0-9.-]+$/;

function getAdminEmails(env = process.env) {
    return String(env.ADMIN_EMAILS || "")
        .split(",")
        .map((email) => email.trim().toLowerCase())
        .filter(Boolean);
}

function getPaymentConfiguration(env = process.env) {
    const mode = String(env.PAYMENT_MODE || "disabled").trim().toLowerCase();
    const upiId = String(env.UPI_ID || "").trim();
    const payeeName = String(env.UPI_PAYEE_NAME || "").trim();
    const currency = String(env.UPI_CURRENCY || "INR").trim().toUpperCase();
    const expiryMinutes = Number(env.PAYMENT_REQUEST_EXPIRY_MINUTES || 60);
    const enabled = mode === "upi"
        && UPI_ID_PATTERN.test(upiId)
        && Boolean(payeeName)
        && currency === "INR"
        && getAdminEmails(env).length > 0
        && Number.isInteger(expiryMinutes)
        && expiryMinutes >= 5
        && expiryMinutes <= 1440;

    return {
        enabled,
        mode: enabled ? "upi" : "disabled",
        upiId: enabled ? upiId : null,
        payeeName: enabled ? payeeName : null,
        currency: "INR",
        expiryMinutes: enabled ? expiryMinutes : null,
    };
}

module.exports = { getAdminEmails, getPaymentConfiguration };
