"use client";

import { Reply } from "@solar-icons/react-perf/category/arrows-action/BoldDuotone";
import { SmileCircle } from "@solar-icons/react-perf/category/faces/BoldDuotone";
import { Heart } from "@solar-icons/react-perf/category/like/BoldDuotone";
import { Plain } from "@solar-icons/react-perf/category/messages/BoldDuotone";
import { CloseCircle } from "@solar-icons/react-perf/category/ui/BoldDuotone";
import {
  type FormEvent,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import ImageComponent from "@/components/image-component";
import { useOptionalAnimationPreferences } from "@/components/layout/animation-preferences";
import { useLocale } from "@/components/layout/locale-provider";
import { useTheme } from "@/components/layout/theme-provider";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { Button } from "@/components/ui/button";
import { LoadingRegion } from "@/components/ui/page-loading";
import { ResponsivePanel } from "@/components/ui/responsive-panel";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { Token } from "@/constants/types";
import { useRewardAccount } from "@/features/creator-reward/reward-session-provider";
import { useLaunchpadDemo } from "@/features/demo/launchpad-demo-provider";
import { LaunchpadWalletControl } from "@/features/demo/launchpad-wallet-control";
import { useMarketDemo } from "@/features/demo/market-demo-provider";
import { useExecutionMode } from "@/features/execution/launchpad-execution-boundary";
import { useCreatorPresentation } from "@/features/profile/creator-identity";
import { useWallet } from "@/features/wallet/wallet-provider";
import { useMediaQuery } from "@/hooks/use-media-query";
import { isDemoWalletAccount } from "@/lib/demo-wallet-identities";
import {
  createMoonTalkUnreadState,
  observeMoonTalkUnread,
} from "@/lib/moon-talk-unread";
import {
  moonTalkSwitchIntent,
  projectMoonTalkReplies,
  type MoonTalkComment as RealMoonTalkComment,
} from "@/lib/testnet/moontalk-api";
import { RewardSessionError } from "@/lib/testnet/reward-session";
import { formatTokenQuantity } from "@/lib/token-amount-format";
import { tokenChainKey } from "@/lib/token-chains";
import {
  addDemoTokenComment,
  canUseDemoDiscussion,
  createDemoIncomingComment,
  DEMO_COMMENT_LIMIT,
  DEMO_COMMENT_MAX_LENGTH,
  type DemoTokenComment,
  demoCommentAge,
  demoCommentError,
  demoMoonTalkAuthorHolding,
  demoMoonTalkIncomingAuthor,
  demoTokenComments,
  type MoonTalkQualification,
  moonTalkPolicy,
  qualifyMoonTalk,
  toggleDemoCommentLike,
} from "@/lib/token-discussion-demo";
import { tokenTradeContextKey } from "@/lib/token-trade-bar";
import {
  connectSelectedWallet,
  testnetWalletNetwork,
} from "@/lib/wallet/network";
import { WALLET_AUTH_COPY } from "@/lib/wallet-auth-copy";
import styles from "./token-chat.module.css";
import { useTokenData } from "./token-data-provider";
import { useTradeWorkspace } from "./trade-workspace";

const subscribeHydration = () => () => {};
const clientHydrated = () => true;
const serverHydrated = () => false;
type AuthorHolding =
  | { quantity: string; isHolder: boolean; positionClosed?: boolean }
  | undefined;
type TalkComment = DemoTokenComment & {
  quotedReply?: { id: string; author: string; message: string };
};

function CommentAuthor({ address }: { address: string }) {
  const identity = useCreatorPresentation(address);
  return (
    <Tooltip>
      <TooltipTrigger className={styles.author} render={<span />} tabIndex={0}>
        {identity.label}
      </TooltipTrigger>
      <TooltipContent>{identity.shortAddress}</TooltipContent>
    </Tooltip>
  );
}

/** Load the package and local Unicode data only after opening the picker. */
function MoonEmojiPicker({ onSelect }: { onSelect: (emoji: string) => void }) {
  const { t: tr } = useLocale();

  const host = useRef<HTMLDivElement>(null);
  const select = useRef(onSelect);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [ready, setReady] = useState(false);
  const { theme } = useTheme();
  const darkSystem = useMediaQuery("(prefers-color-scheme: dark)");
  const resolvedTheme =
    theme === "system" ? (darkSystem ? "dark" : "light") : theme;
  useEffect(() => {
    select.current = onSelect;
  }, [onSelect]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: A retry intentionally restarts this import effect after a rejected load.
  useEffect(() => {
    let active = true;
    let picker: HTMLElement | undefined;
    setReady(false);
    setFailed(false);
    Promise.all([import("emoji-mart"), import("@emoji-mart/data")])
      .then(([module, data]) => {
        if (!active || !host.current) return;
        picker = new module.Picker({
          data: data.default,
          autoFocus: true,
          dynamicWidth: true,
          emojiButtonSize: 44,
          emojiSize: 23,
          maxFrequentRows: 1,
          previewPosition: "none",
          skinTonePosition: "search",
          set: "native",
          theme: resolvedTheme,
          onEmojiSelect: (emoji: { native?: string }) => {
            if (active && typeof emoji.native === "string")
              select.current(emoji.native);
          },
        }) as unknown as HTMLElement;
        picker.style.width = "100%";
        host.current.replaceChildren(picker);
        setReady(true);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
      picker?.remove();
    };
  }, [resolvedTheme, attempt]);
  return (
    <div className={styles.emojiBody}>
      {!ready && !failed ? (
        <output className={styles.pickerStatus}>{tr("Loading emojis…")}</output>
      ) : null}
      {failed ? (
        <div className={styles.pickerStatus}>
          <p>{tr("Emojis couldn’t load.")}</p>
          <Button
            onClick={() => setAttempt((value) => value + 1)}
            size="sm"
            variant="outline"
          >
            {tr("Try again")}
          </Button>
        </div>
      ) : null}
      <div className={styles.emojiHost} ref={host} />
    </div>
  );
}

function Message({
  comment,
  replies,
  account,
  canLike,
  canPost,
  holdings,
  symbol,
  now,
  onLike,
  onReply,
  reactionsAvailable = true,
}: {
  reactionsAvailable?: boolean;
  comment: TalkComment;
  replies?: readonly TalkComment[];
  account?: string;
  canLike: boolean;
  canPost: boolean;
  holdings: ReadonlyMap<string, AuthorHolding>;
  symbol: string;
  now: number;
  onLike: (id: string) => void;
  onReply: (comment: DemoTokenComment) => void;
}) {
  const { t: tr, locale } = useLocale();

  const identity = useCreatorPresentation(comment.author);
  const liked = Boolean(
    account && comment.likedBy.includes(account.toLowerCase()),
  );
  const holding = holdings.get(comment.author.toLowerCase());
  return (
    <article className={styles.messageRow} id={`moon-talk-${comment.id}`}>
      <ImageComponent
        alt=""
        className={styles.avatar}
        height={32}
        src={identity.avatar}
        width={32}
      />

      <div className={styles.messageContent}>
        <div className={styles.messageMeta}>
          <CommentAuthor address={comment.author} />
          {holding?.isHolder ? (
            <span className={styles.holding}>
              {tr("Holding")}{" "}
              <AnimatedNumber
                value={`${formatTokenQuantity(holding.quantity)} ${symbol}`}
              />
            </span>
          ) : holding?.positionClosed ? (
            <span className={styles.closed}>{tr("Position closed")}</span>
          ) : null}
          <span className={styles.age}>
            {demoCommentAge(comment, now, tr, locale)}
          </span>
        </div>
        {comment.quotedReply && (
          <a
            className={styles.replyTarget}
            href={`#moon-talk-${comment.quotedReply.id}`}
          >
            <Reply aria-hidden="true" />
            {tr("Replying to ")}
            <CommentAuthor address={comment.quotedReply.author} />
          </a>
        )}
        <p className={styles.messageText}>{comment.message}</p>
        <div className={styles.messageActions}>
          <button
            aria-label={tr(
              liked ? "Unlike message by {author}" : "Like message by {author}",
              { author: identity.label },
            )}
            aria-pressed={liked}
            className={styles.textButton}
            disabled={!canLike}
            onClick={() => onLike(comment.id)}
            type="button"
          >
            <Heart aria-hidden="true" />
            <AnimatedNumber
              value={reactionsAvailable ? String(comment.likes) : "—"}
            />
          </button>
          {!comment.parentId ? (
            <button
              className={styles.textButton}
              disabled={!canPost}
              onClick={() => onReply(comment)}
              type="button"
            >
              <Reply aria-hidden="true" />
              {tr("Reply")}
              {replies?.length ? (
                <span className={styles.replyCount}>
                  <AnimatedNumber value={String(replies.length)} />
                </span>
              ) : null}
            </button>
          ) : null}
        </div>
        {replies?.length ? (
          <div className={styles.replies}>
            {replies.map((reply) => (
              <Message
                account={account}
                canLike={canLike}
                canPost={canPost}
                comment={reply}
                holdings={holdings}
                key={reply.id}
                now={now}
                onLike={onLike}
                onReply={onReply}
                reactionsAvailable={reactionsAvailable}
                symbol={symbol}
              />
            ))}
          </div>
        ) : null}
      </div>
    </article>
  );
}

export default function TokenComments({
  token,
  active = true,
  onUnreadChange,
}: {
  token: Token;
  active?: boolean;
  onUnreadChange?: (state: { contextKey: string; count: number }) => void;
}) {
  const { t: tr } = useLocale();

  const demo = useLaunchpadDemo();
  const wallet = useWallet();
  const mode = useExecutionMode();
  const verifiedWallet = useRewardAccount();
  const realMode = mode === "testnet" && Boolean(token.testnet);
  const market = useMarketDemo();
  const workspace = useTradeWorkspace();
  const animation = useOptionalAnimationPreferences();
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const hydrated = useSyncExternalStore(
    subscribeHydration,
    clientHydrated,
    serverHydrated,
  );
  const { toast } = useToast();
  const real = useTokenData();
  const [acceptedComments, setAcceptedComments] = useState<{
    key: string;
    comments: readonly RealMoonTalkComment[];
    previous?: readonly RealMoonTalkComment[];
  }>();
  const roomKey = `${token.chain}:${token.testnet?.factory}:${token.testnet?.backendId}`;
  const indexedComments =
    real.data?.comments.status === "ready"
      ? real.data.comments.data
      : undefined;
  const realComments =
    acceptedComments?.key === roomKey &&
    (indexedComments === undefined ||
      indexedComments === acceptedComments.previous)
      ? acceptedComments.comments
      : indexedComments;
  const [localComments, setComments] = useState(() => demoTokenComments(token));
  const comments: readonly TalkComment[] | undefined = token.testnet
    ? realComments
      ? projectMoonTalkReplies(realComments).map((row) => ({
          ...row,
          tokenKey: tokenChainKey(token),
          ageSeconds: 0,
          likes: 0,
          likedBy: [],
        }))
      : undefined
    : localComments;
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string>();
  const [announcement, setAnnouncement] = useState("");
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [reply, setReply] = useState<{
    comment: DemoTokenComment;
    session: string;
  }>();
  const [now, setNow] = useState(0);
  const [posting, setPosting] = useState(false);
  const [switching, setSwitching] = useState(false);
  const postInFlight = useRef(false);
  const [qualification, setQualification] = useState<MoonTalkQualification>();
  const [signIn, setSignIn] = useState<{
    key: string;
    outcome: typeof demo.authOutcome;
  }>();
  const serial = useRef(0);
  const focusAfterSignIn = useRef(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const timeline = useRef<HTMLElement>(null);
  const inputId = useId();
  const account = hydrated
    ? realMode
      ? wallet.address
      : (wallet.address ?? demo.account)
    : undefined;
  const source =
    hydrated && wallet.address
      ? ("wallet" as const)
      : hydrated && demo.preview && !realMode
        ? ("demo" as const)
        : ("public" as const);
  const session = {
    account,
    source,
    authenticated:
      hydrated &&
      (realMode ? verifiedWallet?.authenticated === true : demo.authenticated),
    sessionKey: realMode
      ? (verifiedWallet?.sessionKey ?? "testnet-public")
      : demo.sessionKey,
    balanceEvidence: workspace?.balanceEvidence,
  };
  const context = { ...session, token };
  const unreadContextKey = tokenTradeContextKey(context);
  const key = tokenChainKey(token);
  const incomingEvents = demo.moonTalkIncomingEvents;
  const [unread, setUnread] = useState(() =>
    createMoonTalkUnreadState(unreadContextKey),
  );
  const observedUnread = observeMoonTalkUnread(unread, {
    contextKey: unreadContextKey,
    messages: (comments ?? []).map((comment) => ({
      id: comment.id,
      address: comment.author,
    })),
    selfAddress: account,
    active,
    baselineIds: (realMode ? [] : incomingEvents)
      .filter(
        (event) =>
          event.tokenKey === key &&
          event.contextKey === unreadContextKey &&
          event.source === "manual-demo",
      )
      .map((event) => event.id),
  });
  if (observedUnread !== unread) setUnread(observedUnread);
  useEffect(() => {
    onUnreadChange?.({
      contextKey: unreadContextKey,
      count: observedUnread.count,
    });
  }, [onUnreadChange, unreadContextKey, observedUnread.count]);
  const currentQualification = qualifyMoonTalk(context, qualification);
  if (currentQualification !== qualification)
    setQualification(currentQualification);
  const policy = moonTalkPolicy(context, currentQualification);
  const sample = source === "demo" && isDemoWalletAccount(account);
  const canLike =
    !token.testnet && canUseDemoDiscussion(session) && comments !== undefined;
  const matchingNetwork = Boolean(
    token.testnet && wallet.chainId === token.testnet.chainId,
  );
  const canPost = realMode
    ? Boolean(
        account &&
          matchingNetwork &&
          verifiedWallet?.authenticated &&
          comments !== undefined,
      )
    : !token.testnet && policy.canPost && comments !== undefined;
  const activeReply =
    reply?.session === session.sessionKey ? reply.comment : undefined;
  const signing = realMode
    ? verifiedWallet?.verifying === true
    : signIn?.key === demo.sessionKey && sample && !demo.authenticated;
  const sessionKey = session.sessionKey;
  const switchContext = moonTalkSwitchIntent({
    mode,
    account: wallet.address,
    chain: token.chain,
    chainId: token.testnet?.chainId,
    tokenId: token.testnet?.backendId,
    exchangeAddress: token.testnet?.exchangeAddress,
    tokenAddress: token.contractAddress,
    factory: token.testnet?.factory,
  });
  const actionContext = `${switchContext}:${wallet.chainId}:${sessionKey}`;
  const latestContext = useRef({
    key: actionContext,
    switchKey: switchContext,
    provider: wallet.provider,
  });
  useLayoutEffect(() => {
    latestContext.current = {
      key: actionContext,
      switchKey: switchContext,
      provider: wallet.provider,
    };
  }, [actionContext, switchContext, wallet.provider]);
  const setAuthenticated = demo.setAuthenticated;
  const incomingAuthor = useMemo(
    () =>
      demoMoonTalkIncomingAuthor(
        token,
        market.pools[key],
        market.holderLedgers[key],
      ),
    [token, key, market.pools, market.holderLedgers],
  );
  const incomingAvailable =
    !realMode &&
    comments !== undefined &&
    comments.length < DEMO_COMMENT_LIMIT &&
    Boolean(incomingAuthor);
  const registerMoonTalkRoom = demo.registerMoonTalkRoom;
  useEffect(
    () =>
      registerMoonTalkRoom({
        tokenKey: key,
        contextKey: unreadContextKey,
        available: incomingAvailable,
      }),
    [registerMoonTalkRoom, key, unreadContextKey, incomingAvailable],
  );
  useEffect(() => {
    if (!incomingEvents.length) return;
    setComments((current) => {
      if (!current) return current;
      let next = current;
      for (const event of incomingEvents) {
        if (
          event.tokenKey !== key ||
          event.contextKey !== unreadContextKey ||
          event.source !== "manual-demo"
        )
          continue;
        next =
          createDemoIncomingComment(
            token,
            next,
            event,
            market.pools[key],
            market.holderLedgers[key],
          ) ?? next;
      }
      return next;
    });
  }, [
    incomingEvents,
    token,
    key,
    unreadContextKey,
    market.pools,
    market.holderLedgers,
  ]);
  const holdings = useMemo(() => {
    const rows = new Map<string, AuthorHolding>();
    if (realMode) {
      if (real.data?.holders.status === "ready")
        for (const row of real.data.holders.data)
          if (row.role === "wallet")
            rows.set(row.address.toLowerCase(), {
              quantity: row.quantity,
              isHolder: row.quantity !== "0",
            });
      return rows;
    }
    for (const address of new Set(
      comments?.map((comment) => comment.author.toLowerCase()),
    ))
      rows.set(
        address,
        demoMoonTalkAuthorHolding({
          token,
          address,
          pool: market.pools[key],
          ledger: market.holderLedgers[key],
        }),
      );
    return rows;
  }, [
    comments,
    token,
    key,
    market.pools,
    market.holderLedgers,
    realMode,
    real.data,
  ]);
  const authorHoldings = new Map(holdings);
  if (realMode && account && workspace?.realBalances?.token !== undefined)
    authorHoldings.set(account.toLowerCase(), {
      quantity: workspace.realBalances.token,
      isHolder: workspace.realBalances.token !== "0",
    });
  else if (!realMode && account && source !== "public")
    authorHoldings.set(
      account.toLowerCase(),
      policy.quantity === undefined
        ? undefined
        : {
            quantity: policy.quantity,
            isHolder: policy.isHolder,
            positionClosed: policy.positionClosed,
          },
    );

  useEffect(() => {
    if (!canPost || !focusAfterSignIn.current) return;
    focusAfterSignIn.current = false;
    input.current?.focus();
  }, [canPost]);
  useEffect(() => {
    if (!signing || !signIn) return;
    const timer = setTimeout(() => {
      if (signIn.outcome === "success") setAuthenticated(true);
      else
        toast({
          title:
            signIn.outcome === "rejected"
              ? WALLET_AUTH_COPY.cancelled
              : WALLET_AUTH_COPY.failed,
          description: "Your message is still here. You can try again.",
          variant: signIn.outcome === "rejected" ? "info" : "error",
        });
      setSignIn(undefined);
    }, 900);
    return () => clearTimeout(timer);
  }, [signIn, signing, setAuthenticated, toast]);
  const hasLocal = comments?.some((comment) => comment.createdAt !== undefined);
  useEffect(() => {
    if (!hasLocal) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, [hasLocal]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!canPost || !comments || postInFlight.current) return;
    const problem = demoCommentError(message);
    if (problem) {
      setError(problem);
      input.current?.focus();
      return;
    }
    if (realMode) {
      if (
        !verifiedWallet ||
        !token.testnet?.backendId ||
        !token.chain ||
        !token.contractAddress ||
        !account
      )
        return;
      const expected = actionContext;
      const body = {
        chain: token.chain,
        tokenId: token.testnet.backendId,
        exchangeAddress: token.testnet.exchangeAddress,
        tokenAddress: token.contractAddress,
        factory: token.testnet.factory,
        account,
        message,
        ...(activeReply ? { parentId: activeReply.id } : {}),
      };
      postInFlight.current = true;
      setPosting(true);
      setError(undefined);
      try {
        const accepted = await verifiedWallet.runAuthenticated(
          async (session, signal) => {
            if (
              latestContext.current.key !== expected ||
              session.scope.chainId !== token.testnet?.chainId ||
              session.scope.account.toLowerCase() !== account.toLowerCase()
            )
              throw new RewardSessionError("changed");
            const response = await fetch("/api/launchpad/testnet/moontalk", {
              method: "POST",
              headers: {
                Authorization: `Bearer ${session.token}`,
                "Content-Type": "application/json",
              },
              body: JSON.stringify(body),
              cache: "no-store",
              credentials: "omit",
              redirect: "error",
              signal,
            });
            if (response.status === 401)
              throw new RewardSessionError("expired");
            if (!response.ok)
              throw new Error(
                response.status === 409
                  ? "The original message is no longer available. Refresh the conversation and try again."
                  : "Your message could not be sent. Try again.",
              );
            const value = (await response.json()) as {
              accepted?: boolean;
              account?: string;
              tokenId?: string;
              chainId?: number;
              comments?: readonly RealMoonTalkComment[];
            };
            if (
              value.accepted !== true ||
              value.account?.toLowerCase() !== account.toLowerCase() ||
              value.tokenId !== token.testnet?.backendId ||
              value.chainId !== token.testnet?.chainId
            )
              throw new Error("Your message could not be sent. Try again.");
            return value;
          },
        );
        if (latestContext.current.key !== expected) return;
        if (accepted.comments)
          setAcceptedComments({
            key: roomKey,
            comments: accepted.comments,
            previous: indexedComments,
          });
        setMessage("");
        setReply(undefined);
        setError(undefined);
        setAnnouncement(activeReply ? tr("Reply sent.") : tr("Message sent."));
        real.refresh();
        input.current?.focus();
      } catch (failure) {
        if (latestContext.current.key === expected)
          setError(
            failure instanceof Error
              ? failure.message
              : "Your message could not be sent. Try again.",
          );
      } finally {
        postInFlight.current = false;
        setPosting(false);
      }
      return;
    }
    try {
      const timestamp = Date.now();
      const updated = addDemoTokenComment({
        ...session,
        balanceEvidence: workspace?.getBalanceEvidence(),
        qualification: currentQualification,
        token,
        comments,
        message,
        parentId: activeReply?.id,
        now: timestamp,
        serial: serial.current++,
      });
      setComments(updated);
      setNow(timestamp);
      setMessage("");
      setReply(undefined);
      setError(undefined);
      setAnnouncement(
        `${activeReply ? tr("Reply sent.") : tr("Message sent.")} ${
          updated.length === 1
            ? tr("1 message in MoonTalk.")
            : tr("{count} messages in MoonTalk.", { count: updated.length })
        }`,
      );
      input.current?.focus();
      requestAnimationFrame(() => {
        const region = timeline.current;
        const row = document.getElementById(`moon-talk-${updated[0].id}`);
        if (!region || !row) return;
        const top =
          row.getBoundingClientRect().top -
          region.getBoundingClientRect().top +
          region.scrollTop;
        const bottom = top + row.offsetHeight;
        const next =
          top < region.scrollTop
            ? top
            : bottom > region.scrollTop + region.clientHeight
              ? bottom - region.clientHeight
              : region.scrollTop;
        region.scrollTo({
          top: Math.max(0, next),
          behavior:
            !reducedMotion && (animation?.allowed("updates") ?? true)
              ? "smooth"
              : "instant",
        });
      });
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Your message could not be sent.",
      );
    }
  }
  function like(id: string) {
    if (!canLike || !comments) return;
    try {
      setComments(toggleDemoCommentLike(token, comments, id, session));
    } catch (failure) {
      toast({
        title:
          failure instanceof Error
            ? failure.message
            : "Your reaction could not be saved.",
        variant: "error",
      });
    }
  }
  function insertEmoji(emoji: string) {
    if (!canPost || posting) return;
    const start = input.current?.selectionStart ?? message.length;
    const end = input.current?.selectionEnd ?? start;
    const next = message.slice(0, start) + emoji + message.slice(end);
    if (next.length > DEMO_COMMENT_MAX_LENGTH) {
      setError(
        tr("Keep your message within {count} characters.", {
          count: DEMO_COMMENT_MAX_LENGTH,
        }),
      );
      return;
    }
    setMessage(next);
    setError(undefined);
    setEmojiOpen(false);
    requestAnimationFrame(() => {
      input.current?.focus();
      input.current?.setSelectionRange(
        start + emoji.length,
        start + emoji.length,
      );
    });
  }
  const ordered = [...(comments ?? [])].sort(
    (a, b) =>
      (a.createdAt ?? -a.ageSeconds * 1000) -
      (b.createdAt ?? -b.ageSeconds * 1000),
  );
  const roots = ordered.filter((comment) => !comment.parentId);
  const realLoading = Boolean(token.testnet && real.pending.detail);
  const note = realMode
    ? !account
      ? tr("Connect your wallet to join MoonTalk.")
      : !matchingNetwork
        ? tr("Switch your wallet to the token’s testnet to join MoonTalk.")
        : tr("Verify your wallet to join MoonTalk.")
    : token.testnet
      ? tr("Posting is not connected for this wallet yet.")
      : comments === undefined
        ? tr("MoonTalk for this token isn’t connected yet.")
        : policy.reason === "connect"
          ? tr("Connect your wallet to join MoonTalk.")
          : policy.reason === "verify"
            ? tr("Verify your wallet to join MoonTalk.")
            : tr("Hold at least $1 of {symbol} to join MoonTalk.", {
                symbol: token.symbol,
              });
  return (
    <div className={styles.chat}>
      <output aria-atomic="true" aria-live="polite" className="sr-only">
        {announcement}
      </output>
      {roots.length ? (
        <section
          aria-label={tr("{value0} MoonTalk messages", {
            value0: token.symbol,
          })}
          className={styles.timeline}
          data-scrollbar-reveal
          ref={timeline}
          // biome-ignore lint/a11y/noNoninteractiveTabindex: Native thread overflow needs a keyboard target when message actions are disabled.
          tabIndex={0}
        >
          {roots.map((comment) => (
            <Message
              account={account}
              canLike={canLike}
              canPost={canPost && !posting}
              comment={comment}
              holdings={authorHoldings}
              key={comment.id}
              now={now}
              onLike={like}
              onReply={(value) => {
                setReply({ comment: value, session: sessionKey });
                input.current?.focus();
              }}
              reactionsAvailable={!token.testnet}
              replies={ordered.filter((value) => value.parentId === comment.id)}
              symbol={token.symbol}
            />
          ))}
        </section>
      ) : realLoading ? (
        <LoadingRegion className={styles.timeline} label="Loading MoonTalk…">
          {[0, 1, 2].map((row) => (
            <div className={styles.messageRow} key={row}>
              <Skeleton className={styles.avatar} media />
              <div className={`${styles.messageContent} grid gap-2`}>
                <Skeleton className="h-3 w-24 rounded-full" />
                <Skeleton className="h-4 w-full max-w-60 rounded-full" />
              </div>
            </div>
          ))}
        </LoadingRegion>
      ) : (
        <div className={styles.empty}>
          <strong>
            {comments === undefined
              ? tr("MoonTalk isn’t connected yet")
              : tr("A quiet moon… for now")}
          </strong>
          <p>
            {comments === undefined
              ? tr("This token’s conversation is unavailable.")
              : tr("Drop the first thought about {value0}.", {
                  value0: token.symbol,
                })}
          </p>
        </div>
      )}
      <div className={styles.composerArea}>
        {activeReply ? (
          <div className={styles.replyTarget}>
            <div className={styles.replyContext}>
              <span>
                <Reply aria-hidden="true" />
                {tr("Replying to ")}
                <CommentAuthor address={activeReply.author} />
              </span>
              <p>{activeReply.message}</p>
            </div>
            <button
              aria-label={tr("Cancel reply")}
              className={styles.iconButton}
              onClick={() => {
                setReply(undefined);
                input.current?.focus();
              }}
              type="button"
            >
              <CloseCircle aria-hidden="true" />
            </button>
          </div>
        ) : null}
        <form aria-busy={posting} className={styles.composer} onSubmit={submit}>
          <ResponsivePanel
            className={styles.emojiPanel}
            headerClassName={styles.emojiHeader}
            onOpenChange={setEmojiOpen}
            open={emojiOpen && canPost}
            title={tr("Pick an emoji")}
            trigger={
              <button
                aria-label={tr("Add an emoji")}
                className={styles.iconButton}
                disabled={!canPost || posting}
                type="button"
              >
                <SmileCircle aria-hidden="true" />
              </button>
            }
          >
            {emojiOpen && canPost ? (
              <MoonEmojiPicker onSelect={insertEmoji} />
            ) : null}
          </ResponsivePanel>
          <label className="sr-only" htmlFor={inputId}>
            {activeReply
              ? tr("Your MoonTalk reply")
              : tr("Your MoonTalk message")}
          </label>
          <textarea
            aria-describedby={`${inputId}-note${error ? ` ${inputId}-error` : ""}`}
            aria-invalid={Boolean(error)}
            className={styles.messageInput}
            disabled={!canPost || posting}
            id={inputId}
            maxLength={DEMO_COMMENT_MAX_LENGTH}
            onChange={(event) => {
              setMessage(event.target.value);
              setError(undefined);
            }}
            onKeyDown={(event) => {
              if (
                event.key === "Enter" &&
                !event.shiftKey &&
                !event.nativeEvent.isComposing
              ) {
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }
            }}
            placeholder={
              activeReply
                ? tr("Send a little moon wisdom…")
                : tr("What’s the moon saying? 🌙")
            }
            ref={input}
            rows={1}
            value={message}
          />

          <button
            aria-label={activeReply ? tr("Send reply") : tr("Send message")}
            className={styles.sendButton}
            disabled={!canPost || posting || !message.trim()}
            type="submit"
          >
            <Plain aria-hidden="true" />
          </button>
        </form>
        <div className={styles.composerMeta}>
          <p id={`${inputId}-note`}>
            {canPost
              ? tr("A little kindness goes a long way to the moon.")
              : note}
          </p>
          {message.length > 400 ? (
            <span>
              {message.length}/{DEMO_COMMENT_MAX_LENGTH}
            </span>
          ) : null}
        </div>
        {error ? (
          <p className={styles.error} id={`${inputId}-error`} role="alert">
            {tr(error)}
          </p>
        ) : null}
        {realMode &&
        account &&
        (!matchingNetwork || !verifiedWallet?.authenticated) ? (
          <div className={styles.gate}>
            <Button
              aria-busy={signing || switching}
              disabled={signing || switching}
              onClick={async () => {
                setError(undefined);
                focusAfterSignIn.current = true;
                try {
                  if (!matchingNetwork && wallet.provider && token.chain) {
                    const provider = wallet.provider,
                      expected = switchContext;
                    setSwitching(true);
                    await connectSelectedWallet({
                      provider,
                      network: testnetWalletNetwork(token.chain),
                      isCurrent: () =>
                        latestContext.current.provider === provider &&
                        latestContext.current.switchKey === expected,
                    });
                  } else await verifiedWallet?.verifyWallet();
                } catch (failure) {
                  setError(
                    failure instanceof Error
                      ? failure.message
                      : "Wallet verification could not be completed. Try again.",
                  );
                } finally {
                  setSwitching(false);
                }
              }}
              size="sm"
            >
              {!matchingNetwork
                ? tr("Switch network")
                : signing
                  ? WALLET_AUTH_COPY.pending
                  : WALLET_AUTH_COPY.action}
            </Button>
          </div>
        ) : !canPost && (realMode ? !account : policy.reason === "connect") ? (
          <div className={styles.gate}>
            <LaunchpadWalletControl disconnectedLabel={tr("Connect wallet")} />
          </div>
        ) : !realMode &&
          !canPost &&
          policy.reason === "verify" &&
          sample &&
          comments !== undefined ? (
          <div className={styles.gate}>
            <Button
              aria-busy={signing}
              disabled={signing}
              onClick={() => {
                focusAfterSignIn.current = true;
                setSignIn({ key: sessionKey, outcome: demo.authOutcome });
              }}
              size="sm"
            >
              {signing ? WALLET_AUTH_COPY.pending : WALLET_AUTH_COPY.action}
            </Button>
          </div>
        ) : !realMode && !canPost && source === "wallet" ? (
          <p className={styles.integrationNote}>
            {tr("Wallet holdings and MoonTalk are not connected yet.")}
          </p>
        ) : null}
      </div>
    </div>
  );
}
