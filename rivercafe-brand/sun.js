/* Sunset time for the café, worked out on the phone (no internet service needed).
   Standard NOAA sunrise/sunset sum, good to about a minute. Change LAT / LON for another shop.
   SUN.sunset(date) gives minutes after midnight, Thailand time (UTC+7), for that calendar day. */
window.SUN = (() => {
  const LAT = 13.7462, LON = 100.4916, TZ = 7;        // Tha Tien pier, Bangkok
  const rad = Math.PI / 180;
  function sunset(y, m, d) {                          // m = 1..12
    const N = Math.floor(275 * m / 9) - Math.floor((m + 9) / 12) * (1 + Math.floor((y - 4 * Math.floor(y / 4) + 2) / 3)) + d - 30;
    const t = N + (18 - LON / 15) / 24;
    const M = 0.9856 * t - 3.289;
    let L = M + 1.916 * Math.sin(M * rad) + 0.020 * Math.sin(2 * M * rad) + 282.634;
    L = (L + 360) % 360;
    let RA = Math.atan(0.91764 * Math.tan(L * rad)) / rad;
    RA = (RA + 360) % 360;
    RA = (RA + Math.floor(L / 90) * 90 - Math.floor(RA / 90) * 90) / 15;
    const sinDec = 0.39782 * Math.sin(L * rad), cosDec = Math.cos(Math.asin(sinDec));
    const cosH = (Math.cos(90.833 * rad) - sinDec * Math.sin(LAT * rad)) / (cosDec * Math.cos(LAT * rad));
    const H = Math.acos(cosH) / rad / 15;
    const UT = ((H + RA - 0.06571 * t - 6.622 - LON / 15) % 24 + 24) % 24;
    return Math.round(((UT + TZ) % 24) * 60);
  }
  // Today's date in Thailand, whatever time zone the visitor's phone is on
  function thaiToday() {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false })
      .formatToParts(new Date()).map((x) => [x.type, x.value]));
    return { y: +p.year, m: +p.month, d: +p.day, min: (+p.hour % 24) * 60 + +p.minute };
  }
  const hhmm = (min) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
  return { sunset, thaiToday, hhmm };
})();
if (typeof module !== "undefined") module.exports = window.SUN;
