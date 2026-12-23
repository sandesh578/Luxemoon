import { cache } from 'react';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { encrypt, decrypt } from './auth-edge';
import { prisma } from './prisma';

export { encrypt, decrypt };

// ─── ADMIN SESSION ──────────────────────────────

export interface AdminSession {
  email: string;
  role: 'admin';
}

export async function getSession(): Promise<AdminSession | null> {
  const session = (await cookies()).get('session')?.value;
  if (!session) return null;
  try {
    const payload = await decrypt(session);
    if (payload.role !== 'admin' || typeof payload.email !== 'string' || !payload.email) {
      return null;
    }
    const configuredAdminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
    if (configuredAdminEmail && payload.email.trim().toLowerCase() !== configuredAdminEmail) {
      return null;
    }
    return { email: payload.email, role: 'admin' };
  } catch {
    return null;
  }
}

export async function clearAdminSession(): Promise<void> {
  (await cookies()).delete('session');
}

/**
 * Verify that the current request is from an authenticated admin.
 */
export async function verifyAdmin(): Promise<AdminSession> {
  const session = await getSession();
  if (!session) {
    throw new Error('Unauthorized');
  }
  return session;
}

/**
 * Guard admin Server Component pages with redirect fallback if middleware was bypassed.
 */
export async function requireAdminPage(): Promise<AdminSession> {
  const session = await getSession();
  if (!session) {
    redirect('/admin/login');
  }
  return session;
}

// ─── USER SESSION ───────────────────────────────

export const getUserSession = cache(async (): Promise<{ userId: string; email: string; name: string } | null> => {
  const session = (await cookies()).get('user-session')?.value;
  if (!session) return null;
  try {
    const payload = await decrypt(session);
    if (payload.role !== 'user' || typeof payload.userId !== 'string' || !payload.userId) {
      return null;
    }

    const user = await prisma.user.findUnique({
      where: { id: payload.userId },
      select: {
        id: true,
        email: true,
        name: true,
        isActive: true,
        passwordUpdatedAt: true,
      },
    });

    if (!user || !user.isActive) {
      return null;
    }

    if (user.passwordUpdatedAt) {
      const updatedMs = user.passwordUpdatedAt.getTime();
      if (typeof payload.issuedAtMs === 'number') {
        if (payload.issuedAtMs < updatedMs) return null;
      } else if (typeof payload.iat === 'number') {
        if (payload.iat * 1000 < updatedMs - 1000) return null;
      }
    }

    return {
      userId: user.id,
      email: user.email,
      name: user.name,
    };
  } catch {
    return null;
  }
});

export async function setUserSession(user: { id: string; email: string; name: string }) {
  const token = await encrypt({
    userId: user.id,
    email: user.email,
    name: user.name,
    role: 'user',
    issuedAtMs: Date.now(),
  });
  (await cookies()).set('user-session', token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 60 * 60 * 24, // 24h
    path: '/',
  });
}

export async function clearUserSession() {
  (await cookies()).delete('user-session');
}
