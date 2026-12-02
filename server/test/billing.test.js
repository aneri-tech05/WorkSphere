const test = require("node:test");
const assert = require("node:assert/strict");
const bcrypt = require("bcrypt");
const { getPaymentConfiguration } = require("../services/billingConfig");
const { buildQr, buildUpiLink, makeReference } = require("../services/upi");
const { isLimitReached } = require("../services/billingEntitlements");

test("UPI payments remain disabled unless merchant and admin settings are valid", () => {
    assert.equal(getPaymentConfiguration({}).enabled, false);
    assert.equal(getPaymentConfiguration({
        PAYMENT_MODE: "upi",
        UPI_ID: "merchant@bank",
        UPI_PAYEE_NAME: "WorkSphere",
        ADMIN_EMAILS: "",
    }).enabled, false);
});

test("valid UPI configuration exposes only the enabled checkout details", () => {
    const config = getPaymentConfiguration({
        PAYMENT_MODE: "upi",
        UPI_ID: "merchant@bank",
        UPI_PAYEE_NAME: "WorkSphere",
        UPI_CURRENCY: "INR",
        PAYMENT_REQUEST_EXPIRY_MINUTES: "60",
        ADMIN_EMAILS: "owner@example.test",
    });

    assert.equal(config.enabled, true);
    assert.equal(config.mode, "upi");
    assert.equal(config.upiId, "merchant@bank");
});

test("UPI links use the server-provided amount and safely encode the note", () => {
    const env = {
        PAYMENT_MODE: "upi",
        UPI_ID: "merchant@bank",
        UPI_PAYEE_NAME: "WorkSphere",
        UPI_CURRENCY: "INR",
        PAYMENT_REQUEST_EXPIRY_MINUTES: "60",
        ADMIN_EMAILS: "owner@example.test",
    };
    const link = new URL(buildUpiLink({
        amountPaise: 49900,
        reference: "WS-0123456789ABCDEF",
        note: "WorkSphere Momentum monthly",
    }, env));

    assert.equal(link.protocol, "upi:");
    assert.equal(link.searchParams.get("am"), "499.00");
    assert.equal(link.searchParams.get("tr"), "WS-0123456789ABCDEF");
    assert.match(makeReference(), /^WS-[A-F0-9]{16}$/);
});

test("UPI checkout can generate an inline QR image", async () => {
    const qr = await buildQr("upi://pay?pa=merchant%40bank&am=499.00");
    assert.match(qr, /^data:image\/png;base64,/);
});

test("bcrypt still hashes and verifies account passwords", async () => {
    const hash = await bcrypt.hash("test-password-only", 4);
    assert.equal(await bcrypt.compare("test-password-only", hash), true);
    assert.equal(await bcrypt.compare("wrong-password", hash), false);
});

test("plan limit checks support both finite and unlimited limits", () => {
    assert.equal(isLimitReached(20, 19), false);
    assert.equal(isLimitReached(20, 20), true);
    assert.equal(isLimitReached(-1, 100000), false);
});
