
const express = require("express");
const cors = require("cors");
require("dotenv").config();
const authRoutes = require("./routes/auth");
const billingRoutes = require("./routes/billing");
const pool = require("./db");
const startBillingMaintenance = require("./jobs/billingMaintenance");
const { getPaymentConfiguration } = require("./services/billingConfig");
const app = express();
const projectRoutes = require("./routes/project");
const taskRoutes = require("./routes/tasks");
const dashboardRoutes = require("./routes/dashboard");
// Middleware
app.use(cors());
app.use(express.json());
app.use("/api/projects", projectRoutes);
app.use("/api/auth", authRoutes);
app.use("/api", taskRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/billing", billingRoutes);
// Health check API
app.get("/health", (req, res) => {
    res.status(200).json({
        success: true,
        message: "WorkSphere backend is running!"
    });
});

app.get("/db-test", async (req, res) => {
    try {
        const result = await pool.query("SELECT NOW()");

        res.status(200).json({
            success: true,
            message: "Neon database connected successfully!",
            time: result.rows[0].now
        });
    } catch (error) {
        console.error("Database connection failed:", error.message);

        res.status(500).json({
            success: false,
            message: "Database connection failed"
        });
    }
});

// Start server
const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
    if (getPaymentConfiguration().enabled) {
        startBillingMaintenance(pool);
    }
});
