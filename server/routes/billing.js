const express = require("express");
const { z } = require("zod");
const pool = require("../db");
const authenticateToken = require("../middleware/authMiddleware");
const requireAdmin = require("../middleware/requireAdmin");
const { getAdminEmails, getPaymentConfiguration } = require("../services/billingConfig");
const { getAccountEntitlement, getPlan } = require("../services/billingEntitlements");
const { buildQr, buildUpiLink, makeReference } = require("../services/upi");

const router = express.Router();
const paymentSchema = z.object({
    planCode: z.enum(["spark", "momentum", "summit"]),
    cycle: z.enum(["monthly", "yearly"]),
});
const utrSchema = z.object({
    requestId: z.coerce.number().int().positive().max(2147483647),
    utr: z.string().regex(/^\d{12}$/, "UTR must contain exactly 12 digits"),
});

function reportServerError(res, error, context, message) {
    console.error(`${context}:`, error.message);
    return res.status(500).json({ success: false, message });
}

function getValidationMessage(error) {
    return error.issues?.[0]?.message || "Invalid request";
}

function getPositiveId(value) {
    const id = Number(value);
    return Number.isSafeInteger(id) && id > 0 && id <= 2147483647 ? id : null;
}

router.get("/config", (req, res) => {
    const config = getPaymentConfiguration();
    res.json({
        success: true,
        paymentEnabled: config.enabled,
        mode: config.mode,
        currency: config.currency,
    });
});

router.get("/plans", async (req, res) => {
    try {
        const result = await pool.query(
            `SELECT code, name, price_monthly, price_yearly, limits
             FROM plans
             WHERE code <> 'free'
             ORDER BY price_monthly ASC`
        );
        res.json({
            success: true,
            plans: result.rows.map((plan) => ({
                code: plan.code,
                name: plan.name,
                priceMonthly: Number(plan.price_monthly),
                priceYearly: Number(plan.price_yearly),
                limits: plan.limits,
            })),
        });
    } catch (error) {
        reportServerError(res, error, "Get billing plans error", "Could not load billing plans");
    }
});

router.get("/summary", authenticateToken, async (req, res) => {
    try {
        const entitlement = await getAccountEntitlement(pool, req.user.id);
        if (!entitlement) {
            return res.status(404).json({ success: false, message: "User not found" });
        }

        await pool.query(
            `UPDATE payment_requests
             SET status = 'expired'
             WHERE user_id = $1 AND status = 'pending' AND expires_at <= now()`,
            [req.user.id]
        );

        const [usageResult, projectUsageResult, requestResult, userResult] = await Promise.all([
            pool.query(
                `SELECT COUNT(DISTINCT p.id)::integer AS projects,
                        COUNT(t.id)::integer AS tasks
                 FROM projects p
                 LEFT JOIN tasks t ON t.project_id = p.id
                 WHERE p.owner_id = $1`,
                [req.user.id]
            ),
            pool.query(
                `SELECT p.id, p.name, COUNT(t.id)::integer AS tasks
                 FROM projects p
                 LEFT JOIN tasks t ON t.project_id = p.id
                 WHERE p.owner_id = $1
                 GROUP BY p.id
                 ORDER BY p.created_at DESC`,
                [req.user.id]
            ),
            pool.query(
                `SELECT id, reference, amount, billing_cycle, status, expires_at, created_at
                 FROM payment_requests
                 WHERE user_id = $1 AND status IN ('pending', 'submitted')
                 ORDER BY created_at DESC
                 LIMIT 1`,
                [req.user.id]
            ),
            pool.query("SELECT email FROM users WHERE id = $1", [req.user.id]),
        ]);

        const usage = usageResult.rows[0];
        const config = getPaymentConfiguration();
        const adminEmails = getAdminEmails();
        const accountEmail = String(userResult.rows[0]?.email || "").toLowerCase();
        const trialEnd = new Date(entitlement.trialEndsAt).getTime();
        const trialDaysRemaining = entitlement.status === "trialing"
            ? Math.max(0, Math.ceil((trialEnd - Date.now()) / 86400000))
            : 0;

        res.json({
            success: true,
            billing: {
                status: entitlement.status,
                plan: entitlement.plan,
                trialStartedAt: entitlement.trialStartedAt,
                trialEndsAt: entitlement.trialEndsAt,
                trialDaysRemaining,
                subscription: entitlement.subscription,
                usage: {
                    projects: Number(usage.projects),
                    tasks: Number(usage.tasks),
                    projectsById: projectUsageResult.rows.map((project) => ({
                        id: project.id,
                        name: project.name,
                        tasks: Number(project.tasks),
                    })),
                },
                paymentEnabled: config.enabled,
                isAdmin: adminEmails.includes(accountEmail),
                openPaymentRequest: requestResult.rows[0] ? {
                    id: Number(requestResult.rows[0].id),
                    reference: requestResult.rows[0].reference,
                    amount: Number(requestResult.rows[0].amount),
                    billingCycle: requestResult.rows[0].billing_cycle,
                    status: requestResult.rows[0].status,
                    expiresAt: requestResult.rows[0].expires_at,
                    createdAt: requestResult.rows[0].created_at,
                } : null,
            },
        });
    } catch (error) {
        reportServerError(res, error, "Get billing summary error", "Could not load billing details");
    }
});

router.post("/upi/create", authenticateToken, async (req, res) => {
    const config = getPaymentConfiguration();
    if (!config.enabled) {
        return res.status(503).json({
            success: false,
            message: "Manual UPI payments are not configured",
        });
    }

    const parsedBody = paymentSchema.safeParse(req.body);
    if (!parsedBody.success) {
        return res.status(400).json({
            success: false,
            message: getValidationMessage(parsedBody.error),
        });
    }

    const { planCode, cycle } = parsedBody.data;
    let client;
    try {
        client = await pool.connect();
        await client.query("BEGIN");

        const userResult = await client.query(
            "SELECT id FROM users WHERE id = $1 FOR UPDATE",
            [req.user.id]
        );
        if (!userResult.rows[0]) {
            await client.query("ROLLBACK");
            return res.status(404).json({ success: false, message: "User not found" });
        }

        const entitlement = await getAccountEntitlement(client, req.user.id);
        if (entitlement.status === "active") {
            await client.query("ROLLBACK");
            return res.status(409).json({
                success: false,
                message: "Your paid plan is active until it expires. You can choose a plan again afterward.",
            });
        }

        const plan = await getPlan(client, planCode);
        const amount = cycle === "yearly" ? plan.priceYearly : plan.priceMonthly;
        if (!Number.isSafeInteger(amount) || amount <= 0) {
            await client.query("ROLLBACK");
            return res.status(400).json({ success: false, message: "This plan price is not configured" });
        }

        await client.query(
            `UPDATE payment_requests
             SET status = 'expired'
             WHERE user_id = $1 AND status = 'pending' AND expires_at <= now()`,
            [req.user.id]
        );

        const reference = makeReference();
        const upiLink = buildUpiLink({
            amountPaise: amount,
            reference,
            note: `WorkSphere ${plan.name} ${cycle} ${reference}`,
        });
        const qr = await buildQr(upiLink);
        const result = await client.query(
            `INSERT INTO payment_requests (user_id, plan_id, billing_cycle, amount, reference, expires_at)
             VALUES ($1, (SELECT id FROM plans WHERE code = $2), $3, $4, $5,
                     now() + ($6 * INTERVAL '1 minute'))
             RETURNING id, expires_at`,
            [req.user.id, planCode, cycle, amount, reference, config.expiryMinutes]
        );

        await client.query("COMMIT");
        res.status(201).json({
            success: true,
            payment: {
                requestId: result.rows[0].id,
                reference,
                amount,
                currency: config.currency,
                expiresAt: result.rows[0].expires_at,
                upiLink,
                qr,
            },
        });
    } catch (error) {
        if (client) await client.query("ROLLBACK");
        if (error.code === "23505") {
            return res.status(409).json({
                success: false,
                message: "You already have an open payment request. Finish or wait for it to expire first.",
            });
        }
        reportServerError(res, error, "Create UPI request error", "Could not create a payment request");
    } finally {
        if (client) client.release();
    }
});

router.post("/upi/submit", authenticateToken, async (req, res) => {
    const parsedBody = utrSchema.safeParse(req.body);
    if (!parsedBody.success) {
        return res.status(400).json({
            success: false,
            message: getValidationMessage(parsedBody.error),
        });
    }

    try {
        const { requestId, utr } = parsedBody.data;
        const result = await pool.query(
            `UPDATE payment_requests
             SET utr = $1, status = 'submitted'
             WHERE id = $2 AND user_id = $3 AND status = 'pending' AND expires_at > now()
             RETURNING id`,
            [utr, requestId, req.user.id]
        );
        if (!result.rows[0]) {
            return res.status(409).json({
                success: false,
                message: "This payment request has expired or has already been submitted",
            });
        }
        res.json({ success: true, message: "UTR submitted for manual verification" });
    } catch (error) {
        if (error.code === "23505") {
            return res.status(409).json({ success: false, message: "This UTR was already submitted" });
        }
        reportServerError(res, error, "Submit UPI UTR error", "Could not submit the UTR");
    }
});

router.get("/upi/mine", authenticateToken, async (req, res) => {
    try {
        await pool.query(
            `UPDATE payment_requests
             SET status = 'expired'
             WHERE user_id = $1 AND status = 'pending' AND expires_at <= now()`,
            [req.user.id]
        );
        const result = await pool.query(
            `SELECT pr.id, pr.reference, pr.amount, pr.billing_cycle, pr.status,
                    pr.utr, pr.expires_at, pr.created_at, p.name AS plan_name
             FROM payment_requests pr
             JOIN plans p ON p.id = pr.plan_id
             WHERE pr.user_id = $1
             ORDER BY pr.created_at DESC
             LIMIT 30`,
            [req.user.id]
        );
        const requests = result.rows.map((request) => ({
            id: Number(request.id),
            reference: request.reference,
            amount: Number(request.amount),
            billingCycle: request.billing_cycle,
            status: request.status,
            utr: request.utr,
            expiresAt: request.expires_at,
            createdAt: request.created_at,
            planName: request.plan_name,
        }));
        const pending = result.rows.find((request) => (
            request.status === "pending" && new Date(request.expires_at).getTime() > Date.now()
        ));
        let checkout = null;
        if (pending && getPaymentConfiguration().enabled) {
            const upiLink = buildUpiLink({
                amountPaise: Number(pending.amount),
                reference: pending.reference,
                note: `WorkSphere ${pending.plan_name} ${pending.billing_cycle} ${pending.reference}`,
            });
            checkout = {
                requestId: Number(pending.id),
                reference: pending.reference,
                amount: Number(pending.amount),
                currency: "INR",
                expiresAt: pending.expires_at,
                upiLink,
                qr: await buildQr(upiLink),
            };
        }
        res.json({ success: true, requests, checkout });
    } catch (error) {
        reportServerError(res, error, "Get payment history error", "Could not load payment history");
    }
});

router.get("/admin/payments", authenticateToken, requireAdmin, async (req, res) => {
    const status = req.query.status || "submitted";
    if (!["submitted", "approved", "rejected"].includes(status)) {
        return res.status(400).json({ success: false, message: "Invalid payment status filter" });
    }

    try {
        const result = await pool.query(
            `SELECT pr.id, pr.reference, pr.utr, pr.amount, pr.billing_cycle, pr.status,
                    pr.created_at, pr.expires_at, u.email, p.code AS plan_code, p.name AS plan_name
             FROM payment_requests pr
             JOIN users u ON u.id = pr.user_id
             JOIN plans p ON p.id = pr.plan_id
             WHERE pr.status = $1
             ORDER BY pr.created_at ASC
             LIMIT 100`,
            [status]
        );
        res.json({
            success: true,
            payments: result.rows.map((payment) => ({
                id: Number(payment.id),
                reference: payment.reference,
                utr: payment.utr,
                amount: Number(payment.amount),
                billingCycle: payment.billing_cycle,
                status: payment.status,
                createdAt: payment.created_at,
                expiresAt: payment.expires_at,
                email: payment.email,
                planCode: payment.plan_code,
                planName: payment.plan_name,
            })),
        });
    } catch (error) {
        reportServerError(res, error, "Admin payment list error", "Could not load submitted payments");
    }
});

router.post("/admin/payments/:id/approve", authenticateToken, requireAdmin, async (req, res) => {
    const paymentId = getPositiveId(req.params.id);
    if (!paymentId) {
        return res.status(400).json({ success: false, message: "Invalid payment id" });
    }

    let client;
    try {
        client = await pool.connect();
        await client.query("BEGIN");
        const paymentResult = await client.query(
            `SELECT pr.*, p.name AS plan_name
             FROM payment_requests pr
             JOIN plans p ON p.id = pr.plan_id
             WHERE pr.id = $1
             FOR UPDATE OF pr`,
            [paymentId]
        );
        const paymentRequest = paymentResult.rows[0];
        if (!paymentRequest || paymentRequest.status !== "submitted" || !paymentRequest.utr) {
            await client.query("ROLLBACK");
            return res.status(409).json({ success: false, message: "Payment request is not awaiting review" });
        }

        await client.query("SELECT id FROM users WHERE id = $1 FOR UPDATE", [paymentRequest.user_id]);
        const activeResult = await client.query(
            `SELECT id FROM subscriptions
             WHERE user_id = $1 AND status = 'active' AND current_period_end > now()
             LIMIT 1`,
            [paymentRequest.user_id]
        );
        if (activeResult.rows[0]) {
            await client.query("ROLLBACK");
            return res.status(409).json({
                success: false,
                message: "The user already has an active paid subscription",
            });
        }

        await client.query(
            `UPDATE subscriptions SET status = 'expired'
             WHERE user_id = $1 AND status = 'active' AND current_period_end <= now()`,
            [paymentRequest.user_id]
        );
        const months = paymentRequest.billing_cycle === "yearly" ? 12 : 1;
        const subscriptionResult = await client.query(
            `INSERT INTO subscriptions
                (user_id, plan_id, status, billing_cycle, current_period_start, current_period_end)
             VALUES ($1, $2, 'active', $3, now(), now() + ($4 * INTERVAL '1 month'))
             RETURNING id`,
            [paymentRequest.user_id, paymentRequest.plan_id, paymentRequest.billing_cycle, months]
        );
        await client.query(
            `INSERT INTO payments
                (user_id, subscription_id, payment_request_id, amount, currency, status)
             VALUES ($1, $2, $3, $4, 'INR', 'success')`,
            [
                paymentRequest.user_id,
                subscriptionResult.rows[0].id,
                paymentRequest.id,
                paymentRequest.amount,
            ]
        );
        await client.query(
            `UPDATE payment_requests
             SET status = 'approved', reviewed_by = $1, reviewed_at = now()
             WHERE id = $2`,
            [req.user.id, paymentRequest.id]
        );
        await client.query("COMMIT");
        res.json({ success: true, message: "Payment approved and subscription activated" });
    } catch (error) {
        if (client) await client.query("ROLLBACK");
        if (error.code === "23505") {
            return res.status(409).json({ success: false, message: "This payment has already been processed" });
        }
        reportServerError(res, error, "Approve payment error", "Could not approve this payment");
    } finally {
        if (client) client.release();
    }
});

router.post("/admin/payments/:id/reject", authenticateToken, requireAdmin, async (req, res) => {
    const paymentId = getPositiveId(req.params.id);
    if (!paymentId) {
        return res.status(400).json({ success: false, message: "Invalid payment id" });
    }

    try {
        const result = await pool.query(
            `UPDATE payment_requests
             SET status = 'rejected', reviewed_by = $1, reviewed_at = now()
             WHERE id = $2 AND status = 'submitted'
             RETURNING id`,
            [req.user.id, paymentId]
        );
        if (!result.rows[0]) {
            return res.status(409).json({ success: false, message: "Payment request is not awaiting review" });
        }
        res.json({ success: true, message: "Payment request rejected" });
    } catch (error) {
        reportServerError(res, error, "Reject payment error", "Could not reject this payment");
    }
});

module.exports = router;
