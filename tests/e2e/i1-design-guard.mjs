import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const languageClasses = [
  "hidden h-9 w-9 shrink-0 place-items-center rounded-full border border-white/35 bg-transparent text-[10px] font-bold text-white hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#10c98a] focus-visible:outline-offset-2 sm:grid",
  "block w-full border-b border-[#dbe3ec] px-2 py-2 text-left hover:bg-[#5885b1]/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#1b3d66] sm:hidden",
];

export function appShellClassesPreserved(root) {
  const classes = (source) => [...source.matchAll(/className="([^"]*)"/g)].map((match) => match[1]).sort();
  for (const file of ["components/AppShell.tsx", "components/NotificationsBell.tsx"]) {
    const original = execFileSync("git", ["show", `1a007b9:${file}`], { cwd: root, encoding: "utf8" });
    const current = fs.readFileSync(path.join(root, ...file.split("/")), "utf8");
    const expected = classes(original).concat(file.endsWith("AppShell.tsx") ? languageClasses : []).sort();
    if (JSON.stringify(classes(current)) !== JSON.stringify(expected)) return false;
  }
  return true;
}
