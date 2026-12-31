export function bindDrivingInput({ reset, cycleCamera }) {
  const keys = new Set();
  const valid = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'w', 'a', 's', 'd', 'r', 'c', ' ']);
  const keyName = key => key.length === 1 ? key.toLowerCase() : key;

  // Capture drive keys before the map consumes its own arrow-key shortcuts.
  window.addEventListener('keydown', event => {
    const key = keyName(event.key);
    if (!valid.has(key) || event.altKey || event.ctrlKey || event.metaKey ||
        event.target.closest?.('a, button, input, select, textarea, [contenteditable]')) return;
    event.preventDefault();
    event.stopPropagation();
    keys.add(key);
    if (event.repeat) return;
    if (key === 'r') reset();
    if (key === 'c') cycleCamera?.();
  }, { capture: true });
  window.addEventListener('keyup', event => keys.delete(keyName(event.key)), { capture: true });
  window.addEventListener('blur', () => keys.clear());
  document.addEventListener('visibilitychange', () => keys.clear());

  document.querySelector('[data-action="reset"]').addEventListener('click', event => {
    reset();
    if (event.detail > 0) event.currentTarget.blur();
  });
  for (const button of document.querySelectorAll('[data-key]')) {
    const key = button.dataset.key;
    button.addEventListener('pointerdown', event => {
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      keys.add(key);
    });
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      button.addEventListener(event, () => keys.delete(key));
    }
  }

  return {
    get accelerating() { return keys.has('ArrowUp') || keys.has('w'); },
    get reversing() {return keys.has('ArrowDown') || keys.has('s');},
    get handbrake() {return keys.has(' ');},
    get braking() { return keys.has('ArrowDown') || keys.has('s') || keys.has(' '); },
    get steering() {
      return Number(keys.has('ArrowRight') || keys.has('d')) - Number(keys.has('ArrowLeft') || keys.has('a'));
    },
  };
}
