
const express = require("express");
const router = express.Router();

const pool = require("../db");
const authenticateToken = require("../middleware/authMiddleware");
const { getAccountEntitlement, isLimitReached } = require("../services/billingEntitlements");

const TASK_STATUSES = new Set(["pending", "in_progress", "completed"]);
const TASK_PRIORITIES = new Set(["low", "medium", "high"]);

function isValidDueDate(value) {
    if (value === null || value === "") {
        return true;
    }

    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return false;
    }

    const date = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

// GET all tasks for a project
router.get("/projects/:id/tasks", authenticateToken, async (req, res) => {
    try {
        const result = await pool.query(
            `SELECT t.* FROM tasks t
             JOIN projects p ON t.project_id = p.id
             WHERE t.project_id = $1 AND p.owner_id = $2
             ORDER BY t.created_at DESC`,
            [req.params.id, req.user.id]
        );

        res.json({ success: true, tasks: result.rows });
    } catch (error) {
        console.error(error.message);
        res.status(500).json({ success: false, message: "Could not fetch tasks" });
    }
});

// CREATE a task
router.post("/projects/:id/tasks", authenticateToken, async (req, res) => {
    let client;
    let transactionOpen = false;
    try {
        const { title, description, priority = "medium", due_date = null } = req.body || {};

        if (typeof title !== "string" || !title.trim()) {
            return res.status(400).json({
                success: false,
                message: "Task title is required"
            });
        }

        if (description !== undefined && description !== null && typeof description !== "string") {
            return res.status(400).json({
                success: false,
                message: "Task description must be text"
            });
        }

        if (!TASK_PRIORITIES.has(priority)) {
            return res.status(400).json({
                success: false,
                message: "Priority must be low, medium, or high"
            });
        }

        if (!isValidDueDate(due_date)) {
            return res.status(400).json({
                success: false,
                message: "Due date must be a valid YYYY-MM-DD date"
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

        const project = await client.query(
            "SELECT id FROM projects WHERE id = $1 AND owner_id = $2 FOR UPDATE",
            [req.params.id, req.user.id]
        );

        if (project.rows.length === 0) {
            await client.query("ROLLBACK");
            transactionOpen = false;
            return res.status(404).json({
                success: false,
                message: "Project not found"
            });
        }

        const entitlement = await getAccountEntitlement(client, req.user.id);
        const taskCount = await client.query(
            "SELECT COUNT(*)::integer AS count FROM tasks WHERE project_id = $1",
            [req.params.id]
        );
        const limit = entitlement.plan.limits.tasksPerProject;
        const current = Number(taskCount.rows[0].count);
        if (isLimitReached(limit, current)) {
            await client.query("ROLLBACK");
            transactionOpen = false;
            return res.status(403).json({
                success: false,
                code: "PLAN_LIMIT_EXCEEDED",
                message: `${entitlement.plan.name} allows up to ${limit} tasks per project. Upgrade your plan to create more.`,
                limit,
                current,
            });
        }

        const result = await client.query(
            `INSERT INTO tasks (project_id, title, description, status, priority, due_date)
             VALUES ($1, $2, $3, 'pending', $4, $5)
             RETURNING *`,
            [
                req.params.id,
                title.trim(),
                description || null,
                priority,
                due_date || null
            ]
        );
        await client.query("COMMIT");
        transactionOpen = false;

        res.status(201).json({
            success: true,
            message: "Task created successfully",
            task: result.rows[0]
        });
    } catch (error) {
        if (client && transactionOpen) await client.query("ROLLBACK");
        console.error(error.message);
        res.status(500).json({ success: false, message: "Could not create task" });
    } finally {
        if (client) client.release();
    }
});

// UPDATE a task
router.patch("/tasks/:id", authenticateToken, async (req, res) => {
    try {
        const body = req.body || {};
        const fields = ["title", "description", "status", "priority", "due_date"];
        const hasField = (field) => Object.prototype.hasOwnProperty.call(body, field);

        if (!fields.some(hasField)) {
            return res.status(400).json({
                success: false,
                message: "Provide at least one task field to update"
            });
        }

        if (hasField("title") && (typeof body.title !== "string" || !body.title.trim())) {
            return res.status(400).json({
                success: false,
                message: "Task title cannot be empty"
            });
        }

        if (hasField("description") && body.description !== null && typeof body.description !== "string") {
            return res.status(400).json({
                success: false,
                message: "Task description must be text"
            });
        }

        if (hasField("status") && !TASK_STATUSES.has(body.status)) {
            return res.status(400).json({
                success: false,
                message: "Status must be pending, in_progress, or completed"
            });
        }

        if (hasField("priority") && !TASK_PRIORITIES.has(body.priority)) {
            return res.status(400).json({
                success: false,
                message: "Priority must be low, medium, or high"
            });
        }

        if (hasField("due_date") && !isValidDueDate(body.due_date)) {
            return res.status(400).json({
                success: false,
                message: "Due date must be a valid YYYY-MM-DD date"
            });
        }

        const result = await pool.query(
            `UPDATE tasks t
             SET title = CASE WHEN $1 THEN $2::varchar ELSE t.title END,
                 description = CASE WHEN $3 THEN $4::text ELSE t.description END,
                 status = CASE WHEN $5 THEN $6::varchar ELSE t.status END,
                 priority = CASE WHEN $7 THEN $8::varchar ELSE t.priority END,
                 due_date = CASE WHEN $9 THEN $10::date ELSE t.due_date END,
                 updated_at = CURRENT_TIMESTAMP
             FROM projects p
             WHERE t.id = $11
               AND t.project_id = p.id
               AND p.owner_id = $12
             RETURNING t.*`,
            [
                hasField("title"),
                hasField("title") ? body.title.trim() : null,
                hasField("description"),
                body.description,
                hasField("status"),
                body.status,
                hasField("priority"),
                body.priority,
                hasField("due_date"),
                body.due_date || null,
                req.params.id,
                req.user.id
            ]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Task not found"
            });
        }

        res.json({
            success: true,
            message: "Task updated successfully",
            task: result.rows[0]
        });
    } catch (error) {
        console.error(error.message);
        res.status(500).json({ success: false, message: "Could not update task" });
    }
});

// DELETE a task
router.delete("/tasks/:id", authenticateToken, async (req, res) => {
    try {
        const result = await pool.query(
            `DELETE FROM tasks t
             USING projects p
             WHERE t.id = $1
               AND t.project_id = p.id
               AND p.owner_id = $2
             RETURNING t.id`,
            [req.params.id, req.user.id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Task not found"
            });
        }

        res.json({
            success: true,
            message: "Task deleted successfully"
        });
    } catch (error) {
        console.error(error.message);
        res.status(500).json({ success: false, message: "Could not delete task" });
    }
});

module.exports = router;
