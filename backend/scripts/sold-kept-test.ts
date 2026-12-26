// A bought voucher stays in Revenue → Vouchers bought until its owner deletes it for good (saleRecords.ts, store.ts).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
process.env.HOTSPOTPRO_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hsp-sold-"));
delete process.env.SUPABASE_URL;
let passed = 0, failed = 0;
const check = (name: string, ok: boolean, detail: unknown = "") => { if (ok) passed += 1; else failed += 1; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  ${JSON.stringify(detail)}`}`); };
type R = Record<string, unknown>;

(async () => {
  const store = await import("../src/server/store");
  const { findPastVoucher, findVoucher } = await import("../src/server/packages");
  const now = Date.now(), DAY = 86400000, me = "admin:o";
  const t = store.createTenant({ name: "A", ownerAccountId: "o" }).id;
  store.withTenant(t, () => {
    const used = (code: string, more: R = {}): R => ({ code, packageName: "Day", status: "Used", saleType: "Counter Sale", agentId: "a", batchId: null, generatedAtMs: now - 9 * DAY, usedAtMs: now - 8 * DAY, activatedAtMs: now - 8 * DAY, expiresAtMs: now - 7 * DAY, bytesUsed: 500, password: "secret", ...more });
    const list = () => store.getState("vouchers")!.value as R[];
    const past = (code: string) => ((store.getState("salesHistory")?.value ?? []) as R[]).find((h) => h.code === code);
    const trash = () => (store.getState("voucherTrash")?.value ?? []) as R[];
    const without = (...codes: string[]) => list().filter((v) => !codes.includes(String(v.code)));
    const take = (...codes: string[]) => list().filter((v) => codes.includes(String(v.code)));
    const bin = (id: string, codes: string[], more: R = {}, by = me) => store.setState("voucherTrash", [{ id, kind: "vouchers", label: id, trashedAtMs: now, vouchers: take(...codes), ...more }, ...trash()], by);
    const unbin = (id: string) => store.setState("voucherTrash", trash().filter((e) => e.id !== id), me);

    store.setState("packages", [{ name: "Day", price: "5" }], me);
    store.setState("vouchers", [..."ABCDEFG"].map((c) => used(c)).concat([{ ...used("NEW"), status: "Available", usedAtMs: undefined, activatedAtMs: undefined }]), me);

    store.setState("vouchers", without("A"), "server");
    check("a clean-up keeps the sale, not deleted for good", !!past("A") && !past("A")!.purgedAtMs, past("A"));
    check("its details are kept", (past("A")!.last as R).bytesUsed === 500 && (past("A")!.last as R).expiresAtMs === now - 7 * DAY && past("A")!.soldPrice === 5, past("A"));
    check("its password is not", !JSON.stringify(past("A")).includes("secret"));
    check("nothing takes it for a working voucher", past("A")!.expiresAtMs === undefined && past("A")!.bytesUsed === undefined);

    bin("t1", ["B"]); store.setState("vouchers", without("B"), me);
    check("in the Trash: still listed", !!past("B") && !past("B")!.purgedAtMs);
    unbin("t1");
    check("deleted from the Trash by hand: marked", !!past("B")?.purgedAtMs);
    check("its money is kept", past("B")!.soldPrice === 5);

    bin("t2", ["C"]); const c = take("C"); store.setState("vouchers", without("C"), me);
    store.setState("vouchers", [...c, ...list()], me); unbin("t2");
    check("restored: back in the list, no second record", !past("C") && list().some((v) => v.code === "C"));

    bin("t3", ["D"], { trashedAtMs: now - 7 * DAY }); store.setState("vouchers", without("D"), me); unbin("t3");
    check("a week after the owner deleted it: marked", !!past("D")?.purgedAtMs);

    bin("vt-1-prune", ["E"], { trashedAtMs: now - 7 * DAY }, "server"); store.setState("vouchers", without("E"), "server"); unbin("vt-1-prune");
    check("a week after the system cleaned it up: still listed", !!past("E") && !past("E")!.purgedAtMs);

    bin("vt-2-prune", ["F"], {}, "server"); store.setState("vouchers", without("F"), "server"); unbin("vt-2-prune");
    check("cleaned up, then deleted by hand from the Trash: marked", !!past("F")?.purgedAtMs);

    store.setState("vouchers", without("G"), me);
    check("deleted with its package, past the Trash: marked", !!past("G")?.purgedAtMs);
    check("its details page has what was kept", findPastVoucher("a")?.expiresAtMs === now - 7 * DAY && findPastVoucher("a")?.bytesUsed === 500, findPastVoucher("A"));
    check("deleted for good: no details page", !findPastVoucher("B") && !findPastVoucher("G"));
    check("a removed voucher cannot sign in", !findVoucher("A"));
    store.setState("vouchers", without("NEW"), me);
    check("one never bought leaves no record", !past("NEW"));
  });
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
