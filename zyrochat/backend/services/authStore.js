/**
 * Unified Transactional Authentication & RBAC Store
 * Uses MySQL (mysql2/promise) with parameterized queries and ACID transactions when configured,
 * and falls back cleanly to the local JSON ACID store when MySQL is not running.
 */

const mysqlPool = require("../db/mysqlPool");
const localDb = require("../db");
const { timingSafeHexEqual } = require("../utils/cryptoSecurity");
const { parsePaginationParams, buildPaginationMeta } = require("../utils/pagination");

function toMysqlUtc(msOrDate) {
  const d = msOrDate instanceof Date ? msOrDate : new Date(msOrDate);
  return d.toISOString().slice(0, 23).replace("T", " ");
}

function fromMysqlUtc(val) {
  if (!val) return null;
  if (val instanceof Date) return val.getTime();
  if (typeof val === "number") return val;
  const s = String(val);
  return Date.parse(s.endsWith("Z") ? s : s.replace(" ", "T") + "Z");
}

function normalizeEmail(email) {
  return String(email || "").trim().toLowerCase();
}

function mapMysqlUser(row) {
  if (!row) return null;
  return {
    id: String(row.id),
    name: row.name,
    email: row.email,
    passwordHash: row.password_hash,
    emailVerifiedAt: fromMysqlUtc(row.email_verified_at),
    status: row.status,
    suspensionReason: row.suspension_reason || null,
    suspendedAt: fromMysqlUtc(row.suspended_at),
    termsAcceptedVersion: row.terms_accepted_version || null,
    termsAcceptedAt: fromMysqlUtc(row.terms_accepted_at),
    createdAt: fromMysqlUtc(row.created_at),
    updatedAt: fromMysqlUtc(row.updated_at),
  };
}

async function getUserRolesAndPermissions(userId) {
  if (mysqlPool.isMysqlReady()) {
    const roleRows = await mysqlPool.query(
      `SELECT r.name FROM roles r
       JOIN user_roles ur ON ur.role_id = r.id
       WHERE ur.user_id = ?`,
      [userId]
    );
    const roles = roleRows.map((r) => r.name);
    const primaryRole = roles.includes("super_admin")
      ? "super_admin"
      : roles.includes("admin")
      ? "admin"
      : roles[0] || "user";

    if (primaryRole === "super_admin") {
      const allPerms = await mysqlPool.query(`SELECT permission_key FROM permissions`);
      return {
        roles: roles.length > 0 ? roles : ["super_admin"],
        role: "super_admin",
        permissions: allPerms.map((p) => p.permission_key),
      };
    }

    const permRows = await mysqlPool.query(
      `SELECT DISTINCT p.permission_key FROM permissions p
       JOIN role_permissions rp ON rp.permission_id = p.id
       JOIN user_roles ur ON ur.role_id = rp.role_id
       WHERE ur.user_id = ?`,
      [userId]
    );
    const permSet = new Set(permRows.map((p) => p.permission_key));

    try {
      const overrideRows = await mysqlPool.query(
        `SELECT p.permission_key, up.granted
         FROM user_permissions up
         JOIN permissions p ON p.id = up.permission_id
         WHERE up.user_id = ?`,
        [userId]
      );
      for (const row of overrideRows) {
        if (Number(row.granted) === 1) {
          permSet.add(row.permission_key);
        } else {
          permSet.delete(row.permission_key);
        }
      }
    } catch {
      // user_permissions table may not exist in older schemas
    }

    return {
      roles: roles.length > 0 ? roles : ["user"],
      role: primaryRole,
      permissions: [...permSet],
    };
  }

  const user = localDb.table("users").findById(userId);
  const role =
    user?.role === "super_admin"
      ? "super_admin"
      : user?.role === "admin"
      ? "admin"
      : "user";
  const defaultPerms =
    role === "super_admin"
      ? [
          "chat.read", "chat.create", "chat.delete",
          "files.upload", "files.read", "workspace.manage",
          "profile.update", "users.manage", "security.logs.read",
          "admins.manage", "roles.manage", "analytics.read",
          "settings.manage", "system.health.read",
        ]
      : role === "admin"
      ? [
          "chat.read", "chat.create", "chat.delete",
          "files.upload", "files.read", "workspace.manage",
          "profile.update", "users.manage", "security.logs.read",
          "analytics.read", "system.health.read",
        ]
      : [
          "chat.read", "chat.create", "chat.delete",
          "files.upload", "files.read", "workspace.manage", "profile.update",
        ];
  return { roles: [role], role, permissions: defaultPerms };
}

async function findUserByEmail(email) {
  mysqlPool.assertMysqlAvailable();
  const norm = normalizeEmail(email);
  if (!norm) return null;

  if (mysqlPool.isMysqlReady()) {
    const rows = await mysqlPool.query(
      `SELECT * FROM users WHERE email = ? AND deleted_at IS NULL LIMIT 1`,
      [norm]
    );
    const user = mapMysqlUser(rows[0]);
    if (!user) return null;
    const rbac = await getUserRolesAndPermissions(user.id);
    return { ...user, ...rbac };
  }

  const user = localDb.table("users").findOne((u) => normalizeEmail(u.email) === norm);
  if (!user) return null;
  const rbac = await getUserRolesAndPermissions(user.id);
  return { ...user, ...rbac };
}

async function findUserById(id) {
  mysqlPool.assertMysqlAvailable();
  if (!id) return null;

  if (mysqlPool.isMysqlReady()) {
    const rows = await mysqlPool.query(
      `SELECT * FROM users WHERE id = ? AND deleted_at IS NULL LIMIT 1`,
      [id]
    );
    const user = mapMysqlUser(rows[0]);
    if (!user) return null;
    const rbac = await getUserRolesAndPermissions(user.id);
    return { ...user, ...rbac };
  }

  const user = localDb.table("users").findById(String(id));
  if (!user) return null;
  const rbac = await getUserRolesAndPermissions(user.id);
  return { ...user, ...rbac };
}

async function createUser({
  name,
  email,
  passwordHash,
  status = "pending_verification",
  roleName = "user",
  termsVersion = null,
}) {
  const normEmail = normalizeEmail(email);
  const now = Date.now();

  if (mysqlPool.isMysqlReady()) {
    const userId = await mysqlPool.withTransaction(async (conn) => {
      const verifiedAt = status === "active" ? toMysqlUtc(now) : null;
      const termsVer = termsVersion ? String(termsVersion).slice(0, 32) : null;
      const termsAt = termsVer ? toMysqlUtc(now) : null;
      const [res] = await conn.execute(
        `INSERT INTO users (name, email, password_hash, email_verified_at, status, terms_accepted_version, terms_accepted_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [name.trim(), normEmail, passwordHash, verifiedAt, status, termsVer, termsAt, toMysqlUtc(now), toMysqlUtc(now)]
      );
      const insertedId = String(res.insertId);
      const [roleRows] = await conn.execute(`SELECT id FROM roles WHERE name = ? LIMIT 1`, [roleName]);
      if (roleRows.length > 0) {
        await conn.execute(
          `INSERT INTO user_roles (user_id, role_id, assigned_at) VALUES (?, ?, ?)`,
          [insertedId, roleRows[0].id, toMysqlUtc(now)]
        );
      }
      return insertedId;
    });
    return findUserById(userId);
  }

  const newUser = localDb.table("users").insert({
    id: `usr-${now}-${Math.random().toString(36).slice(2, 7)}`,
    name: name.trim(),
    email: normEmail,
    passwordHash,
    emailVerifiedAt: status === "active" ? now : null,
    status,
    role: roleName,
    createdAt: now,
    updatedAt: now,
  });
  const rbac = await getUserRolesAndPermissions(newUser.id);
  return { ...newUser, ...rbac };
}

async function markEmailVerified(userId) {
  const now = Date.now();
  if (mysqlPool.isMysqlReady()) {
    await mysqlPool.query(
      `UPDATE users SET email_verified_at = COALESCE(email_verified_at, ?), status = IF(status = 'pending_verification', 'active', status), updated_at = ? WHERE id = ?`,
      [toMysqlUtc(now), toMysqlUtc(now), userId]
    );
    return findUserById(userId);
  }

  const user = localDb.table("users").findById(String(userId));
  if (!user) return null;
  localDb.table("users").updateById(String(userId), {
    emailVerifiedAt: user.emailVerifiedAt || now,
    status: user.status === "pending_verification" ? "active" : user.status,
  });
  return findUserById(userId);
}

async function updateUserPassword(userId, passwordHash) {
  const now = Date.now();
  if (mysqlPool.isMysqlReady()) {
    await mysqlPool.query(
      `UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?`,
      [passwordHash, toMysqlUtc(now), userId]
    );
    return;
  }
  localDb.table("users").updateById(String(userId), { passwordHash });
}

async function updateUserProfile(userId, { name }) {
  const now = Date.now();
  if (mysqlPool.isMysqlReady()) {
    await mysqlPool.query(
      `UPDATE users SET name = ?, updated_at = ? WHERE id = ?`,
      [name.trim(), toMysqlUtc(now), userId]
    );
    return findUserById(userId);
  }
  localDb.table("users").updateById(String(userId), { name: name.trim() });
  return findUserById(userId);
}

async function updateUserStatus(userId, status, { reason = null, actorUserId = null } = {}) {
  const now = Date.now();
  if (mysqlPool.isMysqlReady()) {
    if (status === "suspended") {
      await mysqlPool.query(
        `UPDATE users SET status = ?, suspension_reason = ?, suspended_at = ?, suspended_by = ?, updated_at = ? WHERE id = ?`,
        [
          status,
          reason ? String(reason).trim().slice(0, 500) : null,
          toMysqlUtc(now),
          actorUserId || null,
          toMysqlUtc(now),
          userId,
        ]
      );
    } else if (status === "active") {
      await mysqlPool.query(
        `UPDATE users SET status = ?, suspension_reason = NULL, suspended_at = NULL, suspended_by = NULL, updated_at = ? WHERE id = ?`,
        [status, toMysqlUtc(now), userId]
      );
    } else {
      await mysqlPool.query(`UPDATE users SET status = ?, updated_at = ? WHERE id = ?`, [
        status,
        toMysqlUtc(now),
        userId,
      ]);
    }
    return findUserById(userId);
  }
  localDb.table("users").updateById(String(userId), { status });
  return findUserById(userId);
}

async function setUserRole(userId, roleName) {
  const now = Date.now();
  if (mysqlPool.isMysqlReady()) {
    await mysqlPool.withTransaction(async (conn) => {
      const [roleRows] = await conn.execute(`SELECT id FROM roles WHERE name = ? LIMIT 1`, [roleName]);
      if (roleRows.length === 0) throw new Error(`Unknown role: ${roleName}`);
      await conn.execute(`DELETE FROM user_roles WHERE user_id = ?`, [userId]);
      await conn.execute(
        `INSERT INTO user_roles (user_id, role_id, assigned_at) VALUES (?, ?, ?)`,
        [userId, roleRows[0].id, toMysqlUtc(now)]
      );
    });
    return findUserById(userId);
  }
  localDb.table("users").updateById(String(userId), { role: roleName });
  return findUserById(userId);
}

async function applyUserPermissionsInTx(conn, userId, permissionKeys, actorUserId = null) {
  const now = toMysqlUtc(Date.now());
  const desired = new Set((permissionKeys || []).map((k) => String(k).trim()).filter(Boolean));
  const [allPerms] = await conn.execute(`SELECT id, permission_key FROM permissions`);
  const [rolePerms] = await conn.execute(
    `SELECT DISTINCT p.permission_key FROM permissions p
     JOIN role_permissions rp ON rp.permission_id = p.id
     JOIN user_roles ur ON ur.role_id = rp.role_id
     WHERE ur.user_id = ?`,
    [userId]
  );
  const baseSet = new Set(rolePerms.map((r) => r.permission_key));
  await conn.execute(`DELETE FROM user_permissions WHERE user_id = ?`, [userId]);

  for (const perm of allPerms) {
    const key = perm.permission_key;
    const inBase = baseSet.has(key);
    const inDesired = desired.has(key);
    if (inDesired && !inBase) {
      await conn.execute(
        `INSERT INTO user_permissions (user_id, permission_id, granted, assigned_by, assigned_at) VALUES (?, ?, 1, ?, ?)`,
        [userId, perm.id, actorUserId || null, now]
      );
    } else if (!inDesired && inBase) {
      await conn.execute(
        `INSERT INTO user_permissions (user_id, permission_id, granted, assigned_by, assigned_at) VALUES (?, ?, 0, ?, ?)`,
        [userId, perm.id, actorUserId || null, now]
      );
    }
  }
}

async function setUserPermissions(userId, permissionKeys = [], actorUserId = null) {
  if (!mysqlPool.isMysqlReady()) {
    return findUserById(userId);
  }
  await mysqlPool.withTransaction(async (conn) => {
    await applyUserPermissionsInTx(conn, userId, permissionKeys, actorUserId);
  });
  return findUserById(userId);
}

async function createAdminAccount({
  name,
  email,
  passwordHash,
  roleName = "admin",
  permissionKeys = null,
  status = "active",
  actorUserId = null,
}) {
  const normEmail = normalizeEmail(email);
  const now = Date.now();
  if (!mysqlPool.isMysqlReady()) {
    return createUser({ name, email: normEmail, passwordHash, status, roleName });
  }
  const userId = await mysqlPool.withTransaction(async (conn) => {
    const verifiedAt = status === "active" ? toMysqlUtc(now) : null;
    const [res] = await conn.execute(
      `INSERT INTO users (name, email, password_hash, email_verified_at, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [name.trim(), normEmail, passwordHash, verifiedAt, status, toMysqlUtc(now), toMysqlUtc(now)]
    );
    const insertedId = String(res.insertId);
    const [roleRows] = await conn.execute(`SELECT id FROM roles WHERE name = ? LIMIT 1`, [roleName]);
    if (roleRows.length === 0) throw new Error(`Unknown role: ${roleName}`);
    await conn.execute(
      `INSERT INTO user_roles (user_id, role_id, assigned_at) VALUES (?, ?, ?)`,
      [insertedId, roleRows[0].id, toMysqlUtc(now)]
    );
    if (roleName !== "super_admin" && Array.isArray(permissionKeys)) {
      await applyUserPermissionsInTx(conn, insertedId, permissionKeys, actorUserId);
    }
    return insertedId;
  });
  return findUserById(userId);
}

async function updateAdminProfile(userId, { name, email }) {
  const now = toMysqlUtc(Date.now());
  const updates = [];
  const params = [];
  if (typeof name === "string" && name.trim()) {
    updates.push("name = ?");
    params.push(name.trim());
  }
  if (typeof email === "string" && email.trim()) {
    updates.push("email = ?");
    params.push(normalizeEmail(email));
  }
  if (updates.length === 0) return findUserById(userId);
  if (mysqlPool.isMysqlReady()) {
    updates.push("updated_at = ?");
    params.push(now, userId);
    await mysqlPool.query(`UPDATE users SET ${updates.join(", ")} WHERE id = ? AND deleted_at IS NULL`, params);
  }
  return findUserById(userId);
}

async function softDeleteAdmin(userId) {
  const now = toMysqlUtc(Date.now());
  if (mysqlPool.isMysqlReady()) {
    await mysqlPool.withTransaction(async (conn) => {
      await conn.execute(
        `UPDATE users SET deleted_at = ?, status = 'disabled', updated_at = ? WHERE id = ?`,
        [now, now, userId]
      );
      await conn.execute(
        `UPDATE user_sessions SET revoked_at = COALESCE(revoked_at, ?) WHERE user_id = ?`,
        [now, userId]
      );
    });
  }
}

async function isLastActiveSuperAdmin(targetUserId) {
  if (mysqlPool.isMysqlReady()) {
    const rows = await mysqlPool.query(
      `SELECT u.id
       FROM users u
       JOIN user_roles ur ON ur.user_id = u.id
       JOIN roles r ON r.id = ur.role_id
       WHERE r.name = 'super_admin' AND u.status = 'active' AND u.deleted_at IS NULL`
    );
    return rows.length <= 1 && rows.some((r) => String(r.id) === String(targetUserId));
  }
  return false;
}

/* ============================================================================
 * ADMIN INVITATIONS
 * ==========================================================================*/
async function createAdminInvitation({
  email,
  name,
  roleName = "admin",
  permissions = [],
  tokenHash,
  invitedBy = null,
  expiresAt,
}) {
  const normEmail = normalizeEmail(email);
  const now = toMysqlUtc(Date.now());
  if (!mysqlPool.isMysqlReady()) {
    throw new Error("Database server is unavailable. Please start MySQL in XAMPP and try again.");
  }
  const invId = await mysqlPool.withTransaction(async (conn) => {
    await conn.execute(
      `UPDATE admin_invitations SET status = 'revoked' WHERE email = ? AND status = 'pending'`,
      [normEmail]
    );
    const [res] = await conn.execute(
      `INSERT INTO admin_invitations (email, name, role_name, permissions_json, token_hash, invited_by, status, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
      [
        normEmail,
        name.trim(),
        roleName,
        JSON.stringify(Array.isArray(permissions) ? permissions : []),
        tokenHash,
        invitedBy || null,
        toMysqlUtc(expiresAt),
        now,
      ]
    );
    return String(res.insertId);
  });
  return {
    id: invId,
    email: normEmail,
    name: name.trim(),
    roleName,
    permissions: Array.isArray(permissions) ? permissions : [],
    status: "pending",
    expiresAt,
  };
}

async function findAdminInvitationByTokenHash(tokenHash) {
  if (!mysqlPool.isMysqlReady()) return null;
  const rows = await mysqlPool.query(
    `SELECT * FROM admin_invitations WHERE token_hash = ? LIMIT 1`,
    [tokenHash]
  );
  const row = rows[0];
  if (!row) return null;
  let perms = [];
  if (row.permissions_json) {
    try {
      perms = typeof row.permissions_json === "string" ? JSON.parse(row.permissions_json) : row.permissions_json;
    } catch {
      perms = [];
    }
  }
  return {
    id: String(row.id),
    email: row.email,
    name: row.name,
    roleName: row.role_name,
    permissions: Array.isArray(perms) ? perms : [],
    invitedBy: row.invited_by ? String(row.invited_by) : null,
    status: row.status,
    expiresAt: fromMysqlUtc(row.expires_at),
    acceptedAt: fromMysqlUtc(row.accepted_at),
    createdAt: fromMysqlUtc(row.created_at),
  };
}

async function listAdminInvitationsPaginated({ page = 1, limit = 10 } = {}) {
  const { page: p, limit: l, offset } = parsePaginationParams({ page, limit }, { defaultLimit: 10 });
  if (!mysqlPool.isMysqlReady()) {
    return { data: [], invitations: [], pagination: buildPaginationMeta(p, l, 0) };
  }
  const [cntRow] = await mysqlPool.query(`SELECT COUNT(*) AS cnt FROM admin_invitations`);
  const total = Number(cntRow?.cnt || 0);
  const rows = await mysqlPool.query(
    `SELECT ai.id, ai.email, ai.name, ai.role_name, ai.permissions_json, ai.status, ai.expires_at, ai.accepted_at, ai.created_at,
            u.email AS invitedByEmail
     FROM admin_invitations ai
     LEFT JOIN users u ON u.id = ai.invited_by
     ORDER BY ai.created_at DESC
     LIMIT ? OFFSET ?`,
    [l, offset]
  );
  const mapped = rows.map((row) => {
    const expMs = fromMysqlUtc(row.expires_at);
    const effectiveStatus =
      row.status === "pending" && expMs && expMs < Date.now() ? "expired" : row.status;
    return {
      id: String(row.id),
      email: row.email,
      name: row.name,
      roleName: row.role_name,
      status: effectiveStatus,
      invitedByEmail: row.invitedByEmail || null,
      expiresAt: expMs,
      acceptedAt: fromMysqlUtc(row.accepted_at),
      createdAt: fromMysqlUtc(row.created_at),
    };
  });
  return {
    data: mapped,
    invitations: mapped,
    pagination: buildPaginationMeta(p, l, total),
  };
}

async function listAdminInvitations(limit = 50) {
  const res = await listAdminInvitationsPaginated({ page: 1, limit });
  return res.invitations;
}

async function revokeAdminInvitation(invitationId) {
  if (!mysqlPool.isMysqlReady()) return false;
  const [res] = await mysqlPool.getPool().execute(
    `UPDATE admin_invitations SET status = 'revoked' WHERE id = ? AND status = 'pending'`,
    [invitationId]
  );
  return Number(res.affectedRows || 0) > 0;
}

async function acceptAdminInvitation({ tokenHash, name, passwordHash }) {
  if (!mysqlPool.isMysqlReady()) {
    throw new Error("Database server is unavailable. Please start MySQL in XAMPP and try again.");
  }
  const nowMs = Date.now();
  const nowUtc = toMysqlUtc(nowMs);

  const createdUserId = await mysqlPool.withTransaction(async (conn) => {
    const [invRows] = await conn.execute(
      `SELECT * FROM admin_invitations WHERE token_hash = ? LIMIT 1 FOR UPDATE`,
      [tokenHash]
    );
    const inv = invRows[0];
    if (!inv) {
      const err = new Error("Invitation token was not found.");
      err.statusCode = 404;
      err.code = "INVITE_NOT_FOUND";
      throw err;
    }
    if (inv.status === "accepted") {
      const err = new Error("This invitation link has already been used.");
      err.statusCode = 400;
      err.code = "INVITE_ALREADY_USED";
      throw err;
    }
    if (inv.status === "revoked") {
      const err = new Error("This invitation has been revoked by a Super Administrator.");
      err.statusCode = 400;
      err.code = "INVITE_REVOKED";
      throw err;
    }
    const expMs = fromMysqlUtc(inv.expires_at);
    if (inv.status === "expired" || !expMs || expMs < nowMs) {
      await conn.execute(`UPDATE admin_invitations SET status = 'expired' WHERE id = ?`, [inv.id]);
      const err = new Error("This invitation link has expired. Please request a new invitation.");
      err.statusCode = 400;
      err.code = "INVITE_EXPIRED";
      throw err;
    }

    const [existingUsers] = await conn.execute(
      `SELECT id FROM users WHERE email = ? AND deleted_at IS NULL LIMIT 1`,
      [inv.email]
    );
    if (existingUsers.length > 0) {
      const err = new Error("An account with this email already exists.");
      err.statusCode = 409;
      err.code = "EMAIL_EXISTS";
      throw err;
    }

    const finalName = (name && name.trim()) || inv.name;
    const [userRes] = await conn.execute(
      `INSERT INTO users (name, email, password_hash, email_verified_at, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'active', ?, ?)`,
      [finalName, inv.email, passwordHash, nowUtc, nowUtc, nowUtc]
    );
    const userId = String(userRes.insertId);

    const roleName = inv.role_name === "super_admin" ? "super_admin" : "admin";
    const [roleRows] = await conn.execute(`SELECT id FROM roles WHERE name = ? LIMIT 1`, [roleName]);
    if (roleRows.length === 0) {
      throw new Error(`Unknown role: ${roleName}`);
    }
    await conn.execute(
      `INSERT INTO user_roles (user_id, role_id, assigned_at) VALUES (?, ?, ?)`,
      [userId, roleRows[0].id, nowUtc]
    );

    let perms = null;
    if (inv.permissions_json) {
      try {
        perms = typeof inv.permissions_json === "string" ? JSON.parse(inv.permissions_json) : inv.permissions_json;
      } catch {
        perms = null;
      }
    }
    if (roleName !== "super_admin" && Array.isArray(perms)) {
      await applyUserPermissionsInTx(conn, userId, perms, inv.invited_by);
    }

    await conn.execute(
      `UPDATE admin_invitations SET status = 'accepted', accepted_at = ?, created_user_id = ? WHERE id = ?`,
      [nowUtc, userId, inv.id]
    );
    return userId;
  });

  return findUserById(createdUserId);
}

/* ============================================================================
 * SESSIONS
 * ==========================================================================*/
async function createSession({ userId, sessionTokenHash, ipAddress, userAgent, deviceName, expiresAt }) {
  const now = Date.now();
  if (mysqlPool.isMysqlReady()) {
    const [res] = await mysqlPool.getPool().execute(
      `INSERT INTO user_sessions (user_id, session_token_hash, ip_address, user_agent, device_name, last_activity_at, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        userId,
        sessionTokenHash,
        ipAddress || null,
        (userAgent || "").slice(0, 500) || null,
        (deviceName || "").slice(0, 255) || null,
        toMysqlUtc(now),
        toMysqlUtc(expiresAt),
        toMysqlUtc(now),
      ]
    );
    return { id: String(res.insertId), userId: String(userId), expiresAt };
  }

  return localDb.table("user_sessions").insert({
    id: `sess-${now}-${Math.random().toString(36).slice(2, 8)}`,
    userId: String(userId),
    sessionTokenHash,
    ipAddress: ipAddress || null,
    userAgent: (userAgent || "").slice(0, 500) || null,
    deviceName: (deviceName || "").slice(0, 255) || null,
    lastActivityAt: now,
    expiresAt,
    revokedAt: null,
    createdAt: now,
  });
}

async function findActiveSessionByHash(sessionTokenHash) {
  const now = Date.now();
  if (mysqlPool.isMysqlReady()) {
    const rows = await mysqlPool.query(
      `SELECT * FROM user_sessions WHERE session_token_hash = ? AND revoked_at IS NULL AND expires_at > ? LIMIT 1`,
      [sessionTokenHash, toMysqlUtc(now)]
    );
    if (rows.length === 0) return null;
    const s = rows[0];
    return {
      id: String(s.id),
      userId: String(s.user_id),
      ipAddress: s.ip_address,
      userAgent: s.user_agent,
      deviceName: s.device_name,
      lastActivityAt: fromMysqlUtc(s.last_activity_at),
      expiresAt: fromMysqlUtc(s.expires_at),
      createdAt: fromMysqlUtc(s.created_at),
    };
  }

  const sess = localDb.table("user_sessions").findOne(
    (s) => s.sessionTokenHash === sessionTokenHash && !s.revokedAt && s.expiresAt > now
  );
  return sess || null;
}

async function touchSession(sessionId) {
  const now = Date.now();
  if (mysqlPool.isMysqlReady()) {
    await mysqlPool.query(`UPDATE user_sessions SET last_activity_at = ? WHERE id = ?`, [
      toMysqlUtc(now),
      sessionId,
    ]);
    return;
  }
  localDb.table("user_sessions").updateById(String(sessionId), { lastActivityAt: now });
}

async function listUserSessions(userId) {
  const now = Date.now();
  if (mysqlPool.isMysqlReady()) {
    const rows = await mysqlPool.query(
      `SELECT id, user_id, ip_address, user_agent, device_name, last_activity_at, expires_at, created_at
       FROM user_sessions WHERE user_id = ? AND revoked_at IS NULL AND expires_at > ?
       ORDER BY last_activity_at DESC`,
      [userId, toMysqlUtc(now)]
    );
    return rows.map((s) => ({
      id: String(s.id),
      userId: String(s.user_id),
      ipAddress: s.ip_address,
      userAgent: s.user_agent,
      deviceName: s.device_name,
      lastActivityAt: fromMysqlUtc(s.last_activity_at),
      expiresAt: fromMysqlUtc(s.expires_at),
      createdAt: fromMysqlUtc(s.created_at),
    }));
  }

  return localDb
    .table("user_sessions")
    .find((s) => String(s.userId) === String(userId) && !s.revokedAt && s.expiresAt > now)
    .map(({ sessionTokenHash: _h, ...safe }) => safe)
    .sort((a, b) => (b.lastActivityAt || 0) - (a.lastActivityAt || 0));
}

async function revokeSessionById(sessionId, userId = null) {
  const now = Date.now();
  if (mysqlPool.isMysqlReady()) {
    if (userId) {
      await mysqlPool.query(
        `UPDATE user_sessions SET revoked_at = ? WHERE id = ? AND user_id = ? AND revoked_at IS NULL`,
        [toMysqlUtc(now), sessionId, userId]
      );
    } else {
      await mysqlPool.query(
        `UPDATE user_sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL`,
        [toMysqlUtc(now), sessionId]
      );
    }
    return;
  }

  const sess = localDb.table("user_sessions").findById(String(sessionId));
  if (sess && (!userId || String(sess.userId) === String(userId))) {
    localDb.table("user_sessions").updateById(String(sessionId), { revokedAt: now });
  }
}

async function revokeAllUserSessions(userId, exceptSessionId = null) {
  const now = Date.now();
  if (mysqlPool.isMysqlReady()) {
    if (exceptSessionId) {
      await mysqlPool.query(
        `UPDATE user_sessions SET revoked_at = ? WHERE user_id = ? AND id <> ? AND revoked_at IS NULL`,
        [toMysqlUtc(now), userId, exceptSessionId]
      );
    } else {
      await mysqlPool.query(
        `UPDATE user_sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL`,
        [toMysqlUtc(now), userId]
      );
    }
    return;
  }

  const sessions = localDb.table("user_sessions").find(
    (s) => String(s.userId) === String(userId) && !s.revokedAt && String(s.id) !== String(exceptSessionId)
  );
  for (const s of sessions) {
    localDb.table("user_sessions").updateById(String(s.id), { revokedAt: now });
  }
}

/* ============================================================================
 * EMAIL VERIFICATION & PASSWORD RESET TOKENS
 * ==========================================================================*/
async function createVerificationToken(userId, tokenHash, expiresAt, otpHash = null, maxAttempts = 5) {
  const now = Date.now();
  if (mysqlPool.isMysqlReady()) {
    await mysqlPool.withTransaction(async (conn) => {
      await conn.execute(
        `UPDATE email_verification_tokens SET used_at = ? WHERE user_id = ? AND used_at IS NULL`,
        [toMysqlUtc(now), userId]
      );
      try {
        await conn.execute(
          `INSERT INTO email_verification_tokens (user_id, token_hash, otp_hash, attempts, max_attempts, expires_at, created_at)
           VALUES (?, ?, ?, 0, ?, ?, ?)`,
          [userId, tokenHash, otpHash, maxAttempts, toMysqlUtc(expiresAt), toMysqlUtc(now)]
        );
      } catch (colErr) {
        // Fallback if migration 002 columns are not yet applied on an older auth schema
        if (String(colErr.message || "").includes("Unknown column")) {
          await conn.execute(
            `INSERT INTO email_verification_tokens (user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?)`,
            [userId, tokenHash, toMysqlUtc(expiresAt), toMysqlUtc(now)]
          );
        } else {
          throw colErr;
        }
      }
    });
    return;
  }

  const prevTokens = localDb
    .table("email_verification_tokens")
    .find((t) => String(t.userId) === String(userId) && !t.usedAt);
  for (const prev of prevTokens) {
    localDb.table("email_verification_tokens").updateById(prev.id, { usedAt: now });
  }
  localDb.table("email_verification_tokens").insert({
    id: `evt-${now}-${Math.random().toString(36).slice(2, 7)}`,
    userId: String(userId),
    tokenHash,
    otpHash,
    attempts: 0,
    maxAttempts,
    expiresAt,
    usedAt: null,
    createdAt: now,
  });
}

async function verifyEmailOtp({ email, otpHash }) {
  const user = await findUserByEmail(email);
  if (!user) return { ok: false, reason: "INVALID_CODE" };
  if (user.status === "active" && user.emailVerifiedAt) {
    return { ok: false, reason: "ALREADY_VERIFIED", user };
  }

  const now = Date.now();
  if (mysqlPool.isMysqlReady()) {
    return mysqlPool.withTransaction(async (conn) => {
      const [rows] = await conn.execute(
        `SELECT * FROM email_verification_tokens
         WHERE user_id = ? AND used_at IS NULL
         ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
        [user.id]
      );
      const rec = rows[0];
      if (!rec) return { ok: false, reason: "INVALID_CODE" };
      if (fromMysqlUtc(rec.expires_at) <= now) return { ok: false, reason: "EXPIRED" };
      const maxAtt = Number(rec.max_attempts || 5);
      const currAtt = Number(rec.attempts || 0);
      if (currAtt >= maxAtt) return { ok: false, reason: "TOO_MANY_ATTEMPTS" };

      if (!rec.otp_hash || !timingSafeHexEqual(rec.otp_hash, otpHash)) {
        const nextAtt = currAtt + 1;
        await conn.execute(
          `UPDATE email_verification_tokens SET attempts = ?, used_at = ? WHERE id = ?`,
          [nextAtt, nextAtt >= maxAtt ? toMysqlUtc(now) : null, rec.id]
        );
        return {
          ok: false,
          reason: nextAtt >= maxAtt ? "TOO_MANY_ATTEMPTS" : "INVALID_CODE",
        };
      }

      await conn.execute(`UPDATE email_verification_tokens SET used_at = ? WHERE id = ?`, [
        toMysqlUtc(now),
        rec.id,
      ]);
      return { ok: true, userId: String(rec.user_id) };
    });
  }

  const candidates = localDb
    .table("email_verification_tokens")
    .find((t) => String(t.userId) === String(user.id) && !t.usedAt)
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  const rec = candidates[0];
  if (!rec) return { ok: false, reason: "INVALID_CODE" };
  if (rec.expiresAt <= now) return { ok: false, reason: "EXPIRED" };
  const maxAtt = Number(rec.maxAttempts || 5);
  const currAtt = Number(rec.attempts || 0);
  if (currAtt >= maxAtt) return { ok: false, reason: "TOO_MANY_ATTEMPTS" };

  if (!rec.otpHash || !timingSafeHexEqual(rec.otpHash, otpHash)) {
    const nextAtt = currAtt + 1;
    localDb.table("email_verification_tokens").updateById(rec.id, {
      attempts: nextAtt,
      ...(nextAtt >= maxAtt ? { usedAt: now } : {}),
    });
    return {
      ok: false,
      reason: nextAtt >= maxAtt ? "TOO_MANY_ATTEMPTS" : "INVALID_CODE",
    };
  }

  localDb.table("email_verification_tokens").updateById(rec.id, { usedAt: now });
  return { ok: true, userId: String(rec.userId) };
}

async function consumeVerificationToken(tokenHash) {
  const now = Date.now();
  if (mysqlPool.isMysqlReady()) {
    return mysqlPool.withTransaction(async (conn) => {
      const [rows] = await conn.execute(
        `SELECT * FROM email_verification_tokens WHERE token_hash = ? LIMIT 1 FOR UPDATE`,
        [tokenHash]
      );
      const rec = rows[0];
      if (!rec) return { status: "NOT_FOUND" };
      if (rec.used_at) return { status: "ALREADY_USED" };
      if (fromMysqlUtc(rec.expires_at) <= now) return { status: "EXPIRED" };
      await conn.execute(`UPDATE email_verification_tokens SET used_at = ? WHERE id = ?`, [
        toMysqlUtc(now),
        rec.id,
      ]);
      return { status: "OK", userId: String(rec.user_id) };
    });
  }

  const rec = localDb.table("email_verification_tokens").findOne((t) => t.tokenHash === tokenHash);
  if (!rec) return { status: "NOT_FOUND" };
  if (rec.usedAt) return { status: "ALREADY_USED" };
  if (rec.expiresAt <= now) return { status: "EXPIRED" };
  localDb.table("email_verification_tokens").updateById(rec.id, { usedAt: now });
  return { status: "OK", userId: String(rec.userId) };
}

async function createPasswordResetToken(userId, tokenHash, expiresAt) {
  const now = Date.now();
  if (mysqlPool.isMysqlReady()) {
    await mysqlPool.query(
      `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?)`,
      [userId, tokenHash, toMysqlUtc(expiresAt), toMysqlUtc(now)]
    );
    return;
  }
  localDb.table("password_reset_tokens").insert({
    id: `prt-${now}-${Math.random().toString(36).slice(2, 7)}`,
    userId: String(userId),
    tokenHash,
    expiresAt,
    usedAt: null,
    createdAt: now,
  });
}

async function consumePasswordResetToken(tokenHash) {
  const now = Date.now();
  if (mysqlPool.isMysqlReady()) {
    return mysqlPool.withTransaction(async (conn) => {
      const [rows] = await conn.execute(
        `SELECT * FROM password_reset_tokens WHERE token_hash = ? LIMIT 1 FOR UPDATE`,
        [tokenHash]
      );
      const rec = rows[0];
      if (!rec || rec.used_at || fromMysqlUtc(rec.expires_at) <= now) {
        return null;
      }
      await conn.execute(`UPDATE password_reset_tokens SET used_at = ? WHERE id = ?`, [
        toMysqlUtc(now),
        rec.id,
      ]);
      return { userId: String(rec.user_id) };
    });
  }

  const rec = localDb.table("password_reset_tokens").findOne((t) => t.tokenHash === tokenHash);
  if (!rec || rec.usedAt || rec.expiresAt <= now) return null;
  localDb.table("password_reset_tokens").updateById(rec.id, { usedAt: now });
  return { userId: String(rec.userId) };
}

/* ============================================================================
 * TWO-FACTOR AUTHENTICATION & RECOVERY CODES
 * ==========================================================================*/
async function getTwoFactor(userId) {
  if (mysqlPool.isMysqlReady()) {
    const rows = await mysqlPool.query(
      `SELECT * FROM user_two_factor_auth WHERE user_id = ? LIMIT 1`,
      [userId]
    );
    if (!rows[0]) return null;
    return {
      userId: String(rows[0].user_id),
      secretEncrypted: rows[0].secret_encrypted,
      enabledAt: fromMysqlUtc(rows[0].enabled_at),
    };
  }
  return localDb.table("user_two_factor_auth").findOne((r) => String(r.userId) === String(userId));
}

async function upsertTwoFactor(userId, { secretEncrypted, enabledAt }) {
  const now = Date.now();
  if (mysqlPool.isMysqlReady()) {
    await mysqlPool.query(
      `INSERT INTO user_two_factor_auth (user_id, secret_encrypted, enabled_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE secret_encrypted = VALUES(secret_encrypted), enabled_at = VALUES(enabled_at), updated_at = VALUES(updated_at)`,
      [userId, secretEncrypted, enabledAt ? toMysqlUtc(enabledAt) : null, toMysqlUtc(now), toMysqlUtc(now)]
    );
    return;
  }

  const existing = localDb.table("user_two_factor_auth").findOne((r) => String(r.userId) === String(userId));
  if (existing) {
    localDb.table("user_two_factor_auth").updateById(existing.id, { secretEncrypted, enabledAt });
  } else {
    localDb.table("user_two_factor_auth").insert({
      id: `2fa-${now}`,
      userId: String(userId),
      secretEncrypted,
      enabledAt,
      createdAt: now,
    });
  }
}

async function disableTwoFactor(userId) {
  if (mysqlPool.isMysqlReady()) {
    await mysqlPool.withTransaction(async (conn) => {
      await conn.execute(`DELETE FROM user_two_factor_auth WHERE user_id = ?`, [userId]);
      await conn.execute(`DELETE FROM user_recovery_codes WHERE user_id = ?`, [userId]);
    });
    return;
  }
  const existing = localDb.table("user_two_factor_auth").findOne((r) => String(r.userId) === String(userId));
  if (existing) localDb.table("user_two_factor_auth").deleteById(existing.id);
  const codes = localDb.table("user_recovery_codes").find((r) => String(r.userId) === String(userId));
  for (const c of codes) localDb.table("user_recovery_codes").deleteById(c.id);
}

async function replaceRecoveryCodes(userId, codeHashes) {
  const now = Date.now();
  if (mysqlPool.isMysqlReady()) {
    await mysqlPool.withTransaction(async (conn) => {
      await conn.execute(`DELETE FROM user_recovery_codes WHERE user_id = ?`, [userId]);
      for (const hash of codeHashes) {
        await conn.execute(
          `INSERT INTO user_recovery_codes (user_id, code_hash, created_at) VALUES (?, ?, ?)`,
          [userId, hash, toMysqlUtc(now)]
        );
      }
    });
    return;
  }

  const old = localDb.table("user_recovery_codes").find((r) => String(r.userId) === String(userId));
  for (const c of old) localDb.table("user_recovery_codes").deleteById(c.id);
  for (const hash of codeHashes) {
    localDb.table("user_recovery_codes").insert({
      id: `rc-${now}-${Math.random().toString(36).slice(2, 7)}`,
      userId: String(userId),
      codeHash: hash,
      usedAt: null,
      createdAt: now,
    });
  }
}

async function consumeRecoveryCode(userId, codeHash) {
  const now = Date.now();
  if (mysqlPool.isMysqlReady()) {
    return mysqlPool.withTransaction(async (conn) => {
      const [rows] = await conn.execute(
        `SELECT * FROM user_recovery_codes WHERE user_id = ? AND code_hash = ? AND used_at IS NULL LIMIT 1 FOR UPDATE`,
        [userId, codeHash]
      );
      if (!rows[0]) return false;
      await conn.execute(`UPDATE user_recovery_codes SET used_at = ? WHERE id = ?`, [
        toMysqlUtc(now),
        rows[0].id,
      ]);
      return true;
    });
  }

  const rec = localDb.table("user_recovery_codes").findOne(
    (r) => String(r.userId) === String(userId) && r.codeHash === codeHash && !r.usedAt
  );
  if (!rec) return false;
  localDb.table("user_recovery_codes").updateById(rec.id, { usedAt: now });
  return true;
}

/* ============================================================================
 * LOGIN HISTORY & SECURITY AUDIT LOGS
 * ==========================================================================*/
async function recordLoginHistory({ userId = null, emailAttempted = null, ipAddress = null, userAgent = null, status, failureReason = null }) {
  const now = Date.now();
  if (mysqlPool.isMysqlReady()) {
    await mysqlPool.query(
      `INSERT INTO login_history (user_id, email_attempted, ip_address, user_agent, status, failure_reason, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        userId || null,
        emailAttempted ? normalizeEmail(emailAttempted) : null,
        ipAddress || null,
        (userAgent || "").slice(0, 500) || null,
        status,
        failureReason || null,
        toMysqlUtc(now),
      ]
    );
    return;
  }

  localDb.table("login_history").insert({
    id: `lh-${now}-${Math.random().toString(36).slice(2, 7)}`,
    userId: userId ? String(userId) : null,
    emailAttempted: emailAttempted ? normalizeEmail(emailAttempted) : null,
    ipAddress,
    userAgent: (userAgent || "").slice(0, 500) || null,
    status,
    failureReason,
    createdAt: now,
  });
}

async function recordSecurityAudit({ actorUserId = null, targetUserId = null, action, resourceType = null, resourceId = null, ipAddress = null, metadata = null }) {
  const now = Date.now();
  if (mysqlPool.isMysqlReady()) {
    await mysqlPool.query(
      `INSERT INTO security_audit_logs (actor_user_id, target_user_id, action, resource_type, resource_id, ip_address, metadata, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        actorUserId || null,
        targetUserId || null,
        action,
        resourceType || null,
        resourceId ? String(resourceId) : null,
        ipAddress || null,
        metadata ? JSON.stringify(metadata) : null,
        toMysqlUtc(now),
      ]
    );
    return;
  }

  localDb.table("security_audit_logs").insert({
    id: `sal-${now}-${Math.random().toString(36).slice(2, 7)}`,
    actorUserId: actorUserId ? String(actorUserId) : null,
    targetUserId: targetUserId ? String(targetUserId) : null,
    action,
    resourceType,
    resourceId: resourceId ? String(resourceId) : null,
    ipAddress,
    metadata,
    createdAt: now,
  });
}

async function listUsersAdmin({ status = "", q = "" } = {}) {
  let users = [];
  if (mysqlPool.isMysqlReady()) {
    const rows = await mysqlPool.query(
      `SELECT u.id, u.name, u.email, u.status, u.email_verified_at, u.created_at, u.updated_at,
              COALESCE(GROUP_CONCAT(r.name), 'user') AS roles
       FROM users u
       LEFT JOIN user_roles ur ON ur.user_id = u.id
       LEFT JOIN roles r ON r.id = ur.role_id
       WHERE u.deleted_at IS NULL
       GROUP BY u.id
       ORDER BY u.created_at DESC`
    );
    users = rows.map((u) => {
      const roleList = String(u.roles || "user").split(",");
      return {
        id: String(u.id),
        name: u.name,
        email: u.email,
        status: u.status,
        role: roleList.includes("admin") ? "admin" : roleList[0] || "user",
        roles: roleList,
        emailVerifiedAt: fromMysqlUtc(u.email_verified_at),
        createdAt: fromMysqlUtc(u.created_at),
        updatedAt: fromMysqlUtc(u.updated_at),
      };
    });
  } else {
    users = localDb.table("users").find().map((u) => ({
      id: String(u.id),
      name: u.name,
      email: u.email,
      status: u.status || "active",
      role: u.role || "user",
      roles: [u.role || "user"],
      emailVerifiedAt: u.emailVerifiedAt || null,
      createdAt: u.createdAt,
      updatedAt: u.updatedAt,
    }));
  }

  if (status && status !== "all") {
    users = users.filter((u) => u.status === status);
  }
  const needle = q.toLowerCase().trim();
  if (needle) {
    users = users.filter(
      (u) =>
        (u.name && u.name.toLowerCase().includes(needle)) ||
        (u.email && u.email.toLowerCase().includes(needle))
    );
  }
  return users;
}

async function listLoginHistoryPaginated({ page = 1, limit = 10, search = "", status = "all" } = {}) {
  const { page: p, limit: l, offset } = parsePaginationParams({ page, limit }, { defaultLimit: 10 });
  if (mysqlPool.isMysqlReady()) {
    const clauses = ["1=1"];
    const params = [];
    if (search && search.trim()) {
      clauses.push("(email_attempted LIKE ? OR ip_address LIKE ?)");
      const q = `%${search.trim()}%`;
      params.push(q, q);
    }
    if (status && status !== "all") {
      clauses.push("status = ?");
      params.push(status);
    }
    const whereSql = clauses.join(" AND ");
    const [cntRow] = await mysqlPool.query(`SELECT COUNT(*) AS cnt FROM login_history WHERE ${whereSql}`, params);
    const total = Number(cntRow?.cnt || 0);
    const rows = await mysqlPool.query(
      `SELECT * FROM login_history WHERE ${whereSql} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
      [...params, l, offset]
    );
    const mapped = rows.map((r) => ({
      id: String(r.id),
      userId: r.user_id ? String(r.user_id) : null,
      emailAttempted: r.email_attempted,
      email: r.email_attempted,
      ipAddress: r.ip_address,
      userAgent: r.user_agent,
      status: r.status,
      success: r.status === "success",
      failureReason: r.failure_reason,
      createdAt: fromMysqlUtc(r.created_at),
    }));
    return { data: mapped, loginHistory: mapped, pagination: buildPaginationMeta(p, l, total) };
  }
  const all = localDb.table("login_history").find().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  const slice = all.slice(offset, offset + l);
  return { data: slice, loginHistory: slice, pagination: buildPaginationMeta(p, l, all.length) };
}

async function listLoginHistoryAdmin(limit = 50) {
  const res = await listLoginHistoryPaginated({ page: 1, limit });
  return res.loginHistory;
}

async function listSecurityAuditLogsPaginated({ page = 1, limit = 10, search = "" } = {}) {
  const { page: p, limit: l, offset } = parsePaginationParams({ page, limit }, { defaultLimit: 10 });
  if (mysqlPool.isMysqlReady()) {
    const clauses = ["1=1"];
    const params = [];
    if (search && search.trim()) {
      clauses.push("(action LIKE ? OR resource_type LIKE ? OR resource_id LIKE ?)");
      const q = `%${search.trim()}%`;
      params.push(q, q, q);
    }
    const whereSql = clauses.join(" AND ");
    const [cntRow] = await mysqlPool.query(`SELECT COUNT(*) AS cnt FROM security_audit_logs WHERE ${whereSql}`, params);
    const total = Number(cntRow?.cnt || 0);
    const rows = await mysqlPool.query(
      `SELECT * FROM security_audit_logs WHERE ${whereSql} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
      [...params, l, offset]
    );
    const mapped = rows.map((r) => ({
      id: String(r.id),
      actorUserId: r.actor_user_id ? String(r.actor_user_id) : null,
      targetUserId: r.target_user_id ? String(r.target_user_id) : null,
      action: r.action,
      resourceType: r.resource_type,
      resourceId: r.resource_id,
      ipAddress: r.ip_address,
      metadata: typeof r.metadata === "string" ? JSON.parse(r.metadata) : r.metadata,
      createdAt: fromMysqlUtc(r.created_at),
    }));
    return { data: mapped, securityLogs: mapped, pagination: buildPaginationMeta(p, l, total) };
  }
  const all = localDb.table("security_audit_logs").find().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  const slice = all.slice(offset, offset + l);
  return { data: slice, securityLogs: slice, pagination: buildPaginationMeta(p, l, all.length) };
}

async function listSecurityAuditLogsAdmin(limit = 50) {
  const res = await listSecurityAuditLogsPaginated({ page: 1, limit });
  return res.securityLogs;
}

module.exports = {
  normalizeEmail,
  findUserByEmail,
  findUserById,
  createUser,
  markEmailVerified,
  updateUserPassword,
  updateUserProfile,
  updateUserStatus,
  setUserRole,
  setUserPermissions,
  createAdminAccount,
  updateAdminProfile,
  softDeleteAdmin,
  isLastActiveSuperAdmin,
  createAdminInvitation,
  findAdminInvitationByTokenHash,
  listAdminInvitations,
  listAdminInvitationsPaginated,
  revokeAdminInvitation,
  acceptAdminInvitation,
  getUserRolesAndPermissions,
  createSession,
  findActiveSessionByHash,
  touchSession,
  listUserSessions,
  revokeSessionById,
  revokeAllUserSessions,
  createVerificationToken,
  consumeVerificationToken,
  verifyEmailOtp,
  createPasswordResetToken,
  consumePasswordResetToken,
  getTwoFactor,
  upsertTwoFactor,
  disableTwoFactor,
  replaceRecoveryCodes,
  consumeRecoveryCode,
  recordLoginHistory,
  recordSecurityAudit,
  listUsersAdmin,
  listLoginHistoryAdmin,
  listLoginHistoryPaginated,
  listSecurityAuditLogsAdmin,
  listSecurityAuditLogsPaginated,
};
