// Which Playwright projects a run's command line selects (playwright.config.ts starts the edge runtime only when the
// `edge` project can run): every `--project NAME` / `--project=NAME`, matched as Playwright does, case-insensitively
// and with `*` as a wildcard. With no --project, every project runs.

const PROJECT_FLAG = "--project";

/** Whether the command line `argv` runs the project `name`. */
export function selectsProject(argv, name) {
  const wanted = argv.flatMap((arg, i) => {
    if (arg === PROJECT_FLAG && i + 1 < argv.length) return [argv[i + 1]];
    if (arg.startsWith(`${PROJECT_FLAG}=`)) return [arg.slice(PROJECT_FLAG.length + 1)];
    return [];
  });
  if (!wanted.length) return true;
  const pattern = (p) => new RegExp(`^${p.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replaceAll("*", ".*")}$`, "i");
  return wanted.some((p) => pattern(p).test(name));
}
