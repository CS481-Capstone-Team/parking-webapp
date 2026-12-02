//else

import {
  searchEstablishments, getEstablishmentPools
 } from "../api.js";

// Get HTML elements
const searchInput = document.getElementById("establishment-search");
const searchResults = document.getElementById("search-results");
const searchMessage = document.getElementById("search-message");

const parkingSection = document.getElementById("parking-section");
const establishmentName = document.getElementById("establishment-name");
const parkingLots = document.getElementById("parking-lots");
const parkingMessage = document.getElementById("parking-message");

// Store the selected establishment
let selectedEstablishment = null;

// Timer for automatic updates
let refreshTimer = null;

// Prevent older search responses from replacing newer results
let searchNumber = 0;


// ======================================
// G-01: Search establishments
// ======================================

searchInput.addEventListener("input", async () => {

  const name = searchInput.value.trim();
  const currentSearch = ++searchNumber;

  // Clear previous results
  searchResults.replaceChildren();
  searchMessage.textContent = "";

  // Clear previous selection
  selectedEstablishment = null;
  clearInterval(refreshTimer);

  parkingSection.hidden = true;

  if (name === "") {
    return;
  }

  searchMessage.textContent = "Searching...";

  try {

    const establishments = await searchEstablishments(name);

    // Ignore outdated responses
    if (currentSearch !== searchNumber) return;

    searchMessage.textContent = "";

    if (establishments.length === 0) {
      searchMessage.textContent = "No establishments found.";
      return;
    }

    // Display matching establishments
    establishments.forEach(establishment => {

      const button = document.createElement("button");

      button.textContent = establishment.name;

      button.addEventListener("click", () => {
        selectEstablishment(establishment);
      });

      searchResults.appendChild(button);

    });

  } catch (error) {

    if (currentSearch === searchNumber) {
      searchMessage.textContent = error.message;
    }

  }

});


// ======================================
// Select an establishment
// ======================================

async function selectEstablishment(establishment) {

  selectedEstablishment = establishment;

  searchInput.value = establishment.name;

  searchResults.replaceChildren();
  searchMessage.textContent = "";

  establishmentName.textContent = establishment.name;

  parkingSection.hidden = false;

  // Stop previous automatic updates
  clearInterval(refreshTimer);

  // Load parking lots immediately
  await loadParkingLots(establishment.id);

  // Refresh every 5 seconds
  if (selectedEstablishment === establishment) {
    refreshTimer = setInterval(() => {
      loadParkingLots(establishment.id);
    }, 5000);
  }

}


// ======================================
// G-02 and G-03: Display public parking lots
// ======================================

async function loadParkingLots(establishmentId) {

  // Do not display data for an establishment
  // that is no longer selected.
  if (!selectedEstablishment || selectedEstablishment.id !== establishmentId) {
    return;
  }

  try {

    const pools = await getEstablishmentPools(establishmentId);

    // Check selection again after the API request
    if (!selectedEstablishment || selectedEstablishment.id !== establishmentId) {
      return;
    }

    parkingLots.replaceChildren();
    parkingMessage.textContent = "";

    if (pools.length === 0) {
      parkingMessage.textContent = "No public parking lots found.";
      return;
    }

    // Display each public parking lot
    pools.forEach(pool => {

      const card = document.createElement("div");

      const name = document.createElement("h3");
      name.textContent = pool.name;

      // Keep availability between 0 and capacity
      const capacity = Math.max(0, Number(pool.capacity) || 0);

      const available = Math.min(
        capacity,
        Math.max(0, Number(pool.available) || 0)
      );

      const availability = document.createElement("p");

      availability.textContent =
        `${available} of ${capacity} available`;

      card.appendChild(name);
      card.appendChild(availability);

      // G-04: Display Full when availability is zero
      const status = document.createElement("p");

      // Display "Full" when availability is zero, otherwise "Available"

       if (available === 0) {
          status.textContent = "Full";
          status.className = "status full";
          } else {
        status.textContent = "Available";
        status.className = "status available";
       }

      card.appendChild(status);

      parkingLots.appendChild(card);

    });

  } catch (error) {

    if (selectedEstablishment && selectedEstablishment.id === establishmentId) {
      parkingMessage.textContent = "Error loading parking lots: " + error.message;
    }

  }

}
