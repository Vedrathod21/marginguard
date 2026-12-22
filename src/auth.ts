/**
 * Enterprise RBAC & Session Authentication.
 * Uses Node.js scrypt password hashing + timingSafeEqual verification +
 * in-memory server-verified Bearer tokens (never stored in localStorage).
 * Supports MARGINGUARD_ADMIN_PASSCODE env override or atomic first-run claim.
 */

import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { UserRole } from "./models.js";

export interface RoleDefinition {
  role: UserRole;
  label: string;
  description: string;
  permissions: string[];
}

export const ROLE_MATRIX: RoleDefinition[] = [
  { role: "super_admin", label: "Super Admin", description: "Full system, org, security, and financial control.", permissions: ["*"] },
  { role: "org_admin", label: "Organization Admin", description: "Manage org settings, locations, users, and workflows.", permissions: ["org:manage", "users:manage", "reconcile:run", "invoice:approve", "po:approve", "inventory:manage", "import:write", "audit:read"] },
  { role: "finance_manager", label: "Finance Manager", description: "Approve invoices, recover leakage, manage rules.", permissions: ["reconcile:run", "reconcile:resolve", "invoice:approve", "credit_note:create", "reports:export", "audit:read"] },
  { role: "accountant", label: "Accountant", description: "Reconcile invoices, draft credit notes, export reports.", permissions: ["reconcile:run", "reconcile:resolve", "invoice:write", "reports:export"] },
  { role: "inventory_manager", label: "Inventory Manager", description: "Stock transfers, adjustments, goods receipts, POs.", permissions: ["inventory:manage", "po:write", "po:receive", "import:write"] },
  { role: "operations_manager", label: "Operations Manager", description: "Manage jobs, technicians, and truck stock allocation.", permissions: ["jobs:write", "inventory:transfer", "reports:export"] },
  { role: "technician", label: "Technician", description: "Log truck stock movements and view assigned jobs.", permissions: ["movements:write", "jobs:read"] },
  { role: "auditor", label: "Read-only Auditor", description: "Inspect reconciliations, reports, and immutable audit trail.", permissions: ["audit:read", "reports:export", "reconcile:read"] },
];

export interface AuthSession {
  token: string;
  user: string;
  role: UserRole;
  createdAt: number;
  expiresAt: number;
}

const SESSION_TTL_MS = 8 * 60 * 60 * 1000;

export class AuthService {
  private claimedAdminHash: string | null = null;
  private readonly sessions = new Map<string, AuthSession>();

  private hashPassword(password: string): string {
    const salt = randomBytes(16).toString("hex");
    const derived = scryptSync(password, salt, 64).toString("hex");
    return `${salt}:${derived}`;
  }

  private verifyHash(password: string, storedHash: string): boolean {
    const parts = storedHash.split(":");
    if (parts.length !== 2) return false;
    const [salt, keyHex] = parts;
    const keyBuf = Buffer.from(keyHex, "hex");
    const derivedBuf = scryptSync(password, salt, 64);
    if (keyBuf.length !== derivedBuf.length) return false;
    return timingSafeEqual(keyBuf, derivedBuf);
  }

  private verifyEnvPasscode(password: string, envPasscode: string): boolean {
    const a = Buffer.from(password, "utf8");
    const b = Buffer.from(envPasscode, "utf8");
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
  }

  getStatus() {
    const envConfigured = Boolean(process.env.MARGINGUARD_ADMIN_PASSCODE?.trim());
    return {
      env_passcode_configured: envConfigured,
      admin_claimed: this.claimedAdminHash !== null,
      needs_initial_claim: !envConfigured && this.claimedAdminHash === null,
    };
  }

  claimInitialAdmin(password: string, userName = "Admin"): AuthSession {
    const status = this.getStatus();
    if (!status.needs_initial_claim) {
      throw new Error("Admin account is already configured.");
    }
    if (!password || password.length < 8) {
      throw new Error("Admin password must be at least 8 characters.");
    }
    this.claimedAdminHash = this.hashPassword(password);
    return this.createSession(userName.trim() || "Admin", "super_admin");
  }

  login(password: string, userName = "Admin", role: UserRole = "super_admin"): AuthSession {
    const envPasscode = process.env.MARGINGUARD_ADMIN_PASSCODE?.trim();
    if (envPasscode) {
      if (!this.verifyEnvPasscode(password, envPasscode)) {
        throw new Error("Invalid passcode.");
      }
      return this.createSession(userName.trim() || "Admin", role);
    }
    if (!this.claimedAdminHash) {
      throw new Error("Admin passcode has not been initialized yet.");
    }
    if (!this.verifyHash(password, this.claimedAdminHash)) {
      throw new Error("Invalid password.");
    }
    return this.createSession(userName.trim() || "Admin", role);
  }

  private createSession(user: string, role: UserRole): AuthSession {
    const token = randomBytes(32).toString("hex");
    const now = Date.now();
    const session: AuthSession = {
      token,
      user,
      role,
      createdAt: now,
      expiresAt: now + SESSION_TTL_MS,
    };
    this.sessions.set(token, session);
    return session;
  }

  verifyBearer(authHeader?: string): AuthSession | null {
    if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
    const token = authHeader.slice(7).trim();
    if (!token) return null;
    const session = this.sessions.get(token);
    if (!session) return null;
    if (Date.now() > session.expiresAt) {
      this.sessions.delete(token);
      return null;
    }
    return session;
  }

  logout(authHeader?: string): boolean {
    if (!authHeader || !authHeader.startsWith("Bearer ")) return false;
    const token = authHeader.slice(7).trim();
    return this.sessions.delete(token);
  }

  hasPermission(role: UserRole, permission: string): boolean {
    const def = ROLE_MATRIX.find((r) => r.role === role);
    if (!def) return false;
    return def.permissions.includes("*") || def.permissions.includes(permission);
  }
}
