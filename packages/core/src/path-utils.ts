import path from "node:path";
import os from "node:os";
import { escapeRegExp } from "./wildcard.js";

export function expandUserPath(value: string, home = os.homedir()): string {
  if (value === "~") {
    return home;
  }
  if (value.startsWith("~/")) {
    return path.join(home, value.slice(2));
  }
  return value;
}

export function resolvePolicyPath(value: string, cwd: string): string {
  const expanded = expandUserPath(value);
  return path.isAbsolute(expanded) ? path.normalize(expanded) : path.resolve(cwd, expanded);
}

export function isSubpath(parent: string, child: string): boolean {
  const relative = path.relative(path.resolve(parent), path.resolve(child));
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

export function pathMatchesPattern(filePath: string, pattern: string, cwd: string): boolean {
  const normalizedFilePath = path.resolve(expandUserPath(filePath));
  const expandedPattern = expandUserPath(pattern);
  const hasGlob = expandedPattern.includes("*");

  if (!hasGlob) {
    const resolvedPattern = resolvePolicyPath(expandedPattern, cwd);
    const basenameOnly = !expandedPattern.includes("/") && !path.isAbsolute(expandedPattern);
    if (basenameOnly && path.basename(normalizedFilePath) === expandedPattern) {
      return true;
    }
    return isSubpath(resolvedPattern, normalizedFilePath);
  }

  const absolutePattern = resolvePolicyPath(expandedPattern, cwd);
  const regex = new RegExp(
    `^${escapeRegExp(absolutePattern).replace(/\\\*/g, ".*")}$`,
    process.platform === "win32" ? "i" : ""
  );
  const basenameRegex = new RegExp(
    `^${escapeRegExp(expandedPattern).replace(/\\\*/g, ".*")}$`,
    process.platform === "win32" ? "i" : ""
  );

  return regex.test(normalizedFilePath) || basenameRegex.test(path.basename(normalizedFilePath));
}
