"use client";

import { useId } from "react";
import { AVATARS, type AvatarId } from "../../lib/avatars";
import { PROFILE } from "../../constants/dashboard";
import AvatarDisplay, { AvatarMotionToggle } from "./AvatarDisplay";

type AvatarPickerProps = {
  value: AvatarId;
  onChange: (id: AvatarId) => void;
  disabled?: boolean;
  compact?: boolean;
};

export default function AvatarPicker({ value, onChange, disabled, compact }: AvatarPickerProps) {
  const groupId = useId();
  const selected = AVATARS.find(avatar => avatar.id === value);
  const choices = (
    <fieldset disabled={disabled} className="@container min-w-0">
      <legend className="sr-only">{PROFILE.avatarSection}</legend>
      {(["Male", "Female"] as const).map(group => (
        <div key={group} role="group" aria-label={group} className="mt-5">
          <p className="text-caption text-ink-muted mb-3">{group}</p>
          <div className="grid grid-cols-3 @[320px]:grid-cols-6 gap-x-3 gap-y-4">
            {AVATARS.filter(avatar => avatar.group === group).map(({ id, name }) => {
              const checked = value === id;
              return (
                <label key={id} htmlFor={groupId + id} className="group flex min-w-0 flex-col items-center gap-2.5 cursor-pointer">
                  <input
                    id={groupId + id}
                    className="peer sr-only"
                    type="radio"
                    name={groupId}
                    value={id}
                    checked={checked}
                    onChange={() => onChange(id)}
                  />
                  <span className="relative max-w-full rounded-full transition-shadow group-hover:ring-2 group-hover:ring-white/40 peer-checked:ring-2 peer-checked:ring-white ring-offset-3 ring-offset-surface-1 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-[7px] peer-focus-visible:outline-accent-blue">
                    <AvatarDisplay avatarId={id} size={68} animate={checked} />
                    {checked && (
                      <span className="absolute -right-1 -bottom-1 grid size-5 place-items-center rounded-full bg-white text-black">
                        <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none">
                          <path d="M2 6l2.5 2.5L10 3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      </span>
                    )}
                  </span>
                  <span className="text-micro text-ink-muted peer-checked:text-white group-hover:text-white">{name}</span>
                </label>
              );
            })}
          </div>
        </div>
      ))}
    </fieldset>
  );

  if (compact) {
    return (
      <details className="group/picker rounded-xl bg-surface-1 border border-hairline p-4">
        <summary className="flex items-center gap-3 cursor-pointer list-none [&::-webkit-details-marker]:hidden">
          <AvatarDisplay avatarId={value} size={48} />
          <span className="flex-1">
            <span className="block text-body-sm text-ink">{PROFILE.avatarSection}</span>
            <span className="block text-caption text-ink-muted mt-1">{selected?.name}</span>
          </span>
          <svg aria-hidden="true" className="group-open/picker:rotate-180" width="18" height="18" viewBox="0 0 18 18" fill="none">
            <path d="m4 7 5 5 5-5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </summary>
        {choices}
        <div className="mt-5"><AvatarMotionToggle /></div>
      </details>
    );
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-body-sm font-semibold">{PROFILE.avatarSection}</h2>
        <AvatarMotionToggle />
      </div>
      {choices}
    </div>
  );
}
