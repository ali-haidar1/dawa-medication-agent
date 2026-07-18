import { NavLink, Outlet, useLocation } from "react-router-dom";
import { Camera, CalendarDays, MessageCircle, Pill, Settings } from "lucide-react";
import { useI18n, type TKey } from "../lib/i18n";
import { Logo } from "./Logo";

const TITLES: Record<string, TKey> = {
  "/": "title.today",
  "/scan": "title.scan",
  "/meds": "title.meds",
  "/chat": "title.chat",
  "/settings": "title.settings",
};

function TabLink({
  to,
  label,
  icon: Icon,
}: {
  to: string;
  label: string;
  icon: typeof Pill;
}) {
  return (
    <NavLink
      to={to}
      className={({ isActive }) =>
        `flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1.5 text-xs font-bold ${
          isActive ? "text-primary-strong" : "text-muted-foreground"
        }`
      }
    >
      {({ isActive }) => (
        <>
          <span
            className={`rounded-full px-3 py-0.5 transition-colors duration-200 ${
              isActive ? "bg-primary-soft" : ""
            }`}
          >
            <Icon className="h-6 w-6" aria-hidden />
          </span>
          {label}
        </>
      )}
    </NavLink>
  );
}

/**
 * Layout contract (Ali, 2026-07-16, elderly-first): the bottom bar is the ONLY navigation.
 * Center raised button = Calendar (home) · start side = Meds, Settings · end side = Scan,
 * Chat. The header is brand-only — no tappable controls up top.
 */
export function AppLayout() {
  const { pathname } = useLocation();
  const { t } = useI18n();
  const titleKey = TITLES[pathname];
  const title = titleKey ? t(titleKey) : t("appName");

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col">
      {/* One line, no shouting: the uppercase tracked "DAWA" kicker read as a banner ad.
          The logo carries the brand; the title carries the place. */}
      {/* Solid background, no backdrop-blur: blur on a sticky surface repaints every
          scroll frame and was the main source of scroll jank on mid-range phones. */}
      <header className="sticky top-0 z-30 border-b border-border bg-background px-5 py-3">
        <div className="flex items-center gap-2.5">
          <Logo size={30} />
          <h1 className="text-lg font-extrabold tracking-tight">{title}</h1>
        </div>
      </header>

      {/* key={pathname} re-runs the page-enter animation on every route change */}
      {/* pb-24 clears the 75px nav AND the raised centre button, which overhangs it by 32px.
          No pt: the header already carries pb-3, and those 8px are what tip a full day's
          doses into scrolling. */}
      <main key={pathname} className="page-enter flex-1 px-4 pb-24">
        <Outlet />
      </main>

      <nav
        aria-label="Main navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgba(0,0,0,0.06)]"
      >
        <div className="mx-auto grid max-w-md grid-cols-5 items-end px-1 py-2">
          {/* Meds sits closest to the centre button: it's the tab a patient actually opens.
              Settings is the outermost, rarely-used slot. */}
          <TabLink to="/settings" label={t("tab.settings")} icon={Settings} />
          <TabLink to="/meds" label={t("tab.meds")} icon={Pill} />
          <NavLink
            to="/"
            end
            aria-label={t("tab.calendar")}
            className="flex flex-col items-center gap-0.5 text-xs font-bold text-primary-strong"
          >
            {({ isActive }) => (
              <>
                <span
                  className={`calendar-fab -mt-8 flex h-16 w-16 items-center justify-center rounded-full text-primary-foreground shadow-lg ring-4 ring-background transition-transform active:scale-95 ${
                    isActive ? "" : "opacity-90"
                  }`}
                >
                  <CalendarDays className="h-8 w-8" aria-hidden />
                </span>
                {t("tab.calendar")}
              </>
            )}
          </NavLink>
          <TabLink to="/scan" label={t("tab.scan")} icon={Camera} />
          <TabLink to="/chat" label={t("tab.chat")} icon={MessageCircle} />
        </div>
      </nav>
    </div>
  );
}
