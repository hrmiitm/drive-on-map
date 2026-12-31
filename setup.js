const gameUrl = new URL('play.html', location.href).href;
function launchDrive(target) {
  const current = new URL(location.href);
  const map = /(^|\.)google\.(com|co\.[a-z]{2}|com\.[a-z]{2}|[a-z]{2})$/.test(current.hostname)
    && (current.pathname.startsWith('/maps') || current.hostname.startsWith('maps.'));
  if (!map) {
    alert('Open a Google Maps or Street View page first.');
    return;
  }
  const coordinates = current.pathname.match(/\/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)(?:,|\/|$)/);
  const streetView = /,[0-9.]+a(?:,|$)/.test(current.pathname);
  const pair = (streetView ? coordinates?.slice(1) : null) ?? current.pathname.match(/!3d(-?[\d.]+)!4d(-?[\d.]+)/)?.slice(1) ?? coordinates?.slice(1) ?? (current.searchParams.get('viewpoint') || current.searchParams.get('ll') || current.searchParams.get('center') || current.searchParams.get('query') || current.searchParams.get('q'))?.split(',');
  if (!pair || pair.length !== 2 || !pair.every(value => value.trim()) ||
      Math.abs(Number(pair[0])) > 90 || Math.abs(Number(pair[1])) > 180 ||
      !pair.every(value => Number.isFinite(Number(value)))) {
    location.assign(new URL('?pick=1',target).href);
    return;
  }
  const destination = new URL(target);
  const [lat,lng]=pair.map(Number);
  destination.search=new URLSearchParams({lat,lng,pick:1});
  location.assign(destination.href);
}

const code = `(${launchDrive.toString()})(${JSON.stringify(gameUrl)})`;
const source = `javascript:${encodeURIComponent(code)}`;
const bookmarklet = document.querySelector('#bookmarklet');
const status = document.querySelector('#copy-status');

bookmarklet.href = source;
bookmarklet.addEventListener('click', event => {
  event.preventDefault();
  status.textContent = 'Drag the yellow button up to your bookmarks bar.';
});
document.querySelector('#copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(source);
    status.textContent = 'Copied. Paste into a bookmark’s URL field.';
  } catch {
    status.textContent = 'Clipboard access is unavailable. Drag the button to your bookmarks bar.';
  }
});
