import { getSensors, getPools, createPool } from "../api.js";

const sensorRows = document.getElementById("sensor-rows");

// Fills the sensor table. The API only gives a poolId, so pool names come from getPools.
async function showSensors() {
  const [sensors, pools] = await Promise.all([getSensors(), getPools()]);
  const poolNames = new Map(pools.map((pool) => [pool.id, pool.name]));

  const rows = sensors.map((sensor) => {
    const row = document.createElement("tr");
    const cells = [
      sensor.id,
      sensor.online ? "Online" : "Offline",
      `${sensor.battery}%`,
      poolNames.get(sensor.poolId) ?? "None",
    ];
    for (const text of cells) {
      const cell = document.createElement("td");
      cell.textContent = text;
      row.append(cell);
    }
    return row;
  });

  sensorRows.replaceChildren(...rows);
}

showSensors();

// ---------- New pool modal ----------

const poolModal = document.getElementById("pool-modal");
const poolModalSensors = document.getElementById("pool-modal-sensors");
const makePoolButton = document.getElementById("make-pool");
const poolNameInput = document.getElementById("pool-name");
const poolCapacityInput = document.getElementById("pool-capacity");
const poolModalError = document.getElementById("pool-modal-error");

// A pool needs at least one ticked "in" sensor and one ticked "out" sensor.
function updateMakePoolButton() {
  const roles = [...poolModalSensors.querySelectorAll("li")]
    .filter((item) => item.querySelector("input[type=checkbox]").checked)
    .map((item) => item.querySelector("select").value);
  makePoolButton.disabled = !(roles.includes("in") && roles.includes("out"));
}

// Opens the modal and lists every sensor.
document.getElementById("add-pool").addEventListener("click", async () => {
  poolModalSensors.replaceChildren();
  poolNameInput.value = "";
  poolCapacityInput.value = "";
  poolModalError.textContent = "";
  makePoolButton.disabled = true;
  poolModal.showModal();

  const sensors = await getSensors();
  const items = sensors.map((sensor) => {
    const item = document.createElement("li");
    const label = document.createElement("label");
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.value = sensor.id;
    label.append(checkbox, sensor.id);

    // In or out. Only shown when the sensor is ticked.
    const role = document.createElement("select");
    for (const value of ["in", "out"]) {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = value;
      role.append(option);
    }
    role.hidden = true;
    checkbox.addEventListener("change", () => {
      role.hidden = !checkbox.checked;
      updateMakePoolButton();
    });
    role.addEventListener("change", updateMakePoolButton);

    item.append(label, role);
    return item;
  });
  poolModalSensors.replaceChildren(...items);
});

document.getElementById("close-pool-modal").addEventListener("click", () => {
  poolModal.close();
});

// Sends the new pool to the server. On success, closes the modal and refreshes the sensor table.
// On failure, shows the server's message (e.g. "Pool needs a name.").
makePoolButton.addEventListener("click", async () => {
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
  };

  makePoolButton.disabled = true;
  poolModalError.textContent = "";
  try {
    await createPool(pool);
    poolModal.close();
    showSensors();
  } catch (err) {
    poolModalError.textContent = err.message;
    makePoolButton.disabled = false;
  }
});
