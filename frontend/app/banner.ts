const BANNER_LIMIT = 5

// Shuffle only the banner IDs. The archive keeps its own sort order.
export function shuffleBanner(ids: number[], random = Math.random) {
  const order = [...ids]
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[order[i], order[j]] = [order[j], order[i]]
  }
  return order
}

export function reconcileBanner(previous: number[], shuffled: number[]) {
  const available = new Set(shuffled)
  const retained = previous.filter((id) => available.delete(id))
  return [...retained, ...available].slice(0, BANNER_LIMIT)
}
