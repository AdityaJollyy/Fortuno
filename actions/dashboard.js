"use server";

import { revalidatePath } from "next/cache";

import { db } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { ok, fail } from "@/lib/action";
import {
  serializeAccount,
  serializeTransaction,
  decimalToNumber,
} from "@/lib/serialize";
import { accountSchema } from "@/app/lib/schema";
import { requireWithinRateLimit } from "@/lib/ratelimit";
import { currentMonthWindow } from "@/lib/month";

// How many rows the "Latest" card shows per account.
const RECENT_LIMIT = 5;

export async function getUserAccounts() {
  try {
    const user = await requireUser();

    const accounts = await db.account.findMany({
      where: { userId: user.id },
      orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
      include: {
        _count: {
          select: { transactions: true },
        },
      },
    });

    return ok(accounts.map(serializeAccount));
  } catch (error) {
    return fail(error);
  }
}

export async function createAccount(formData) {
  try {
    const user = await requireUser();
    await requireWithinRateLimit(user.id);

    const data = accountSchema.parse(formData);

    const account = await db.$transaction(async (tx) => {
      const existingCount = await tx.account.count({
        where: { userId: user.id },
      });

      const shouldBeDefault = existingCount === 0 ? true : data.isDefault;

      if (shouldBeDefault) {
        await tx.account.updateMany({
          where: { userId: user.id, isDefault: true },
          data: { isDefault: false },
        });
      }

      return tx.account.create({
        data: {
          name: data.name,
          type: data.type,
          balance: data.balance,
          isDefault: shouldBeDefault,
          userId: user.id,
        },
      });
    });

    revalidatePath("/dashboard");
    return ok(serializeAccount(account));
  } catch (error) {
    return fail(error);
  }
}

// Everything the overview renders, already reduced to its final shape.
//
// This used to return every transaction the user had ever made, so the browser
// could slice the five most recent and total this month's expenses itself. The
// dashboard shows five rows and one pie, so the rest of that payload was read
// by nobody — it just grew forever. Postgres does both reductions here instead:
// a LIMIT 5 per account (covered by @@index([accountId, date])) and one
// groupBy for the month.
//
// Shape: { [accountId]: { recent: Transaction[], categories: {category, amount}[] } }
export async function getDashboardData(accountIds) {
  try {
    const user = await requireUser();

    if (!Array.isArray(accountIds) || accountIds.length === 0) return ok({});

    // [start of this month, start of next month), in IST — see lib/month.js.
    const { startOfMonth, startOfNextMonth } = currentMonthWindow();

    const [recentPerAccount, grouped] = await Promise.all([
      // One small indexed query per account, all in flight at once. A user has
      // a handful of accounts, so this is cheaper than sorting every row.
      Promise.all(
        accountIds.map((accountId) =>
          db.transaction.findMany({
            where: { userId: user.id, accountId },
            // createdAt breaks ties. The old code fetched every row and sliced
            // five in JS; with a real LIMIT, rows sharing a date could
            // otherwise swap places between loads.
            orderBy: [{ date: "desc" }, { createdAt: "desc" }],
            take: RECENT_LIMIT,
            select: {
              id: true,
              type: true,
              amount: true,
              description: true,
              date: true,
              category: true,
            },
          }),
        ),
      ),

      // This month's expense totals for every account at once.
      db.transaction.groupBy({
        by: ["accountId", "category"],
        where: {
          userId: user.id,
          accountId: { in: accountIds },
          type: "EXPENSE",
          date: { gte: startOfMonth, lt: startOfNextMonth },
        },
        _sum: { amount: true },
      }),
    ]);

    const byAccount = {};

    accountIds.forEach((accountId, index) => {
      byAccount[accountId] = {
        recent: recentPerAccount[index].map(serializeTransaction),
        categories: [],
      };
    });

    for (const row of grouped) {
      byAccount[row.accountId]?.categories.push({
        category: row.category,
        amount: decimalToNumber(row._sum.amount),
      });
    }

    // Biggest spend first — the pie and its legend both read in this order.
    for (const entry of Object.values(byAccount)) {
      entry.categories.sort((a, b) => b.amount - a.amount);
    }

    return ok(byAccount);
  } catch (error) {
    return fail(error);
  }
}
