import { App } from "../app.js";

/**
 * Sends weapon data to the API via a POST request.
 * @param {Object} markerData - The data object to be sent to the API.
 * @returns {Promise<void>} A promise that resolves if the data is successfully sent, or logs an error if not.
 * @throws {Error} Logs details of any network or HTTP errors encountered during the request.
 */
export function sendMarkerData(markerData) {
    fetch(`${process.env.API_URL}/post/weapons`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "X-App-Version": App.version
        },
        body: JSON.stringify(markerData)
    }).then(response => {
        if (!response.ok) {
            console.debug("[API] HTTP error:", response.status);
        }
    }).catch(error => {
        console.debug("[API] Error sending marker data:", error);
    });
}

/**
 * Sends FOB marker data to the API via a POST request.
 * @param {Object} markerData - The data object to be sent to the API.
 * @returns {Promise<void>} A promise that resolves if the data is successfully sent, or logs an error if not.
 * @throws {Error} Logs details of any network or HTTP errors encountered during the request.
 */
export function sendFOBData(FOBData) {
    fetch(`${process.env.API_URL}/post/fobs`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "X-App-Version": App.version
        },
        body: JSON.stringify(FOBData)
    }).then(response => {
        if (!response.ok) {
            console.debug("[API] HTTP error:", response.status);
        }
    }).catch(error => {
        console.debug("[API] Error sending marker data:", error);
    });
}


/**
 * Sends target data to the API via a POST request.
 * @param {Object} targetData - The data object to be sent to the API.
 * @returns {Promise<void>} A promise that resolves if the data is successfully sent, or logs an error if not.
 */
export function sendTargetData(targetData) {
    fetch(`${process.env.API_URL}/post/targets`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "X-App-Version": App.version
        },
        body: JSON.stringify(targetData)
    })
        .then(response => {
            if (!response.ok) {
                console.debug("[API] HTTP error:", response.status);
            }
        })
        .catch(error => {
            console.debug("[API] Error sending target data:", error);
        });
}


/**
 * Checks the health of the API by sending a request to the `/health` endpoint.
 * @returns {Promise<void>} A promise that resolves if the API is healthy, or logs an error if not.
 * @throws Will log an error if the network request fails or if the API response is not OK.
 */
export const checkApiHealth = async () => {
    try {
        const response = await fetch(`${process.env.API_URL}/health`);
        if (response.ok) {
            const data = await response.json();
            if (data.status === "OK") {
                console.log(`Connected to ${process.env.API_URL}`);
                if (data.version) document.getElementById("settingsGameDataVersion").textContent = `Squad v${data.version}`;
                App.layerCounts = data.layers || {};
                App._renderMods();
                App.applyUrlIntent();
            }
        } else {
            console.error("Not connected to SquadCalc API");
            const el = document.getElementById("settingsGameDataVersion");
            el.textContent = "Disconnected from API";
            el.classList.add("error");
        }
    } catch (error) {
        console.error("[API] Not connected to SquadCalc API");
        console.debug("[API]", error);
        const el = document.getElementById("settingsGameDataVersion");
        el.textContent = "Disconnected from API";
        el.classList.add("error");
    }
};


/**
 * Fetches marker data for a specific map and weapon from the API.
 * @param {string} mapName - The name of the map to fetch marker data for.
 * @param {string} weapon - The weapon to filter the marker data by.
 * @returns {Promise<Object>} A promise that resolves with the fetched marker data in JSON format.
 * @throws {Error} Throws an error if the network request fails or the response is not OK.
 */
export async function fetchMarkersByMap(mapName, weapon) {
    const url = `${process.env.API_URL}/get/weapons?map=${encodeURIComponent(mapName)}&weapon=${encodeURIComponent(weapon)}`;

    try {

        const response = await fetch(url, {
            headers: { "X-App-Version": App.version },
        });
        
        if (!response.ok) { throw new Error("Network response was not ok"); }
        const data = await response.json();
        return data;

    } catch (error) {
        console.debug("[API] Error fetching marker data:", error);
        throw error;
    }
}


/**
 * xxxxxxxxxxxxxxxxxxxxxx
 * @param {string} mapName - The name of the map to fetch layers data for.
 * @param {string[]} [mods] - Mod keys to include modded layers for.
 * @returns {Promise<Object>} A promise that resolves with the fetched marker data in JSON format.
 * @throws {Error} Throws an error if the network request fails or the response is not OK.
 */
export async function fetchLayersByMap(mapName, mods = []) {
    let url = `${process.env.API_URL}/get/layers?map=${encodeURIComponent(mapName)}`;
    if (mods.length) url += `&mods=${mods.map(encodeURIComponent).join(";")}`;
    try {
        const response = await fetch(url, { headers: { "X-App-Version": App.version }, });
        if (!response.ok) { throw new Error("[API] Network response was not ok"); }
        const data = await response.json();
        return data;
    } catch (error) {
        console.debug("[API] Error fetching layers data:", error);
        throw error;
    }
}

let allLayersPromise = null;

/**
 * Fetch every map's layer list once (all mods included), shared by every caller
 * @returns {Promise<Object>} Layers keyed by lowercase map name: { [map]: [{ rawName, shortName, mod }] }
 */
export function fetchAllLayers() {
    allLayersPromise ??= fetch(`${process.env.API_URL}/get/layers/all`, { headers: { "X-App-Version": App.version } })
        .then((response) => {
            if (!response.ok) throw new Error("[API] Network response was not ok");
            return response.json();
        });
    return allLayersPromise;
}

/**
 * xxxxxxxxxxxxxxxxxxxxxx
 * @param {string} mapName - The name of the map to fetch layers data for.
 * @returns {Promise<Object>} A promise that resolves with the fetched marker data in JSON format.
 * @throws {Error} Throws an error if the network request fails or the response is not OK.
 */
export async function fetchLayerByName(layerName, options = {}) {
    const url = `${process.env.API_URL}/get/layer?name=${encodeURIComponent(layerName)}`;
    const { signal } = options; 
    try {
        const response = await fetch(url, {
            headers: { "X-App-Version": App.version },
            signal
        });
        if (!response.ok) { throw new Error("[API] Network response was not ok"); }
        const data = await response.json();
        return data;
    } catch (error) {
        console.debug("[API] Error fetching layers data:", error);
        throw error;
    }
}

/**
 * xxxxxxxxxxxxxxxxxxxxxx
 * @param {string} mapName - The name of the map to fetch layers data for.
 * @returns {Promise<Object>} A promise that resolves with the fetched marker data in JSON format.
 * @throws {Error} Throws an error if the network request fails or the response is not OK.
 */
export async function fetchUnitByName(unitName, options = {}) {
    const url = `${process.env.API_URL}/get/unit?name=${encodeURIComponent(unitName)}`;
    const { signal } = options;
    try {
        const response = await fetch(url, {
            headers: { "X-App-Version": App.version },
            signal
        });
        if (!response.ok) { throw new Error("Network response was not ok"); }
        const data = await response.json();
        return data;
    } catch (error) {
        console.debug("[API] Error fetching Unit data:", error);
        throw error;
    }
}