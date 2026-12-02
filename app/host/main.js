import { getSensors, getEvents, getPools, createPool, updatePool, deletePool, setPoolCount } from "../api.js";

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
      pool.sensors.map((s) => `${s.sensorId} (${s.role})`).join(", "),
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

showTables();

// ---------- Events ----------

const eventRows = document.getElementById("event-rows");

// Fills the events table, newest first. Only runs on page load and when Refresh is clicked.
async function showEvents() {
  const events = await getEvents();
  events.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
  eventRows.replaceChildren(...events.map((event) => makeRow([
    new Date(event.timestamp).toLocaleString(),
    event.sensorId,
    event.direction,
    event.speed,
  ])));
}

showEvents();

document.getElementById("refresh-events").addEventListener("click", showEvents);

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

// A pool needs at least one ticked "in" sensor and one ticked "out" sensor.
function updateSaveButton() {
  const roles = [...poolModalSensors.querySelectorAll("li")]
    .filter((item) => item.querySelector("input[type=checkbox]").checked)
    .map((item) => item.querySelector("select").value);
  savePoolButton.disabled = !(roles.includes("in") && roles.includes("out"));
}

// One row per sensor: a checkbox, and an in/out dropdown shown only when ticked.
// current is the sensor's place in the pool being edited, if it has one.
function makeSensorItem(sensor, current) {
  const item = document.createElement("li");
  const label = document.createElement("label");
  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.value = sensor.id;
  checkbox.checked = Boolean(current);
  label.append(checkbox, sensor.id);

  const role = document.createElement("select");
  for (const value of ["in", "out"]) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = value;
    role.append(option);
  }
  if (current) role.value = current.role;
  role.hidden = !checkbox.checked;

  checkbox.addEventListener("change", () => {
    role.hidden = !checkbox.checked;
    updateSaveButton();
  });
  role.addEventListener("change", updateSaveButton);

  item.append(label, role);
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
      role: item.querySelector("select").value,
    }))
    .filter(({ checkbox }) => checkbox.checked)
    .map(({ checkbox, role }) => ({ sensorId: checkbox.value, role }));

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
