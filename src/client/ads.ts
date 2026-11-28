export interface Ad {
  id: string;
  brand: string;
  tagline: string;
  cta: string;
  icon: string;
  /** Gradient colors [from, to] */
  colors: [string, string];
}

/** Fictional parody brands (not real companies). */
export const ADS: Ad[] = [
  { id: 'noodledash', brand: 'NoodleDash', tagline: 'Hungry? Noodles arrive before your snake does.', cta: 'Order now', icon: '🍜', colors: ['#ff7b00', '#d00000'] },
  { id: 'snakebucks', brand: 'Snakebucks Coffee', tagline: 'Caffeine for cold-blooded gamers.', cta: 'Get a cup', icon: '☕', colors: ['#2d6a4f', '#081c15'] },
  { id: 'hissla', brand: 'Hissla Motors', tagline: '0–60 in a slither. No legs required.', cta: 'Test drive', icon: '🚗', colors: ['#e63946', '#1d3557'] },
  { id: 'papa-python', brand: "Papa Python's Pizza", tagline: '30 minutes or your next life is free.', cta: 'Order pizza', icon: '🍕', colors: ['#f9a826', '#c1121f'] },
  { id: 'slitherflix', brand: 'SlitherFlix', tagline: 'Binge-watch. Slither. Repeat.', cta: 'Start free trial', icon: '🎬', colors: ['#b5179e', '#3a0ca3'] },
  { id: 'scalebank', brand: 'ScaleBank', tagline: 'Shed your debt like old skin.', cta: 'Open account', icon: '🏦', colors: ['#0077b6', '#023e8a'] },
  { id: 'fangly-vpn', brand: 'Fangly VPN', tagline: 'Hide from bigger snakes. Probably.', cta: 'Get protected', icon: '🛡️', colors: ['#4361ee', '#10002b'] },
  { id: 'zzzleep', brand: 'Zzzleep Mattress', tagline: 'Hibernation, perfected.', cta: 'Sleep better', icon: '🛏️', colors: ['#5e60ce', '#240046'] },
  { id: 'mamba-energy', brand: 'Mamba Energy', tagline: 'Boost responsibly. Or don’t.', cta: 'Grab a can', icon: '⚡', colors: ['#06d6a0', '#073b4c'] },
  { id: 'neonfit', brand: 'NeonFit Gym', tagline: 'No legs? No excuses.', cta: 'Join today', icon: '🏋️', colors: ['#ff006e', '#8338ec'] },
];

/** Picks a random ad, avoiding `excludeId` so the same ad never shows twice in a row. */
export function pickAd(excludeId?: string): Ad {
  const pool = ADS.filter((a) => a.id !== excludeId);
  return pool[Math.floor(Math.random() * pool.length)];
}

/** Renders an ad card into `container` (replacing its content). Returns the ad shown. */
export function renderAd(container: HTMLElement, ad: Ad): Ad {
  container.replaceChildren();
  container.style.setProperty('--ad-from', ad.colors[0]);
  container.style.setProperty('--ad-to', ad.colors[1]);
  container.dataset.adId = ad.id;

  const badge = document.createElement('span');
  badge.className = 'ad-badge';
  badge.textContent = 'Ad';

  const icon = document.createElement('span');
  icon.className = 'ad-icon';
  icon.textContent = ad.icon;
  icon.setAttribute('aria-hidden', 'true');

  const text = document.createElement('div');
  text.className = 'ad-text';

  const brand = document.createElement('strong');
  brand.className = 'ad-brand';
  brand.textContent = ad.brand;

  const tagline = document.createElement('span');
  tagline.className = 'ad-tagline';
  tagline.textContent = ad.tagline;

  text.append(brand, tagline);

  const cta = document.createElement('span');
  cta.className = 'ad-cta';
  cta.textContent = ad.cta;

  container.append(badge, icon, text, cta);
  return ad;
}
