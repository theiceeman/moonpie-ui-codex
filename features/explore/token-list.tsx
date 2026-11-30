"use client";

import { motion, useReducedMotion } from "framer-motion";
import { useAnimationPreferences } from "@/components/layout/animation-preferences";
import { useNavigationEntranceReady } from "@/components/layout/navigation-content";
import type { Token } from "@/constants/types";
import { tokenChainKey } from "@/lib/token-chains";
import TokenItem from "./token-item";

export default function TokenList({
  tokens,
  showDescriptions = true,
  showCreators = true,
}: {
  tokens: Token[];
  showDescriptions?: boolean;
  showCreators?: boolean;
}) {
  const reduceMotion = useReducedMotion();
  const ready = useNavigationEntranceReady();
  const { allowed } = useAnimationPreferences();
  const entrances = allowed("entrances") && !reduceMotion;
  const updates = allowed("updates") && !reduceMotion;
  return (
    <div className="flex w-full min-w-0 flex-col">
      <div className="mb-8 grid grid-cols-[repeat(auto-fill,minmax(min(100%,353px),1fr))] gap-x-1 gap-y-2.5 pt-2 [overflow-anchor:none]">
        {tokens.map((token) => (
          <motion.div
            animate={
              entrances && !ready
                ? { opacity: 0, y: 10, filter: "blur(1px)" }
                : { opacity: 1, y: 0, filter: "blur(0px)" }
            }
            initial={
              entrances ? { opacity: 0, y: 10, filter: "blur(1px)" } : false
            }
            key={tokenChainKey(token)}
            layout={updates ? "position" : false}
            transition={{
              duration: entrances ? 0.35 : 0,
              layout: { duration: updates ? 0.4 : 0 },
            }}
          >
            <TokenItem
              showCreators={showCreators}
              showDescription={showDescriptions}
              token={token}
            />
          </motion.div>
        ))}
      </div>
    </div>
  );
}
