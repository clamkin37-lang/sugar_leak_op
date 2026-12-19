import "server-only";
import mintLedger from "./mint-ledger.json";
import vaultCoverUp from "./vault-cover-up.json";

/**
 * Every case file, in rotation order. To add a case: put its JSON file in this
 * folder, import it here, and add it to the list. Then run `npm run check-cases`.
 *
 * Case files hold the answers, so this list is server only. Never import it
 * (or a case file) from a client component.
 */
export const rawCases: unknown[] = [mintLedger, vaultCoverUp];
