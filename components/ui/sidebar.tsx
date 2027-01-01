"use client";

/**
 * Minimal shadcn/ui Sidebar primitive (Phase 0 subset) + mobile drawer.
 * Desktop: collapsible rail (w-64 / w-16, labels hide when collapsed).
 * Mobile (<md): fixed drawer toggled by SidebarTrigger, with overlay,
 * Escape-to-close, and close-on-navigation (SidebarNav link onClick).
 */
import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { PanelLeft } from "lucide-react";
import { cn } from "@/lib/utils";

type SidebarContextValue = {
  /** Desktop rail expanded. */
  open: boolean;
  /** Mobile drawer visible. */
  mobileOpen: boolean;
  toggle: () => void;
  setMobileOpen: (open: boolean) => void;
};

const SidebarContext = React.createContext<SidebarContextValue>({
  open: true,
  mobileOpen: false,
  toggle: () => {},
  setMobileOpen: () => {},
});

export function useSidebar() {
  return React.useContext(SidebarContext);
}

export function SidebarProvider({ children, defaultOpen = true }: { children: React.ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = React.useState(defaultOpen);
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const toggle = React.useCallback(() => {
    if (typeof window !== "undefined" && window.innerWidth < 768) {
      setMobileOpen((v) => !v);
    } else {
      setOpen((v) => !v);
    }
  }, []);

  React.useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mobileOpen]);

  const value = React.useMemo(
    () => ({ open, mobileOpen, toggle, setMobileOpen }),
    [open, mobileOpen, toggle],
  );
  return <SidebarContext.Provider value={value}>{children}</SidebarContext.Provider>;
}

export function Sidebar({ className, style, children, ...props }: React.ComponentProps<"aside">) {
  const { open, mobileOpen, setMobileOpen } = useSidebar();
  return (
    <>
      {mobileOpen && (
        <button
          type="button"
          aria-label="Close navigation"
          onClick={() => setMobileOpen(false)}
          className="fixed inset-0 z-40 bg-black/50 md:hidden"
        />
      )}
      <aside
        style={style}
        {...props}
        data-state={open ? "expanded" : "collapsed"}
        className={cn(
          "group fixed inset-y-0 left-0 z-50 flex w-64 shrink-0 flex-col self-stretch bg-sidebar text-sidebar-foreground shadow-lg transition-transform duration-200 md:static md:z-auto md:shadow-none md:transition-[width]",
          mobileOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0",
          open ? "md:w-64" : "md:w-16",
          className,
        )}
      >
        {children}
      </aside>
    </>
  );
}

export function SidebarHeader({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-sidebar="header" className={cn("flex flex-col gap-2 p-4", className)} {...props} />;
}

export function SidebarContent({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-sidebar="content" className={cn("flex min-h-0 flex-1 flex-col gap-2 overflow-auto", className)} {...props} />;
}

export function SidebarFooter({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-sidebar="footer" className={cn("flex flex-col gap-2 p-4", className)} {...props} />;
}

export function SidebarGroup({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-sidebar="group" className={cn("relative flex w-full min-w-0 flex-col p-2", className)} {...props} />;
}

export function SidebarGroupLabel({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-sidebar="group-label"
      className={cn("flex h-8 items-center rounded-md px-2 text-xs font-medium text-sidebar-foreground/70 group-data-[state=collapsed]:md:hidden", className)}
      {...props}
    />
  );
}

export function SidebarMenu({ className, ...props }: React.ComponentProps<"ul">) {
  return <ul data-sidebar="menu" className={cn("flex w-full min-w-0 flex-col gap-1", className)} {...props} />;
}

export function SidebarMenuItem({ className, ...props }: React.ComponentProps<"li">) {
  return <li data-sidebar="menu-item" className={cn("group/menu-item relative", className)} {...props} />;
}

const sidebarMenuButtonVariants =
  "peer/menu-button flex min-h-11 w-full items-center gap-2 overflow-hidden rounded-md p-2 text-left text-sm outline-none transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0";

export function SidebarMenuButton({
  className,
  asChild = false,
  isActive = false,
  ...props
}: React.ComponentProps<"button"> & { asChild?: boolean; isActive?: boolean }) {
  const Comp = asChild ? Slot : "button";
  return (
    <Comp
      data-sidebar="menu-button"
      data-active={isActive}
      className={cn(sidebarMenuButtonVariants, isActive && "bg-sidebar-accent font-medium text-sidebar-accent-foreground", className)}
      {...props}
    />
  );
}

export function SidebarTrigger({ className, ...props }: React.ComponentProps<"button">) {
  const { open, mobileOpen, toggle } = useSidebar();
  return (
    <button
      type="button"
      aria-label="Toggle sidebar"
      aria-expanded={open || mobileOpen}
      onClick={toggle}
      className={cn(
        "inline-flex size-11 shrink-0 items-center justify-center rounded-md hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-5",
        className,
      )}
      {...props}
    >
      <PanelLeft aria-hidden />
    </button>
  );
}

export function SidebarInset({ className, id = "main-content", ...props }: React.ComponentProps<"main">) {
  return <main id={id} tabIndex={-1} className={cn("relative flex w-full flex-1 flex-col outline-none", className)} {...props} />;
}
