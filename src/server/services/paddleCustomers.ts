import { and, desc, eq, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { paddleCustomers, subscriptions } from '../../db/schema.ts';

/**
 * Paddle customers, mirrored into `paddle_customers` from signed customer.created and
 * customer.updated webhooks. Deliveries are at-least-once and can arrive out of order, so every
 * write is an upsert keyed on Paddle's customer id, and an older event never overwrites a newer
 * one (Paddle's own `updated_at` decides).
 *
 * A customer is linked to a student only through a Paddle subscription this server already
 * linked to that student (paddleSubscriptions.ts), never by matching an email address.
 */

export const PADDLE_CUSTOMER_EVENTS = new Set(['customer.created', 'customer.updated']);

const CTM_ID = /^ctm_[a-z0-9]+$/i;

export interface PaddleCustomerSnapshot {
  customerId: string;
  email: string | null;
  status: string | null;
  paddleUpdatedAt: Date | null;
}

function toDate(v: unknown): Date | null {
  if (typeof v !== 'string' || !v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Reads the fields we keep from a customer entity (a webhook's `data`). Null when it isn't one. */
export function parsePaddleCustomer(data: Record<string, unknown>): PaddleCustomerSnapshot | null {
  const customerId = String(data.id || '');
  if (!CTM_ID.test(customerId)) return null;
  const email = typeof data.email === 'string' && data.email.length <= 320 ? data.email.trim() : '';
  const status = typeof data.status === 'string' && data.status.length <= 32 ? data.status : '';
  return {
    customerId,
    email: email || null,
    status: status || null,
    paddleUpdatedAt: toDate(data.updated_at),
  };
}

/**
 * Upserts a customer. When the stored row is already newer (by Paddle's updated_at) the email and
 * status stay as they are. An email Paddle left out of the payload never blanks a stored one.
 */
export async function upsertPaddleCustomer(customer: PaddleCustomerSnapshot, now = new Date()): Promise<void> {
  await db
    .insert(paddleCustomers)
    .values({
      customerId: customer.customerId,
      email: customer.email,
      status: customer.status,
      paddleUpdatedAt: customer.paddleUpdatedAt,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: paddleCustomers.customerId,
      set: {
        email: sql`COALESCE(excluded.email, ${paddleCustomers.email})`,
        status: sql`COALESCE(excluded.status, ${paddleCustomers.status})`,
        paddleUpdatedAt: sql`COALESCE(excluded.paddle_updated_at, ${paddleCustomers.paddleUpdatedAt})`,
        updatedAt: now,
      },
      setWhere: sql`${paddleCustomers.paddleUpdatedAt} IS NULL
        OR excluded.paddle_updated_at IS NULL
        OR excluded.paddle_updated_at >= ${paddleCustomers.paddleUpdatedAt}`,
    });
}

type Runner = Pick<typeof db, 'insert'>;

/** Links a Paddle customer to the student whose linked subscription names it (creates the row if needed). */
export async function linkPaddleCustomerToUser(runner: Runner, customerId: string, userId: number, now = new Date()): Promise<void> {
  if (!CTM_ID.test(customerId)) return;
  await runner
    .insert(paddleCustomers)
    .values({ customerId, userId, createdAt: now, updatedAt: now })
    .onConflictDoUpdate({
      target: paddleCustomers.customerId,
      set: { userId, updatedAt: now },
      setWhere: sql`${paddleCustomers.userId} IS DISTINCT FROM ${userId}`,
    });
}

export type PaddleCustomerHandlerResult = { httpStatus: number; body: Record<string, unknown> };

/** customer.created / customer.updated: mirror the customer; link it when a linked plan names it. */
export async function handlePaddleCustomerEvent(params: { data: Record<string, unknown> }): Promise<PaddleCustomerHandlerResult> {
  const customer = parsePaddleCustomer(params.data);
  if (!customer) return { httpStatus: 400, body: { error: 'Invalid Paddle webhook payload.' } };
  await upsertPaddleCustomer(customer);
  const [linked] = await db
    .select({ userId: subscriptions.userId })
    .from(subscriptions)
    .where(and(eq(subscriptions.provider, 'paddle'), eq(subscriptions.externalCustomerId, customer.customerId)))
    .limit(1);
  if (linked) await linkPaddleCustomerToUser(db, customer.customerId, linked.userId);
  return { httpStatus: 200, body: { received: true, customer: true, linked: Boolean(linked) } };
}

/**
 * The signed-in student's Paddle customer id (ctm_...), for Paddle Retain (`pwCustomer` in
 * Paddle.Initialize). Only ids this server already linked to the student are used: the one on
 * their Paddle subscription first, then the newest linked customer row. Null when there is none.
 */
export async function findPaddleCustomerIdForUser(userId: number): Promise<string | null> {
  const [sub] = await db
    .select({ customerId: subscriptions.externalCustomerId })
    .from(subscriptions)
    .where(and(eq(subscriptions.userId, userId), eq(subscriptions.provider, 'paddle')))
    .limit(1);
  if (sub?.customerId && CTM_ID.test(sub.customerId)) return sub.customerId;
  const [row] = await db
    .select({ customerId: paddleCustomers.customerId })
    .from(paddleCustomers)
    .where(eq(paddleCustomers.userId, userId))
    .orderBy(desc(paddleCustomers.updatedAt))
    .limit(1);
  return row?.customerId && CTM_ID.test(row.customerId) ? row.customerId : null;
}
