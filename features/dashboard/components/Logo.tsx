import { cn } from "@/lib/utils";
import { storeLogoMark } from "@/features/storefront/lib/store-mark";
import { LogoIcon } from "./LogoIcon";

export type LogoBrand = { name: string; logoIcon?: string | null; logoColor?: string | null } | null | undefined;

interface LogoProps {
  className?: string;
  textClassName?: string;
  iconClassName?: string;
  variant?: "default" | "sidebar";
  /** The fleet whose staff are signing in; its own mark and name are shown. */
  brand?: LogoBrand;
}

/** The fleet's mark, the same one riders see in the booking app. */
export function FleetMark({ brand, className }: { brand?: LogoBrand; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      alt=""
      src={`data:image/svg+xml,${encodeURIComponent(storeLogoMark(brand?.logoIcon))}`}
      style={{ filter: `hue-rotate(${Number(brand?.logoColor) || 0}deg)` }}
      className={cn("shrink-0 object-contain", className)}
    />
  );
}

/** Staff-side brand: the fleet's mark and name, with "Fleet staff" beneath. Before a fleet exists it reads "Rideshare". */
export const Logo = ({
  className,
  textClassName,
  iconClassName,
  variant = "default",
  brand,
}: LogoProps) => {
  const isSidebar = variant === "sidebar";
  const name = brand?.name?.trim() || "Rideshare";

  return (
    <div
      className={cn(
        className,
        "flex min-w-0 items-center text-left",
        isSidebar ? "gap-2" : "gap-3",
      )}
    >
      <FleetMark brand={brand} className={cn(isSidebar ? "size-6" : "size-9", iconClassName)} />
      <div className="flex min-w-0 flex-col justify-center">
        <span
          className={cn(
            textClassName,
            "truncate font-semibold tracking-tight text-foreground",
            isSidebar ? "text-sm leading-tight" : "text-lg leading-tight",
          )}
        >
          {name}
        </span>
        <span
          className={cn(
            "truncate text-muted-foreground",
            isSidebar ? "text-[11px] leading-tight" : "text-xs",
          )}
        >
          Fleet staff
        </span>
      </div>
    </div>
  );
};

export { LogoIcon };
