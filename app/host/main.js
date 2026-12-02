import { getSensors, getPools } from "../api.js";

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

// Opens the modal and lists every sensor.
document.getElementById("add-pool").addEventListener("click", async () => {
  poolModalSensors.replaceChildren();
  document.getElementById("pool-name").value = "";
  poolModal.showModal();

  const sensors = await getSensors();
  const items = sensors.map((sensor) => {
    const item = document.createElement("li");
    item.textContent = sensor.id;
    return item;
  });
  poolModalSensors.replaceChildren(...items);
});

document.getElementById("close-pool-modal").addEventListener("click", () => {
  poolModal.close();
});
