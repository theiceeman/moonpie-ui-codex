import assert from "node:assert/strict";
import { test } from "node:test";
import { legacyIpfsImageFallback } from "../lib/ipfs-image.ts";

const gateway = "https://green-keen-scallop-730.mypinata.cloud";
const cid = "bafkreib2cyvefshiord5twzkk5psqxqe4c3ke352e5fsahmkeqeylkdhie";

test("legacy artwork fallback keeps the CID and omits gateway query parameters", () => {
  assert.equal(
    legacyIpfsImageFallback(
      `${gateway}/ipfs/${cid}?pinataGatewayToken=example`,
    ),
    `https://gateway.pinata.cloud/ipfs/${cid}`,
  );
});

test("other artwork and non-CID Pinata paths have no alternate source", () => {
  for (const source of [
    undefined,
    "/assets/logo.png",
    `https://unrelated.example/ipfs/${cid}`,
    `${gateway}/ipfs/${cid}/different-file`,
    `${gateway}/ipns/${cid}`,
    `${gateway}/ipfs/not-a-cid`,
  ])
    assert.equal(legacyIpfsImageFallback(source), undefined);
});
