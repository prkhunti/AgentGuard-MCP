export function normalizeWhitespace(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function wildcardToRegExp(pattern: string, flags = "i"): RegExp {
  const escaped = escapeRegExp(normalizeWhitespace(pattern)).replace(/\\\*/g, ".*");
  return new RegExp(`^${escaped}$`, flags);
}

export function matchesWildcard(value: string, pattern: string): boolean {
  return wildcardToRegExp(pattern).test(normalizeWhitespace(value));
}

export function matchesCommandPattern(command: string, pattern: string): boolean {
  const normalizedCommand = normalizeWhitespace(command).toLowerCase();
  const normalizedPattern = normalizeWhitespace(pattern).toLowerCase();

  if (normalizedPattern.includes("*")) {
    return matchesWildcard(normalizedCommand, normalizedPattern);
  }

  return (
    normalizedCommand === normalizedPattern ||
    normalizedCommand.startsWith(`${normalizedPattern} `) ||
    normalizedCommand.includes(` ${normalizedPattern} `)
  );
}

export function matchesAnyCommandPattern(command: string, patterns: string[]): string | undefined {
  return patterns.find((pattern) => matchesCommandPattern(command, pattern));
}

export function domainMatches(domain: string, pattern: string): boolean {
  const normalizedDomain = domain.toLowerCase();
  const normalizedPattern = pattern.toLowerCase();

  if (normalizedPattern.includes("*")) {
    return matchesWildcard(normalizedDomain, normalizedPattern);
  }

  return normalizedDomain === normalizedPattern || normalizedDomain.endsWith(`.${normalizedPattern}`);
}
