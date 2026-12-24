export const AVATARS = [
  { id: "m01-finn", name: "Finn", group: "Male", background: "#6736F2" },
  { id: "m02-theo", name: "Theo", group: "Male", background: "#008BEB" },
  { id: "m03-kai", name: "Kai", group: "Male", background: "#F5223E" },
  { id: "m04-leo", name: "Leo", group: "Male", background: "#00AC89" },
  { id: "m05-zayn", name: "Zayn", group: "Male", background: "#F59A00" },
  { id: "m06-max", name: "Max", group: "Male", background: "#2441DB" },
  { id: "f01-mira", name: "Mira", group: "Female", background: "#F12082" },
  { id: "f02-nia", name: "Nia", group: "Female", background: "#A330EA" },
  { id: "f03-iris", name: "Iris", group: "Female", background: "#00ADC5" },
  { id: "f04-noor", name: "Noor", group: "Female", background: "#22A43C" },
  { id: "f05-aria", name: "Aria", group: "Female", background: "#FF5A18" },
  { id: "f06-luna", name: "Luna", group: "Female", background: "#CD14B4" },
] as const;

export type AvatarId = (typeof AVATARS)[number]["id"];
export const DEFAULT_AVATAR = AVATARS[0].id;

export function isAvatarId(value: unknown): value is AvatarId {
  return AVATARS.some(avatar => avatar.id === value);
}

// The signup trigger leaves a legacy placeholder in profiles.avatar_id.
// An explicit profile edit always takes precedence over signup metadata.
export function resolveAvatarId(profileId: unknown, signupId: unknown): AvatarId {
  if (isAvatarId(profileId)) return profileId;
  return isAvatarId(signupId) ? signupId : DEFAULT_AVATAR;
}
