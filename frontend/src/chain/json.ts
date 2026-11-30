// Small checks every decoder of realm JSON shares. Each decoder refuses what it cannot read
// rather than guessing, so these return a plain answer and leave the wording to the caller.

/** A JSON object, not null and not an array. */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** A string field, or "" when the field is missing or not a string. */
export function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/** A whole, non-negative, safe integer, or an error that names the field and the document. */
export function readCount(value: unknown, label: string, document: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || !Number.isSafeInteger(value)) {
    throw new Error(`The ${document} has a ${label} this app cannot read.`);
  }
  return value;
}
