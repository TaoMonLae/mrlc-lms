"use client";

import { useEffect, useRef, type ComponentType, type ReactNode } from "react";
import { Link } from "react-router";

export type FieldbookSettingsItem = {
  icon: ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  label: string;
  path: string;
};

type FieldbookSettingsFrameProps = {
  activePath: string;
  children: ReactNode;
  items: FieldbookSettingsItem[];
};

export default function FieldbookSettingsFrame({
  activePath,
  children,
  items,
}: FieldbookSettingsFrameProps) {
  const navRef = useRef<HTMLElement | null>(null);
  const activeItemRef = useRef<HTMLAnchorElement | null>(null);

  useEffect(() => {
    const nav = navRef.current;
    const item = activeItemRef.current;
    if (!nav || !item || nav.scrollWidth <= nav.clientWidth) return;
    nav.scrollLeft = item.offsetLeft - (nav.clientWidth - item.offsetWidth) / 2;
  }, [activePath]);

  return (
    <section className="border border-border bg-card" aria-labelledby="settings-heading">
      <header className="border-b border-foreground px-5 py-6 sm:px-7 sm:py-7">
        <h1 id="settings-heading" className="text-3xl font-semibold tracking-[-0.035em] text-foreground">
          School settings
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
          School identity, access, data and system operations. Saved changes are recorded in the audit log.
        </p>
      </header>

      <div className="grid lg:grid-cols-[248px_minmax(0,1fr)]">
        <nav
          ref={navRef}
          aria-label="Settings sections"
          className="overflow-x-auto border-b border-border bg-muted/45 p-2 lg:min-h-[620px] lg:border-b-0 lg:border-r lg:p-4"
        >
          <div className="flex min-w-max gap-1 lg:min-w-0 lg:flex-col">
            {items.map((item) => {
              const active = activePath === item.path || activePath.startsWith(`${item.path}/`);
              const Icon = item.icon;
              return (
                <Link
                  key={item.path}
                  ref={active ? activeItemRef : undefined}
                  to={item.path}
                  aria-current={active ? "page" : undefined}
                  className={`flex min-h-11 items-center gap-3 border px-3 py-2 text-left text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 lg:w-full ${
                    active
                      ? "border-academic-navy-deep bg-academic-navy-deep text-white"
                      : "border-transparent text-muted-foreground hover:border-border hover:bg-card hover:text-foreground"
                  }`}
                >
                  <Icon className="size-4 shrink-0" aria-hidden={true} />
                  <span className="whitespace-nowrap lg:min-w-0 lg:flex-1 lg:whitespace-normal">{item.label}</span>
                </Link>
              );
            })}
          </div>
        </nav>

        <div className="min-w-0 bg-card">{children}</div>
      </div>
    </section>
  );
}
