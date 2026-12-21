export const validUsername = (value: unknown): value is string =>
  typeof value === "string" && /^[a-zA-Z0-9_]{3,20}$/.test(value);

export const validPassword = (value: unknown): value is string =>
  typeof value === "string" && value.length >= 8 && value.length <= 256 &&
  /[a-zA-Z]/.test(value) && /[0-9]/.test(value);

export const field = (value: unknown, max = 200) =>
  typeof value === "string" && value.trim().length <= max ? value.trim() : "";

export const validEmail = (value: string) =>
  value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
