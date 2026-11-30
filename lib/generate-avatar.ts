type Face = "neutral" | "happy" | "sad" | "surprised";
type AvatarStyle = "face" | "robot" | "bottts";
type AvatarShape = "squircle" | "circle";

interface FaceOptions {
  fill?: string; // face color
  stroke?: string; // outline color
  feature?: string; // eyes + mouth color
  face?: Face; // expression
  size?: number;
  shape?: AvatarShape;
}

const BG_COLORS = [
  "#e53935",
  "#d81b60",
  "#8e24aa",
  "#5e35b1",
  "#3949ab",
  "#1e88e5",
  "#039be5",
  "#00acc1",
  "#00897b",
  "#43a047",
  "#7cb342",
  "#c0ca33",
  "#fdd835",
  "#ffb300",
  "#fb8c00",
  "#f4511e",
];

const EYE_COLORS = [
  "#F1EEDA",
  "#FFFFFF",
  "#E8F5E9",
  "#FFF9C4",
  "#E3F2FD",
  "#FCE4EC",
  "#E0F2F1",
  "#FFF3E0",
];

const ACCENT_COLORS = [
  "#5EF2B8",
  "#FF6B9D",
  "#FFC947",
  "#47D8FF",
  "#B4FF47",
  "#FF47C7",
  "#47FFD8",
  "#FFB347",
  "#47FF6B",
  "#C747FF",
  "#FFD847",
  "#6B47FF",
];

export function makeFaceSvg({
  fill = "#FED043",
  stroke = "transparent",
  feature = "#0B0A0A",
  face = "neutral",
  size = 35,
  shape = "squircle",
}: FaceOptions = {}) {
  const squircle = `<path d="M2.91797 17.5003C2.91797 10.6257 2.91797 7.18835 5.05365 5.05267C7.18933 2.91699 10.6267 2.91699 17.5013 2.91699C24.3759 2.91699 27.8133 2.91699 29.949 5.05267C32.0846 7.18835 32.0846 10.6257 32.0846 17.5003C32.0846 24.375 32.0846 27.8123 29.949 29.948C27.8133 32.0837 24.3759 32.0837 17.5013 32.0837C10.6267 32.0837 7.18933 32.0837 5.05365 29.948C2.91797 27.8123 2.91797 24.375 2.91797 17.5003Z" fill="${fill}" stroke="${stroke}" stroke-width="1.5"/>`;
  // Fill to the circular viewport edge; keep the optional outline inside it.
  const background =
    shape === "circle"
      ? `<circle cx="17.5" cy="17.5" r="17.5" fill="${fill}"/><circle cx="17.5" cy="17.5" r="16.75" fill="none" stroke="${stroke}" stroke-width="1.5"/>`
      : squircle;

  const eyeRight = `<path d="M21.876 13.625C22.0595 13.625 22.2869 13.7366 22.4912 14.043C22.6932 14.3459 22.835 14.7934 22.835 15.3125C22.835 15.8316 22.6932 16.2791 22.4912 16.582C22.2869 16.8884 22.0595 17 21.876 17C21.6925 16.9999 21.4649 16.8883 21.2607 16.582C21.0588 16.2791 20.918 15.8315 20.918 15.3125C20.918 14.7935 21.0588 14.3459 21.2607 14.043C21.4649 13.7367 21.6925 13.6251 21.876 13.625Z" fill="${feature}" stroke="${feature}"/>`;
  const eyeLeft = `<path d="M13.126 13.625C13.3095 13.625 13.5369 13.7366 13.7412 14.043C13.9432 14.3459 14.085 14.7934 14.085 15.3125C14.085 15.8316 13.9432 16.2791 13.7412 16.582C13.5369 16.8884 13.3095 17 13.126 17C12.9425 16.9999 12.7149 16.8883 12.5107 16.582C12.3088 16.2791 12.168 15.8315 12.168 15.3125C12.168 14.7935 12.3088 14.3459 12.5107 14.043C12.7149 13.7367 12.9425 13.6251 13.126 13.625Z" fill="${feature}" stroke="${feature}"/>`;

  const mouths: Record<Face, string> = {
    neutral: `<path d="M13.125 23.333C14.5833 23.333 15.8733 23.333 17.5 23.333C19.1267 23.333 20.4167 23.333 21.875 23.333" stroke="${feature}" stroke-width="1.5" stroke-linecap="round"/>`,
    happy: `<path d="M13.125 22.5C14.7 25.5 20.3 25.5 21.875 22.5" stroke="${feature}" stroke-width="1.5" stroke-linecap="round" fill="none"/>`,
    sad: `<path d="M13.125 24.5C14.7 21.5 20.3 21.5 21.875 24.5" stroke="${feature}" stroke-width="1.5" stroke-linecap="round" fill="none"/>`,
    surprised: `<circle cx="17.5" cy="23.5" r="2" stroke="${feature}" stroke-width="1.5" fill="none"/>`,
  };

  return `<svg width="${size}" height="${size}" viewBox="0 0 35 35" fill="none" xmlns="http://www.w3.org/2000/svg">
${background}
${mouths[face]}
${eyeRight}
${eyeLeft}
</svg>`;
}

function hashAddress(address: string): number {
  let hash = 0x811c9dc5;
  const normalized = address.toLowerCase().replace(/^0x/, "");
  for (let i = 0; i < normalized.length; i++) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function fastHash(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) - hash + str.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

function makeBotttsSvg(size: number, hashes: number[]) {
  const [h0, h1] = hashes;
  const bgColor = BG_COLORS[h0 % BG_COLORS.length];
  const eyeColor = EYE_COLORS[h1 % EYE_COLORS.length];
  const maskId = `m${h0}`;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none" shape-rendering="auto" width="${size}" height="${size}"><metadata xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/"><rdf:RDF><rdf:Description><dc:title>Bottts</dc:title><dc:creator>Pablo Stanley</dc:creator><dc:source xsi:type="dcterms:URI">https://bottts.com/</dc:source><dcterms:license xsi:type="dcterms:URI">https://bottts.com/</dcterms:license><dc:rights>Remix of "Bottts" (https://bottts.com/) by "Pablo Stanley", licensed under "Free for personal and commercial use" (https://bottts.com/)</dc:rights></rdf:Description></rdf:RDF></metadata><mask id="${maskId}"><rect width="120" height="120" rx="1200" ry="1200" x="0" y="0" fill="#fff"/></mask><g mask="url(#${maskId})"><rect fill="${bgColor}" width="120" height="120" x="0" y="0"/><g transform="translate(22 68)"><path d="M27.05 8.44a2 2 0 1 1 3.9-.88C31.72 10.96 34.4 13 38 13c3.6 0 6.28-2.04 7.05-5.44a2 2 0 1 1 3.9.88C47.75 13.7 43.43 17 38 17s-9.76-3.3-10.95-8.56Z" fill="#000" fill-opacity=".6"/></g><g transform="translate(8 20)"><circle cx="28" cy="24" r="18" fill="#000" fill-opacity=".2"/><circle cx="74" cy="24" r="18" fill="#000" fill-opacity=".2"/><circle cx="28" cy="24" r="15" fill="${eyeColor}"/><circle cx="74" cy="24" r="15" fill="${eyeColor}"/><rect x="26" y="15" width="10" height="10" rx="2" fill="#000" fill-opacity=".8"/><rect x="74" y="15" width="10" height="10" rx="2" fill="#000" fill-opacity=".8"/></g></g></svg>`;
}

function makeRobotSvg(size: number, hashes: number[]) {
  const [h0, h1, h2, h3, h4, h5, h6] = hashes;
  const bgColor = BG_COLORS[h0 % BG_COLORS.length];
  const accentColor = ACCENT_COLORS[h1 % ACCENT_COLORS.length];
  const maskId = `vm${h0}`;

  const headIdx = h2 % 4;
  const eyeIdx = h3 % 4;
  const mouthIdx = h4 % 4;
  const antennaIdx = h5 % 4;
  const shineIdx = h6 % 6;

  let headShape: string;
  if (headIdx === 0) {
    headShape =
      '<rect x="8" y="10" width="88" height="36" rx="4" fill="#000" fill-opacity="0.8"/>';
  } else if (headIdx === 1) {
    headShape =
      '<path d="M8 18c0-4.4 3.6-8 8-8h72c4.4 0 8 3.6 8 8v28c0 2.2-1.8 4-4 4H12c-2.2 0-4-1.8-4-4V18z" fill="#000" fill-opacity="0.8"/>';
  } else if (headIdx === 2) {
    headShape =
      '<path d="M16 10h72l8 10v26c0 2.2-1.8 4-4 4H12c-2.2 0-4-1.8-4-4V20l8-10z" fill="#000" fill-opacity="0.8"/>';
  } else {
    headShape =
      '<path d="M20 10h64l12 10v26c0 2.2-1.8 4-4 4H12c-2.2 0-4-1.8-4-4V20l12-10z" fill="#000" fill-opacity="0.8"/>';
  }

  let eyeShape: string;
  if (eyeIdx === 0) {
    eyeShape = `<rect x="28" y="21" width="10" height="17" rx="2" fill="${accentColor}"/><rect x="66" y="21" width="10" height="17" rx="2" fill="${accentColor}"/>`;
  } else if (eyeIdx === 1) {
    eyeShape = `<rect x="28" y="23" width="10" height="12" rx="1" fill="${accentColor}"/><rect x="66" y="23" width="10" height="12" rx="1" fill="${accentColor}"/>`;
  } else if (eyeIdx === 2) {
    eyeShape = `<circle cx="33" cy="29" r="6" fill="${accentColor}"/><circle cx="71" cy="29" r="6" fill="${accentColor}"/>`;
  } else {
    eyeShape = `<rect x="24" y="25" width="16" height="10" rx="2" fill="${accentColor}"/><rect x="64" y="25" width="16" height="10" rx="2" fill="${accentColor}"/>`;
  }

  let mouthShape: string;
  if (mouthIdx === 0) {
    mouthShape =
      '<rect x="24" y="6" width="27" height="8" rx="4" fill="#000" fill-opacity="0.8"/>';
  } else if (mouthIdx === 1) {
    mouthShape =
      '<rect x="20" y="4" width="12" height="6" rx="3" fill="#000" fill-opacity="0.8"/><rect x="43" y="4" width="12" height="6" rx="3" fill="#000" fill-opacity="0.8"/>';
  } else if (mouthIdx === 2) {
    mouthShape =
      '<rect x="20" y="3" width="8" height="5" rx="2" fill="#000" fill-opacity="0.8"/><rect x="30" y="3" width="8" height="5" rx="2" fill="#000" fill-opacity="0.8"/><rect x="40" y="3" width="8" height="5" rx="2" fill="#000" fill-opacity="0.8"/>';
  } else {
    mouthShape =
      '<rect x="18" y="5" width="39" height="7" rx="3" fill="#000" fill-opacity="0.8"/>';
  }

  let antennaShape: string;
  if (antennaIdx === 0) {
    antennaShape = "";
  } else if (antennaIdx === 1) {
    antennaShape = `<rect x="49" y="0" width="6" height="12" rx="3" fill="#000" fill-opacity="0.6"/><circle cx="52" cy="0" r="4" fill="${accentColor}"/>`;
  } else if (antennaIdx === 2) {
    antennaShape = `<rect x="35" y="0" width="4" height="10" rx="2" fill="#000" fill-opacity="0.6"/><rect x="65" y="0" width="4" height="10" rx="2" fill="#000" fill-opacity="0.6"/><circle cx="37" cy="0" r="3" fill="${accentColor}"/><circle cx="67" cy="0" r="3" fill="${accentColor}"/>`;
  } else {
    antennaShape = `<rect x="42" y="0" width="20" height="8" rx="4" fill="#000" fill-opacity="0.6"/><rect x="46" y="1" width="12" height="4" rx="2" fill="${accentColor}"/>`;
  }

  let shineShape: string;
  if (shineIdx === 0) {
    shineShape =
      '<path fill-rule="evenodd" clip-rule="evenodd" d="M83 10h5L76 46h-5l12-36Z" fill="#fff" fill-opacity="0.4"/>';
  } else if (shineIdx === 2) {
    shineShape =
      '<rect x="12" y="12" width="20" height="20" rx="4" fill="#fff" fill-opacity="0.2"/>';
  } else {
    shineShape = "";
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none" shape-rendering="auto" width="${size}" height="${size}"><mask id="${maskId}"><rect width="120" height="120" x="0" y="0" fill="#fff"/></mask><g mask="url(#${maskId})"><rect fill="${bgColor}" width="120" height="120" x="0" y="0"/><g transform="translate(22 68)">${mouthShape}</g><g transform="translate(8 20)">${headShape}${eyeShape}${shineShape}</g><g transform="translate(8 20)">${antennaShape}</g></g></svg>`;
}

function robotHashes(walletAddress: string) {
  const baseHash = fastHash(walletAddress);
  return [
    baseHash,
    ((baseHash * 31) | 0) >>> 0,
    ((baseHash * 37) | 0) >>> 0,
    ((baseHash * 41) | 0) >>> 0,
    ((baseHash * 43) | 0) >>> 0,
    ((baseHash * 47) | 0) >>> 0,
    ((baseHash * 53) | 0) >>> 0,
    ((baseHash * 59) | 0) >>> 0,
  ];
}

function makeFaceAvatarSvg(address: string, size: number, shape: AvatarShape) {
  const rand = mulberry32(hashAddress(address));
  const hue = Math.floor(rand() * 360);
  const fill = `hsl(${hue} 85% 60%)`;
  const faces: Face[] = ["neutral", "happy", "sad", "surprised"];
  const face = faces[Math.floor(rand() * faces.length)];
  return makeFaceSvg({ fill, face, size, shape });
}

/** Deterministic style pick: face | robot | bottts */
export function pickAvatarStyle(address: string): AvatarStyle {
  const styles: AvatarStyle[] = ["face", "robot", "bottts"];
  return styles[hashAddress(address) % styles.length];
}

export function generateWalletAvatar(
  address: string,
  size = 120,
  style?: AvatarStyle,
  shape: AvatarShape = "squircle",
) {
  const resolved = style ?? pickAvatarStyle(address);
  let svg: string;

  if (resolved === "face") {
    svg = makeFaceAvatarSvg(address, size, shape);
  } else {
    const hashes = robotHashes(address);
    svg =
      resolved === "bottts"
        ? makeBotttsSvg(size, hashes)
        : makeRobotSvg(size, hashes);
  }

  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}
