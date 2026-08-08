/**
 * Reads or moves the invoice correlative.
 *
 *   npm run invoice:sequence          → shows the current state
 *   npm run invoice:sequence -- 23    → the next invoice will be INV-00023
 *
 * The counter is refused any value that would reuse a number already printed
 * on an issued invoice.
 */
import "dotenv/config";
import { formatInvoiceNumber } from "@/lib/invoice-number";
import { prisma } from "@/lib/prisma";
import { isDomainError } from "@/server/errors";
import {
  getInvoiceSequenceState,
  setInvoiceSequence,
  type InvoiceSequenceState,
} from "@/server/invoices";

const EXIT_FAILURE = 1;

function report(state: InvoiceSequenceState): void {
  console.log(`Próxima invoice : ${formatInvoiceNumber(state.nextValue)}`);
  console.log(
    `Última emitida  : ${
      state.lastIssued === null
        ? "ninguna todavía"
        : formatInvoiceNumber(state.lastIssued)
    }`,
  );
  console.log(
    `Mínimo admitido : ${state.floor} (${formatInvoiceNumber(state.floor)})`,
  );
}

async function main(): Promise<void> {
  const [rawValue] = process.argv.slice(2);

  if (rawValue === undefined) {
    report(await getInvoiceSequenceState(prisma));
    console.log("\nPara moverlo:  npm run invoice:sequence -- <número>");

    return;
  }

  const nextValue = Number(rawValue);

  if (!Number.isInteger(nextValue)) {
    console.error(`"${rawValue}" no es un número entero.`);
    process.exitCode = EXIT_FAILURE;

    return;
  }

  const before = await getInvoiceSequenceState(prisma);
  const after = await setInvoiceSequence(prisma, nextValue);

  console.log(
    `Contador movido: ${formatInvoiceNumber(before.nextValue)} → ${formatInvoiceNumber(after.nextValue)}\n`,
  );
  report(after);
}

main()
  .catch((error: unknown) => {
    if (isDomainError(error)) {
      console.error(error.message);
    } else {
      console.error(error);
    }

    process.exitCode = EXIT_FAILURE;
  })
  .finally(() => prisma.$disconnect());
