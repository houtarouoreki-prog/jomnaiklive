import { OPERATOR_BY_ID, OPERATORS } from "./config.js";
import { loadAllRealtime, loadOperatorRealtime } from "./gtfs/realtime.js";
import { loadAllStatic, loadOperatorStatic } from "./gtfs/static.js";

const [command, operatorId, ...flags] = process.argv.slice(2);
const force = flags.includes("--force");

function operatorOrThrow(id: string) {
  const operator = OPERATOR_BY_ID.get(id);
  if (!operator) {
    throw new Error(`unknown operator "${id}". Expected one of: ${OPERATORS.map((o) => o.id).join(", ")}`);
  }
  return operator;
}

async function main() {
  switch (command) {
    case "static": {
      if (operatorId) {
        const result = await loadOperatorStatic(operatorOrThrow(operatorId), { force });
        console.log(JSON.stringify(result));
      } else {
        const results = await loadAllStatic({ force });
        console.log(JSON.stringify(results));
        if (results.some((result) => !result.skipped && Object.keys(result.counts).length === 0)) {
          process.exitCode = 1;
        }
      }
      break;
    }
    case "realtime": {
      if (operatorId) {
        const result = await loadOperatorRealtime(operatorOrThrow(operatorId));
        console.log(JSON.stringify(result));
      } else {
        const results = await loadAllRealtime();
        console.log(JSON.stringify(results));
        if (results.some((result) => !result.skipped)) {
          // At least one live feed was polled.
        }
      }
      break;
    }
    case "all": {
      await loadAllStatic({ force });
      await loadAllRealtime();
      break;
    }
    default:
      console.error(
        "Usage: tsx server/src/cli.ts <static|realtime|all> [operator-id] [--force]"
      );
      process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
