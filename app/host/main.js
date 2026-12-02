import { getSensors, getEvents, getPools, createPool, updatePool, deletePool, setPoolCount } from "../api.js";
import Chart from "chart.js/auto";

const sensorRows = document.getElementById("sensor-rows");
const poolRows = document.getElementById("pool-rows");

// Makes a table row with one cell per text.
function makeRow(cells) {
  const row = document.createElement("tr");
  for (const text of cells) {
    const cell = document.createElement("td");
    cell.textContent = text;
    row.append(cell);
  }
  return row;
}

// Fills the sensor and pool tables. The sensor API only gives a poolId, so pool names come from getPools.
async function showTables() {
  const [sensors, pools] = await Promise.all([getSensors(), getPools()]);
  const poolNames = new Map(pools.map((pool) => [pool.id, pool.name]));

  sensorRows.replaceChildren(...sensors.map((sensor) => makeRow([
    sensor.id,
    sensor.online ? "Online" : "Offline",
    `${sensor.battery}%`,
    poolNames.get(sensor.poolId) ?? "None",
  ])));

  poolRows.replaceChildren(...pools.map((pool) => {
    const row = makeRow([
      pool.name,
      `${pool.count} / ${pool.capacity}`,
      pool.sensors.map((s) => (s.flipped ? `${s.sensorId} (flipped)` : s.sensorId)).join(", "),
      pool.isPublic ? "Yes" : "No",
    ]);

    const editButton = document.createElement("button");
    editButton.className = "small-button";
    editButton.textContent = "Edit";
    editButton.addEventListener("click", () => openPoolModal(pool));
    const countButton = document.createElement("button");
    countButton.className = "small-button";
    countButton.textContent = "Override count";
    countButton.addEventListener("click", () => openCountModal(pool));

    const cell = document.createElement("td");
    cell.className = "row-buttons";
    cell.append(editButton, countButton);
    row.append(cell);
    return row;
  }));
}

// Live: load now, then again every 5 seconds (same as the Guest page).
showTables();
setInterval(showTables, 5000);

// ---------- Events ----------

const eventRows = document.getElementById("event-rows");
const eventsFromInput = document.getElementById("events-from");
const eventsToInput = document.getElementById("events-to");
const eventsChartMessage = document.getElementById("events-chart-message");

const HOUR_MS = 60 * 60 * 1000;
const MAX_HOURS = 31 * 24; // Longer ranges have too many bars to read.

// Every event from the last load. The chart reads from this when the range changes.
let allEvents = [];
let eventsChart = null;

// sensorId -> flipped, for sensors in a pool, from the last load.
let sensorFlips = new Map();

// "AB" counts as in, "BA" as out, the other way round if the sensor is flipped in its pool.
function isIn(event) {
  return (event.direction === "AB") !== (sensorFlips.get(event.sensorId) ?? false);
}

// Start of the hour a date is in, in local time.
function startOfHour(date) {
  const hour = new Date(date);
  hour.setMinutes(0, 0, 0);
  return hour;
}

// A date as a datetime-local input value, e.g. "2026-11-19T17:00".
function toInputValue(date) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:00`;
}

// Draws cars in and out per hour, from the From hour up to the To hour.
function showEventsChart() {
  const from = startOfHour(new Date(eventsFromInput.value));
  const to = startOfHour(new Date(eventsToInput.value));
  const hours = (to - from) / HOUR_MS;

  let problem = null;
  if (isNaN(hours)) problem = "Pick a From and To time.";
  else if (hours <= 0) problem = "From must be before To.";
  else if (hours > MAX_HOURS) problem = "Pick a range of 31 days or less.";
  eventsChartMessage.textContent = problem ?? "";
  if (problem) {
    eventsChart?.destroy();
    eventsChart = null;
    return;
  }

  // One slot per hour, then count each event into its hour.
  const ins = new Array(hours).fill(0);
  const outs = new Array(hours).fill(0);
  for (const event of allEvents) {
    const slot = Math.floor((new Date(event.timestamp) - from) / HOUR_MS);
    if (slot < 0 || slot >= hours) continue;
    if (isIn(event)) ins[slot]++;
    else outs[slot]++;
  }

  const oneDay = hours <= 24;
  const labels = ins.map((_, i) => {
    const hour = new Date(from.getTime() + i * HOUR_MS);
    return oneDay
      ? hour.toLocaleTimeString([], { hour: "numeric" })
      : hour.toLocaleString([], { month: "short", day: "numeric", hour: "numeric" });
  });

  const data = {
    labels,
    datasets: [
      { label: "In", data: ins, backgroundColor: "#2a78d6", borderRadius: 4 },
      { label: "Out", data: outs, backgroundColor: "#eb6834", borderRadius: 4 },
    ],
  };

  if (eventsChart) {
    eventsChart.data = data;
    eventsChart.update();
    return;
  }

  eventsChart = new Chart(document.getElementById("events-chart"), {
    type: "bar",
    data,
    options: {
      maintainAspectRatio: false,
      // Hovering anywhere over an hour shows both its bars.
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: { position: "top", align: "end", labels: { color: "#334155", usePointStyle: true, pointStyle: "rectRounded" } },
      },
      scales: {
        x: { grid: { display: false }, ticks: { color: "#64748B", maxRotation: 0, autoSkip: true } },
        y: { beginAtZero: true, grid: { color: "#E2E8F0" }, border: { display: false }, ticks: { color: "#64748B", precision: 0 } },
      },
    },
  });
}

// Loads every event, then fills the table (newest first) and the chart.
// Only runs on page load and when Refresh is clicked.
async function showEvents() {
  const [events, pools] = await Promise.all([getEvents(), getPools()]);
  allEvents = events;
  sensorFlips = new Map(pools.flatMap((pool) => pool.sensors.map((s) => [s.sensorId, s.flipped])));
  allEvents.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

  eventRows.replaceChildren(...allEvents.map((event) => makeRow([
    new Date(event.timestamp).toLocaleString(),
    event.sensorId,
    // e.g. "AB (in)". Sensors in no pool only show AB or BA.
    sensorFlips.has(event.sensorId) ? `${event.direction} (${isIn(event) ? "in" : "out"})` : event.direction,
    event.speed,
  ])));

  // First load: show the 24 hours up to the newest event.
  if (!eventsFromInput.value || !eventsToInput.value) {
    const newest = allEvents.length > 0 ? new Date(allEvents[0].timestamp) : new Date();
    const to = new Date(startOfHour(newest).getTime() + HOUR_MS);
    eventsToInput.value = toInputValue(to);
    eventsFromInput.value = toInputValue(new Date(to.getTime() - 24 * HOUR_MS));
  }
  showEventsChart();
}

showEvents();

document.getElementById("refresh-events").addEventListener("click", showEvents);
eventsFromInput.addEventListener("change", showEventsChart);
eventsToInput.addEventListener("change", showEventsChart);

// ---------- Pool modal (new and edit) ----------

const poolModal = document.getElementById("pool-modal");
const poolModalTitle = document.getElementById("pool-modal-title");
const poolModalSensors = document.getElementById("pool-modal-sensors");
const poolNameInput = document.getElementById("pool-name");
const poolCapacityInput = document.getElementById("pool-capacity");
const poolPublicInput = document.getElementById("pool-public");
const poolModalError = document.getElementById("pool-modal-error");
const savePoolButton = document.getElementById("save-pool");
const deletePoolButton = document.getElementById("delete-pool");

// The pool being edited, or null when making a new one.
let editingPool = null;

// A pool needs at least one ticked sensor.
function updateSaveButton() {
  savePoolButton.disabled = !poolModalSensors.querySelector("input[type=checkbox]:checked");
}

// One row per sensor: a checkbox, and a Normal/Flipped button shown only when ticked.
// Normal: AB (A then B) counts as in. Flipped: BA counts as in.
// current is the sensor's place in the pool being edited, if it has one.
function makeSensorItem(sensor, current) {
  const item = document.createElement("li");
  const label = document.createElement("label");
  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.value = sensor.id;
  checkbox.checked = Boolean(current);
  label.append(checkbox, sensor.id);

  const flip = document.createElement("button");
  flip.type = "button";
  flip.className = "small-button flip-button";
  function setFlipped(flipped) {
    flip.dataset.flipped = flipped;
    flip.textContent = flipped ? "Flipped ⇄" : "Normal ⇄";
  }
  setFlipped(current?.flipped ?? false);
  flip.hidden = !checkbox.checked;

  checkbox.addEventListener("change", () => {
    flip.hidden = !checkbox.checked;
    updateSaveButton();
  });
  flip.addEventListener("click", () => setFlipped(flip.dataset.flipped !== "true"));

  item.append(label, flip);
  return item;
}

// Opens the modal empty for a new pool, or filled in from pool to edit it.
async function openPoolModal(pool = null) {
  editingPool = pool;
  poolModalTitle.textContent = pool ? "Edit pool" : "New pool";
  savePoolButton.textContent = pool ? "Save" : "Make pool";
  deletePoolButton.hidden = !pool;

  poolNameInput.value = pool ? pool.name : "";
  poolCapacityInput.value = pool ? pool.capacity : "";
  poolPublicInput.checked = pool ? pool.isPublic : false;
  poolModalError.textContent = "";
  poolModalSensors.replaceChildren();
  savePoolButton.disabled = true;
  poolModal.showModal();

  const sensors = await getSensors();
  const members = pool ? pool.sensors : [];
  poolModalSensors.replaceChildren(...sensors.map((sensor) =>
    makeSensorItem(sensor, members.find((s) => s.sensorId === sensor.id))
  ));
  updateSaveButton();
}

document.getElementById("add-pool").addEventListener("click", () => openPoolModal());

document.getElementById("close-pool-modal").addEventListener("click", () => {
  poolModal.close();
});

// Makes or edits the pool on the server. On success, closes the modal and refreshes both tables.
// On failure, shows the server's message (e.g. "Pool needs a name.").
savePoolButton.addEventListener("click", async () => {
  const sensors = [...poolModalSensors.querySelectorAll("li")]
    .map((item) => ({
      checkbox: item.querySelector("input[type=checkbox]"),
      flipped: item.querySelector(".flip-button").dataset.flipped === "true",
    }))
    .filter(({ checkbox }) => checkbox.checked)
    .map(({ checkbox, flipped }) => ({ sensorId: checkbox.value, flipped }));

  const pool = {
    name: poolNameInput.value,
    capacity: Number(poolCapacityInput.value),
    sensors,
    isPublic: poolPublicInput.checked,
  };

  savePoolButton.disabled = true;
  poolModalError.textContent = "";
  try {
    if (editingPool) {
      await updatePool(editingPool.id, pool);
    } else {
      await createPool(pool);
    }
    poolModal.close();
    showTables();
  } catch (err) {
    poolModalError.textContent = err.message;
    savePoolButton.disabled = false;
  }
});

deletePoolButton.addEventListener("click", async () => {
  if (!confirm(`Delete ${editingPool.name}?`)) return;

  poolModalError.textContent = "";
  try {
    await deletePool(editingPool.id);
    poolModal.close();
    showTables();
  } catch (err) {
    poolModalError.textContent = err.message;
  }
});

// ---------- Override count modal ----------

const countModal = document.getElementById("count-modal");
const countModalTitle = document.getElementById("count-modal-title");
const countInput = document.getElementById("count-input");
const countModalError = document.getElementById("count-modal-error");
const saveCountButton = document.getElementById("save-count");

// The pool whose count is being set.
let countPool = null;

// Only a whole number of 0 or more. The server accepts negatives, so the page stops them.
function readCount() {
  const value = countInput.value.trim();
  if (!/^\d+$/.test(value)) return null;
  return Number(value);
}

function openCountModal(pool) {
  countPool = pool;
  countModalTitle.textContent = `Override count: ${pool.name}`;
  countInput.value = Math.max(pool.count, 0);
  countModalError.textContent = "";
  saveCountButton.disabled = readCount() === null;
  countModal.showModal();
  countInput.select();
}

countInput.addEventListener("input", () => {
  saveCountButton.disabled = readCount() === null;
});

document.getElementById("close-count-modal").addEventListener("click", () => {
  countModal.close();
});

saveCountButton.addEventListener("click", async () => {
  const count = readCount();
  if (count === null) return;

  saveCountButton.disabled = true;
  countModalError.textContent = "";
  try {
    await setPoolCount(countPool.id, count);
    countModal.close();
    showTables();
  } catch (err) {
    countModalError.textContent = err.message;
    saveCountButton.disabled = false;
  }
});
