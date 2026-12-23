"use client";

// PPPoE customers and their payments. Saved as "pppoeCustomers"; the server reads the same list on
// every router check-in and puts the accounts on the router (switching off the ones not paid up).

import { usePersistedState } from "./usePersistedState";
import type { Package } from "../shared/types";
import { addPeriods, type PppoeCustomer, type PppoePayment } from "../pppoe/pppoe";

export type NewPppoeCustomer = Omit<PppoeCustomer, "id" | "createdAtMs" | "payments" | "dueAtMs"> & {
  /** Paid now: how many periods, the amount and how. Not set: the line starts off until the first payment. */
  firstPayment?: Omit<PppoePayment, "id" | "atMs" | "untilMs">;
};

export function usePppoeState(
  packages: Package[],
  showToast: (message: string) => void,
  logActivity: (category: "User", message: string) => void,
) {
  const [pppoeCustomers, setPppoeCustomers] = usePersistedState<PppoeCustomer[]>("pppoeCustomers", []);
  const pkgOf = (id: string) => packages.find((p) => p.id === id);

  function addPppoeCustomer(input: NewPppoeCustomer): PppoeCustomer {
    const now = Date.now();
    const { firstPayment, ...rest } = input;
    const payments: PppoePayment[] = [];
    let dueAtMs = now;
    if (firstPayment && firstPayment.periods > 0) {
      dueAtMs = addPeriods(pkgOf(rest.packageId), now, firstPayment.periods);
      payments.push({ ...firstPayment, id: `pay-${now}`, atMs: now, untilMs: dueAtMs });
    }
    const customer: PppoeCustomer = { ...rest, id: `ppp-${now}-${Math.random().toString(36).slice(2, 6)}`, createdAtMs: now, dueAtMs, payments };
    setPppoeCustomers((current) => [customer, ...current]);
    showToast(`${customer.name} added. The router gets the account at its next check-in.`);
    logActivity("User", `Added PPPoE customer ${customer.name} (${customer.username}).`);
    return customer;
  }

  function updatePppoeCustomer(id: string, patch: Partial<Omit<PppoeCustomer, "id" | "payments">>) {
    setPppoeCustomers((current) => current.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  }

  /** A payment moves the paid-up date on from today, or from the current date when still paid up. */
  function recordPppoePayment(id: string, payment: Omit<PppoePayment, "id" | "atMs" | "untilMs">) {
    const now = Date.now();
    const customer = pppoeCustomers.find((c) => c.id === id);
    if (!customer || payment.periods < 1) return;
    const untilMs = addPeriods(pkgOf(customer.packageId), Math.max(now, customer.dueAtMs), payment.periods);
    const entry: PppoePayment = { ...payment, id: `pay-${now}`, atMs: now, untilMs };
    setPppoeCustomers((current) => current.map((c) => (c.id === id ? { ...c, dueAtMs: untilMs, payments: [entry, ...(c.payments ?? [])] } : c)));
    showToast(`Payment recorded. ${customer.name} is paid up until ${new Date(untilMs).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}.`);
    logActivity("User", `PPPoE payment ${payment.amount} from ${customer.name} (${payment.method}).`);
  }

  /** Undo a payment recorded by mistake: the paid-up date goes back to what it was before it. */
  function removePppoePayment(id: string, paymentId: string) {
    setPppoeCustomers((current) =>
      current.map((c) => {
        if (c.id !== id) return c;
        const payments = c.payments.filter((p) => p.id !== paymentId);
        const removed = c.payments.find((p) => p.id === paymentId);
        if (!removed) return c;
        // Only the latest payment decides the date; when it goes, the one before it does.
        const latest = c.payments[0]?.id === paymentId ? (payments[0]?.untilMs ?? c.createdAtMs) : c.dueAtMs;
        return { ...c, payments, dueAtMs: latest };
      }),
    );
  }

  function deletePppoeCustomer(id: string) {
    const customer = pppoeCustomers.find((c) => c.id === id);
    setPppoeCustomers((current) => current.filter((c) => c.id !== id));
    if (customer) {
      showToast(`${customer.name} deleted. Their account leaves the router at its next check-in.`);
      logActivity("User", `Deleted PPPoE customer ${customer.name} (${customer.username}).`);
    }
  }

  return { pppoeCustomers, addPppoeCustomer, updatePppoeCustomer, recordPppoePayment, removePppoePayment, deletePppoeCustomer };
}
