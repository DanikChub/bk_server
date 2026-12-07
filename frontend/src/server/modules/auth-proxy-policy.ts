const authenticatorActions = new Set([
  "setup",
  "enable",
  "disable",
  "recovery-codes",
]);

export function isAllowedAuthenticatedAuthRoute(path: string[], method: string) {
  if (path[0] !== "auth") return true;
  if (path.length === 2 && path[1] === "me") return method === "GET";
  if (path.length === 2 && path[1] === "two-factor") return method === "GET";
  return (
    path.length === 3 &&
    path[1] === "two-factor" &&
    authenticatorActions.has(path[2] ?? "") &&
    method === "POST"
  );
}
