// Use a little tolerance for fractional pixels and touch/momentum scrolling.
export function isNearBottom(element, threshold = 48) {
  return element.scrollHeight - element.clientHeight - element.scrollTop <= threshold;
}

export function scrollToBottom(element) {
  element.scrollTop = element.scrollHeight;
}
