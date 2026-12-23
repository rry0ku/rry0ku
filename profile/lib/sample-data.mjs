function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function isoDateUTC(d) {
  return d.toISOString().slice(0, 10);
}

export function buildSampleGitHubData(username = "rry0ku") {
  const rng = mulberry32(0x7279306b);
  const anchor = new Date(Date.UTC(2026, 11, 23));
  const startDay = new Date(anchor);
  // Align start to Sunday 52 weeks back so the calendar covers 53 weeks cleanly.
  startDay.setUTCDate(startDay.getUTCDate() - 52 * 7 - startDay.getUTCDay());

  const weeks = [];
  let totalContributions = 0;
  let dayCursor = new Date(startDay);
  let dayIndex = 0;

  while (dayCursor <= anchor) {
    const days = [];
    for (let wd = 0; wd < 7 && dayCursor <= anchor; wd++) {
      let count = 0;
      // Deterministic longest streak window (24 consecutive active days) plus realistic weekly activity.
      if (dayIndex >= 218 && dayIndex <= 241) {
        count = 2 + Math.floor(rng() * 8);
      } else if (dayIndex >= 352) {
        count = 1 + Math.floor(rng() * 6);
      } else {
        const roll = rng();
        if (roll > 0.42) count = 1 + Math.floor(rng() * 4);
        if (roll > 0.86) count += 4 + Math.floor(rng() * 6);
      }

      const level = count === 0 ? 0 : count <= 2 ? 1 : count <= 5 ? 2 : count <= 8 ? 3 : 4;
      totalContributions += count;
      days.push({
        date: isoDateUTC(dayCursor),
        count,
        level,
        weekday: dayCursor.getUTCDay()
      });

      dayCursor.setUTCDate(dayCursor.getUTCDate() + 1);
      dayIndex++;
    }
    weeks.push({ days });
  }

  return {
    fetchedAt: null,
    username,
    isSample: true,
    stats: {
      commits: 642,
      prs: 38,
      issues: 19,
      stars: 96,
      repos: 40,
      followers: 21
    },
    languages: [
      { name: "Rust", size: 540000 },
      { name: "Kotlin", size: 190000 },
      { name: "TypeScript", size: 140000 },
      { name: "Lua", size: 80000 },
      { name: "Shell", size: 50000 }
    ],
    calendar: {
      totalContributions,
      weeks
    }
  };
}

export function computeStreaks(calendar) {
  const allDays = [];
  for (const week of calendar.weeks || []) {
    for (const day of week.days || []) {
      allDays.push(day);
    }
  }
  allDays.sort((a, b) => a.date.localeCompare(b.date));

  let longest = { count: 0, startDate: null, endDate: null, dates: new Set() };
  let runStart = null;
  let runDates = [];

  for (const day of allDays) {
    if (day.count > 0) {
      if (!runStart) runStart = day.date;
      runDates.push(day.date);
      if (runDates.length >= longest.count) {
        longest = {
          count: runDates.length,
          startDate: runStart,
          endDate: day.date,
          dates: new Set(runDates)
        };
      }
    } else {
      runStart = null;
      runDates = [];
    }
  }

  // Current streak counts backwards from today (or yesterday if today has 0 commits yet).
  let idx = allDays.length - 1;
  if (idx >= 0 && allDays[idx].count === 0) idx--;

  const currentDates = [];
  while (idx >= 0 && allDays[idx].count > 0) {
    currentDates.unshift(allDays[idx].date);
    idx--;
  }

  const current = {
    count: currentDates.length,
    startDate: currentDates[0] || null,
    endDate: currentDates[currentDates.length - 1] || null
  };

  return {
    allDays,
    firstDate: allDays[0]?.date || null,
    lastDate: allDays[allDays.length - 1]?.date || null,
    longest,
    current
  };
}
