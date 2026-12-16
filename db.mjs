import "dotenv/config";
import mysql from "mysql2/promise";

const pool = mysql.createPool({
    socketPath: process.env.DB_SOCKET || undefined,
    host: process.env.DB_HOST || "localhost",
    port: process.env.DB_PORT || 3306,
    user: process.env.DB_USER || "timetable",
    password: process.env.DB_PASSWORD || "",
    database: process.env.DB_NAME || "timetable",
    waitForConnections: true,
    connectionLimit: 10,
});

export function initDB() {
    // Tables are created manually via SQL migrations
}

export async function saveUserGroup(userId, groupOid, groupName, facultyOid) {
    await pool.execute(`
        INSERT INTO user_groups (user_id, group_oid, group_name, faculty_oid, updated_at)
        VALUES (?, ?, ?, ?, NOW())
        ON DUPLICATE KEY UPDATE
            group_oid = VALUES(group_oid),
            group_name = VALUES(group_name),
            faculty_oid = VALUES(faculty_oid),
            updated_at = VALUES(updated_at)
    `, [userId, groupOid, groupName, facultyOid]);
}

export async function saveUserSavedGroup(userId, groupOid, groupName, facultyOid) {
    await pool.execute(`
        INSERT INTO user_saved_groups (user_id, group_oid, group_name, faculty_oid, updated_at)
        VALUES (?, ?, ?, ?, NOW())
        ON DUPLICATE KEY UPDATE
            group_name = VALUES(group_name),
            faculty_oid = VALUES(faculty_oid),
            updated_at = VALUES(updated_at)
    `, [userId, groupOid, groupName, facultyOid]);
}

export async function listUserSavedGroups(userId) {
    const [rows] = await pool.execute(
        "SELECT * FROM user_saved_groups WHERE user_id = ? ORDER BY updated_at DESC",
        [userId]
    );
    return rows;
}

// Цели для прогрева кэша пар: все сохранённые и текущие группы и преподаватели.
export async function listWarmupTargets() {
    const [groups] = await pool.execute(`
        SELECT group_oid AS oid FROM user_saved_groups WHERE group_oid IS NOT NULL AND group_oid != 0
        UNION
        SELECT group_oid FROM user_groups WHERE group_oid IS NOT NULL AND group_oid != 0
    `);
    const [lecturers] = await pool.execute(`
        SELECT lecturer_oid AS oid FROM user_saved_lecturers WHERE lecturer_oid IS NOT NULL AND lecturer_oid != 0
        UNION
        SELECT lecturer_oid FROM user_lecturers WHERE lecturer_oid IS NOT NULL AND lecturer_oid != 0
    `);
    return [
        ...groups.map(r => ({ groupOid: Number(r.oid) })),
        ...lecturers.map(r => ({ lecturerOid: Number(r.oid) })),
    ];
}

export async function deleteUserSavedGroup(userId, groupOid) {
    await pool.execute(
        "DELETE FROM user_saved_groups WHERE user_id = ? AND group_oid = ?",
        [userId, groupOid]
    );
}

export async function deleteUserGroup(userId) {
    await pool.execute("DELETE FROM user_groups WHERE user_id = ?", [userId]);
}

export async function getUserGroup(userId) {
    const [rows] = await pool.execute(
        "SELECT * FROM user_groups WHERE user_id = ?",
        [userId]
    );
    return rows[0];
}

export async function saveUserLecturer(userId, lecturerOid, lecturerName) {
    await pool.execute(`
        INSERT INTO user_lecturers (user_id, lecturer_oid, lecturer_name, updated_at)
        VALUES (?, ?, ?, NOW())
        ON DUPLICATE KEY UPDATE
            lecturer_oid = VALUES(lecturer_oid),
            lecturer_name = VALUES(lecturer_name),
            updated_at = VALUES(updated_at)
    `, [userId, lecturerOid, lecturerName]);
}

export async function saveUserSavedLecturer(userId, lecturerOid, lecturerName) {
    await pool.execute(`
        INSERT INTO user_saved_lecturers (user_id, lecturer_oid, lecturer_name, updated_at)
        VALUES (?, ?, ?, NOW())
        ON DUPLICATE KEY UPDATE
            lecturer_name = VALUES(lecturer_name),
            updated_at = VALUES(updated_at)
    `, [userId, lecturerOid, lecturerName]);
}

export async function listUserSavedLecturers(userId) {
    const [rows] = await pool.execute(
        "SELECT * FROM user_saved_lecturers WHERE user_id = ? ORDER BY updated_at DESC",
        [userId]
    );
    return rows;
}

export async function deleteUserSavedLecturer(userId, lecturerOid) {
    await pool.execute(
        "DELETE FROM user_saved_lecturers WHERE user_id = ? AND lecturer_oid = ?",
        [userId, lecturerOid]
    );
}

export async function deleteUserLecturer(userId) {
    await pool.execute("DELETE FROM user_lecturers WHERE user_id = ?", [userId]);
}

export async function getUserLecturer(userId) {
    const [rows] = await pool.execute(
        "SELECT * FROM user_lecturers WHERE user_id = ?",
        [userId]
    );
    return rows[0];
}

export async function saveUserAuditorium(userId, auditoriumOid, auditoriumName) {
    await pool.execute(`
        INSERT INTO user_auditoriums (user_id, auditorium_oid, auditorium_name, updated_at)
        VALUES (?, ?, ?, NOW())
        ON DUPLICATE KEY UPDATE
            auditorium_oid = VALUES(auditorium_oid),
            auditorium_name = VALUES(auditorium_name),
            updated_at = VALUES(updated_at)
    `, [userId, auditoriumOid, auditoriumName]);
}

export async function getUserAuditorium(userId) {
    const [rows] = await pool.execute(
        "SELECT * FROM user_auditoriums WHERE user_id = ?",
        [userId]
    );
    return rows[0];
}
