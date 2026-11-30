import type { Token } from "./types.ts";

const artwork = [
  "/assets/tokens/e2b534a656a25e97e30d4325ef1a543773bfe0a6.jpg",
  "/assets/tokens/0fb73c1ceff529482ed8edb4899970d71bc7ef87.jpg",
  "/assets/tokens/42ff85c94d98f13cecf88f7eb2e1ef34cebc5d1e.jpg",
  "/assets/tokens/46ef63ebd03da0a9380834f68b44f26f458e6416.jpg",
  "/assets/tokens/a8d52893f39c7c484d9c95cc9b26294f245284cf.jpg",
  "/assets/tokens/0c0861a7e6cae794fc3072a427324f2a6170a516.jpg",
] as const;

/** Public fictional BNB market examples, independent of live launch/trade configuration. */
const records = [
  [
    "honey-rover",
    "Honey Rover",
    "HONEY",
    8_750_000,
    100,
    "A golden rover following the next cosmic trail.",
  ],

  [
    "biscuit-byte",
    "Biscuit Byte",
    "BISCUIT",
    420_000,
    74,
    "Small bytes, a big appetite, and a biscuit-loving crew.",
  ],

  [
    "golden-gecko",
    "Golden Gecko",
    "GGEK",
    185,
    42,
    "A tiny gecko with a galaxy-sized personality.",
  ],

  [
    "pixel-panda",
    "Pixel Panda",
    "PXP",
    96,
    100,
    "A pixel-perfect panda exploring new worlds.",
  ],

  [
    "orbit-otter",
    "Orbit Otter",
    "OOTR",
    72,
    58,
    "An otter taking the scenic route around the stars.",
  ],

  [
    "nebula-noodle",
    "Nebula Noodle",
    "NOODLE",
    48,
    24,
    "A wonderfully tangled corner of the MoonPie universe.",
  ],

  [
    "gummy-galaxy",
    "Gummy Galaxy",
    "GUMMY",
    240,
    100,
    "A colorful constellation for a sweet little community.",
  ],

  [
    "sleepy-satellite",
    "Sleepy Satellite",
    "SLEEP",
    32,
    18,
    "A sleepy satellite drifting toward its next adventure.",
  ],

  [
    "cosmic-corgi",
    "Cosmic Corgi",
    "CORGB",
    115,
    87,
    "Short legs, long journeys, and a cosmic sense of curiosity.",
  ],

  [
    "mango-meteor",
    "Mango Meteor",
    "MANGO",
    64,
    33,
    "A bright mango making its own path through space.",
  ],

  [
    "banana-beacon",
    "Banana Beacon",
    "BEACON",
    26,
    12,
    "A cheerful beacon for the banana-loving corner of the galaxy.",
  ],

  [
    "comet-crumb",
    "Comet Crumb",
    "CRUMB",
    18,
    6,
    "A little comet with a trail of crumbs and big ideas.",
  ],
] as const;

export const BNB_TOKEN_FIXTURES: readonly Token[] = Object.freeze(
  records.map(([slug, name, symbol, marketCap, bonded, description], index) =>
    Object.freeze({
      id: `bnb-${slug}`,
      chain: "bnb" as const,
      name,
      symbol,
      marketCap,
      bonded,
      description,
      image: artwork[index % artwork.length],
      owner: `0x33333333333333333333333333333333333333${(index + 1).toString(16).padStart(2, "0")}`,
      verified: index % 3 === 0,
      featured: index % 4 === 0,
    }),
  ),
);
