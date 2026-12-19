/**
 * NFR-PRIV-03: no passwords, tokens or message bodies in logs. Error text from libraries can
 * echo query arguments, so only the first line is kept and anything that looks like personal
 * data or a secret is masked.
 */
export function scrubForLog(text: string): string {
  const first = text.split("\n").find((l) => l.trim().length > 0)?.trim() ?? "";
  return first
    .slice(0, 300)
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[email]")
    .replace(/\b(Bearer|token|password|secret|body)\b\s*[:=]\s*\S+/gi, "$1=[redacted]")
    .replace(/\$argon2[^\s"']+/g, "[hash]")
    .replace(/\b[A-Za-z0-9_-]{32,}\b/g, "[redacted]")
    .replace(/"[^"]{40,}"/g, '"[redacted]"');
}
