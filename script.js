const $ = id => document.getElementById(id);
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
};
let data = null, aqi = null, city = null, tab = 0, fahrenheit = store.get('f', false), request = 0;

// Weather pictures are drawn as SVG, so no image files are needed
function art(code, day = 1) {
  const sun = '<circle cx="78" cy="38" r="22" fill="url(#s)"/>';
  const moon = '<path d="M84 14a28 28 0 1 0 22 40 24 24 0 0 1-22-40z" fill="url(#m)"/>';
  const cloud = '<path d="M30 94a22 22 0 0 1 4-44 32 32 0 0 1 58 6 20 20 0 0 1 0 38z" fill="url(#c)"/>';
  const sky = day ? sun : moon;
  const drops = f => [38, 60, 82].map((x, i) => f(x, 102 + (i % 2) * 7)).join('');
  let body = cloud;
  if (code === 0) body = day ? '<circle cx="60" cy="60" r="34" fill="url(#s)"/>' : '<g transform="translate(-26 8) scale(1.15)">' + moon + '</g>';
  else if (code <= 2) body = sky + cloud;
  else if (code === 45 || code === 48) body = cloud + '<path d="M22 104h70M34 115h62" stroke="#94a3b8" stroke-width="6" stroke-linecap="round"/>';
  else if ((code >= 71 && code <= 77) || code === 85 || code === 86) body = cloud + drops((x, y) => `<text x="${x - 7}" y="${y + 8}" font-size="17" fill="#60a5fa">❄</text>`);
  else if (code >= 95) body = cloud + '<path d="M62 82l-16 24h12l-6 16 24-28H63l7-12z" fill="#fbbf24"/>';
  else if (code >= 51) body = sky + cloud + drops((x, y) => `<path d="M${x} ${y}q-7 10 0 13t0-13z" fill="#3b82f6"/>`);
  return `<svg viewBox="0 0 120 124" aria-hidden="true"><defs><radialGradient id="s" cx=".35" cy=".3"><stop stop-color="#fff3b0"/><stop offset="1" stop-color="#f59e0b"/></radialGradient><linearGradient id="m" x2="0" y2="1"><stop stop-color="#fff"/><stop offset="1" stop-color="#a5b4fc"/></linearGradient><linearGradient id="c" x2="0" y2="1"><stop stop-color="#fff"/><stop offset="1" stop-color="#a9c4e8"/></linearGradient></defs>${body}</svg>`;
}
const label = (c, day) => c === 0 ? (day ? 'Sunny' : 'Clear Night') : c <= 2 ? 'Partly Cloudy' : c === 3 ? 'Cloudy' : c <= 48 ? 'Fog' : c <= 57 ? 'Drizzle' : c <= 67 ? 'Rain' : c <= 77 ? 'Snow' : c <= 82 ? 'Rain Showers' : c <= 86 ? 'Snow Showers' : 'Thunderstorm';
const t = c => { const v = Math.round(fahrenheit ? c * 9 / 5 + 32 : c); return (v > 0 ? '+' : '') + v; };
const hourName = iso => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric' });
const dayName = iso => new Date(iso + 'T12:00').toLocaleDateString('en-US', { weekday: 'short' });

function line(values, w, h, pad = 6) {
  const min = Math.min(...values), span = Math.max(...values) - min || 1;
  return values.map((v, i) => [pad + i * (w - pad * 2) / (values.length - 1), h - pad - (v - min) / span * (h - pad * 2)]);
}
const path = pts => pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('');
const spark = values => `<svg class="spark" viewBox="0 0 120 30" preserveAspectRatio="none"><path d="${path(line(values, 120, 30, 3))}"/></svg>`;

async function json(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error('Weather service is unavailable. Try again.');
  return res.json();
}

async function load(place) {
  const mine = ++request;
  $('status').textContent = 'Loading…';
  const at = `latitude=${place.lat}&longitude=${place.lon}&timezone=auto`;
  try {
    const [weather, air] = await Promise.all([
      json(`https://api.open-meteo.com/v1/forecast?${at}&forecast_days=7&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m,uv_index&hourly=temperature_2m,weather_code,is_day,relative_humidity_2m,wind_speed_10m,uv_index&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset`),
      json(`https://air-quality-api.open-meteo.com/v1/air-quality?${at}&current=us_aqi&hourly=us_aqi&forecast_days=1`).catch(() => null)
    ]);
    if (mine !== request) return;
    data = weather; aqi = air; city = place;
    store.set('last', place);
    const saved = store.get('saved', []);
    if (!place.here && !saved.some(c => c.name === place.name)) store.set('saved', [place, ...saved].slice(0, 5));
    $('status').textContent = '';
    render();
  } catch (e) {
    if (mine === request) $('status').textContent = e instanceof TypeError ? 'No internet connection.' : e.message;
  }
}

async function search(name) {
  $('status').textContent = 'Searching…';
  try {
    const found = (await json(`https://geocoding-api.open-meteo.com/v1/search?count=1&name=${encodeURIComponent(name)}`)).results?.[0];
    if (!found) return void ($('status').textContent = 'City not found.');
    document.body.classList.remove('open');
    load({ name: `${found.name}, ${found.country_code}`, lat: found.latitude, lon: found.longitude });
  } catch { $('status').textContent = 'Could not search. Check your connection.'; }
}

function render() {
  const c = data.current, h = data.hourly, d = data.daily;
  const start = Math.max(0, h.time.findIndex(x => x >= c.time.slice(0, 13)));
  const next = key => h[key].slice(start, start + 12);
  document.body.dataset.night = c.is_day ? '' : '1';
  $('place').textContent = $('heroPlace').textContent = city.name;
  $('date').textContent = new Date(c.time).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  $('temp').textContent = t(c.temperature_2m);
  $('unitMark').textContent = fahrenheit ? '°F' : '°C';
  $('desc').textContent = `${label(c.weather_code, c.is_day)} · feels like ${t(c.apparent_temperature)}°`;
  $('art').innerHTML = art(c.weather_code, c.is_day);
  $('logo').innerHTML = art(2, 1);
  const uv = Math.round(c.uv_index), air = aqi?.current?.us_aqi;
  const tiles = [
    ['Wind', Math.round(c.wind_speed_10m) + ' km/h', '', spark(next('wind_speed_10m'))],
    ['Humidity', c.relative_humidity_2m + '%', '', spark(next('relative_humidity_2m'))],
    ['UV Index', uv, uv < 3 ? 'Low' : uv < 6 ? 'Moderate' : uv < 8 ? 'High' : 'Very high', `<div class="uv"><i style="left:${Math.min(96, uv / 11 * 100)}%"></i></div>`],
    ['Air Quality', air ?? '--', air == null ? '' : air <= 50 ? 'Good' : air <= 100 ? 'Moderate' : 'Poor', air == null ? '' : spark(aqi.hourly.us_aqi.map(v => v ?? air))]
  ];
  $('tiles').innerHTML = tiles.map(([name, value, note, graph]) => `<div class="tile"><small>${name}</small><b>${value} <em class="${note}">${note}</em></b>${graph}</div>`).join('');
  hourly();

  const low = Math.min(...d.temperature_2m_min), span = Math.max(...d.temperature_2m_max) - low || 1;
  $('days').innerHTML = d.time.map((day, i) => `<li><span>${i ? dayName(day) : 'Today'}</span>${art(d.weather_code[i])}<span>${t(d.temperature_2m_min[i])}°</span><span class="bar"><i style="left:${(d.temperature_2m_min[i] - low) / span * 100}%;right:${100 - (d.temperature_2m_max[i] - low) / span * 100}%"></i></span><b>${t(d.temperature_2m_max[i])}°</b></li>`).join('');

  const notes = [];
  if (d.weather_code.slice(0, 2).some(x => x >= 51)) notes.push('☂️ Rain or snow is likely today or tomorrow. Carry an umbrella.');
  if (d.temperature_2m_max[0] >= 38) notes.push('🥵 Very hot day. Drink water and avoid the midday sun.');
  if (d.temperature_2m_min[0] <= 10) notes.push('🧥 Cold start. Wear a warm layer.');
  if (uv >= 6) notes.push('🧴 High UV. Use sunscreen.');
  if (air > 100) notes.push('😷 Poor air. Limit hard exercise outdoors.');
  notes.push(`🌅 Sunrise ${d.sunrise[0].slice(11)} · 🌇 Sunset ${d.sunset[0].slice(11)}`);
  $('notes').innerHTML = notes.map(n => `<li>${n}</li>`).join('');
  $('radar').href = `https://www.windy.com/?${city.lat},${city.lon},8`;
  saved();
}

function hourly() {
  const h = data.hourly, now = data.current.time.slice(0, 13);
  const start = tab ? 24 : Math.max(0, h.time.findIndex(x => x >= now));
  const at = Array.from({ length: 12 }, (_, i) => start + i * (tab ? 2 : 1));
  $('hours').innerHTML = at.map((i, n) => `<div class="${!n && !tab ? 'now' : ''}"><small>${!n && !tab ? 'Now' : hourName(h.time[i])}</small>${art(h.weather_code[i], h.is_day[i])}<b>${t(h.temperature_2m[i])}°</b></div>`).join('');
  const pts = line(at.map(i => h.temperature_2m[i]), 600, 130, 22);
  $('chart').innerHTML = `<svg viewBox="0 0 600 130"><path class="area" d="${path(pts)}L578 130L22 130Z"/><path class="curve" d="${path(pts)}"/>${pts.map((p, n) => `<text x="${p[0]}" y="${p[1] - 8}">${t(h.temperature_2m[at[n]])}°</text>`).join('')}</svg>`;
}

function saved() {
  $('saved').replaceChildren(...store.get('saved', []).map(place => {
    const li = document.createElement('li'), open = document.createElement('button'), remove = document.createElement('button');
    open.textContent = '📍 ' + place.name;
    open.className = place.name === city.name ? 'on' : '';
    open.onclick = () => { document.body.classList.remove('open'); load(place); };
    remove.textContent = '×';
    remove.ariaLabel = 'Remove ' + place.name;
    remove.onclick = () => { store.set('saved', store.get('saved', []).filter(c => c.name !== place.name)); saved(); };
    li.append(open, remove);
    return li;
  }));
}

function theme(next) {
  document.documentElement.dataset.theme = next;
  store.set('theme', next);
  document.querySelectorAll('.theme').forEach(b => (b.textContent = next === 'dark' ? '☀' : '☾'));
}
theme(store.get('theme', matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
document.querySelectorAll('.theme').forEach(b => (b.onclick = () => theme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark')));
$('form').onsubmit = e => { e.preventDefault(); const name = $('q').value.trim(); if (name) search(name); };
$('menu').onclick = () => document.body.classList.toggle('open');
$('unit').onclick = () => { fahrenheit = !fahrenheit; store.set('f', fahrenheit); $('unit').textContent = fahrenheit ? 'Show °C' : 'Show °F'; if (data) render(); };
$('unit').textContent = fahrenheit ? 'Show °C' : 'Show °F';
document.querySelectorAll('[data-go]').forEach(b => (b.onclick = () => {
  document.body.classList.remove('open');
  document.querySelector('nav .on')?.classList.remove('on');
  b.classList.add('on');
  $(b.dataset.go).scrollIntoView({ behavior: 'smooth' });
}));
document.querySelectorAll('[data-tab]').forEach(b => (b.onclick = () => {
  document.querySelector('.tabs .on').classList.remove('on');
  b.classList.add('on');
  if (b.dataset.tab === 'week') { document.body.classList.add('showWeek'); return; }
  document.body.classList.remove('showWeek');
  tab = Number(b.dataset.tab);
  if (data) hourly();
}));
$('locate').onclick = () => {
  if (!navigator.geolocation) return void ($('status').textContent = 'Location is not supported here.');
  $('status').textContent = 'Finding you…';
  navigator.geolocation.getCurrentPosition(
    p => load({ name: 'My location', lat: p.coords.latitude, lon: p.coords.longitude, here: true }),
    () => ($('status').textContent = 'Location blocked. Search a city instead.'), { timeout: 10000 });
};
load(store.get('last', { name: 'Rewa, IN', lat: 24.53, lon: 81.3 }));
