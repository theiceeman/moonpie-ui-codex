"use client";

import { AltArrowDown } from "@solar-icons/react-perf/BoldDuotone";
import { usePathname, useRouter } from "next/navigation";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { useLocale } from "@/components/layout/locale-provider";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { OverlayCloseButton } from "@/components/ui/overlay-close-button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { Tokens } from "@/constants";
import { useCreatorReward } from "@/features/creator-reward/creator-reward-provider";
import { useExecutionMode } from "@/features/execution/launchpad-execution-boundary";
import {
  ExecutionEnvironmentSelect,
  LaunchpadTestingControls,
} from "@/features/execution/launchpad-testing-controls";
import { useChainSelection } from "@/features/explore/chain-selection-provider";
import { useWallet } from "@/features/wallet/wallet-provider";
import { tokenRouteSegment } from "@/lib/token-contract-identity";
import { FloatingDemoButton } from "./floating-demo-button";
import styles from "./launchpad-demo.module.css";
import { useLaunchpadDemo } from "./launchpad-demo-provider";
import { useMarketDemo } from "./market-demo-provider";

function DemoDetails({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const { t: tr } = useLocale();

  return (
    <details className={styles.details}>
      <summary>
        {tr(label)}
        <AltArrowDown aria-hidden="true" size={16} />
      </summary>
      <div className={styles.detailsBody}>{children}</div>
    </details>
  );
}

function DemoSelect<Value extends string>({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: Value;
  onChange: (value: Value) => void;
  options: readonly { value: Value; label: string }[];
}) {
  const { t: tr } = useLocale();

  const id = useId();
  return (
    <div className={styles.field}>
      <span id={id}>{tr(label)}</span>
      <Select<Value>
        items={options}
        modal={false}
        onValueChange={(next) => {
          if (next !== null) onChange(next);
        }}
        value={value}
      >
        <SelectTrigger aria-labelledby={id} className={styles.select}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent
          align="start"
          alignItemWithTrigger={false}
          aria-labelledby={id}
          className={styles.options}
          collisionPadding={12}
          positionerClassName={styles.positioner}
          sideOffset={5}
          style={{ width: "var(--anchor-width)" }}
        >
          {options.map((option) => (
            <SelectItem
              className={styles.option}
              key={option.value}
              value={option.value}
            >
              {tr(option.label)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export function LaunchpadDemoMenu() {
  const mode = useExecutionMode();
  return mode === "demo" ? (
    <SimulationSettings />
  ) : (
    <LaunchpadTestingControls />
  );
}

function SimulationSettings() {
  const { t: tr } = useLocale();

  const demo = useLaunchpadDemo();
  const market = useMarketDemo();
  const rewards = useCreatorReward();
  const { chain } = useChainSelection();
  const { toast } = useToast();
  const pathname = usePathname();
  const router = useRouter();
  const wallet = useWallet();
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const connected = Boolean(demo.account);
  const ready =
    connected && demo.network !== "unsupported" && demo.authenticated;
  const {
    sampleFillRequest,
    sampleFillPending,
    consumeSampleFill,
    reportSampleFill,
  } = demo;
  useEffect(() => {
    if (
      pathname !== "/create" &&
      sampleFillPending &&
      consumeSampleFill(sampleFillRequest)
    )
      reportSampleFill(sampleFillRequest, "cancelled");
  }, [
    pathname,
    sampleFillPending,
    sampleFillRequest,
    consumeSampleFill,
    reportSampleFill,
  ]);

  return (
    <>
      <FloatingDemoButton
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        ref={triggerRef}
      />

      <Dialog onOpenChange={setOpen} open={open}>
        <DialogContent
          className={styles.dialog}
          finalFocus={triggerRef}
          initialFocus={titleRef}
          mobileSheet
        >
          <div
            aria-hidden="true"
            className="mx-auto mt-3 h-1 w-9 shrink-0 rounded-full bg-foreground/25 md:hidden"
          />

          <div className={styles.header}>
            <div>
              <DialogTitle
                className="font-semibold text-xl outline-none"
                ref={titleRef}
                tabIndex={-1}
              >
                {tr("Demo settings")}
              </DialogTitle>
              <DialogDescription className={styles.description}>
                {tr(
                  "Explore local examples. No funds or wallet requests are sent.",
                )}
              </DialogDescription>
            </div>
            <DialogClose
              render={
                <OverlayCloseButton aria-label={tr("Close demo settings")} />
              }
            />
          </div>
          <div className={styles.body}>
            <ExecutionEnvironmentSelect />
            <DemoDetails label={tr("About this demo")}>
              <p>
                {tr(
                  "Balances, quotes, network and wallet verification stages, launches and trades are simulated. No funds, signatures or contract requests are sent. Token activity, graphs, percentage changes, market caps, ATH market caps, ages, transaction counts, volumes and Hot/trending rankings use local examples. Percentage changes describe the token, not personal profit or loss. New local launches have no market history. Created tokens stay in this tab until refresh or Reset demo.",
                )}
              </p>
              <p>
                {tr(
                  "Asset Chain pairs use xRWA; BNB pairs use USDT. Both chains support sample token trades; token launches remain Asset Chain examples. Rates and fees are illustrative; gas is not included. Profile holdings and their USD values are fixed wallet examples scoped to the selected chain. They are independent from market caps and do not change when you simulate a trade. Profile P&L and portfolio charts compare fixed example valuations. Token-page positions use session-start marks, the current sample market price and confirmed local buys, sells and fees. Neither represents historical cost basis or live investment returns. Profile trading volume and referral counts are fixed examples.",
                )}
              </p>
              <p>
                {tr(
                  "Default usernames are stable wallet-based suggestions; edited demo names and photos are cached in this browser for preview only. Real profiles belong to the verified wallet's backend account; that integration is not connected in this preview. The sample referral link previews sharing only and does not attribute sign-ups or earn rewards.",
                )}
              </p>
            </DemoDetails>
            <div className={styles.columns}>
              <div className={styles.column}>
                {pathname === "/reward" && (
                  <section
                    aria-labelledby="creator-reward-demo-title"
                    className={styles.section}
                  >
                    <h3 id="creator-reward-demo-title">
                      {tr("Creator Reward")}
                    </h3>
                    <DemoDetails label={tr("About sample rewards")}>
                      <p>
                        {tr(
                          "Preview referral rankings, reward eligibility and local claims. Sample rewards belong to each sample wallet; claims and referral code edits stay in this tab. No real rewards are earned, transferred or claimed.",
                        )}
                      </p>
                    </DemoDetails>
                    <DemoSelect
                      label={tr("Rewards scenario")}
                      onChange={rewards.setScenario}
                      options={[
                        { value: "ready", label: "Rewards ready to claim" },
                        { value: "ineligible", label: "Not yet eligible" },
                        { value: "empty", label: "No rewards or rankings" },
                        { value: "loading", label: "Loading rewards" },
                        { value: "error", label: "Rewards unavailable" },
                      ]}
                      value={rewards.scenario}
                    />

                    <DemoSelect
                      label={tr("Claim result")}
                      onChange={demo.setTradeOutcome}
                      options={[
                        { value: "success", label: "Successful claim" },
                        { value: "rejected", label: "Confirmation declined" },
                        { value: "error", label: "Claim error" },
                      ]}
                      value={demo.tradeOutcome}
                    />

                    <p className={styles.hint}>
                      {tr(
                        "Uses the same sample transaction result as trading.",
                      )}
                    </p>
                  </section>
                )}
                <section
                  aria-label={tr("Wallet settings")}
                  className={styles.section}
                >
                  <div className={styles.sectionHeader}>
                    <h3>{tr("Wallet")}</h3>
                    <span className={styles.badge}>
                      {wallet.address
                        ? tr("Connected wallet")
                        : tr("Sample wallet")}
                    </span>
                  </div>
                  {wallet.address ? (
                    <p className={styles.description}>
                      {tr(
                        "Your connected wallet takes priority over the sample wallet.",
                      )}
                    </p>
                  ) : (
                    <DemoSelect
                      label={tr("Wallet state")}
                      onChange={(value) =>
                        value === "connected"
                          ? demo.connectDemo()
                          : demo.disconnectDemo()
                      }
                      options={[
                        { value: "disconnected", label: "Disconnected" },
                        { value: "connected", label: "Connected (sample)" },
                      ]}
                      value={connected ? "connected" : "disconnected"}
                    />
                  )}
                  {connected ? (
                    <>
                      {!wallet.address && (
                        <DemoSelect
                          label={tr("Sample wallet")}
                          onChange={demo.setSimulatedWallet}
                          options={[
                            { value: "okx", label: "OKX Wallet" },
                            { value: "metamask", label: "MetaMask" },
                            { value: "brave", label: "Brave Wallet" },
                          ]}
                          value={demo.simulatedWallet}
                        />
                      )}
                      <div className={styles.identity}>
                        <span>
                          {wallet.address
                            ? tr("Connected wallet address")
                            : tr("Sample wallet address")}
                        </span>
                        <code>{demo.account}</code>
                      </div>
                      <DemoSelect
                        label={tr("Network state")}
                        onChange={demo.setNetwork}
                        options={[
                          { value: "assetchain", label: "Asset Chain" },
                          { value: "bnb", label: "BNB Chain" },
                          {
                            value: "unsupported",
                            label: "Network switch required",
                          },
                        ]}
                        value={demo.network}
                      />

                      <DemoSelect
                        label={tr("Network switch result")}
                        onChange={demo.setNetworkOutcome}
                        options={[
                          { value: "success", label: "Approved" },
                          { value: "rejected", label: "Declined" },
                        ]}
                        value={demo.networkOutcome}
                      />

                      {demo.network !== "unsupported" && (
                        <>
                          <DemoSelect
                            label={tr("Wallet verification")}
                            onChange={(value) =>
                              demo.setAuthenticated(value === "signed-in")
                            }
                            options={[
                              {
                                value: "signed-out",
                                label: "Verification required",
                              },
                              {
                                value: "signed-in",
                                label: "Verified (sample)",
                              },
                            ]}
                            value={
                              demo.authenticated ? "signed-in" : "signed-out"
                            }
                          />

                          <p className={styles.hint}>
                            {tr(
                              "Sample verification is remembered locally for 7 days. It never verifies a real wallet.",
                            )}
                          </p>
                          {!demo.authenticated && (
                            <DemoSelect
                              label={tr("Verification result")}
                              onChange={demo.setAuthOutcome}
                              options={[
                                { value: "success", label: "Approved" },
                                { value: "rejected", label: "Declined" },
                                { value: "error", label: "Verification error" },
                              ]}
                              value={demo.authOutcome}
                            />
                          )}
                        </>
                      )}
                    </>
                  ) : (
                    <p className={styles.description}>
                      {tr(
                        "Connect a sample wallet to configure the next steps.",
                      )}
                    </p>
                  )}
                </section>
                {ready && (
                  <>
                    <section
                      aria-labelledby="demo-trading-title"
                      className={styles.section}
                    >
                      <h3 id="demo-trading-title">{tr("Trading")}</h3>
                      <DemoDetails label={tr("Launchpad to Swap test")}>
                        <p>
                          {tr(
                            "Prepare DFK at 99.5% bonding. Buy it through the remaining curve funding, then open the same token on Swap and manage its separate additional liquidity. Automatic market activity pauses during this test. Reset activity to leave the scenario. All amounts and migration are fictional.",
                          )}
                        </p>
                      </DemoDetails>
                      <Button
                        disabled={
                          !demo.preview ||
                          !demo.account ||
                          Boolean(wallet.address)
                        }
                        onClick={() => {
                          if (
                            !demo.account ||
                            !market.prepareBondingDemo(demo.account)
                          )
                            return;
                          demo.setNetwork("assetchain");
                          demo.setTradeAvailability("open");
                          const token = Tokens.find(
                            (record) => record.id === "1",
                          );
                          const route = token && tokenRouteSegment(token);
                          setOpen(false);
                          if (route) router.push(`/token/${route}`);
                          toast({
                            title: "Bonding test ready",
                            description:
                              "DFK has $250 of curve funding remaining. Use Complete curve to fill the final purchase amount.",
                            variant: "info",
                          });
                        }}
                        size="sm"
                        variant="secondary"
                      >
                        {tr("Prepare bonding test")}
                      </Button>
                      <DemoDetails label={tr("About sample trades")}>
                        <p>
                          {tr(
                            "Token trade estimates follow the sample token price, with xRWA valued at $0.25 and USDT at $1, an illustrative 1% fee and a 1% minimum-received margin. Rates and balances are simulated.",
                          )}
                        </p>
                      </DemoDetails>
                      <DemoSelect
                        label={tr("Token trading state")}
                        onChange={demo.setTradeAvailability}
                        options={[
                          { value: "open", label: "Trading available" },
                          { value: "migrating", label: "Bonded / migrating" },
                          {
                            value: "legacy",
                            label: "Legacy token (sell only)",
                          },
                        ]}
                        value={demo.tradeAvailability}
                      />

                      <DemoSelect
                        label={tr("Allowance state")}
                        onChange={demo.setAllowanceScenario}
                        options={[
                          { value: "automatic", label: "Use saved allowances" },
                          {
                            value: "approved",
                            label: "Already approved (sample)",
                          },
                        ]}
                        value={demo.allowanceScenario}
                      />

                      <div className={styles.actions}>
                        <Button
                          onClick={() => {
                            demo.revokeTradeAllowances();
                            toast({
                              title: "Sample token approvals revoked",
                              description:
                                "The next trade will request approval when needed.",
                              variant: "info",
                            });
                          }}
                          size="sm"
                          variant="outline"
                        >
                          {tr("Revoke token approvals")}
                        </Button>
                      </div>
                      <DemoSelect
                        label={tr("Trade quote result")}
                        onChange={demo.setQuoteOutcome}
                        options={[
                          { value: "success", label: "Available quote" },
                          { value: "error", label: "Quote error" },
                        ]}
                        value={demo.quoteOutcome}
                      />

                      <DemoSelect
                        label={tr("Trade result")}
                        onChange={demo.setTradeOutcome}
                        options={[
                          { value: "success", label: "Successful trade" },
                          { value: "rejected", label: "Approval declined" },
                          { value: "error", label: "Transaction error" },
                        ]}
                        value={demo.tradeOutcome}
                      />
                    </section>
                    <section
                      aria-labelledby="demo-launch-title"
                      className={styles.section}
                    >
                      <h3 id="demo-launch-title">{tr("Token launches")}</h3>
                      <DemoDetails label={tr("About sample launches")}>
                        <p>
                          {tr(
                            "Asset Chain launch example: 1 billion token supply, 400,000 tokens per xRWA. Creation is free. Positive purchases use an illustrative 1% transaction fee; the contract rate is not verified. Gas is excluded. The sample balance is 1,250.42 xRWA.",
                          )}
                        </p>
                      </DemoDetails>
                      <DemoSelect
                        label={tr("Launch result")}
                        onChange={demo.setLaunchScenario}
                        options={[
                          { value: "success", label: "Successful launch" },
                          {
                            value: "wallet-rejected",
                            label: "Approval declined",
                          },
                          {
                            value: "upload-error",
                            label: "Image upload error",
                          },
                          {
                            value: "deploy-error",
                            label: "Token creation error",
                          },
                          {
                            value: "metadata-error",
                            label: "Details save error",
                          },
                        ]}
                        value={demo.launchScenario}
                      />
                    </section>
                  </>
                )}
              </div>
              <div className={styles.column}>
                <section
                  aria-labelledby="market-demo-title"
                  className={styles.section}
                >
                  <h3 id="market-demo-title">{tr("Activity simulation")}</h3>
                  <DemoDetails label={tr("How activity works")}>
                    <p>
                      {tr(
                        "Simulate token creation, buys and sells, with changing token values and bonding progress. Each update adds four virtual-pool trades. The chart records their demo event times; opening history and day metrics remain illustrations. Personal buys and sells use the same pool and update your token-page position. Market examples use $0.25 per xRWA and $1 per USDT; these are sample rates, not live prices or quotes. New tokens arrive every six updates; their history starts at arrival. Add token uses the selected chain; All chains alternates between Asset Chain and BNB. Sample wallets and launch approvals remain separate from real wallet services.",
                      )}
                    </p>
                  </DemoDetails>
                  <Button
                    aria-pressed={market.running}
                    disabled={market.bondingDemo}
                    onClick={() => market.setRunning(!market.running)}
                    size="sm"
                    variant={market.running ? "outline" : "default"}
                  >
                    {market.running
                      ? tr("Pause activity")
                      : tr("Start activity")}
                  </Button>
                  <DemoSelect
                    label={tr("Activity speed")}
                    onChange={market.setSpeed}
                    options={[
                      { value: "calm", label: "Calm · every 6 seconds" },
                      { value: "normal", label: "Normal · every 3 seconds" },
                      { value: "fast", label: "Fast · every 1.5 seconds" },
                    ]}
                    value={market.speed}
                  />

                  <div className={styles.actions}>
                    <Button
                      disabled={market.bondingDemo}
                      onClick={market.step}
                      size="sm"
                      variant="outline"
                    >
                      {tr("Step activity")}
                    </Button>
                    <Button
                      disabled={market.bondingDemo}
                      onClick={() => {
                        market.addToken(chain === "all" ? undefined : chain);
                        toast({
                          title: "New token added",
                          description:
                            "The new arrival is ready to explore in this session.",
                          variant: "success",
                        });
                      }}
                      size="sm"
                      variant="outline"
                    >
                      {tr("Add token")}
                    </Button>
                    <Button
                      onClick={() => {
                        market.reset();
                        toast({
                          title: "Activity simulation reset",
                          description:
                            "The original token examples are restored.",
                          variant: "info",
                        });
                      }}
                      size="sm"
                      variant="ghost"
                    >
                      {tr("Reset activity")}
                    </Button>
                  </div>
                  <p
                    className={styles.activityStatus}
                    data-running={market.running || undefined}
                  >
                    <span aria-live="polite" className={styles.statusLabel}>
                      {market.running ? tr("Running") : tr("Paused")}
                    </span>
                    {tr(" · {value0} updates · {value1} recent events", {
                      value0: market.revision,
                      value1: market.activity.length,
                    })}
                  </p>
                </section>
                {demo.moonTalkRoom && (
                  <section
                    aria-label={tr("MoonTalk preview")}
                    className={styles.section}
                  >
                    <h3>{tr("MoonTalk preview")}</h3>
                    <DemoDetails label={tr("About incoming messages")}>
                      <p>
                        {tr(
                          "Add one fictional message to this token's MoonTalk. This is a manual local demo, separate from market activity and live chat. An eligible public sample holder is required.",
                        )}
                      </p>
                    </DemoDetails>
                    <Button
                      disabled={!demo.moonTalkRoom.available}
                      onClick={() => {
                        if (demo.requestMoonTalkIncoming())
                          toast({
                            title: "Demo MoonTalk message added",
                            description:
                              "Open MoonTalk to read the local example.",
                            variant: "info",
                          });
                      }}
                      size="sm"
                      variant="outline"
                    >
                      {tr("Add demo MoonTalk message")}
                    </Button>
                  </section>
                )}
                <section
                  aria-labelledby="notification-demo-title"
                  className={styles.section}
                >
                  <h3 id="notification-demo-title">
                    {tr("Notification preview")}
                  </h3>
                  <div className={styles.actions}>
                    <Button
                      onClick={() =>
                        toast({
                          title: "All set",
                          description:
                            "Preview of a successful action notification.",
                          variant: "success",
                        })
                      }
                      size="sm"
                      variant="outline"
                    >
                      {tr("Success toast")}
                    </Button>
                    <Button
                      onClick={() =>
                        toast({
                          title: "Just so you know",
                          description:
                            "Preview of an information notification.",
                          variant: "info",
                        })
                      }
                      size="sm"
                      variant="outline"
                    >
                      {tr("Info toast")}
                    </Button>
                    <Button
                      onClick={() =>
                        toast({
                          title: "Something went wrong",
                          description:
                            "Preview of an error notification. You can try again.",
                          variant: "error",
                        })
                      }
                      size="sm"
                      variant="outline"
                    >
                      {tr("Error toast")}
                    </Button>
                  </div>
                </section>
                {pathname === "/create" && (
                  <section
                    aria-label={tr("Sample launch details")}
                    className={styles.section}
                  >
                    <h3>{tr("Sample launch details")}</h3>
                    <Button
                      disabled={demo.sampleFillPending}
                      onClick={demo.requestSampleFill}
                      size="sm"
                      variant="outline"
                    >
                      {tr("Fill sample token")}
                    </Button>
                    {demo.sampleFillStatus !== "idle" && (
                      <output aria-live="polite" className={styles.description}>
                        {demo.sampleFillStatus === "filled"
                          ? tr(
                              "Sample details are ready. Review the form before launching.",
                            )
                          : demo.sampleFillStatus === "blocked"
                            ? tr(
                                "The current launch is locked. Start a new launch before filling sample details.",
                              )
                            : demo.sampleFillStatus === "cancelled"
                              ? tr(
                                  "Sample fill cancelled. You can fill the current form when ready.",
                                )
                              : demo.sampleFillStatus === "error"
                                ? tr(
                                    "The sample image could not be loaded. Please try again.",
                                  )
                                : tr("Filling the selected launch form…")}
                      </output>
                    )}
                  </section>
                )}
              </div>
            </div>
          </div>
          <div className={styles.footer}>
            <Button
              onClick={() => {
                market.reset();
                rewards.reset();
                demo.resetDemo();
              }}
              size="sm"
              variant="outline"
            >
              {tr("Reset demo")}
            </Button>
            <DialogClose render={<Button size="sm" variant="secondary" />}>
              {tr("Done")}
            </DialogClose>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
