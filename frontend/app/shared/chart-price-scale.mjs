// Native LWC wheel scales time, even above a price axis. Use public price-scale
// APIs for an axis-only bounded vertical gesture; never synthesize pointer drags.
export function wheelPriceRange(range, reference, deltaY, deltaMode = 0, height = 480, anchor = .5) {
  if (!range || !reference || ![range.from, range.to, reference.from, reference.to, deltaY, height, anchor].every(Number.isFinite)) return null;
  const span = range.to - range.from, base = reference.to - reference.from;
  if (!(span > 0 && base > 0 && height > 0) || !deltaY) return null;
  const pixels = deltaY * (deltaMode === 1 ? 16 : deltaMode === 2 ? height : 1);
  // One wheel event changes span by at most ~16%. Bound the whole gesture range
  // relative to its initial automatic scale so repeated ticks cannot explode bars.
  const next = Math.max(base / 10, Math.min(base * 10, span * Math.exp(Math.max(-150, Math.min(150, pixels)) * .001)));
  const fraction = Math.max(0, Math.min(1, anchor));
  const center = range.to - fraction * span;
  const to = center + fraction * next;
  return { from: to - next, to };
}
export function installPriceAxisWheel(host, getChart) {
  const references = new Map();
  const reset = () => references.clear();
  const onWheel = event => {
    const chart = getChart(); if (!chart) return;
    // Only the canvas host traps page wheel scrolling, never header/tools/page.
    if (event.cancelable) event.preventDefault();
    for (const pane of chart.panes()) {
      const rect = pane.getHTMLElement()?.getBoundingClientRect();
      if (!rect || event.clientY < rect.top || event.clientY >= rect.bottom) continue;
      const scale = pane.priceScale('right');
      const width = scale.width();
      if (!(width > 0) || event.clientX < rect.right - width || event.clientX > rect.right) return;
      // Stop native horizontal wheel zoom only over this right price axis.
      event.stopImmediatePropagation();
      const range = scale.getVisibleRange();
      if (!range || !(range.to > range.from)) return;
      if (!references.has(pane)) references.set(pane, range);
      const next = wheelPriceRange(range, references.get(pane), event.deltaY, event.deltaMode, rect.height, (event.clientY - rect.top) / rect.height);
      if (next) scale.setVisibleRange(next);
      return;
    }
  };
  host.addEventListener('wheel', onWheel, { capture: true, passive: false });
  return { reset, destroy() { host.removeEventListener('wheel', onWheel, true); references.clear(); } };
}
