import { handleHook } from "../../scripts/landscape.mjs";

let raw = "";
for await (const chunk of process.stdin) raw += chunk;

try {
  handleHook(JSON.parse(raw));
} catch (error) {
  process.stdout.write(JSON.stringify({
    permissionDecision: "deny",
    permissionDecisionReason: `Landscape hook failed: ${error.message}`,
  }));
}
