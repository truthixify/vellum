import { ExternalLink } from "lucide-react";
import { ThemeButton, Wordmark } from "@vellum/ui";
import type { ReactNode } from "react";
import { dashboardUrl } from "../config";
import { GRANT_PROPOSAL_URL } from "../data/grant-transparency";

const NAVIGATION = [
  { label: "Product", href: "/" },
  { label: "Explore", href: "/explore" },
  { label: "Profiles", href: "/profile" },
  { label: "Developers", href: "/docs" },
  { label: "Transparency", href: "/transparency" },
];

const FOOTER_NAVIGATION = [
  { label: "Explore", href: "/explore" },
  { label: "Docs", href: "/docs" },
  { label: "Transparency", href: "/transparency" },
  { label: "GitHub", href: "https://github.com/truthixify/vellum" },
  {
    label: "CFDAO forum",
    href: GRANT_PROPOSAL_URL,
  },
  { label: "Roadmap", href: "https://github.com/users/truthixify/projects/2" },
  { label: "Contact", href: "https://github.com/truthixify/vellum/issues/new" },
];

export function SiteShell({ children, path }: { children: ReactNode; path?: string }) {
  return (
    <div className="site-shell">
      <header className="site-header">
        <div className="site-header__inner">
          <a className="site-brand" href="/" aria-label="Vellum home">
            <Wordmark />
          </a>
          <nav className="site-nav" aria-label="Primary navigation">
            {NAVIGATION.map((item) => (
              <a
                key={item.href}
                href={item.href}
                aria-current={item.href === path ? "page" : undefined}
              >
                {item.label}
              </a>
            ))}
          </nav>
          <div className="site-header__actions">
            <ThemeButton />
            <a className="v-button v-button--primary site-dashboard-link" href={dashboardUrl()}>
              Open dashboard
            </a>
          </div>
        </div>
      </header>
      <main>{children}</main>
      <footer className="site-footer">
        <div className="site-content site-footer__inner">
          <Wordmark compact />
          <nav aria-label="Footer navigation">
            {FOOTER_NAVIGATION.map((item) => (
              <a key={item.href} href={item.href}>
                {item.label}
              </a>
            ))}
          </nav>
          <a className="site-footer__dashboard" href={dashboardUrl()}>
            Dashboard <ExternalLink size={13} aria-hidden="true" />
          </a>
        </div>
      </footer>
    </div>
  );
}
