"use client";

import { useState } from "react";
import { useLocale } from "@/components/layout/locale-provider";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tab";
import { TabPanels } from "@/components/ui/tab-panels";
import type { Token } from "@/constants/types";
import { useLaunchpadDemo } from "@/features/demo/launchpad-demo-provider";
import { useWallet } from "@/features/wallet/wallet-provider";
import { formatMoonTalkUnreadCount } from "@/lib/moon-talk-unread";
import { tokenTradeContextKey } from "@/lib/token-trade-bar";

import TokenComments from "./token-comments";
import styles from "./token-community.module.css";
import TokenDescription from "./token-description";
import TokenHolders from "./token-holders";
import TokenTrades from "./token-trades";

export default function TokenGroupLayout({ token }: { token: Token }) {
  const { t: tr } = useLocale();

  const demo = useLaunchpadDemo();
  const wallet = useWallet();
  const [activeTab, setActiveTab] = useState("trades");
  const [unread, setUnread] = useState({ contextKey: "", count: 0 });
  const contextKey = tokenTradeContextKey({
    token,
    account: wallet.address ?? demo.account,
    source: wallet.address ? "wallet" : demo.preview ? "demo" : "public",
    sessionKey: demo.sessionKey,
  });
  const count =
    unread.contextKey === contextKey && activeTab !== "comments"
      ? unread.count
      : 0;
  const unreadLabel = formatMoonTalkUnreadCount(count);
  return (
    <section aria-label={tr("Token activity")} className={styles.card}>
      <h2 className="sr-only">{tr("Activity")}</h2>
      <Tabs
        onValueChange={(value) => {
          setActiveTab(value);
          if (value === "comments") setUnread({ contextKey, count: 0 });
        }}
        value={activeTab}
      >
        <TabsList aria-label={tr("Token activity")} className={styles.tabs}>
          <TabsTrigger className={styles.tab} value="trades">
            {tr("Trades")}
          </TabsTrigger>
          <TabsTrigger
            aria-label={
              count
                ? count >= 90
                  ? tr("MoonTalk, 90 or more unread messages")
                  : count === 1
                    ? tr("MoonTalk, 1 unread message")
                    : tr("MoonTalk, {count} unread messages", { count })
                : undefined
            }
            className={styles.tab}
            value="comments"
          >
            MoonTalk
            {count > 0 ? (
              <span aria-hidden="true" className={styles.unreadBadge}>
                <AnimatedNumber value={unreadLabel} />
              </span>
            ) : null}
          </TabsTrigger>
          <TabsTrigger className={styles.tab} value={"holders"}>
            {tr("Holders")}
          </TabsTrigger>
          <TabsTrigger
            className={`${styles.tab} ${styles.aboutTab}`}
            value="about"
          >
            {tr("About ")}
            {token.name}
          </TabsTrigger>
        </TabsList>
        <TabPanels value={activeTab}>
          <TabsContent className={styles.panel} keepMounted value="comments">
            <TokenComments
              active={activeTab === "comments"}
              key={`${token.chain}:${token.id}`}
              onUnreadChange={setUnread}
              token={token}
            />
          </TabsContent>
          <TabsContent value="trades">
            <TokenTrades key={`${token.chain}:${token.id}`} token={token} />
          </TabsContent>
          <TabsContent className={styles.panel} value="holders">
            <TokenHolders key={`${token.chain}:${token.id}`} token={token} />
          </TabsContent>
          <TabsContent className={styles.panel} value="about">
            <TokenDescription token={token} />
          </TabsContent>
        </TabPanels>
      </Tabs>
    </section>
  );
}
