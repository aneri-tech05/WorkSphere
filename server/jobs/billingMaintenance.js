function startBillingMaintenance(pool) {
    const expire = async () => {
        try {
            await pool.query(
                `UPDATE payment_requests
                 SET status = 'expired'
                 WHERE status = 'pending' AND expires_at <= now()`
            );
            await pool.query(
                `UPDATE subscriptions
                 SET status = 'expired'
                 WHERE status = 'active' AND current_period_end <= now()`
            );
        } catch (error) {
            console.error("Billing maintenance error:", error.message);
        }
    };

    void expire();
    const timer = setInterval(() => void expire(), 10 * 60 * 1000);
    timer.unref();
    return timer;
}

module.exports = startBillingMaintenance;
