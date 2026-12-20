export interface UserRow {
  user_id: string;
  display_name: string;
  created_at: string;
  last_login_at: string | null;
}

export interface CredentialRow {
  credential_id: string;
  user_id: string;
  public_key: string;
  counter: number;
  transports: string;
  device_name: string;
  device_type: string | null;
  backed_up: number;
  aaguid: string | null;
  fmt: string | null;
  created_at: string;
  last_used_at: string | null;
}

export interface CredentialWithUserRow extends CredentialRow {
  display_name: string;
}

export interface SessionRow {
  id: string | null;
  token_hash: string;
  user_id: string;
  scope: 'full' | 'recovery';
  device_label: string | null;
  country: string | null;
  city: string | null;
  auth_method: string;
  created_at: string;
  expires_at: string;
  last_seen_at: string;
}

export interface SessionWithUserRow extends SessionRow {
  display_name: string;
}

export interface ChallengeRow {
  preauth_hash: string;
  challenge: string;
  type: 'register' | 'login';
  user_id: string | null;
  display_name: string | null;
  expires_at: string;
  created_at: string;
}

export interface DeviceEnrollmentRow {
  id: string;
  user_id: string;
  code_hash: string;
  created_at: string;
  expires_at: string;
  used_at: string | null;
}

export interface SubjectRow {
  id: string;
  user_id: string;
  name: string;
  created_at: string;
}

export interface ReviewRow {
  id: string;
  user_id: string;
  subject_id: string | null;
  subject_label: string | null;
  topic: string;
  due_at: string;
  interval_days: number;
  repetitions: number;
  source_session_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface FocusSessionRow {
  id: string;
  user_id: string;
  intention: string;
  planned_seconds: number;
  actual_seconds: number;
  started_at: string;
  ended_at: string;
  completed: number;
  distractions: number;
  note: string;
  subject_id: string | null;
  subject_label: string | null;
  created_at: string;
}

export async function countUsers(db: D1Database): Promise<number> {
  const row = await db
    .prepare('SELECT COUNT(*) AS n FROM users')
    .first<{ n: number }>();
  return row?.n ?? 0;
}

export async function getUserById(
  db: D1Database,
  userId: string,
): Promise<UserRow | null> {
  return db
    .prepare(
      'SELECT user_id, display_name, created_at, last_login_at FROM users WHERE user_id = ?1',
    )
    .bind(userId)
    .first<UserRow>();
}

export async function listCredentials(
  db: D1Database,
  userId: string,
): Promise<CredentialRow[]> {
  const { results } = await db
    .prepare(
      `SELECT credential_id, user_id, public_key, counter, transports, device_name,
              device_type, backed_up, aaguid, fmt, created_at, last_used_at
       FROM credentials WHERE user_id = ?1 ORDER BY created_at ASC`,
    )
    .bind(userId)
    .all<CredentialRow>();
  return results;
}

export async function getCredentialById(
  db: D1Database,
  credentialId: string,
): Promise<CredentialWithUserRow | null> {
  return db
    .prepare(
      `SELECT c.credential_id, c.user_id, c.public_key, c.counter, c.transports, c.device_name,
              c.device_type, c.backed_up, c.aaguid, c.fmt, c.created_at, c.last_used_at,
              u.display_name
       FROM credentials c JOIN users u ON u.user_id = c.user_id
       WHERE c.credential_id = ?1`,
    )
    .bind(credentialId)
    .first<CredentialWithUserRow>();
}

export interface ActiveTimerRow {
  user_id: string;
  state_json: string | null;
  origin_device_id: string | null;
  updated_at: string;
  updated_at_epoch: number | null;
  expires_at: string;
}

export async function cleanupExpired(db: D1Database, now: string): Promise<void> {
  await db.batch([
    db.prepare('DELETE FROM challenges WHERE expires_at <= ?1').bind(now),
    db.prepare('DELETE FROM sessions WHERE expires_at <= ?1').bind(now),
    db.prepare('DELETE FROM active_timers WHERE expires_at <= ?1').bind(now),
    db
      .prepare('DELETE FROM device_enrollments WHERE expires_at <= ?1 OR used_at IS NOT NULL')
      .bind(now),
    db.prepare('DELETE FROM recovery_codes WHERE used_at IS NOT NULL'),
  ]);
}

export function parseTransports(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((v): v is string => typeof v === 'string')
      : [];
  } catch {
    return [];
  }
}
