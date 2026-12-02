
const express = require("express");
const router = express.Router();

const pool = require("../db");
const authenticateToken = require("../middleware/authMiddleware");
const { getAccountEntitlement, isLimitReached } = require("../services/billingEntitlements");

// CREATE A PROJECT
router.post("/", authenticateToken, async (req, res) => {
    let client;
    let transactionOpen = false;
    try {
        const { name, description } = req.body || {};

        if (typeof name !== "string" || !name.trim()) {
            return res.status(400).json({
                success: false,
                message: "Project name is required"
            });
        }

        if (description !== undefined && description !== null && typeof description !== "string") {
            return res.status(400).json({
                success: false,
                message: "Project description must be text"
            });
        }

        client = await pool.connect();
        await client.query("BEGIN");
        transactionOpen = true;

        const user = await client.query(
            "SELECT id FROM users WHERE id = $1 FOR UPDATE",
            [req.user.id]
        );
        if (!user.rows[0]) {
            await client.query("ROLLBACK");
            transactionOpen = false;
            return res.status(404).json({ success: false, message: "User not found" });
        }

        const entitlement = await getAccountEntitlement(client, req.user.id);
        const projectCount = await client.query(
            "SELECT COUNT(*)::integer AS count FROM projects WHERE owner_id = $1",
            [req.user.id]
        );
        const limit = entitlement.plan.limits.projects;
        const current = Number(projectCount.rows[0].count);
        if (isLimitReached(limit, current)) {
            await client.query("ROLLBACK");
            transactionOpen = false;
            return res.status(403).json({
                success: false,
                code: "PLAN_LIMIT_EXCEEDED",
                message: `${entitlement.plan.name} allows up to ${limit} projects. Upgrade your plan to create more.`,
                limit,
                current,
            });
        }

        const result = await client.query(
            `INSERT INTO projects (owner_id, name, description)
             VALUES ($1, $2, $3)
             RETURNING *`,
            [req.user.id, name.trim(), description || null]
        );
        await client.query("COMMIT");
        transactionOpen = false;

        res.status(201).json({
            success: true,
            message: "Project created successfully",
            project: result.rows[0]
        });

    } catch (error) {
        if (client && transactionOpen) await client.query("ROLLBACK");
        console.error("Create project error:", error.message);

        res.status(500).json({
            success: false,
            message: "Could not create project"
        });
    } finally {
        if (client) client.release();
    }
});

// GET ALL PROJECTS OF LOGGED-IN USER
router.get("/", authenticateToken, async (req, res) => {
    try {
        const result = await pool.query(
            `SELECT p.*, COUNT(t.id)::integer AS task_count
             FROM projects p
             LEFT JOIN tasks t ON t.project_id = p.id
             WHERE p.owner_id = $1
             GROUP BY p.id
             ORDER BY p.created_at DESC`,
            [req.user.id]
        );

        res.status(200).json({
            success: true,
            projects: result.rows
        });

    } catch (error) {
        console.error("Get projects error:", error.message);

        res.status(500).json({
            success: false,
            message: "Could not fetch projects"
        });
    }
});

router.get("/:id", authenticateToken, async (req, res) => {
    try {
        const projectId = req.params.id;

        const result = await pool.query(
            `SELECT * FROM projects
             WHERE id = $1 AND owner_id = $2`,
            [projectId, req.user.id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Project not found"
            });
        }

        res.status(200).json({
            success: true,
            project: result.rows[0]
        });
    } catch (error) {
        console.error("Get project error:", error.message);
        res.status(500).json({
            success: false,
            message: "Could not fetch project"
        });
    }
});

router.patch("/:id", authenticateToken, async (req, res) => {
    try {
        const projectId = req.params.id;
        const { name, description } = req.body || {};

        if (name !== undefined && (typeof name !== "string" || !name.trim())) {
            return res.status(400).json({
                success: false,
                message: "Project name cannot be empty"
            });
        }

        if (description !== undefined && description !== null && typeof description !== "string") {
            return res.status(400).json({
                success: false,
                message: "Project description must be text"
            });
        }

        const result = await pool.query(
            `UPDATE projects
             SET name = COALESCE($1, name),
                 description = COALESCE($2, description)
             WHERE id = $3 AND owner_id = $4
             RETURNING *`,
            [
                name === undefined ? null : name.trim(),
                description === undefined ? null : description,
                projectId,
                req.user.id
            ]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Project not found"
            });
        }

        res.status(200).json({
            success: true,
            message: "Project updated successfully",
            project: result.rows[0]
        });
    } catch (error) {
        console.error("Update project error:", error.message);
        res.status(500).json({
            success: false,
            message: "Could not update project"
        });
    }
});

// DELETE A PROJECT
router.delete("/:id", authenticateToken, async (req, res) => {
    try {
        const projectId = req.params.id;

        const result = await pool.query(
            `DELETE FROM projects
             WHERE id = $1 AND owner_id = $2
             RETURNING *`,
            [projectId, req.user.id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Project not found"
            });
        }

        res.status(200).json({
            success: true,
            message: "Project deleted successfully",
            project: result.rows[0]
        });
    } catch (error) {
        console.error("Delete project error:", error.message);
        res.status(500).json({
            success: false,
            message: "Could not delete project"
        });
    }
});

module.exports = router;
