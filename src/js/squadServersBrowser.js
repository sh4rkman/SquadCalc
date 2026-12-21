import i18next from "i18next";
import { App } from "../app.js";
import { MAPS } from "../data/maps.js";
import { serverBrowserTooltips } from "./tooltips.js";
import { triggerChange } from "./domUtils.js";
import Fuse from "fuse.js";

export default class SquadServersBrowser {

    constructor() {
        this.serversData = null;
        this.filteredData = null;
        this.syncInterval = null;
        this.selectedServer = null;
        this.selectedLayer = null;
        this.refreshInterval = 20; // seconds
        this.favorites = this.loadFavorites();
        this.showFavoritesOnly = localStorage.getItem("showFavoritesOnly") === "true";
    }

    init(){
        this.loadServersInfo();
    }


    /**
     * Syncs the selected server's state:
     * - Updates `selectedLayer` if the server's current map changes
     * - Switches map, layer, factions, and units to match the server
     */
    async syncWithServer(){
        if (!this.selectedServer) return;
        await this.getServers();
        if (!this.serversData) return;

        this.serversData.forEach(server => {
            if (server.id == this.selectedServer) {
                let playTime = this.toMinSec(server.attributes.details.squad_playTime);
                console.debug(`[SERVER] ${server.attributes.name} - ${server.attributes.details.map} - playtime : ${playTime}`);
                if (server.attributes.details.map != this.selectedLayer) {
                    console.debug(`[SERVER]   LAYER CHANGED FROM ${this.selectedLayer} to ${server.attributes.details.map}`);
                    this.selectedLayer = server.attributes.details.map;
                    this.switchLayer(
                        server.attributes.name,
                        server.mapName,
                        server.attributes.details.map,
                        server.team1FactionId || server.team1,
                        server.team2FactionId || server.team2,
                        server.unit1 || server.attributes.details.squad_teamOne,
                        server.unit2 || server.attributes.details.squad_teamTwo
                    );
                }
            }
        });
    }


    /**
     * Fetches the list of servers from the API and stores it in `this.serversData`.
     */
    async getServers() {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 10000);
        try {
            const response = await fetch(`${process.env.API_URL}/get/servers`, { signal: controller.signal });
            const data = await response.json();
            this.serversData = data.servers;

            // Initiate fuse index
            this.fuse = new Fuse(this.serversData, {
                includeScore: true,
                threshold: 0.3,
                distance: 100,
                //minMatchCharLength: 3,
                keys: ["attributes.name", "attributes.details.map"]
            });

        } catch (error) {
            console.error("Error fetching server data:", error);
        } finally {
            clearTimeout(timeout);
        }
    }


    /**
     * Initial Loads the server and renders the full servers table.
     */
    async loadServersInfo() {
        const serversList = document.getElementById("serversList");
        serversList.innerHTML = `
            <div class="loading-container">
                <div class="loading-spinner"></div>
                <p>${i18next.t("loadingServers", { ns: "common" })}</p>
            </div>
        `;
        await this.getServers();
        this.renderTable(this.serversData);

        // Trigger custom event
        document.dispatchEvent(new CustomEvent("servers:loaded"));
    }


    /**
     * Refreshes the server table:
     * - Shows a loading message
     * - Fetches the latest server data
     * - Applies the current search filter
     */
    async refreshRows() {
        const tbody = document.getElementById("serversTableBody");
        const searchInput = document.getElementById("serverSearch");
        tbody.innerHTML = `
            <tr>
                <td colspan="6" style="text-align: center; padding: 40px;">
                    <p>${i18next.t("loadingServers", { ns: "common" })}</p>
                </td>
            </tr>
        `;
        await this.getServers();
        this.filterServers(searchInput.value);
    }


    /**
     * Filters servers by name or map and updates the table.
     * Uses Fuse.js for fuzzy matching, so typos like "YEORIVKA" will match "YEHORIVKA".
     * @param {string} query
     */
    filterServers(query) {
        let data;
        if (!query.trim()) {
            data = this.serversData;
        } else if (this.fuse) {
            data = this.fuse.search(query).map(r => r.item);
        } else {
            data = this.serversData;
        }

        if (this.showFavoritesOnly) {
            data = (data || []).filter(s => this.isFavorite(s.id));
        }

        this.filteredData = data;
        this.renderRows(this.filteredData);
    }


    /**
     * Toggles the "favorites only" filter and re-renders the rows.
     */
    toggleFavoritesOnly() {
        this.showFavoritesOnly = !this.showFavoritesOnly;
        localStorage.setItem("showFavoritesOnly", this.showFavoritesOnly);
        const btn = document.getElementById("favoritesFilterBtn");
        if (btn) btn.classList.toggle("active", this.showFavoritesOnly);

        const searchInput = document.getElementById("serverSearch");
        this.filterServers(searchInput ? searchInput.value : "");
    }


    /**
     * Loads favorites from persistent storage.
     * @returns {Set} Set of favorite server IDs
     */
    loadFavorites() {
        try {
            const stored = localStorage.getItem("favoriteServers");
            return stored ? new Set(JSON.parse(stored)) : new Set();
        } catch (error) {
            console.warn("Could not load favorites:", error);
            return new Set();
        }
    }


    /**
     * Returns the star icon HTML for the favorite button.
     * @param {string|number} serverId
     * @returns {string}
     */
    getFavoriteStarHTML(serverId) {
        const isFav = this.isFavorite(serverId);
        return `
            <button class="favorite-btn ${isFav ? "favorited" : ""}" data-serverid="${serverId}">
                <svg class="star-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 640" width="20" height="20">
                    <path d="M341.5 45.1C337.4 37.1 329.1 32 320.1 32C311.1 32 302.8 37.1 298.7 45.1L225.1 189.3L65.2 214.7C56.3 216.1 48.9 222.4 46.1 231C43.3 239.6 45.6 249 51.9 255.4L166.3 369.9L141.1 529.8C139.7 538.7 143.4 547.7 150.7 553C158 558.3 167.6 559.1 175.7 555L320.1 481.6L464.4 555C472.4 559.1 482.1 558.3 489.4 553C496.7 547.7 500.4 538.8 499 529.8L473.7 369.9L588.1 255.4C594.5 249 596.7 239.6 593.9 231C591.1 222.4 583.8 216.1 574.8 214.7L415 189.3L341.5 45.1z"/>
                </svg>
            </button>
        `;
    }


    /**
     * Toggles a server as favorite and updates storage.
     * @param {string|number} serverId
     */
    toggleFavorite(serverId) {
        if (this.favorites.has(serverId)) {
            this.favorites.delete(serverId);
        } else {
            this.favorites.add(serverId);
        }
        this.saveFavorites();
        document.dispatchEvent(new CustomEvent("favorites:changed", { detail: { favorites: this.favorites, servers: this.serversData } }));
    }


    /**
     * Saves favorites to persistent storage.
     */
    saveFavorites() {
        try {
            localStorage.setItem("favoriteServers", JSON.stringify([...this.favorites]));
        } catch (error) {
            console.warn("Could not save favorites to localStorage:", error);
        }
    }


    /**
     * Handles favorite button clicks without triggering row selection.
     * @param {Event} event
     */
    handleFavoriteClick(event) {
        event.stopPropagation();
        const btn = event.target.closest(".favorite-btn");
        if (!btn) return;

        const serverId = btn.dataset.serverid;
        this.toggleFavorite(serverId);

        if (this.showFavoritesOnly) {
            const searchInput = document.getElementById("serverSearch");
            this.filterServers(searchInput ? searchInput.value : "");
            return;
        }

        // Update the button appearance
        btn.classList.toggle("favorited");
        const path = btn.querySelector(".star-icon path");
        const isFav = btn.classList.contains("favorited");
        path.setAttribute("fill", isFav ? "currentColor" : "none");
    }


    /**
     * Checks if a server is favorited.
     * @param {string|number} serverId
     * @returns {boolean}
     */
    isFavorite(serverId) {
        return this.favorites.has(serverId);
    }


    /**
     * Returns the HTML for the server's next layer (or "Map Voting" if unavailable).
     * @param {object} server
     * @returns {string}
     */
    getNextLayerHTML(server){
        if (server.attributes.details.squad_nextLayer) {
            return `
                <span class="nextMap" data-i18n="common:next">
                    ${i18next.t("next", { ns: "common" })}: ${server.attributes.details.squad_nextLayer}
                </span>
                `;
        } 
        return "<span class=\"nextMap\">Map Voting</span>";
    }


    /**
     * Returns the players HTML for a server.
     * @param {number|null} players
     * @param {number|null} maxPlayers
     * @returns {string}
     */
    getPlayersHTML(players, maxPlayers) {
        if (players != null && maxPlayers != null) {
            return `${players} / ${maxPlayers}`;
        } else {
            return "-";
        }
    }


    /**
     * Returns the flag icon HTML for a team
     * @param {string|null} team - raw factionID (e.g. "SU_USSF"), used as fallback and for alt text
     * @param {string|null} flagName - server's short faction name (e.g. "USSF") - flag images are keyed by this, not factionID
     * @param {string} label
     * @param {string|null} rawLayerName - server.attributes.details.map (e.g. "SU_Gorodok_Invasion_v3")
     * @returns {string}
     */
    getTeamHTML(team, flagName, label, rawLayerName) {
        if (team) {
            // SuperMod/SteelDivision/FBG reuse vanilla map names (mapName alone can't tell
            // them apart from vanilla), but their rawLayerName carries the mod prefix -
            // same convention as GC's own exclusive maps.
            let modFolder = "vanilla";
            if (rawLayerName?.startsWith("SU_")) modFolder = "supermod";
            else if (rawLayerName?.startsWith("SD_")) modFolder = "steeldivision";
            else if (rawLayerName?.startsWith("GC_")) modFolder = "galacticcontention";
            else if (rawLayerName?.startsWith("WZ_")) modFolder = "warzone";
            else if (rawLayerName?.startsWith("FBG_")) modFolder = "fbg";

            return `<img title="${label}" src="/img/flags/${modFolder}/${flagName || team}.webp" alt="${team}" class="flag-icon" onerror="this.onerror=null;this.src='/img/flags/unknown.webp';">`;
        } else {
            return `<img title="${label}" src="/img/flags/unknown.webp" alt="Unknown" class="flag-icon">`;
        }
    }


    /**
     * Renders table rows for the given servers list.
     * @param {Array} servers
     */
    renderRows(servers){
        const tbody = document.getElementById("serversTableBody");
        let rows = "";
        
        if (servers && servers.length > 0) {
            // Sort selected server to top
            const sortedServers = [...servers].sort((a, b) => {
                const aIsSelected = a.id == this.selectedServer ? 1 : 0;
                const bIsSelected = b.id == this.selectedServer ? 1 : 0;
                return bIsSelected - aIsSelected;
            });

            sortedServers.forEach(server => {
                const isSelected = server.id == this.selectedServer ? "selected" : "";
                const unavailable = (!server.team1 || !server.team2 || !server.mapName) ? "unavailable" : "";
                const favoriteStarHTML = this.getFavoriteStarHTML(server.id);
                const nextLayer = this.getNextLayerHTML(server);
                rows += `
                    <tr class="${isSelected} ${unavailable}" data-serverid="${server.id}">
                        <td class="favoriteCell">${favoriteStarHTML}</td>
                        <td title="${App.sanitize(server.attributes.name)}"><div class="server-name">${App.sanitize(server.attributes.name)}</div></td>
                        <td class="mapdata">
                            <span class="currentMap">${App.sanitize(server.attributes.details.map)}</span><br>
                            ${nextLayer}
                        </td>
                        <td>${this.getPlayersHTML(server.attributes.players, server.attributes.maxPlayers)}</td>
                        <td class="teamFlags">
                            ${this.getTeamHTML(server.team1FactionId || server.team1, server.team1, server.attributes.details.squad_teamOne, server.attributes.details.map)}
                            ${this.getTeamHTML(server.team2FactionId || server.team2, server.team2, server.attributes.details.squad_teamTwo, server.attributes.details.map)}
                        </td>
                    </tr>
                `;
            });
        } else {
            rows = `
                <tr>
                    <td colspan="6" style="text-align: center; padding: 40px;">
                        ${i18next.t("noServersFound", { ns: "common" })}
                    </td>
                </tr>
                `;
        }
        tbody.innerHTML = rows;
    }


    /**
     * Generates the HTML structure for the server table, search input, and buttons.
     * @returns {string} The full HTML markup for the servers list.
     */
    generateTableHTML() {
        return `
            <div class="container animate__animated animate__fadeIn">
                <div class="search-container">
                    <div class="search-wrapper">
                        <svg class="search-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <circle cx="11" cy="11" r="8"></circle>
                            <path d="m21 21-4.35-4.35"></path>
                        </svg>
                        <input 
                            type="text" 
                            class="search-input" 
                            data-i18n-placeholder="common:searchServerPlaceholder"
                            placeholder="${i18next.t("searchServerPlaceholder", { ns: "common" })}"
                            id="serverSearch"
                        />
                    </div>
                    <button class="searchBtn favorites-filter-btn ${this.showFavoritesOnly ? "active" : ""}" id="favoritesFilterBtn" title="${i18next.t("showFavoritesOnly", { ns: "common" })}">
                        <svg class="star-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 640" width="18" height="18">
                            <path d="M341.5 45.1C337.4 37.1 329.1 32 320.1 32C311.1 32 302.8 37.1 298.7 45.1L225.1 189.3L65.2 214.7C56.3 216.1 48.9 222.4 46.1 231C43.3 239.6 45.6 249 51.9 255.4L166.3 369.9L141.1 529.8C139.7 538.7 143.4 547.7 150.7 553C158 558.3 167.6 559.1 175.7 555L320.1 481.6L464.4 555C472.4 559.1 482.1 558.3 489.4 553C496.7 547.7 500.4 538.8 499 529.8L473.7 369.9L588.1 255.4C594.5 249 596.7 239.6 593.9 231C591.1 222.4 583.8 216.1 574.8 214.7L415 189.3L341.5 45.1z"/>
                        </svg>
                    </button>
                    <button class="searchBtn refresh-btn" id="refreshBtn">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <path d="M21.5 2v6h-6M2.5 22v-6h6M2 11.5a10 10 0 0 1 18.8-4.3M22 12.5a10 10 0 0 1-18.8 4.2"/>
                        </svg>
                    </button>
                    <button class="searchBtn info-btn" id="">
                        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 640"><path d="M224 224C224 171 267 128 320 128C373 128 416 171 416 224C416 266.7 388.1 302.9 349.5 315.4C321.1 324.6 288 350.7 288 392L288 416C288 433.7 302.3 448 320 448C337.7 448 352 433.7 352 416L352 392C352 390.3 352.6 387.9 355.5 384.7C358.5 381.4 363.4 378.2 369.2 376.3C433.5 355.6 480 295.3 480 224C480 135.6 408.4 64 320 64C231.6 64 160 135.6 160 224C160 241.7 174.3 256 192 256C209.7 256 224 241.7 224 224zM320 576C342.1 576 360 558.1 360 536C360 513.9 342.1 496 320 496C297.9 496 280 513.9 280 536C280 558.1 297.9 576 320 576z"/></svg>
                    </button>
                </div>
            </div>

            <div id="tableContainer" class="animate__animated animate__fadeIn">
                <table class="servers-table">
                    <thead>
                        <tr>
                            <th class="favoriteHeader"></th>
                            <th class="sortable" data-sort="name" data-i18n="common:serverName">
                                ${i18next.t("serverName", { ns: "common" })} <span class="sort-indicator">⇅</span>
                            </th>
                            <th class="sortable" data-sort="map" data-i18n="common:currentMap">
                                ${i18next.t("currentMap", { ns: "common" })} <span class="sort-indicator">⇅</span>
                            </th>
                            <th class="sortable" data-sort="players" data-i18n="common:players">
                                ${i18next.t("players", { ns: "common" })} <span class="sort-indicator">⇅</span>
                            </th>
                            <th data-i18n="common:teams">
                                ${i18next.t("teams", { ns: "common" })}
                            </th>
                        </tr>
                    </thead>
                    <tbody id="serversTableBody"></tbody>
                </table>
            </div>
            <div id="battlemetrics">
                <a href="https://www.battlemetrics.com/servers/squad" target="_blank">
                    Powered by <span id="battle">BATTLE</span>METRICS.com
                </a>
            </div>
        `;
    }


    /**
     * Handles click events on a server table row:
     * - Selects or unselects the row
     * - Updates the active server and layer
     * - Starts or stops automatic syncing
     * - Switches the map/layer/factions/units to match the selected server
     * @param {HTMLElement} row - The clicked table row.
     */
    handleRowClicks(row, event) {

        // Ignore disabled rows
        if (!row || row.classList.contains("unavailable")) return;

        // Ignore clicks on header rows
        if (row.closest("thead")) return;

        // Ignore clicks on favorite button - check the actual clicked element
        if (event.target.closest(".favorite-btn")) return;

        // --- UNSELECT ---
        if (row.classList.contains("selected")) {
            row.classList.remove("selected");
            document.getElementById("servers").classList.remove("active");
            this.selectedServer = null;
            App.updateUrlParams({ server: null });
            App.serverSelect.setChoiceByValue("");
            triggerChange(App.SERVER_SELECTOR, true);

            // stop sync
            if (this.syncInterval) {
                clearInterval(this.syncInterval);
                this.syncInterval = null;
            }
            return;
        }

        // --- SELECT ---
        document.querySelectorAll(".servers-table tr").forEach((el) => el.classList.remove("selected"));
        row.classList.add("selected");
        document.getElementById("servers").classList.add("active");

        // Retrieve fresh data from the serversData array in case it has changed since rendering
        const server = this.serversData.find(s => s.id == row.dataset.serverid);

        App.updateUrlParams({ server: server.id });
        App.serverSelect.setChoiceByValue(String(server.id));
        triggerChange(App.SERVER_SELECTOR, true);

        // Update the selected server and layer
        this.selectedServer = server.id;
        this.selectedLayer = server.attributes.details.map;

        // start sync every X seconds
        if (this.syncInterval) clearInterval(this.syncInterval);
        this.syncInterval = setInterval(() => this.syncWithServer(), this.refreshInterval * 1000);

        // switch layer immediately
        this.switchLayer(
            server.attributes.name,
            server.mapName,
            server.attributes.details.map,
            server.team1FactionId || server.team1,
            server.team2FactionId || server.team2,
            server.unit1 || server.attributes.details.squad_teamOne,
            server.unit2 || server.attributes.details.squad_teamTwo
        );
    }



    /**
     * Renders the full servers table with search, refresh, info buttons, and event listeners.
     * @param {Array} servers - The array of server objects to display.
     */
    renderTable(servers) {
        const serversList = document.getElementById("serversList");

        // Load the HTML Table
        serversList.innerHTML = this.generateTableHTML();

        // Rows Click Handler + favorite button click handler - event delegation on the table
        document.querySelector(".servers-table").addEventListener("click", (event) => {
            if (event.target.closest(".favorite-btn")) {
                event.stopPropagation();
                this.handleFavoriteClick(event);
                return;
            }
            const row = event.target.closest("tr");
            if (row) this.handleRowClicks(row, event);
        });

        // Search input listener
        const searchInput = document.getElementById("serverSearch");
        if (searchInput) searchInput.addEventListener("input", (e) => { this.filterServers(e.target.value);});

        // Refresh Button listener
        const refreshBtn = document.getElementById("refreshBtn");
        if (refreshBtn) refreshBtn.addEventListener("click", () => { this.refreshRows(); });

        // Favorites filter toggle listener
        const favoritesFilterBtn = document.getElementById("favoritesFilterBtn");
        if (favoritesFilterBtn) favoritesFilterBtn.addEventListener("click", () => { this.toggleFavoritesOnly(); });

        // Sortable headers
        const sortableHeaders = serversList.querySelectorAll("th[data-sort]");
        sortableHeaders.forEach(header => {
            header.addEventListener("click", () => {
                const column = header.getAttribute("data-sort");

                // Get sort direction ("asc" or "desc")
                const direction = this.sortTable(column);

                // Reset all headers
                sortableHeaders.forEach(h => {
                    h.classList.remove("sorted");
                    const indicator = h.querySelector(".sort-indicator");
                    if (indicator) indicator.textContent = "⇅";
                });

                // Apply style + arrow to clicked header
                header.classList.add("sorted");
                const indicator = header.querySelector(".sort-indicator");
                if (indicator) indicator.textContent = direction === "asc" ? "▲" : "▼";
                
            });
        });

        this.filteredData = this.showFavoritesOnly ? (servers || []).filter(s => this.isFavorite(s.id)) : servers;
        this.renderRows(this.filteredData);

        // Focus search input at the end
        if (searchInput) searchInput.focus();
        
    }


    /**
     * Switches the map, layer, factions, and units to match the selected server.
     * @param {string} serverName
     * @param {string} mapName
     * @param {number} layerIndex
     * @param {string} team1
     * @param {string} team2
     * @param {string} unit1
     * @param {string} unit2
     */
    switchLayer(serverName, mapName, layerIndex, team1, team2, unit1, unit2) {
        if (!mapName || !serverName || !layerIndex) return;

        const mapIndex = MAPS.findIndex(m => m.name.toLowerCase() === mapName.toLowerCase());
        const currentMapIndex = parseInt(App.MAP_SELECTOR.value);
        const currentLayerIndex = App.LAYER_SELECTOR.value;

        // Selects unit on SELECTOR only if the server-reported unit actually made it into
        // the options loadUnits() just built for the chosen faction. The server can report
        // an on-water loadout tag ("_Boats"/"-Boats") that layer data doesn't define as its
        // own entry - try the non-boat variant next. If neither exists, leave loadUnits()'s
        // own first-option fallback in place instead of deselecting it.
        const selectReportedUnit = (SELECTOR, unit) => {
            if (SELECTOR.querySelector(`option[value="${unit}"]`)) {
                SELECTOR.value = unit;
                triggerChange(SELECTOR, false);
                return;
            }
            const landUnit = unit.replace(/[-_]Boats/, "");
            if (landUnit !== unit && SELECTOR.querySelector(`option[value="${landUnit}"]`)) {
                SELECTOR.value = landUnit;
                triggerChange(SELECTOR, false);
            } else {
                console.debug(`[SERVER] Reported unit not found in dropdown: ${unit}`);
            }
        };

        const applyFactions = () => {
            if (team1 && team2) {
                App.FACTION1_SELECTOR.value = team1;
                triggerChange(App.FACTION1_SELECTOR, false);
                App.FACTION2_SELECTOR.value = team2;
                triggerChange(App.FACTION2_SELECTOR, false);
                if (unit1 && unit2) {
                    selectReportedUnit(App.UNIT1_SELECTOR, unit1);
                    selectReportedUnit(App.UNIT2_SELECTOR, unit2);
                }
                // Strip any team params that default faction loading may have written
                App.updateUrlParams({ team1: null, team1unit: null, team2: null, team2unit: null });
            }
            serverBrowserTooltips.hide();
            App.openToast("success", "mapUpdated", "");
        };

        const setLayerAndFactions = () => {
            if (!App.LAYER_SELECTOR.querySelector(`option[value="${layerIndex}"]`)) {
                document.addEventListener("layers:loaded", setLayerAndFactions, { once: true });
                return;
            }
            App.layerSelect.setChoiceByValue(String(layerIndex));
            triggerChange(App.LAYER_SELECTOR, true);
            document.addEventListener("layer:loaded", applyFactions, { once: true });
        };

        document.getElementById("serversInformation").close();

        // Already on the right map and layer — factions only
        if (currentMapIndex === mapIndex && currentLayerIndex === layerIndex) {
            applyFactions();
            return;
        }

        // Map needs to change — loadLayers() fires layers:loaded
        if (currentMapIndex !== mapIndex) {
            App.mapSelect.setChoiceByValue(String(mapIndex));
            triggerChange(App.MAP_SELECTOR, true);
            document.addEventListener("layers:loaded", setLayerAndFactions, { once: true });
            return;
        }

        // Same map, different layer
        const layersReady = Array.from(App.LAYER_SELECTOR.options).some((el) => el.value !== "");
        if (layersReady) {
            setLayerAndFactions();
        } else {
            document.addEventListener("layers:loaded", setLayerAndFactions, { once: true });
            App.loadLayers();
        }
    }


    /**
     * Sorts the server table by the given column and re-renders the rows.
     * @param {string} column
     * @returns {"asc"|"desc"}
     */
    sortTable(column) {
        if (!this.serversData) return;

        let sortOrder = this.currentSort === column && this.sortAscending ? -1 : 1;
        const direction = sortOrder === 1 ? "asc" : "desc";
        this.sortAscending = !this.sortAscending;
        this.currentSort = column;

        // Sort from the current filteredData, or full dataset if empty
        const baseData = this.filteredData !== null ? this.filteredData : [...this.serversData];

        const sorted = [...baseData].sort((a, b) => {
            let valA, valB;

            switch (column) {
            case "name":
                valA = a.attributes.name.toLowerCase();
                valB = b.attributes.name.toLowerCase();
                break;
            case "map":
                valA = (a.attributes.details.map || "").toLowerCase();
                valB = (b.attributes.details.map || "").toLowerCase();
                break;
            case "players":
                valA = a.attributes.players;
                valB = b.attributes.players;
                break;
            default:
                return 0;
            }

            if (valA < valB) return -1 * sortOrder;
            if (valA > valB) return 1 * sortOrder;
            return 0;
        });

        this.filteredData = sorted;
        this.renderRows(sorted);
        return direction;
    }


    /**
     * Converts a time in seconds to "HH:MM:SS" format.
     * @param {number} seconds - The total time in seconds.
     * @returns {string} Formatted time as "HH:MM".
     */
    toMinSec(seconds) {
        const h = Math.floor(seconds / 3600);
        const m = Math.floor((seconds % 3600) / 60);
        const s = seconds % 60;
        if (h > 0) return `${h}:${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
        return `${m}:${s.toString().padStart(2, "0")}`;
    }


    /**
     * Converts a time in seconds to "HH:MM" format.
     * @param {number} seconds - The total time in seconds.
     * @returns {string} Formatted time as "HH:MM".
     */
    formatPlayTime(seconds) {
        const totalMinutes = Math.floor(seconds / 60);
        const h = Math.floor(totalMinutes / 60);
        const m = totalMinutes % 60;

        return `${h.toString().padStart(2, "0")}:${m.toString().padStart(2, "0")}`;
    }

}