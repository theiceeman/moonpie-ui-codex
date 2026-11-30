"use client";

import { ArrowRightUp } from "@solar-icons/react-perf/category/arrows/BoldDuotone";
import { Magnifer } from "@solar-icons/react-perf/category/search/BoldDuotone";
import {
  Eye,
  EyeClosed,
  LockKeyhole,
  LockUnlocked,
} from "@solar-icons/react-perf/category/security/BoldDuotone";
import { Tuning } from "@solar-icons/react-perf/category/settings/BoldDuotone";
import { Layers } from "@solar-icons/react-perf/category/tools/BoldDuotone";
import {
  AddCircle,
  Copy,
  MenuDots,
  MinusCircle,
} from "@solar-icons/react-perf/category/ui/BoldDuotone";
import { type RefObject, useId, useMemo, useRef, useState } from "react";
import ImageComponent from "@/components/image-component";
import { useOptionalAnimationPreferences } from "@/components/layout/animation-preferences";
import { useLocale } from "@/components/layout/locale-provider";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { OverlayCloseButton } from "@/components/ui/overlay-close-button";
import { ResponsivePanel } from "@/components/ui/responsive-panel";
import { SlidingSegment } from "@/components/ui/sliding-segment";
import { useToast } from "@/components/ui/toast";
import type { Token } from "@/constants/types";
import { useMarketDemo } from "@/features/demo/market-demo-provider";
import { useCreatorPresentation } from "@/features/profile/creator-identity";
import { accountDisplay } from "@/lib/account-display";
import { creatorPresentation } from "@/lib/creator-presentation";
import { profileWalletExplorerHref } from "@/lib/profile-wallet-explorer";
import { formatTokenQuantity } from "@/lib/token-amount-format";
import { getTokenChain, tokenChainKey } from "@/lib/token-chains";
import { testnetTokenExplorer } from "@/lib/token-detail-presentation";
import {
  type DemoHolderNode,
  getDemoHolderGraph,
} from "@/lib/token-holder-ledger";
import {
  type HolderBubble,
  type HolderTransferLink,
  holderGraphLayout,
  holderTransferLinks,
} from "@/lib/token-holder-map";
import {
  deriveHolderMapView,
  parseHolderMapShare,
} from "@/lib/token-holder-map-view";
import { testnetHolderSnapshot } from "@/lib/token-testnet-data";
import { useTokenData } from "./token-data-provider";
import styles from "./token-holder-map.module.css";
import { TokenHolderRoleAvatar } from "./token-holder-role";
import {
  type HolderGraphControls,
  useHolderMapGraph,
} from "./use-holder-map-graph";

function percent(value: number) {
  return `${value.toLocaleString("en-US", { maximumFractionDigits: 2 })}%`;
}
function nodeLabel(node: DemoHolderNode, tr: (message: string) => string) {
  return node.creator
    ? tr("Dev wallet")
    : node.role === "curve"
      ? tr("Bonding curve")
      : node.role === "pool"
        ? tr("Liquidity pool")
        : creatorPresentation({ address: node.address, source: "public" })
            .label;
}

function HolderOption({
  node,
  rank,
  selected,
  onSelect,
  onVisibility,
  hidden,
}: {
  node: DemoHolderNode;
  rank?: number;
  selected: boolean;
  onSelect: () => void;
  onVisibility: () => void;
  hidden?: boolean;
}) {
  const { t: tr } = useLocale();

  const identity = useCreatorPresentation(node.address);
  return (
    <div className={styles.holderRow}>
      <button
        aria-pressed={selected}
        className={styles.holderOption}
        onClick={onSelect}
        type="button"
      >
        <span className={styles.rank}>{rank ?? ""}</span>
        {node.role === "wallet" && !node.creator ? (
          <ImageComponent alt="" height={28} src={identity.avatar} width={28} />
        ) : (
          <TokenHolderRoleAvatar
            kind={
              node.creator ? "dev" : node.role === "pool" ? "pool" : "curve"
            }
            size={28}
          />
        )}
        <span className={styles.holderIdentity}>
          <strong>
            {node.role === "wallet" && !node.creator
              ? identity.label
              : nodeLabel(node, tr)}
          </strong>
          <span>{identity.shortAddress}</span>
        </span>
        <span className={styles.holderShare}>
          <AnimatedNumber value={percent(node.percentage)} />
        </span>
      </button>
      <Button
        aria-label={
          hidden
            ? tr("Restore {wallet}", { wallet: nodeLabel(node, tr) })
            : tr("Hide {wallet}", { wallet: nodeLabel(node, tr) })
        }
        onClick={onVisibility}
        size="icon"
        variant="ghost"
      >
        {hidden ? (
          <Eye aria-hidden="true" size={18} />
        ) : (
          <EyeClosed aria-hidden="true" size={18} />
        )}
      </Button>
    </div>
  );
}

function HolderGraph({
  bubbles,
  allBubbles,
  links,
  allLinks,
  labels,
  selected,
  matches,
  onSelect,
  controls,
  ranks,
  locked,
}: {
  bubbles: readonly HolderBubble[];
  allBubbles: readonly HolderBubble[];
  links: readonly HolderTransferLink[];
  allLinks: readonly HolderTransferLink[];
  labels: ReadonlyMap<string, string>;
  selected?: string;
  matches?: ReadonlySet<string>;
  onSelect: (address: string) => void;
  controls: RefObject<HolderGraphControls | null>;
  ranks: ReadonlyMap<string, number>;
  locked: ReadonlySet<string>;
}) {
  const { t: tr } = useLocale();

  const id = useId().replaceAll(":", "");
  const motion = useOptionalAnimationPreferences();
  const animate = motion?.allowed("updates") ?? true;
  const graph = useHolderMapGraph({
    bubbles,
    allBubbles,
    links,
    allLinks,
    labels,
    onSelect,
    animate,
    enter: motion?.allowed("entrances") ?? true,
    locked,
    controls,
  });
  return (
    <div className={styles.mapColumn}>
      <div className={styles.graphToolbar}>
        <div className={styles.legend}>
          <span>
            <i className={styles.walletDot} />
            {tr("Wallet")}
          </span>
          <span>
            <i className={styles.poolDot} />
            {tr("Pool / curve")}
          </span>
          {links.some((link) => link.system) && (
            <span>
              <i className={styles.transferKey} />
              {tr("Pool transfers")}
            </span>
          )}
        </div>
        <fieldset className={styles.zoom}>
          <legend className="sr-only">{tr("Map view")}</legend>
          <Button
            aria-label={tr("Zoom out holder map")}
            onClick={() => controls.current?.zoom(1 / 1.2)}
            ref={graph.zoomOut}
            size="icon"
            variant="ghost"
          >
            <MinusCircle aria-hidden="true" size={19} />
          </Button>
          <span aria-live="off" ref={graph.zoomLabel}>
            100%
          </span>
          <Button
            aria-label={tr("Zoom in holder map")}
            onClick={() => controls.current?.zoom(1.2)}
            ref={graph.zoomIn}
            size="icon"
            variant="ghost"
          >
            <AddCircle aria-hidden="true" size={19} />
          </Button>
          <Button
            onClick={() => controls.current?.fit()}
            size="sm"
            variant="secondary"
          >
            {tr("Fit")}
          </Button>
          <Button
            onClick={() => controls.current?.reset()}
            size="sm"
            variant="ghost"
          >
            {tr("Reset")}
          </Button>
        </fieldset>
      </div>
      <section
        aria-label={tr(
          "Holder graph. Drag a bubble or the background. Scroll to zoom; arrow keys pan, plus and minus zoom, zero fits the graph. The holder list provides keyboard selection.",
        )}
        className={styles.viewport}
        data-lenis-prevent-wheel=""
        data-motion-disabled={!animate || undefined}
        ref={graph.viewport}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: The graph camera supports keyboard panning and zoom; its equivalent holder list supplies selection.
        tabIndex={0}
      >
        <svg aria-hidden="true" className={styles.svg}>
          <defs>
            <radialGradient cx="28%" cy="22%" id={`${id}-wallet`} r="80%">
              <stop offset="0" stopColor="var(--primary)" stopOpacity=".65" />
              <stop offset=".6" stopColor="var(--primary)" stopOpacity=".22" />
              <stop offset="1" stopColor="var(--card)" stopOpacity=".95" />
            </radialGradient>
            <radialGradient cx="28%" cy="22%" id={`${id}-pool`} r="80%">
              <stop
                offset="0"
                stopColor="var(--success-text)"
                stopOpacity=".65"
              />

              <stop
                offset=".6"
                stopColor="var(--success-text)"
                stopOpacity=".2"
              />

              <stop offset="1" stopColor="var(--card)" stopOpacity=".95" />
            </radialGradient>
            <marker
              id={`${id}-arrow`}
              markerHeight="6"
              markerWidth="6"
              orient="auto"
              refX="5"
              refY="3"
            >
              <path d="M0 0L6 3L0 6" fill="var(--primary)" />
            </marker>
          </defs>
          <g ref={graph.world}>
            {links.map((link) => (
              <path
                className={styles.edge}
                data-selected={
                  link.from === selected || link.to === selected || undefined
                }
                data-system={link.system || undefined}
                key={link.id}
                markerEnd={
                  link.from === selected || link.to === selected
                    ? `url(#${id}-arrow)`
                    : undefined
                }
                ref={(element) => {
                  if (element) graph.edgeElements.current.set(link.id, element);
                  else graph.edgeElements.current.delete(link.id);
                }}
              />
            ))}
            {bubbles.map((node, index) => (
              <g
                className={styles.bubble}
                data-dev={node.creator || undefined}
                data-dimmed={
                  (matches && !matches.has(node.address)) || undefined
                }
                data-locked={locked.has(node.address) || undefined}
                data-node-address={node.address}
                data-pool={node.role !== "wallet" || undefined}
                data-selected={node.address === selected || undefined}
                key={node.address}
                ref={(element) => {
                  if (element)
                    graph.nodeElements.current.set(node.address, element);
                  else graph.nodeElements.current.delete(node.address);
                }}
                transform={`translate(${node.x} ${node.y})`}
              >
                <circle
                  data-body=""
                  fill={`url(#${id}-${node.role === "wallet" ? "wallet" : "pool"})`}
                  r={node.radius}
                />

                <circle
                  className={styles.glint}
                  cx={-node.radius * 0.27}
                  cy={-node.radius * 0.3}
                  data-glint=""
                  r={node.radius * 0.13}
                  style={{ animationDelay: `${(index % 7) * -0.7}s` }}
                />

                {node.radius >= 16 ? (
                  <text
                    dominantBaseline="central"
                    fontSize={Math.min(20, Math.max(11, node.radius / 3.5))}
                    textAnchor="middle"
                  >
                    {node.radius >= 34
                      ? percent(node.percentage)
                      : node.role === "wallet"
                        ? `#${ranks.get(node.address) ?? ""}`
                        : percent(node.percentage)}
                  </text>
                ) : null}
              </g>
            ))}
          </g>
        </svg>
        <div className={styles.graphTooltip} hidden ref={graph.tooltip} />
        {!bubbles.length && (
          <span className={styles.graphEmpty}>
            {tr(
              "No addresses in this view. Restore hidden wallets or adjust filters.",
            )}
          </span>
        )}
        <span className={styles.gestureHint}>
          {tr("Drag to explore · Scroll to zoom")}
        </span>
      </section>
    </div>
  );
}

function SelectedHolder({
  node,
  token,
  nodes,
  links,
  group,
  hidden,
  locked,
  shown,
  onVisibility,
  onLock,
  onFocus,
}: {
  node: DemoHolderNode;
  token: Token;
  nodes: readonly DemoHolderNode[];
  links: readonly HolderTransferLink[];
  group?: { addresses: readonly string[]; percentage: number };
  hidden: boolean;
  locked: boolean;
  shown: boolean;
  onVisibility: () => void;
  onLock: () => void;
  onFocus: () => void;
}) {
  const { t: tr } = useLocale();

  const identity = useCreatorPresentation(node.address);
  const chain = getTokenChain(token);
  const href =
    chain &&
    (token.testnet
      ? `${testnetTokenExplorer(token)}/address/${node.address}`
      : profileWalletExplorerHref({ address: node.address, chain }));
  const { toast } = useToast();
  const connections = links.filter(
    (link) => link.from === node.address || link.to === node.address,
  );
  const incoming = connections
    .filter((link) => link.to === node.address)
    .reduce((sum, link) => sum + link.count, 0);
  const outgoing = connections
    .filter((link) => link.from === node.address)
    .reduce((sum, link) => sum + link.count, 0);
  const copyAddress = async () => {
    try {
      await navigator.clipboard.writeText(node.address);
      toast({ title: "Holder address copied", variant: "success" });
    } catch {
      toast({ title: "Could not copy holder address", variant: "error" });
    }
  };
  return (
    <section aria-label={tr("Selected holder")} className={styles.selected}>
      <div className={styles.selectedTop}>
        {node.role === "wallet" && !node.creator ? (
          <ImageComponent alt="" height={36} src={identity.avatar} width={36} />
        ) : (
          <TokenHolderRoleAvatar
            kind={
              node.creator ? "dev" : node.role === "pool" ? "pool" : "curve"
            }
            size={36}
          />
        )}
        <div className={styles.selectedIdentity}>
          <strong>
            {node.role === "wallet" && !node.creator
              ? identity.label
              : nodeLabel(node, tr)}
          </strong>
          <span>
            {identity.shortAddress}
            {hidden
              ? tr(" · Hidden")
              : !shown
                ? tr(" · Filtered")
                : locked
                  ? tr(" · Position locked")
                  : ""}
          </span>
        </div>
        <div className={styles.selectedQuantity}>
          <strong>
            <AnimatedNumber
              value={`${formatTokenQuantity(node.quantity) ?? "—"} ${token.symbol}`}
            />
          </strong>
          <span>
            <AnimatedNumber value={percent(node.percentage)} />
            {tr(" of supply")}
          </span>
        </div>
        <div className={styles.selectedActions}>
          <Button
            aria-label={tr("Copy selected holder address")}
            onClick={copyAddress}
            size="icon"
            variant="secondary"
          >
            <Copy aria-hidden="true" size={16} />
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  aria-label={tr("Selected holder actions")}
                  size="icon"
                  variant="secondary"
                />
              }
            >
              <MenuDots aria-hidden="true" size={19} />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className={styles.nodeMenu}>
              <DropdownMenuItem onClick={copyAddress}>
                <Copy />
                {tr("Copy address")}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={onVisibility}>
                {hidden ? <Eye /> : <EyeClosed />}
                {hidden ? tr("Restore address") : tr("Hide address")}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={onLock}>
                {locked ? <LockUnlocked /> : <LockKeyhole />}
                {locked ? tr("Unlock position") : tr("Lock position")}
              </DropdownMenuItem>
              <DropdownMenuItem disabled={!shown} onClick={onFocus}>
                <Magnifer />
                {tr("Find on map")}
              </DropdownMenuItem>
              {href && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    render={
                      <a
                        href={href}
                        rel="noopener noreferrer"
                        target="_blank"
                      />
                    }
                  >
                    <ArrowRightUp />
                    {tr("Open explorer")}
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      <div className={styles.selectedStats}>
        <span>
          {tr("Received")}{" "}
          <strong>
            <AnimatedNumber value={String(incoming)} />{" "}
            {incoming === 1 ? tr("transfer") : tr("transfers")}
          </strong>
        </span>
        <span>
          {tr("Sent")}{" "}
          <strong>
            <AnimatedNumber value={String(outgoing)} />{" "}
            {outgoing === 1 ? tr("transfer") : tr("transfers")}
          </strong>
        </span>
        {node.role === "wallet" && (
          <span>
            {tr("Transfer group")}{" "}
            <strong>
              {group ? (
                <AnimatedNumber
                  value={
                    group.addresses.length === 1
                      ? tr("{share} · {count} wallet", {
                          share: percent(group.percentage),
                          count: group.addresses.length,
                        })
                      : tr("{share} · {count} wallets", {
                          share: percent(group.percentage),
                          count: group.addresses.length,
                        })
                  }
                />
              ) : (
                tr("No wallet group")
              )}
            </strong>
          </span>
        )}
      </div>
      {connections.length ? (
        <section
          aria-label={tr("Direct transfer evidence")}
          className={styles.transferList}
        >
          {connections.map((link) => {
            const incoming = link.to === node.address;
            const peer = nodes.find(
              (entry) => entry.address === (incoming ? link.from : link.to),
            );
            return (
              <div className={styles.transfer} key={link.id}>
                <span className={incoming ? styles.incoming : styles.outgoing}>
                  {incoming ? tr("In") : tr("Out")}
                </span>
                <span>
                  {peer
                    ? nodeLabel(peer, tr)
                    : accountDisplay(incoming ? link.from : link.to)
                        .shortAddress}
                  <small>
                    {link.count}{" "}
                    {link.count === 1 ? tr("transfer") : tr("transfers")} ·{" "}
                    {link.observedCount
                      ? tr("{value0} observed", { value0: link.observedCount })
                      : tr("Seeded")}
                    {link.seededCount && link.observedCount
                      ? tr(" · {value0} seeded", { value0: link.seededCount })
                      : ""}
                  </small>
                </span>
                <strong>
                  <AnimatedNumber
                    value={formatTokenQuantity(link.quantity) ?? "—"}
                  />{" "}
                  <small>{token.symbol}</small>
                </strong>
              </div>
            );
          })}
        </section>
      ) : (
        <p className={styles.noTransfers}>
          {tr("No supplied transfers for this address.")}
        </p>
      )}
    </section>
  );
}

type HolderFilters = {
  minimum: string;
  maximum: string;
  systemNodes: boolean;
  systemLinks: boolean;
};
const DEFAULT_FILTERS: HolderFilters = {
  minimum: "",
  maximum: "",
  systemNodes: true,
  systemLinks: false,
};

function HolderMapContent({ token }: { token: Token }) {
  const { t: tr } = useLocale();

  const filterId = useId();
  const { pools, holderLedgers, running } = useMarketDemo();
  const key = tokenChainKey(token);
  const pool = pools[key];
  const ledger = holderLedgers[key];
  const real = useTokenData();
  const snapshot = useMemo(
    () =>
      token.testnet
        ? testnetHolderSnapshot(real.data)
        : getDemoHolderGraph(token, pool, ledger),
    [token, pool, ledger, real.data],
  );
  const evidence = useMemo(
    () => holderTransferLinks(snapshot?.nodes ?? [], snapshot?.transfers ?? []),
    [snapshot],
  );
  const allBubbles = useMemo(
    () => holderGraphLayout(snapshot?.nodes ?? [], evidence.links),
    [snapshot, evidence],
  );
  const [selectedAddress, setSelectedAddress] = useState<string>();
  const [query, setQuery] = useState("");
  const [panel, setPanel] = useState<"holders" | "filters">();
  const [mode, setMode] = useState<"all" | "groups" | "hidden">("all");
  const [hidden, setHidden] = useState<ReadonlySet<string>>(() => new Set());
  const [locked, setLocked] = useState<ReadonlySet<string>>(() => new Set());
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [draft, setDraft] = useState(DEFAULT_FILTERS);
  const controls = useRef<HolderGraphControls | null>(null);
  const nodes = snapshot?.nodes ?? [];
  const view = useMemo(
    () =>
      snapshot
        ? deriveHolderMapView(snapshot, evidence.links, {
            hiddenAddresses: hidden,
            minShareBps: parseHolderMapShare(filters.minimum),
            maxShareBps: parseHolderMapShare(filters.maximum),
            includeSystemNodes: filters.systemNodes,
            includeSystemLinks: filters.systemLinks,
          })
        : undefined,
    [snapshot, evidence, hidden, filters],
  );
  const visible = new Set(view?.nodes.map((node) => node.address));
  const bubbles = allBubbles?.filter((node) => visible.has(node.address)) ?? [];
  const selected =
    nodes.find((node) => node.address === selectedAddress) ??
    nodes.find((node) => node.role === "wallet") ??
    nodes[0];
  const labels = useMemo(
    () =>
      new Map(
        nodes.map((node) => [
          node.address,
          `${nodeLabel(node, tr)} · ${accountDisplay(node.address).shortAddress} · ${percent(node.percentage)}`,
        ]),
      ),
    [nodes, tr],
  );
  const search = query.trim().toLowerCase();
  const matchesQuery = (node: DemoHolderNode) =>
    !search ||
    `${nodeLabel(node, tr)} ${node.address}`.toLowerCase().includes(search);
  const matchingNodes = (view?.nodes ?? []).filter(matchesQuery);
  const matches = search
    ? new Set(matchingNodes.map((node) => node.address))
    : undefined;
  const wallets = nodes.filter((node) => node.role === "wallet");
  const ranks = useMemo(
    () =>
      new Map(
        nodes
          .filter((node) => node.role === "wallet")
          .map((node, index) => [node.address, index + 1]),
      ),
    [nodes],
  );
  const top10 = [...wallets]
    .sort((a, b) => b.percentage - a.percentage)
    .slice(0, 10)
    .reduce((sum, node) => sum + node.percentage, 0);
  const system = nodes
    .filter((node) => node.role !== "wallet")
    .reduce((sum, node) => sum + node.percentage, 0);
  const hideAddresses = (addresses: readonly string[]) =>
    setHidden((current) => new Set([...current, ...addresses]));
  const restore = (address: string) =>
    setHidden((current) => {
      const next = new Set(current);
      next.delete(address);
      return next;
    });
  const toggleLocked = (address: string) =>
    setLocked((current) => {
      const next = new Set(current);
      if (next.has(address)) next.delete(address);
      else next.add(address);
      return next;
    });
  const select = (address: string) => {
    setSelectedAddress(address);
    setPanel(undefined);
    if (visible.has(address)) controls.current?.focus(address);
  };
  const option = (node: DemoHolderNode, isHidden = false) => (
    <HolderOption
      hidden={isHidden}
      key={node.address}
      node={node}
      onSelect={() => select(node.address)}
      onVisibility={() =>
        isHidden ? restore(node.address) : hideAddresses([node.address])
      }
      rank={ranks.get(node.address)}
      selected={node.address === selected?.address}
    />
  );

  const minimum = draft.minimum.trim() ? parseHolderMapShare(draft.minimum) : 0;
  const maximum = draft.maximum.trim()
    ? parseHolderMapShare(draft.maximum)
    : 10000;
  const rangeValid =
    minimum !== undefined && maximum !== undefined && minimum <= maximum;
  const changedFilters =
    filters.minimum ||
    filters.maximum ||
    !filters.systemNodes ||
    filters.systemLinks;
  return (
    <div className={styles.body}>
      {allBubbles?.length && snapshot && view ? (
        <>
          <div className={styles.mapControls}>
            <div className={styles.panelTriggers}>
              <ResponsivePanel
                className={styles.holdersPopup}
                onOpenChange={(open) => setPanel(open ? "holders" : undefined)}
                open={panel === "holders"}
                positionerClassName={styles.nestedPanelPositioner}
                title={tr("Holders")}
                trigger={
                  <Button size="sm" variant="secondary">
                    <Layers aria-hidden="true" size={18} />
                    {tr("Holders")}
                  </Button>
                }
              >
                <div className={styles.panelContent}>
                  <SlidingSegment
                    label={tr("Holder list view")}
                    onValueChange={setMode}
                    options={[
                      { value: "all", label: "All" },
                      { value: "groups", label: "Groups" },
                      {
                        value: "hidden",
                        label: `Hidden${view.hiddenNodes.length ? ` (${view.hiddenNodes.length})` : ""}`,
                      },
                    ]}
                    value={mode}
                  />

                  {mode !== "hidden" && (
                    <div className={styles.search}>
                      <Magnifer aria-hidden="true" size={17} />
                      <Input
                        aria-label={tr("Search map wallets by name or address")}
                        maxLength={100}
                        onChange={(event) => setQuery(event.target.value)}
                        placeholder={tr("Name or wallet address")}
                        type="search"
                        value={query}
                      />
                    </div>
                  )}
                  <div className={styles.listSummary}>
                    <span>
                      {mode === "hidden"
                        ? tr("{value0} hidden addresses", {
                            value0: view.hiddenNodes.length,
                          })
                        : mode === "groups"
                          ? tr("{value0} transfer groups", {
                              value0: view.groups.length,
                            })
                          : tr("{value0} shown addresses", {
                              value0: matchingNodes.length,
                            })}
                    </span>
                    {mode === "hidden" && view.hiddenNodes.length > 0 && (
                      <Button
                        onClick={() => setHidden(new Set())}
                        size="sm"
                        variant="ghost"
                      >
                        {tr("Restore all")}
                      </Button>
                    )}
                  </div>
                  <div className={styles.holderList}>
                    {mode === "hidden" ? (
                      view.hiddenNodes.length ? (
                        view.hiddenNodes.map((node) => option(node, true))
                      ) : (
                        <p className={styles.empty}>
                          {tr("No hidden addresses.")}
                        </p>
                      )
                    ) : mode === "all" ? (
                      matchingNodes.length ? (
                        <>
                          {matchingNodes.some(
                            (node) => node.role !== "wallet",
                          ) && (
                            <p className={styles.listLabel}>
                              {tr("Pool & curve")}
                            </p>
                          )}
                          {matchingNodes
                            .filter((node) => node.role !== "wallet")
                            .map((node) => option(node))}
                          {matchingNodes.some(
                            (node) => node.role === "wallet",
                          ) && (
                            <p className={styles.listLabel}>{tr("Wallets")}</p>
                          )}
                          {matchingNodes
                            .filter((node) => node.role === "wallet")
                            .map((node) => option(node))}
                        </>
                      ) : (
                        <p className={styles.empty}>
                          {tr("No addresses match this view.")}
                        </p>
                      )
                    ) : (
                      <>
                        {view.groups.map((group, index) => {
                          const members = matchingNodes.filter((node) =>
                            group.addresses.includes(node.address),
                          );
                          if (search && !members.length) return null;
                          return (
                            <section
                              aria-label={tr("Transfer group {value0}", {
                                value0: index + 1,
                              })}
                              className={styles.transferGroup}
                              key={group.id}
                            >
                              <div className={styles.groupHeading}>
                                <span>
                                  <strong>
                                    {tr("Group {number}", {
                                      number: index + 1,
                                    })}
                                  </strong>
                                  <small>
                                    <AnimatedNumber
                                      value={tr(
                                        "{share} supply · {listed}/{total} listed",
                                        {
                                          share: percent(group.percentage),
                                          listed: members.length,
                                          total: group.addresses.length,
                                        },
                                      )}
                                    />
                                  </small>
                                </span>
                                <Button
                                  aria-label={tr(
                                    "Hide transfer group {value0}",
                                    { value0: index + 1 },
                                  )}
                                  disabled={
                                    !group.addresses.some((address) =>
                                      visible.has(address),
                                    )
                                  }
                                  onClick={() => hideAddresses(group.addresses)}
                                  size="icon"
                                  variant="ghost"
                                >
                                  <EyeClosed aria-hidden="true" size={18} />
                                </Button>
                              </div>
                              {members.map((node) => option(node))}
                            </section>
                          );
                        })}
                        {!view.groups.length && (
                          <p className={styles.empty}>
                            {tr(
                              "No supplied wallet-to-wallet transfer groups.",
                            )}
                          </p>
                        )}
                        {matchingNodes.some(
                          (node) =>
                            !view.groups.some((group) =>
                              group.addresses.includes(node.address),
                            ),
                        ) && (
                          <>
                            <p className={styles.listLabel}>
                              {tr("Other addresses")}
                            </p>
                            {matchingNodes
                              .filter(
                                (node) =>
                                  !view.groups.some((group) =>
                                    group.addresses.includes(node.address),
                                  ),
                              )
                              .map((node) => option(node))}
                          </>
                        )}
                      </>
                    )}
                  </div>
                  <p className={styles.panelNote}>
                    {mode === "hidden"
                      ? tr(
                          "Hiding changes this view only. Balances and full supply totals stay unchanged.",
                        )
                      : tr(
                          "Groups follow supplied direct wallet transfers. Shared pool activity does not imply shared ownership.",
                        )}
                  </p>
                </div>
              </ResponsivePanel>
              <ResponsivePanel
                className={styles.filtersPopup}
                onOpenChange={(open) => {
                  setPanel(open ? "filters" : undefined);
                  if (open) setDraft(filters);
                }}
                open={panel === "filters"}
                positionerClassName={styles.nestedPanelPositioner}
                title={tr("Map filters")}
                trigger={
                  <Button size="sm" variant="secondary">
                    <Tuning aria-hidden="true" size={18} />
                    {tr("Filters")}
                    {changedFilters ? (
                      <span className={styles.filterDot} />
                    ) : null}
                  </Button>
                }
              >
                <form
                  className={styles.panelContent}
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (rangeValid) {
                      setFilters(draft);
                      setPanel(undefined);
                    }
                  }}
                >
                  <fieldset className={styles.shareBounds}>
                    <legend>{tr("Share of total supply")}</legend>
                    <label htmlFor={`${filterId}-minimum`}>
                      {tr("Minimum %")}
                      <Input
                        id={`${filterId}-minimum`}
                        inputMode="decimal"
                        maxLength={6}
                        onChange={(event) =>
                          setDraft({ ...draft, minimum: event.target.value })
                        }
                        placeholder="0"
                        value={draft.minimum}
                        variant="modal"
                      />
                    </label>
                    <label htmlFor={`${filterId}-maximum`}>
                      {tr("Maximum %")}
                      <Input
                        id={`${filterId}-maximum`}
                        inputMode="decimal"
                        maxLength={6}
                        onChange={(event) =>
                          setDraft({ ...draft, maximum: event.target.value })
                        }
                        placeholder="100"
                        value={draft.maximum}
                        variant="modal"
                      />
                    </label>
                  </fieldset>
                  {!rangeValid && (
                    <p className={styles.filterError} role="alert">
                      {tr(
                        "Use 0–100%, up to two decimal places. Minimum must not exceed maximum.",
                      )}
                    </p>
                  )}
                  <label className={styles.checkbox}>
                    <input
                      checked={draft.systemNodes}
                      onChange={(event) =>
                        setDraft({
                          ...draft,
                          systemNodes: event.target.checked,
                        })
                      }
                      type="checkbox"
                    />

                    {tr("Show pool and bonding curve")}
                  </label>
                  <label className={styles.checkbox}>
                    <input
                      checked={draft.systemLinks}
                      onChange={(event) =>
                        setDraft({
                          ...draft,
                          systemLinks: event.target.checked,
                        })
                      }
                      type="checkbox"
                    />

                    {tr("Show pool and curve transfers")}
                  </label>
                  <p className={styles.panelNote}>
                    {tr(
                      "Filters change visible addresses only. Supply percentages always use the full token supply.",
                    )}
                  </p>
                  <div className={styles.filterActions}>
                    <Button
                      onClick={() => setDraft(DEFAULT_FILTERS)}
                      type="button"
                      variant="secondary"
                    >
                      {tr("Reset")}
                    </Button>
                    <Button disabled={!rangeValid} type="submit">
                      {tr("Apply")}
                    </Button>
                  </div>
                </form>
              </ResponsivePanel>
            </div>
            <span
              className={styles.liveStatus}
              data-live={running || undefined}
            >
              <i />
              {running ? tr("Live demo") : tr("Paused")}
            </span>
          </div>
          <div className={styles.summary}>
            <span>
              <strong>
                <AnimatedNumber value={String(wallets.length)} />
              </strong>{" "}
              {wallets.length === 1 ? tr("wallet") : tr("wallets")}
            </span>
            <span>
              {tr("Top 10")}{" "}
              <strong>
                <AnimatedNumber value={percent(top10)} />
              </strong>
            </span>
            <span>
              {tr("Pool / curve")}{" "}
              <strong>
                <AnimatedNumber value={percent(system)} />
              </strong>
            </span>
          </div>
          <div className={styles.workspace}>
            <HolderGraph
              allBubbles={allBubbles}
              allLinks={evidence.links}
              bubbles={bubbles}
              controls={controls}
              labels={labels}
              links={view.links}
              locked={locked}
              matches={matches}
              onSelect={setSelectedAddress}
              ranks={ranks}
              selected={selected?.address}
            />
          </div>
          <div aria-live="polite" className={styles.viewCoverage}>
            <span>
              <AnimatedNumber
                value={tr("Shown {shown}/{total} wallets · {share} of supply", {
                  shown: view.shownWalletCount,
                  total: view.totalWalletCount,
                  share: percent(view.shownSupplyPercent),
                })}
              />
            </span>
            {view.hiddenNodes.length > 0 && (
              <Button
                onClick={() => setHidden(new Set())}
                size="sm"
                variant="ghost"
              >
                {tr("Restore hidden ({count})", {
                  count: view.hiddenNodes.length,
                })}
              </Button>
            )}
            {view.filteredNodes.length > 0 && (
              <span>
                <AnimatedNumber
                  value={tr("{count} filtered · {share}", {
                    count: view.filteredNodes.length,
                    share: percent(view.filteredSupplyPercent),
                  })}
                />
              </span>
            )}
          </div>
          {selected && (
            <SelectedHolder
              group={view.groups.find((group) =>
                group.addresses.includes(selected.address),
              )}
              hidden={hidden.has(selected.address)}
              links={evidence.links}
              locked={locked.has(selected.address)}
              node={selected}
              nodes={nodes}
              onFocus={() => controls.current?.focus(selected.address)}
              onLock={() => toggleLocked(selected.address)}
              onVisibility={() =>
                hidden.has(selected.address)
                  ? restore(selected.address)
                  : hideAddresses([selected.address])
              }
              shown={visible.has(selected.address)}
              token={token}
            />
          )}
          <p className={styles.caption}>
            {token.testnet
              ? tr(
                  "Testnet holder balances come from the data service. Transfer connections are unavailable; no wallet relationships are inferred.",
                )
              : tr(
                  "Demo distribution · {known}/{total} wallet addresses · {share} of supply accounted for. Links show supplied seeded and observed demo transfers.",
                  {
                    known: snapshot.coverage.knownWalletCount,
                    total: snapshot.coverage.totalWalletCount,
                    share: percent(snapshot.coverage.knownSupplyPercent),
                  },
                )}
            {!token.testnet && !snapshot.transferCoverage.complete
              ? tr(
                  " Transfer view retains {value0} of {value1} observed demo transfers.",
                  {
                    value0: snapshot.transferCoverage.retainedObservedCount,
                    value1: snapshot.transferCoverage.observedCount,
                  },
                )
              : ""}
            {evidence.omitted
              ? tr(" {value0} records could not be mapped.", {
                  value0: evidence.omitted,
                })
              : ""}
          </p>
        </>
      ) : (
        <p className={styles.empty}>
          {tr("Holder distribution is not available for this token yet.")}
        </p>
      )}
    </div>
  );
}

export function TokenHolderMap({ token }: { token: Token }) {
  const { t: tr } = useLocale();

  const title = useRef<HTMLHeadingElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <Dialog onOpenChange={setOpen} open={open}>
      <DialogTrigger render={<Button size="sm" variant="secondary" />}>
        <svg aria-hidden="true" fill="none" viewBox="0 0 20 20">
          <circle cx="7" cy="8" fill="currentColor" opacity=".75" r="5" />
          <circle cx="14" cy="13" fill="currentColor" opacity=".5" r="3.5" />
          <circle cx="5" cy="16" fill="currentColor" opacity=".3" r="2" />
        </svg>
        {tr("Bubble map")}
      </DialogTrigger>
      <DialogContent className={styles.dialog} initialFocus={title}>
        <header className={styles.header}>
          <div>
            <DialogTitle className={styles.title} ref={title} tabIndex={-1}>
              {token.symbol}
              {tr(" holder map")}
            </DialogTitle>
            <DialogDescription className={styles.description}>
              {tr("Explore supply, wallets and their transfer connections.")}
            </DialogDescription>
          </div>
          <DialogClose
            render={<OverlayCloseButton aria-label={tr("Close holder map")} />}
          />
        </header>
        {open && <HolderMapContent key={tokenChainKey(token)} token={token} />}
      </DialogContent>
    </Dialog>
  );
}
