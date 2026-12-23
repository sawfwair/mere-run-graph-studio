export interface Searchable {
  title: string;
  subtitle?: string;
  keywords?: string;
}

const MISS = 5;

/** How well an item fits the search: 0 is its exact name, and `MISS` is no match. */
function fit(item: Searchable, query: string, tokens: string[]): number {
  const title = item.title.toLowerCase();
  if (title === query) return 0;
  if (title.startsWith(query)) return 1;
  const words = title.split(/[^\p{L}\p{N}]+/u);
  if (tokens.every((token) => words.some((word) => word.startsWith(token)))) return 2;
  if (tokens.every((token) => title.includes(token))) return 3;
  const everything = `${title} ${item.subtitle ?? ''} ${item.keywords ?? ''}`.toLowerCase();
  return tokens.every((token) => everything.includes(token)) ? 4 : MISS;
}

/** Keeps the items that match, with the closest name first, since Return picks
 *  the first one. Items and groups that fit equally well keep their own order. */
export function searchGroups<Item extends Searchable, Group extends { items: Item[] }>(groups: Group[], search: string): Group[] {
  const query = search.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!query) return groups.filter((group) => group.items.length);
  const tokens = query.split(' ');
  return groups
    .map((group) => {
      const found = group.items
        .map((item) => ({ item, score: fit(item, query, tokens) }))
        .filter(({ score }) => score < MISS)
        .sort((left, right) => left.score - right.score);
      return { group: { ...group, items: found.map(({ item }) => item) }, best: found[0]?.score ?? MISS };
    })
    .filter(({ best }) => best < MISS)
    .sort((left, right) => left.best - right.best)
    .map(({ group }) => group);
}
