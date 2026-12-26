import { handleHook } from "../../scripts/gardner.mjs";

let raw = "";
for await (const chunk of process.stdin) raw += chunk;

try {
  handleHook(JSON.parse(raw));
} catch (error) {
  process.stdout.write(JSON.stringify({
    permissionDecision: "deny",
    permissionDecisionReason: `Gardner hook failed: ${error.message}`,
  }));
}
