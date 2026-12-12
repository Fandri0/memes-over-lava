export function rescueDropBlocks(blockHeight, currentGap = 0, minimumGap = 2) {
  const height = Number.isFinite(blockHeight) && blockHeight > 0 ? blockHeight : 0;
  const gap = Number.isFinite(currentGap) ? currentGap : 0;
  return Math.max(3, Math.ceil((Math.max(0, minimumGap) * height - gap) / height));
}

export function canOfferRescue({ rescued = false, answered = false, remaining = 0, collision = false, hasCoins = false, hasAd = false } = {}) {
  return !rescued && remaining > 0 && collision && (hasCoins || hasAd);
}

