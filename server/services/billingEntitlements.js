const FREE_PLAN_CODE = "free";
const TRIAL_PLAN_CODE = "momentum";

function parseLimits(value) {
    const limits = typeof value === "string" ? JSON.parse(value) : value;
    return {
        projects: Number(limits.projects),
        tasksPerProject: Number(limits.tasksPerProject),
    };
}

function isLimitReached(limit, current) {
    return limit !== -1 && current >= limit;
}

async function getPlan(db, code) {
    const result = await db.query(
        "SELECT code, name, price_monthly, price_yearly, limits FROM plans WHERE code = $1",
        [code]
    );

    if (!result.rows[0]) {
        throw new Error(`Billing plan '${code}' is missing. Run the billing migration.`);
    }

    const row = result.rows[0];
    return {
        code: row.code,
        name: row.name,
        priceMonthly: Number(row.price_monthly),
        priceYearly: Number(row.price_yearly),
        limits: parseLimits(row.limits),
    };
}

async function getAccountEntitlement(db, userId) {
    const userResult = await db.query(
        "SELECT trial_started_at, trial_ends_at FROM users WHERE id = $1",
        [userId]
    );
    const user = userResult.rows[0];
    if (!user) return null;

    const subscriptionResult = await db.query(
        `SELECT p.code, p.name, p.limits, s.id, s.billing_cycle,
                s.current_period_start, s.current_period_end, s.cancel_at_period_end
         FROM subscriptions s
         JOIN plans p ON p.id = s.plan_id
         WHERE s.user_id = $1 AND s.status = 'active' AND s.current_period_end > now()
         ORDER BY s.current_period_end DESC
         LIMIT 1`,
        [userId]
    );

    if (subscriptionResult.rows[0]) {
        const row = subscriptionResult.rows[0];
        return {
            status: "active",
            plan: {
                code: row.code,
                name: row.name,
                limits: parseLimits(row.limits),
            },
            trialStartedAt: user.trial_started_at,
            trialEndsAt: user.trial_ends_at,
            subscription: {
                id: row.id,
                billingCycle: row.billing_cycle,
                currentPeriodStart: row.current_period_start,
                currentPeriodEnd: row.current_period_end,
                cancelAtPeriodEnd: row.cancel_at_period_end,
            },
        };
    }

    if (new Date(user.trial_ends_at).getTime() > Date.now()) {
        return {
            status: "trialing",
            plan: await getPlan(db, TRIAL_PLAN_CODE),
            trialStartedAt: user.trial_started_at,
            trialEndsAt: user.trial_ends_at,
            subscription: null,
        };
    }

    return {
        status: "free",
        plan: await getPlan(db, FREE_PLAN_CODE),
        trialStartedAt: user.trial_started_at,
        trialEndsAt: user.trial_ends_at,
        subscription: null,
    };
}

module.exports = {
    FREE_PLAN_CODE,
    TRIAL_PLAN_CODE,
    getAccountEntitlement,
    getPlan,
    isLimitReached,
};
