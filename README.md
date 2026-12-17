# Bimini Crossing Windows

A one-page forecast that shows which days look good for a boat crossing between Miami and Bimini.

- Wind and waves come from [Open-Meteo](https://open-meteo.com/) at four points along the route.
- Small craft advisories and warnings come from the [NWS](https://www.weather.gov/mfl/marine) marine zones AMZ651 and AMZ671.
- Each day checks 7 AM to 4 PM and uses the worst of the four points for each hour.
- Limits for a 35 ft and a 25 ft boat live in `CONFIG` in `crossing.js`.

Open `index.html` in a browser, or visit the GitHub Pages site. Run `node test.js` to check the math against live data.

This is a planning aid. Always check the latest NWS marine forecast before you leave.
