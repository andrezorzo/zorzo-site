// Which Playwright projects a run's command line selects (playwright.config.ts starts the edge runtime only when the
// `edge` project can run): every `--project NAME…` / `--project=NAME`, matched as Playwright does, case-insensitively
// and with `*` as a wildcard. With no --project, every project runs.

const PROJECT_FLAG = "--project";

/** Whether the command line `argv` runs the project `name`. */
export function selectsProject(argv, name) {
  const wanted = [];
  let taking = false;   // --project is variadic: it takes every argument up to the next option
  for (const arg of argv) {
    if (arg.startsWith("-")) {
      taking = arg === PROJECT_FLAG;
      if (arg.startsWith(`${PROJECT_FLAG}=`)) wanted.push(arg.slice(PROJECT_FLAG.length + 1));
    } else if (taking) {
      wanted.push(arg);
    }
  }
  if (!wanted.length) return true;
  const pattern = (p) => new RegExp(`^${p.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replaceAll("*", ".*")}$`, "i");
  return wanted.some((p) => pattern(p).test(name));
}
