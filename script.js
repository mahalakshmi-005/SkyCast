/* ═══════════════════════════════════════════════
   SkyCast UltraProMax — script.js
   Fixes: geolocation with IP fallback, HTTPS handling
═══════════════════════════════════════════════ */

const API_KEY = "64bf27e3640db48514465d78b099d531";

let isCelsius = true;
let lastWeather = null;
let lastForecast = null;
let lastAqi = null;
let isMyLocation = false;

const ICON_MAP = {
  "01d":"☀️","01n":"🌙","02d":"🌤️","02n":"🌤️",
  "03d":"☁️","03n":"☁️","04d":"☁️","04n":"☁️",
  "09d":"🌧️","09n":"🌧️","10d":"🌦️","10n":"🌦️",
  "11d":"⛈️","11n":"⛈️","13d":"❄️","13n":"❄️",
  "50d":"🌫️","50n":"🌫️"
};

const BG_MAP = {
  Clear:        "https://images.unsplash.com/photo-1506452305024-9d3f02d1c906",
  Clouds:       "https://images.unsplash.com/photo-1499346030926-9a72daac6c63",
  Rain:         "https://images.unsplash.com/photo-1534274988757-a28bf1a57c17",
  Drizzle:      "https://images.unsplash.com/photo-1556485689-33e55ab56127",
  Thunderstorm: "https://images.unsplash.com/photo-1605727281914-50dc8073caf0",
  Snow:         "https://images.unsplash.com/photo-1478265409131-1f65c88f965c",
  Mist:         "https://images.unsplash.com/photo-1485236715568-ddc5ee6ca227",
  Fog:          "https://images.unsplash.com/photo-1485236715568-ddc5ee6ca227",
  Haze:         "https://images.unsplash.com/photo-1568702846914-96b305d2aaeb"
};

/* ── CLOCK ── */
function updateClock() {
  const el = document.getElementById("dateTime");
  if (!el) return;
  const now = new Date();
  el.innerHTML = `
    <div class="dt-date">${now.toLocaleDateString(undefined,{weekday:'long',year:'numeric',month:'long',day:'numeric'})}</div>
    <div class="dt-time">${now.toLocaleTimeString(undefined,{hour:'2-digit',minute:'2-digit',second:'2-digit'})}</div>`;
}
setInterval(updateClock, 1000);
updateClock();

/* ── UNIT ── */
function toDisplay(c) { return isCelsius ? Math.round(c) : Math.round(c * 9 / 5 + 32); }
function unitSym()    { return isCelsius ? "°C" : "°F"; }
function toggleUnit() {
  isCelsius = !isCelsius;
  document.getElementById("unitLabel").textContent = isCelsius ? "Switch to °F" : "Switch to °C";
  if (lastWeather) displayWeather(lastWeather, lastForecast, lastAqi);
}

/* ── SEARCH ── */
async function getWeather() {
  const city = document.getElementById("cityInput").value.trim();
  if (!city) { shakeSearch(); return; }
  isMyLocation = false;
  await fetchByCity(city);
}

function shakeSearch() {
  const sb = document.querySelector(".search-box");
  sb.classList.remove("shake");
  void sb.offsetWidth; // reflow to restart animation
  sb.classList.add("shake");
  sb.style.borderColor = "rgba(255,100,100,0.7)";
  setTimeout(() => { sb.classList.remove("shake"); sb.style.borderColor = ""; }, 600);
}

/* ── GEOLOCATION (multi-fallback) ── */
function getLocation() {
  const btn = document.getElementById("locBtn");
  btn.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin"></i> Locating…`;
  btn.disabled = true;

  /* Check if we're on HTTP (file:// or http://) — geolocation needs HTTPS */
  const isSecure = location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';

  if (!navigator.geolocation || !isSecure) {
    /* Fallback: IP-based location */
    fetchByIP(btn);
    return;
  }

  /* Try GPS first */
  const geoTimeout = setTimeout(() => {
    /* GPS took too long → try IP fallback */
    fetchByIP(btn);
  }, 7000);

  navigator.geolocation.getCurrentPosition(
    pos => {
      clearTimeout(geoTimeout);
      resetLocBtn(btn);
      isMyLocation = true;
      fetchByCoords(pos.coords.latitude, pos.coords.longitude);
    },
    err => {
      clearTimeout(geoTimeout);
      if (err.code === 1) {
        /* Permission denied — no point retrying GPS, use IP */
        fetchByIP(btn);
      } else {
        /* Unavailable / timeout — use IP */
        fetchByIP(btn);
      }
    },
    { enableHighAccuracy: false, timeout: 6000, maximumAge: 120000 }
  );
}

/* IP-based location fallback */
async function fetchByIP(btn) {
  try {
    /* Try ipapi.co */
    const res = await fetch("https://ipapi.co/json/");
    const data = await res.json();
    if (data.latitude && data.longitude) {
      resetLocBtn(btn);
      isMyLocation = true;
      await fetchByCoords(data.latitude, data.longitude);
      return;
    }
    throw new Error("No coords from ipapi");
  } catch {
    try {
      /* Fallback: ip-api.com */
      const res2 = await fetch("http://ip-api.com/json/");
      const data2 = await res2.json();
      if (data2.lat && data2.lon) {
        resetLocBtn(btn);
        isMyLocation = true;
        await fetchByCoords(data2.lat, data2.lon);
        return;
      }
    } catch {}
    resetLocBtn(btn);
    showError("📍 Location unavailable. Please search manually.");
  }
}

function resetLocBtn(btn) {
  if (!btn) btn = document.getElementById("locBtn");
  btn.innerHTML = `<i class="fa-solid fa-crosshairs"></i> My Location`;
  btn.disabled = false;
}

/* ── FETCH ── */
async function fetchByCity(city) {
  showLoader();
  try {
    const res = await fetch(`https://api.openweathermap.org/data/2.5/weather?q=${encodeURIComponent(city)}&appid=${API_KEY}&units=metric`);
    const data = await res.json();
    if (data.cod === "404" || data.cod === 404) { showError("🔍 City not found! Check spelling."); return; }
    if (!res.ok) { showError("⚠️ API error. Try again."); return; }
    await fetchAll(data);
  } catch { showError("🌐 Network error. Check your connection."); }
}

async function fetchByCoords(lat, lon) {
  showLoader();
  try {
    const res = await fetch(`https://api.openweathermap.org/data/2.5/weather?lat=${lat}&lon=${lon}&appid=${API_KEY}&units=metric`);
    const data = await res.json();
    if (!res.ok) { showError("⚠️ Couldn't get weather for your location."); return; }
    await fetchAll(data);
  } catch { showError("🌐 Network error. Check your connection."); }
}

async function fetchAll(wData) {
  const { lat, lon } = wData.coord;
  const [fcRes, aqiRes] = await Promise.all([
    fetch(`https://api.openweathermap.org/data/2.5/forecast?lat=${lat}&lon=${lon}&appid=${API_KEY}&units=metric`),
    fetch(`https://api.openweathermap.org/data/2.5/air_pollution?lat=${lat}&lon=${lon}&appid=${API_KEY}`)
  ]);
  lastWeather  = wData;
  lastForecast = fcRes.ok  ? await fcRes.json()  : null;
  lastAqi      = aqiRes.ok ? await aqiRes.json() : null;
  displayWeather(lastWeather, lastForecast, lastAqi);
}

/* ── DISPLAY ── */
function displayWeather(w, fc, aqi) {
  const icon  = w.weather[0].icon;
  const emoji = ICON_MAP[icon] || "🌡️";
  const main  = w.weather[0].main;

  /* Background — gradient always works (even file://), image only on https */
  const GRAD_MAP = {
    Clear:"linear-gradient(135deg,#1a6a8a,#0f3460)",
    Clouds:"linear-gradient(135deg,#3a4a5a,#1a2a3a)",
    Rain:"linear-gradient(135deg,#1a2a4a,#0a1a2a)",
    Drizzle:"linear-gradient(135deg,#2a3a5a,#1a2a3a)",
    Thunderstorm:"linear-gradient(135deg,#1a1a2a,#0a0a1a)",
    Snow:"linear-gradient(135deg,#3a4a6a,#6a8aaa)",
    Mist:"linear-gradient(135deg,#3a4a4a,#1a2a2a)",
    Fog:"linear-gradient(135deg,#3a4a4a,#1a2a2a)",
    Haze:"linear-gradient(135deg,#4a3a2a,#2a1a0a)"
  };
  const grad = GRAD_MAP[main] || GRAD_MAP.Clear;
  document.body.style.background = grad + " fixed";
  document.body.style.backgroundSize = "cover";
  const isSecurePage = location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  if (isSecurePage) {
    const bg = BG_MAP[main] || BG_MAP.Clear;
    const img = new Image();
    img.onload = () => { document.body.style.background = `url('${bg}?auto=format&fit=crop&w=1920&q=80') no-repeat center center/cover fixed`; };
    img.src = `${bg}?w=1920`;
  }

  /* Helpers */
  const fmtTime = unix => new Date(unix * 1000).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'});
  const windDir = deg => ["N","NE","E","SE","S","SW","W","NW"][Math.round(deg/45)%8];
  const clouds  = w.clouds?.all ?? 0;
  const vis     = w.visibility ? (w.visibility/1000).toFixed(1)+" km" : "N/A";

  /* UV estimate */
  const uvEst   = Math.max(1, Math.round((1 - clouds/100) * 9));
  const uvLabel = v => v<=2?"Low":v<=5?"Moderate":v<=7?"High":v<=10?"Very High":"Extreme";
  const uvColor = v => v<=2?"#4caf50":v<=5?"#ffeb3b":v<=7?"#ff9800":v<=10?"#f44336":"#9c27b0";

  /* AQI */
  let aqiHTML = "";
  if (aqi?.list?.[0]) {
    const q = aqi.list[0].main.aqi;
    const labels = ["","Good","Fair","Moderate","Poor","Very Poor"];
    const colors = ["","#4caf50","#8bc34a","#ffeb3b","#ff9800","#f44336"];
    const emojis = ["","🌿","🙂","😐","😷","☠️"];
    aqiHTML = `<div class="stat-card">
      <span class="stat-emoji">${emojis[q]||"💨"}</span>
      <span class="stat-label">Air Quality</span>
      <span class="stat-value" style="font-size:.95rem">${labels[q]||"N/A"}</span>
      <div class="bar-wrap"><div class="bar-fill" style="width:${(q/5)*100}%;background:${colors[q]}"></div></div>
    </div>`;
  }

  /* Hourly */
  let hourlyHTML = "";
  if (fc?.list) {
    hourlyHTML = fc.list.slice(0, 8).map((item, i) => {
      const h    = new Date(item.dt * 1000).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'});
      const rain = item.pop ? `💧${Math.round(item.pop*100)}%` : "";
      return `<div class="hr-card${i===0?' now':''}">
        <div class="hr-time">${i===0?'Now':h}</div>
        <div class="hr-icon">${ICON_MAP[item.weather[0].icon]||"🌡️"}</div>
        <div class="hr-tmp">${toDisplay(item.main.temp)}${unitSym()}</div>
        ${rain?`<div class="hr-rain">${rain}</div>`:''}
      </div>`;
    }).join("");
  }

  /* 5-day */
  let forecastHTML = "";
  if (fc?.list) {
    const dayNames = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
    const days = {};
    fc.list.forEach(item => {
      const d   = new Date(item.dt * 1000);
      const key = d.toDateString();
      if (!days[key]) days[key] = { day: dayNames[d.getDay()], min: 99, max: -99, icon: item.weather[0].icon };
      if (item.main.temp_min < days[key].min) days[key].min = item.main.temp_min;
      if (item.main.temp_max > days[key].max) days[key].max = item.main.temp_max;
    });
    forecastHTML = Object.entries(days)
      .filter(([k]) => k !== new Date().toDateString())
      .slice(0, 5)
      .map(([,d]) => `<div class="fc-card">
        <div class="fc-day">${d.day}</div>
        <div class="fc-icon">${ICON_MAP[d.icon]||"🌡️"}</div>
        <div class="fc-hi">${toDisplay(d.max)}${unitSym()}</div>
        <div class="fc-lo">${toDisplay(d.min)}${unitSym()}</div>
      </div>`).join("");
  }

  document.getElementById("weatherResult").innerHTML = `
    <div class="weather-main">

      <!-- ═══ LEFT COL: Main weather info ═══ -->
      <div class="left-col">

        <div class="city-pill">
          <span class="cpill">📍 ${w.name}, ${w.sys.country}</span>
          ${isMyLocation ? '<span class="local-badge">📡 My Location</span>' : ''}
        </div>

        <div class="main-icon-blob">${emoji}</div>

        <div class="temp-big">${toDisplay(w.main.temp)}<sup>${unitSym()}</sup></div>

        <div class="desc-pill">✨ ${w.weather[0].description}</div>
        <div class="feels-row">
          Feels like ${toDisplay(w.main.feels_like)}${unitSym()}
          &nbsp;·&nbsp;
          ${toDisplay(w.main.temp_min)}${unitSym()} / ${toDisplay(w.main.temp_max)}${unitSym()}
        </div>

        <div class="sun-row">
          <div class="sun-item">
            <span class="sun-icon">🌅</span>
            <div class="sun-time">${fmtTime(w.sys.sunrise)}</div>
            <div class="sun-label">Sunrise</div>
          </div>
          <div class="sun-div">·····</div>
          <div class="sun-item">
            <span class="sun-icon">🌇</span>
            <div class="sun-time">${fmtTime(w.sys.sunset)}</div>
            <div class="sun-label">Sunset</div>
          </div>
        </div>

      </div>

      <!-- ═══ RIGHT COL: Stats / details ═══ -->
      <div class="right-col">

        <div class="stats-grid">
          <div class="stat-card">
            <span class="stat-emoji">💧</span>
            <span class="stat-label">Humidity</span>
            <span class="stat-value">${w.main.humidity}%</span>
            <div class="bar-wrap"><div class="bar-fill" style="width:${w.main.humidity}%;background:linear-gradient(90deg,#4facfe,#00f2fe)"></div></div>
          </div>
          <div class="stat-card">
            <span class="stat-emoji">💨</span>
            <span class="stat-label">Wind</span>
            <span class="stat-value">${(w.wind.speed*3.6).toFixed(1)}<span style="font-size:10px"> km/h</span></span>
            <span class="stat-sub">${windDir(w.wind.deg||0)}</span>
          </div>
          <div class="stat-card">
            <span class="stat-emoji">🌡️</span>
            <span class="stat-label">Pressure</span>
            <span class="stat-value">${w.main.pressure}<span style="font-size:10px"> hPa</span></span>
          </div>
          <div class="stat-card">
            <span class="stat-emoji">👁️</span>
            <span class="stat-label">Visibility</span>
            <span class="stat-value">${vis}</span>
          </div>
          <div class="stat-card">
            <span class="stat-emoji">☀️</span>
            <span class="stat-label">UV Index ~</span>
            <span class="stat-value">${uvEst} <span style="font-size:10px;color:${uvColor(uvEst)}">${uvLabel(uvEst)}</span></span>
            <div class="bar-wrap"><div class="bar-fill" style="width:${(uvEst/11)*100}%;background:${uvColor(uvEst)}"></div></div>
          </div>
          <div class="stat-card">
            <span class="stat-emoji">☁️</span>
            <span class="stat-label">Cloud Cover</span>
            <span class="stat-value">${clouds}%</span>
            <div class="bar-wrap"><div class="bar-fill" style="width:${clouds}%;background:rgba(255,255,255,0.7)"></div></div>
          </div>
          ${aqiHTML}
        </div>

      </div>

      <!-- ═══ FULL WIDTH: Hourly + Forecast ═══ -->
      ${hourlyHTML ? `
        <div class="full-row">
          <div class="sec-title">⏰ Hourly</div>
          <div class="hourly-scroll">${hourlyHTML}</div>
        </div>` : ""}

      ${forecastHTML ? `
        <div class="full-row">
          <div class="sec-title">📅 5-Day Forecast</div>
          <div class="forecast-scroll">${forecastHTML}</div>
        </div>` : ""}

    </div>`;
}

/* ── UI STATES ── */
function showLoader() {
  document.getElementById("weatherResult").innerHTML = `
    <div class="loader">
      <div class="loader-ring"></div>
      <p>Fetching weather <span class="dot"></span><span class="dot"></span><span class="dot"></span></p>
    </div>`;
}

function showError(msg) {
  document.getElementById("weatherResult").innerHTML = `
    <div class="error-msg">
      <div class="error-blob">😵</div>
      <p>${msg}</p>
      <button class="retry-btn" onclick="document.querySelector('.welcome-blob') && (document.getElementById('weatherResult').innerHTML = '')">Try Again</button>
    </div>`;
}

/* ── ENTER KEY ── */
document.getElementById("cityInput").addEventListener("keydown", e => {
  if (e.key === "Enter") getWeather();
});