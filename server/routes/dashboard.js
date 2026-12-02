const express = require("express");
const pool = require("../db");
const authenticateToken = require("../middleware/authMiddleware");

const router = express.Router();

router.get("/summary", authenticateToken, async (req, res) => {
    try {
        const [summaryResult, projectsResult, tasksResult] = await Promise.all([
            pool.query(
                `SELECT
                    (SELECT COUNT(*) FROM projects WHERE owner_id = $1) AS total_projects,
                    (SELECT COUNT(*)
                     FROM tasks t
                     JOIN projects p ON p.id = t.project_id
                     WHERE p.owner_id = $1) AS total_tasks,
                    (SELECT COUNT(*)
                     FROM tasks t
                     JOIN projects p ON p.id = t.project_id
                     WHERE p.owner_id = $1 AND t.status = 'completed') AS completed_tasks,
                    (SELECT COUNT(*)
                     FROM tasks t
                     JOIN projects p ON p.id = t.project_id
                     WHERE p.owner_id = $1 AND t.status = 'pending') AS pending_tasks,
                    (SELECT COUNT(*)
                     FROM tasks t
                     JOIN projects p ON p.id = t.project_id
                     WHERE p.owner_id = $1
                       AND t.status <> 'completed'
                       AND t.due_date < CURRENT_DATE) AS overdue_tasks`,
                [req.user.id]
            ),
            pool.query(
                `SELECT p.id, p.name, p.description, p.created_at,
                        COUNT(t.id)::integer AS task_count
                 FROM projects p
                 LEFT JOIN tasks t ON t.project_id = p.id
                 WHERE p.owner_id = $1
                 GROUP BY p.id
                 ORDER BY p.created_at DESC
                 LIMIT 5`,
                [req.user.id]
            ),
            pool.query(
                `SELECT t.id, t.project_id, t.title, t.status, t.priority,
                        t.due_date, t.created_at, p.name AS project_name
                 FROM tasks t
                 JOIN projects p ON p.id = t.project_id
                 WHERE p.owner_id = $1
                 ORDER BY t.created_at DESC
                 LIMIT 6`,
                [req.user.id]
            )
        ]);

        const totals = summaryResult.rows[0];
        res.status(200).json({
            success: true,
            summary: {
                totalProjects: Number(totals.total_projects),
                totalTasks: Number(totals.total_tasks),
                completedTasks: Number(totals.completed_tasks),
                pendingTasks: Number(totals.pending_tasks),
                overdueTasks: Number(totals.overdue_tasks)
            },
            recentProjects: projectsResult.rows,
            recentTasks: tasksResult.rows
        });
    } catch (error) {
        console.error("Dashboard summary error:", error.message);
        res.status(500).json({
            success: false,
            message: "Could not load dashboard summary"
        });
    }
});

module.exports = router;