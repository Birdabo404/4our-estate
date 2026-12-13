import { execFileSync } from "node:child_process";

/** Runs cleanup SQL with psql on DATABASE_URL, or inside the docker compose container when it is unset. */
export function runSql(statement: string): void {
  const url = process.env.DATABASE_URL;
  if (url) {
    execFileSync("psql", [url, "-v", "ON_ERROR_STOP=1", "-c", statement], { stdio: "inherit" });
    return;
  }
  execFileSync(
    "docker",
    ["exec", "estate-postgres", "psql", "-U", "estate", "-d", "estate", "-v", "ON_ERROR_STOP=1", "-c", statement],
    { stdio: "inherit" },
  );
}
