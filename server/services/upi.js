const crypto = require("crypto");
const QRCode = require("qrcode");
const { getPaymentConfiguration } = require("./billingConfig");

function makeReference() {
    return `WS-${crypto.randomBytes(8).toString("hex").toUpperCase()}`;
}

function buildUpiLink({ amountPaise, reference, note }, env = process.env) {
    const config = getPaymentConfiguration(env);
    if (!config.enabled) {
        throw new Error("Manual UPI payments are not configured.");
    }
    if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) {
        throw new Error("A valid server-calculated payment amount is required.");
    }

    const params = new URLSearchParams({
        pa: config.upiId,
        pn: config.payeeName,
        am: (amountPaise / 100).toFixed(2),
        cu: config.currency,
        tn: note,
        tr: reference,
    });
    return `upi://pay?${params.toString()}`;
}

function buildQr(link) {
    return QRCode.toDataURL(link, { width: 280, margin: 1 });
}

module.exports = { buildQr, buildUpiLink, makeReference };
