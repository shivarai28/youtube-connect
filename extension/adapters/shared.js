globalThis.YTConnect = {
  videoId(value) {
    return /^[A-Za-z0-9_-]{11}$/.test(value ?? '') ? value : null;
  },
  videoIdFromHref(href) {
    if (!href) return null;
    try {
      return this.videoId(new URL(href, location.href).searchParams.get('v'));
    } catch {
      return null;
    }
  },
  text(element) {
    return (element?.getAttribute('title') || element?.textContent || '').trim();
  },
  button(root, selector) {
    return [...(root?.querySelectorAll(selector) ?? [])].find((button) =>
      !button.disabled && button.getAttribute('aria-disabled') !== 'true' &&
      button.getClientRects().length &&
      getComputedStyle(button).visibility === 'visible' &&
      !button.closest('[hidden], [aria-hidden="true"]')
    );
  },
};
