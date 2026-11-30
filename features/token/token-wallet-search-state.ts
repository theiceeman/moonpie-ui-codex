/** Match displayed names and raw/abbreviated addresses without changing identity. */
export function tokenWalletMatches(
  query: string,
  address: string | undefined,
  label: string,
  role = "",
) {
  const terms = query.trim().toLocaleLowerCase("en-US").split(/\s+/);
  const abbreviated = address
    ? `${address.slice(0, 6)}…${address.slice(-4)}`
    : "";
  const values = [address ?? "", abbreviated, label, role]
    .join(" ")
    .toLocaleLowerCase("en-US");
  return terms.every((term) => values.includes(term));
}
