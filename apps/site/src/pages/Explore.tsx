import { useEffect, useState } from "react";
import {
  CKBOOST_VERIFIED_PARTNER,
  RIVET_VERIFIED_PARTNER,
  VELLUM_REPUTATION_POLICY,
} from "@vellum/scoring";
import { ProviderMark } from "@vellum/ui";
import {
  Archive,
  ArrowUpRight,
  BadgeCheck,
  Boxes,
  ChevronDown,
  CircleDollarSign,
  Fingerprint,
  GraduationCap,
  Layers,
  ListFilter,
  Milestone,
  MoreHorizontal,
  RefreshCw,
  Stamp,
} from "lucide-react";

import { ProfileSearch } from "../components/ProfileSearch";
import { dashboardUrl } from "../config";
import {
  DAY,
  EXPLORE_METADATA,
  HISTORY_DAYS,
  SOURCES,
  parseExplore,
  type ExploreSnapshot,
  type Source,
} from "../lib/explore";
import { profilePath } from "../lib/profile-route";
import "./Explore.css";

const docs = "https://github.com/truthixify/vellum/blob/main/docs";
const dateFormat = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});
const timestamp = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});
const number = new Intl.NumberFormat("en-US");

function Summary({ data }: { data: ExploreSnapshot }) {
  const metrics = [
    { label: "Claim Cells", value: data.cells, icon: Boxes, hint: "Unspent cells" },
    {
      label: "DID holders",
      value: data.holders,
      icon: Fingerprint,
      hint: "With at least one Claim Cell",
    },
    { label: "Issuers", value: data.issuers, icon: Stamp, hint: "Including unreviewed issuers" },
    {
      label: "Accepted claims",
      value: data.accepted,
      icon: BadgeCheck,
      hint: "Under reputation policy " + data.policyVersion.split(".").at(-1),
    },
  ];
  return (
    <dl className="explore-summary">
      {metrics.map(({ label, value, icon: Icon, hint }) => (
        <div key={label}>
          <dt>
            <Icon size={17} aria-hidden="true" />
            {label}
          </dt>
          <dd>
            {number.format(value)}
            <span>{hint}</span>
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Activity({ data }: { data: ExploreSnapshot }) {
  const [days, setDays] = useState(HISTORY_DAYS);
  const [selected, setSelected] = useState<number>();
  const values = data.dailyAccepted.slice(-days);
  let total = 0;
  const points = values.map((value) => {
    total += value;
    return total;
  });
  const index = selected ?? days - 1;
  const date = (i: number) => dateFormat.format((data.observedAt - (days - 1 - i) * DAY) * 1000);
  const max = Math.max(4, Math.ceil(total / 4) * 4);
  const x = (i: number) => (100 * i) / (days - 1);
  const y = (i: number) => 100 - (100 * points[i]) / max;
  const line = points
    .map((count, i) => {
      if (!i) return "M0 " + y(0);
      if (count === points[i - 1] && i < days - 1) return "";
      return "H" + x(i) + "V" + y(i);
    })
    .join(" ");
  const detail =
    date(index) +
    " · " +
    number.format(values[index]) +
    " issued · " +
    number.format(points[index]) +
    " cumulative";
  return (
    <section className="explore-panel explore-activity" aria-label="Accepted claim activity">
      <div className="explore-heading">
        <h2>Accepted claims</h2>
        <div className="explore-period" role="group" aria-label="Issue date range">
          {[7, 30, HISTORY_DAYS].map((range) => (
            <button
              key={range}
              type="button"
              aria-pressed={days === range}
              aria-label={range + " days"}
              onClick={() => {
                setDays(range);
                setSelected(undefined);
              }}
            >
              {range}D
            </button>
          ))}
        </div>
      </div>
      <p>Running total by issue date under the current policy.</p>
      {total === 0 ? (
        <p className="explore-blank">No accepted claims issued in the last {days} days.</p>
      ) : (
        <>
          <div className="explore-plot">
            <div aria-hidden="true">
              {[0, 1, 2, 3, 4].map((tick) => (
                <span className="explore-gridline" key={tick} style={{ bottom: tick * 25 + "%" }}>
                  <span>{number.format((tick * max) / 4)}</span>
                </span>
              ))}
              <svg viewBox="0 0 100 100" preserveAspectRatio="none">
                <defs>
                  <linearGradient id="area" x2="0" y2="1">
                    <stop stopColor="currentColor" stopOpacity=".21" />
                    <stop offset="1" stopColor="currentColor" stopOpacity=".025" />
                  </linearGradient>
                </defs>
                <path d={line + " V100 H0Z"} fill="url(#area)" />
                <path
                  d={line}
                  fill="none"
                  stroke="currentColor"
                  vectorEffect="non-scaling-stroke"
                  strokeWidth="2"
                />
              </svg>
              <span className="explore-guide" style={{ left: x(index) + "%" }}>
                <i style={{ top: y(index) + "%" }} />
              </span>
              <div className="explore-axis">
                {[0, 1, 2, 3, 4].map((tick) => {
                  const day = Math.round((tick * (days - 1)) / 4);
                  return (
                    <span key={day} style={{ left: x(day) + "%" }}>
                      {date(day)}
                    </span>
                  );
                })}
              </div>
            </div>
            <input
              type="range"
              min="0"
              max={days - 1}
              value={index}
              aria-label="Inspect claims by issue date in UTC"
              aria-valuetext={detail}
              onChange={(event) => setSelected(event.currentTarget.valueAsNumber)}
              onPointerMove={(event) => {
                if (event.pointerType !== "mouse") return;
                const box = event.currentTarget.getBoundingClientRect();
                setSelected(
                  Math.max(
                    0,
                    Math.min(
                      days - 1,
                      Math.round(((event.clientX - box.left) / box.width) * (days - 1)),
                    ),
                  ),
                );
              }}
              onPointerLeave={(event) => {
                if (event.pointerType === "mouse" && !event.currentTarget.matches(":focus-visible"))
                  setSelected(undefined);
              }}
              onBlur={() => setSelected(undefined)}
            />
          </div>
          <div className="explore-readout">
            <span>
              {selected === undefined
                ? date(0) + " – " + date(days - 1) + " UTC"
                : date(index) + " UTC"}
            </span>
            <strong>
              {selected === undefined
                ? number.format(total) + " issued"
                : number.format(values[index]) +
                  " issued · " +
                  number.format(points[index]) +
                  " cumulative"}
            </strong>
          </div>
        </>
      )}
    </section>
  );
}

function SourceIcon({ source }: { source: Source }) {
  if (source === "github" || source === "telegram" || source === "discord" || source === "bluesky")
    return <ProviderMark size={15} provider={source} />;
  const Icon = {
    ckboost: Layers,
    kweela: GraduationCap,
    crowdcell: CircleDollarSign,
    klaveroq: Milestone,
    ckbIdl: Boxes,
    rivet: Archive,
    other: MoreHorizontal,
  }[source];
  return <Icon size={16} aria-hidden="true" />;
}

function ClaimSources({ data }: { data: ExploreSnapshot }) {
  const rows = (Object.keys(SOURCES) as Source[])
    .filter((key) => data.sources[key].cells > 0)
    .sort((a, b) => data.sources[b].cells - data.sources[a].cells);
  const peak = data.sources[rows[0]].cells;
  return (
    <section className="explore-panel explore-sources">
      <h2>Claim sources</h2>
      <table aria-label="Claim Cells by schema">
        <thead>
          <tr>
            <th scope="col">Schema</th>
            <th scope="col">Cells</th>
            <th scope="col">Accepted</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((key) => {
            const { cells, accepted } = data.sources[key];
            return (
              <tr key={key}>
                <th scope="row">
                  <span>
                    <SourceIcon source={key} />
                    {SOURCES[key]}
                  </span>
                </th>
                <td>
                  <div>
                    <span aria-hidden="true" className="explore-bar">
                      <i style={{ width: (100 * cells) / peak + "%" }} />
                    </span>
                    {number.format(cells)}
                  </div>
                </td>
                <td>{number.format(accepted)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

export function ExploreActivity({ data }: { data: ExploreSnapshot }) {
  return (
    <>
      <Summary data={data} />
      {data.cells === 0 ? (
        <p className="explore-panel">No unspent Claim Cells found.</p>
      ) : (
        <div className="explore-charts">
          <Activity data={data} />
          <ClaimSources data={data} />
        </div>
      )}
      <details className="explore-notes">
        <summary>
          <ChevronDown size={15} aria-hidden="true" />
          How we count activity
        </summary>
        <p>
          We show only complete scans of CKB Testnet. Totals include all unspent Claim Cells, even
          those with expired claims. Each holder is a distinct live DID with at least one cell. One
          person can have several DIDs.
        </p>
        <p>
          We count issuer DIDs from readable claims on those profiles. We group cells by schema,
          even when the issuer is unreviewed. Other covers unrecognized schemas, unreadable claims
          and cells without a unique live DID.
        </p>
        <p>
          The chart groups currently accepted evidence by its reported issue date in UTC. Spent
          cells are absent, so it cannot show lifetime issuance or past scores. An accepted claim
          can earn zero points.{" "}
          <a href={docs + "/reputation-scoring.md"}>Read the scoring policy</a>
        </p>
      </details>
    </>
  );
}

const integrations = [
  {
    name: "Vellum",
    kind: "Reviewed issuer",
    description: "Verified accounts, community memberships and GitHub work",
    href: profilePath(VELLUM_REPUTATION_POLICY.github.issuerDids[0]),
    action: "Issuer profile",
  },
  {
    name: "CKBoost",
    kind: "Reviewed issuer",
    description: "Completed quests and eligible hackathon contributions",
    href: profilePath(CKBOOST_VERIFIED_PARTNER.issuerDid),
    action: "Issuer profile",
  },
  {
    name: "Rivet",
    kind: "Reviewed issuer",
    description: "Confirmed public repository backups",
    href: profilePath(RIVET_VERIFIED_PARTNER.issuerDid),
    action: "Issuer profile",
  },
  {
    name: "CrowdCell",
    kind: "Registered schema",
    description: "Campaign funding records",
    href: docs + "/schemas/crowdcell.campaign-funded.v1.md",
    action: "View schema",
  },
  {
    name: "Kweela",
    kind: "Registered schema",
    description: "Learning levels achieved",
    href: docs + "/schemas/kweela.level-achieved.v1.md",
    action: "View schema",
  },
  {
    name: "Klaveroq",
    kind: "Registered schema",
    description: "Approved and settled milestones",
    href: docs + "/schemas/klaveroq.milestone-settlement.v1.md",
    action: "View schema",
  },
  {
    name: "CKB Script Registry",
    kind: "Registered schema",
    description: "Package releases published by developers",
    href: docs + "/schemas/ckb-idl.release-published.v1.md",
    action: "View schema",
  },
  {
    name: "Governance demo",
    kind: "Uses reputation",
    description: "Check whether a profile meets a voting requirement",
    href: dashboardUrl("/demo/governance"),
    action: "Try demo",
  },
];

function Integrations() {
  const [kind, setKind] = useState("");
  return (
    <section className="explore-integrations">
      <div className="explore-heading">
        <h2>Integrations</h2>
        <label>
          <ListFilter size={16} aria-hidden="true" />
          <select
            aria-label="Filter integrations"
            value={kind}
            onChange={(e) => setKind(e.target.value)}
          >
            <option value="">All types</option>
            {Array.from(new Set(integrations.map((row) => row.kind))).map((key) => (
              <option key={key}>{key}</option>
            ))}
          </select>
        </label>
      </div>
      <ul>
        {integrations
          .filter((row) => !kind || kind === row.kind)
          .map((row) => (
            <li key={row.name}>
              <a href={row.href}>
                <strong>{row.name}</strong>
                <span>{row.kind}</span>
                <span>{row.description}</span>
                <span>
                  {row.action} <ArrowUpRight size={15} aria-hidden="true" />
                </span>
              </a>
            </li>
          ))}
      </ul>
      <p>
        Only reviewed issuers can contribute to a score.{" "}
        <a href="/docs/integrators">Integrate Vellum</a>
      </p>
    </section>
  );
}

export function Explore() {
  const [data, setData] = useState<ExploreSnapshot>();
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    if (status !== "loading") return;
    document.title = EXPLORE_METADATA.title;
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch("/api/explore", {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20000)]),
        });
        if (!response.ok) throw new Error("Activity unavailable");
        const next = parseExplore(await response.json(), data?.observedAt);
        if (controller.signal.aborted) return;
        setData(next);
        setStatus("ready");
      } catch {
        if (!controller.signal.aborted) setStatus("error");
      }
    }
    void load();
    return () => controller.abort();
  }, [status, data]);

  const loading = status === "loading";
  const action = status === "error" ? "Try again" : "Refresh";

  return (
    <div className="site-content explore">
      <div className="explore-intro">
        <div>
          <h1>Explore Vellum</h1>
          <div className="explore-time" aria-live="polite">
            {data && (
              <time dateTime={new Date(data.observedAt * 1000).toISOString()}>
                Scanned {timestamp.format(data.observedAt * 1000)} UTC
              </time>
            )}
            <button
              type="button"
              aria-disabled={loading}
              onClick={() => {
                if (!loading) setStatus("loading");
              }}
            >
              {!loading && <RefreshCw size={13} aria-hidden="true" />}
              {loading ? (data ? "Refreshing…" : "Loading activity…") : action}
            </button>
          </div>
        </div>
        <ProfileSearch label="Find a public profile by DID" />
      </div>
      {status === "error" && (
        <div role="alert" className="explore-error">
          {data
            ? "Couldn’t refresh activity. Showing the last complete snapshot."
            : "Activity is unavailable. You can still look up a profile or browse integrations."}
        </div>
      )}
      {data ? (
        <ExploreActivity data={data} />
      ) : (
        loading && (
          <div aria-hidden="true" className="explore-loading">
            <div />
            <div />
            <div />
          </div>
        )
      )}
      <Integrations />
    </div>
  );
}
