import Image from "next/image";
import { SITE } from "../../constants/site";

export function SkillUniMark({ className }: { className: string }) {
  return (
    <picture className={className}>
      <source media="(prefers-reduced-motion: reduce)" srcSet="/icon.svg" />
      <Image
        src="/skilluni.svg"
        alt=""
        width={128}
        height={128}
        unoptimized
        loading="eager"
        className="size-full scale-125"
      />
    </picture>
  );
}

export default function SkillUniLogo({ stacked = false }: { stacked?: boolean }) {
  return (
    <span className={stacked
      ? "flex flex-col items-center gap-4"
      : "inline-flex items-center gap-[0.24em] whitespace-nowrap align-middle"}>
      <SkillUniMark className={stacked ? "size-[1.4em]" : "size-[1.45em] -ml-[0.2em] shrink-0"} />
      {SITE.name}
    </span>
  );
}
