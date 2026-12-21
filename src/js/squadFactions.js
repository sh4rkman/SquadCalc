
import { App } from "../app.js";
import { DivIcon } from "leaflet";
import { animateCSS } from "./animations.js";
import { triggerChange } from "./domUtils.js";
import i18next from "i18next";
import { squadVehicleMarker } from "./squadVehicleMarker.js";
import tippy from "tippy.js";

const isMobile = matchMedia("(pointer: coarse)").matches;

export default class SquadFactions {

    /**
     * * @param {Object} layerData - The layer data object containing the factions and units
     * * @param {SquadLayer} squadLayer - The SquadLayer object containing the main icons
     * */
    constructor(squadLayer, broadcast) {
        this.squadLayer = squadLayer;
        this.FACTION1_SELECTOR = document.querySelector(".dropbtn8");
        this.FACTION2_SELECTOR = document.querySelector(".dropbtn10");
        this.UNIT1_SELECTOR = document.querySelector(".dropbtn9");
        this.UNIT2_SELECTOR = document.querySelector(".dropbtn11");
        this.factionData = null;
        this.init(squadLayer.layerData, broadcast);
        this.pinned = false;
        this.pinnedFaction = "";
    }


    /**
     * Modded factionIDs are prefixed with the mod key (e.g. "SU_RGF", "WZ_RGF"), but
     * faction translations are shared with vanilla ("RGF") - the API now provides
     * the already-clean shortName for lookup. Images use the full prefixed
     * factionID as-is.
     *
     * A few SuperMod factions reuse a vanilla short code for a faction with a
     * different full name (e.g. "SU_CAF" = Canadian Ground Forces, vs vanilla
     * "CAF" = Canadian Armed Forces) - those get their own translation key so
     * they don't collide with the vanilla faction's displayName.
     */
    static MODDED_TRANSLATION_OVERRIDES = ["CAF", "USMC"];

    _findFaction(factionID) {
        const { team1Units, team2Units } = this.factionData.teamConfigs.factions;
        return team1Units.find((f) => f.factionID === factionID) || team2Units.find((f) => f.factionID === factionID);
    }

    // Flag images are now also stored under their mod folder keyed by shortName.
    _flagId(factionID) {
        if (!factionID) return factionID;
        return this._findFaction(factionID)?.shortName || factionID;
    }

    _translationId(factionID) {
        if (!factionID) return factionID;
        const shortName = this._flagId(factionID);
        const isModded = /^(SU|WZ)_/.test(factionID);
        if (isModded && SquadFactions.MODDED_TRANSLATION_OVERRIDES.includes(shortName)) {
            return `${shortName}_SU`;
        }
        return shortName;
    }

    /**
     * Preselect defaultFactionUnit in the unit SELECTOR if it made it into the
     * options loadUnits() just built for the chosen faction. If it's not there
     * (unit removed/renamed, faction mismatch, etc.), leave loadUnits()'s own
     * first-option fallback in place.
     */
    _selectPreferredUnit(SELECTOR, defaultFactionUnit) {
        if (!defaultFactionUnit) return;
        if (SELECTOR.querySelector(`option[value="${defaultFactionUnit}"]`)) {
            SELECTOR.value = defaultFactionUnit;
            triggerChange(SELECTOR, false);
        } else {
            console.debug(`[FACTIONS] Default unit not found in dropdown: ${defaultFactionUnit}`);
        }
    }

    static VEHICLE_ORDER = {
        UH: 1, AH: 2, MBT: 3, MGS: 4, IFV: 5, APC: 6, LAV: 7,
        MSV: 8, SPAG: 8, LTV: 9, SPAA: 10, SPA: 11, TD: 12,
        RSV: 13, MRAP: 14, TRAN: 15, LOGI: 16, ULTV: 17,
    };

    _sortVehicles(vehicles) {
        return [...vehicles].sort((a, b) =>
            (SquadFactions.VEHICLE_ORDER[a.vehType] ?? 99) - (SquadFactions.VEHICLE_ORDER[b.vehType] ?? 99)
        );
    }

    /*
     *  Reset the factions button to its default state
     */
    setBarFlag(id, val) {
        const el = document.querySelector(id);
        if (!el) return;
        const src = val ? `/img/flags/${this.squadLayer.modFolder}/${encodeURIComponent(this._flagId(val.trim()))}.webp` : "/img/flags/unknown.webp";
        const name = val ? i18next.t(this._translationId(val), { ns: "factions" }) : "?";

        const img = document.createElement("img");
        img.src = src;
        img.alt = name;
        img.addEventListener("error", () => { img.src = "/img/flags/unknown.webp"; }, { once: true });

        const label = document.createElement("label");
        label.className = "factionBarFlagName";
        label.textContent = name;

        el.replaceChildren(img, label);
    }

    setBarUnit(id, icon, name) {
        const el = document.querySelector(id);
        if (!el) return;
        if (icon) {
            const img = document.createElement("img");
            img.src = `/img/units/${encodeURIComponent(String(icon).trim())}.webp`;
            img.alt = name ?? "";
            el.replaceChildren(img);
        } else {
            el.replaceChildren();
        }
    }

    resetFactionsButton() {
        this.setBarFlag("#factionBarFlag1", this.FACTION1_SELECTOR.value);
        this.setBarFlag("#factionBarFlag2", this.FACTION2_SELECTOR.value);
        this.setBarUnit("#factionBarUnit1", this.UNIT1_SELECTOR.selectedOptions[0]?.dataset.icon, this.UNIT1_SELECTOR.selectedOptions[0]?.text);
        this.setBarUnit("#factionBarUnit2", this.UNIT2_SELECTOR.selectedOptions[0]?.dataset.icon, this.UNIT2_SELECTOR.selectedOptions[0]?.text);
    }


    /**
     * * * Pin the selected unit to the map and start a timer for its respawn time
     * * @param {Array} teamfaction - The faction data for the selected unit
     * * @param {string} country - The country code for the flag icon (RGF, USA, etc.)
     *  * @param {string} unitName - The unit name for the selected unit
     * */
    pinUnit(teamfaction, country, unitName, teamMain) {

        this.unpinUnit(); // should be possible
        this.pinnedFaction = teamMain;

        // Find the given faction in the teamfaction unit list
        const selectedUnit = teamfaction.find((unit) => unit.unitObjectName === unitName);
        if (!selectedUnit) return;

        let boatsAvailable;

        if (teamMain === "00-Team1 Main") {
            boatsAvailable = this.squadLayer.layerData.team1boats;
            this._setPinButtonState([document.getElementById("team1PinButton")], true);
        } else {
            boatsAvailable = this.squadLayer.layerData.team2boats;
            this._setPinButtonState([document.getElementById("team2PinButton")], true);
        }

        const pinnedVehiclesTab = document.getElementById("pinnedVehiclesTab");

        if (!this.squadLayer.layerData.commanderDisabled) {
            selectedUnit.commanderAssets.forEach((asset) => {
                let tactical = "commander";
                if (asset.displayName.includes("Drone") || asset.displayName.includes("UAV")) tactical = "drone";
                pinnedVehiclesTab.insertAdjacentHTML("beforeend", `
                    <div class="pinnedVehicles animate__animated animate__fadeInLeft" data-vehiclename="${asset.displayName}" data-vehtype="${tactical}" data-vehicon="${tactical}"data-respawntime="${asset.delay}">
                        <button type="button" class="btn-pined" aria-label="Select Factions">
                            <img src="/img/commander/${this.squadLayer.modFolder}/${asset.icon}.webp" alt="Faction Icon" onerror="this.onerror=null; this.src='/img/commander/unknown.webp';"/>
                        </button>
                        <div class="pinedVehiclesMeta">
                            <div class="pinedVehiclesName" data-i18n="vehicles:${asset.displayName}">${i18next.t(asset.displayName, { ns: "vehicles" })}</div>
                            <div class="pinedVehiclesTimer">${asset.delay}<span class="" data-i18n="common:min">${i18next.t("common:min")}</span></div>
                        </div>
                    </div>
                `);
            });
        }

        this._sortVehicles(selectedUnit.vehicles).forEach((vehicle) => {
            for (let i = 0; i < vehicle.count; i++){

                // Filter out vehicles with respawn time < 10 minutes
                if (App.userSettings.hideLowRespawn && vehicle.respawnTime < 5) return;

                // Skip boats if the team doesn't have boat spawn available
                if (vehicle.spawnerSize === "Boat" && !boatsAvailable) return;

                pinnedVehiclesTab.insertAdjacentHTML("beforeend", `
                    <div class="pinnedVehicles animate__animated animate__fadeInLeft" data-vehiclename="${vehicle.type}" data-vehtype="${vehicle.vehType}" data-vehicon="${vehicle.icon}" data-respawntime="${vehicle.respawnTime}">
                        <button type="button" class="btn-pined" aria-label="Select Factions">
                            <img src="/img/icons/default/vehicles/${vehicle.icon}.svg" alt="Faction Icon" onerror="this.onerror=null; this.src='/img/icons/default/vehicles/map_truck_transport.svg';"/>
                        </button>
                        <div class="pinedVehiclesMeta">
                            <div class="pinedVehiclesName" data-i18n="vehicles:${vehicle.type}">${i18next.t(vehicle.type, { ns: "vehicles" })}</div>
                            <div class="pinedVehiclesTimer">${vehicle.respawnTime}<span class="" data-i18n="common:min">${i18next.t("common:min")}</span></div>
                        </div>
                    </div>
                `);
            }
        });

        // Prevent focus - de-dup across repeated pinUnit() calls like the old $(document).off().on()
        if (SquadFactions._pointerdownHandler) document.removeEventListener("pointerdown", SquadFactions._pointerdownHandler);
        SquadFactions._pointerdownHandler = (event) => {
            if (event.target.closest(".btn-pined, .pinnedVehicles")) event.preventDefault();
        };
        document.addEventListener("pointerdown", SquadFactions._pointerdownHandler);

        if (SquadFactions._clickHandler) document.removeEventListener("click", SquadFactions._clickHandler);
        SquadFactions._clickHandler = (event) => {
            const clicked = event.target.closest(".pinnedVehicles");
            if (!clicked) return;
            const baseRespawnTime = clicked.dataset.respawntime;
            if (clicked.dataset.vehtype === "commander") {
                document.querySelectorAll(".pinnedVehicles[data-vehtype='commander']").forEach((el) => {
                    if (el !== clicked) this.pinClick(el, 15);
                });
            }
            this.pinClick(clicked, baseRespawnTime);
        };
        document.addEventListener("click", SquadFactions._clickHandler);

        this.pinned = true;
    }
    
    
    /**
     * Formats a duration given in seconds into a `MM:SS` string.
     * @param {number} seconds - Total time in seconds.
     * @returns {string} A formatted time string in minutes and seconds.
     */
    formatTime(seconds) {
        const minutes = Math.floor(seconds / 60);
        const secs = seconds % 60;
        return `${minutes}:${secs.toString().padStart(2, "0")}`;
    }


    unpinClick(vehicleDiv, timerDiv) {
        const timerId = vehicleDiv.dataset.timerId;
        const baseRespawnTime = vehicleDiv.dataset.respawntime;
        if (timerId) clearInterval(timerId);
        timerDiv.innerHTML = `${baseRespawnTime}<span class="unit" data-i18n="common:min">${i18next.t("common:min")}</span>`;
        vehicleDiv.classList.remove("active");
        delete vehicleDiv.dataset.timerId;
        delete vehicleDiv.dataset.endTime;
        return;
    }


    pinClick(vehicleDiv, baseRespawnTime) {
        const timerDiv = vehicleDiv.querySelector(".pinedVehiclesTimer");

        if (vehicleDiv.classList.contains("active")) {
            this.unpinClick(vehicleDiv, timerDiv, baseRespawnTime);
            return;
        }

        vehicleDiv.classList.add("active");
        const vehIcon = vehicleDiv.dataset.vehicon;

        const endTime = Date.now() + baseRespawnTime * 1000 * 60; // Minutes to milliseconds
        vehicleDiv.dataset.endTime = endTime;

        const updateTimer = () => {

            const remaining = Math.max(0, Math.round((endTime - Date.now()) / 1000));

            if (remaining > 0) {
                timerDiv.textContent = this.formatTime(remaining);
                return;
            }

            clearInterval(timerId);
            vehicleDiv.classList.remove("active");
            delete vehicleDiv.dataset.timerId;
            delete vehicleDiv.dataset.endTime;
            timerDiv.innerHTML = `${baseRespawnTime}<span class="unit" data-i18n="common:min">${i18next.t("common:min")}</span>`;
            App.openToast("warning", "vehicleRespawned", "");

            if (!App.userSettings.disableSounds) {
                const LANG = localStorage.getItem("settings-language");
                new Audio(`/sounds/${LANG}/${vehIcon}.mp3`).play();
            }

        };

        updateTimer();
        const timerId = setInterval(updateTimer, 1000);
        vehicleDiv.dataset.timerId = timerId;
    }

    unpinUnit() {
        // Clear any active timers
        document.querySelectorAll("#pinnedVehiclesTab .pinnedVehicles").forEach((vehicleDiv) => {
            const timerId = vehicleDiv.dataset.timerId;
            if (timerId) clearInterval(timerId);
            vehicleDiv.classList.remove("active");
            delete vehicleDiv.dataset.timerId;
        });

        // Now clear the pinned vehicles tab and reset Pin buttons
        document.getElementById("pinnedVehiclesTab").replaceChildren();
        this._setPinButtonState(document.querySelectorAll(".btn-pin"), false);
        const mapPinButton = document.getElementById("mapPinButton");
        if (mapPinButton) {
            mapPinButton.classList.remove("active");
            mapPinButton.textContent = i18next.t("common:pinToMap");
            mapPinButton.setAttribute("data-i18n", "common:pinToMap");
        }

        this.resetFactionsButton();
        this.pinned = false;
        this.pinnedFaction = "";
    }


    /**
     * Toggle a factions dialog pin icon button between pinned/unpinned, keeping its tooltip in sync
     * @param {Element[]|NodeList} buttons - The pin button(s)
     * @param {boolean} pinned - The new state
     */
    _setPinButtonState(buttons, pinned) {
        const key = pinned ? "common:pinned" : "common:pinToMap";
        const label = i18next.t(key);
        buttons.forEach((btn) => {
            btn.classList.toggle("active", pinned);
            btn.setAttribute("title", label);
            btn.setAttribute("aria-label", label);
            btn.setAttribute("data-i18n-title", key);
            btn.setAttribute("data-i18n-aria-label", key);
            btn.setAttribute("aria-pressed", pinned);
        });
    }


    /**
     * * Load the given units for a given faction into the selector
     * * @param {string} FACTION - The faction name
     * * @param {Array} UNITS - The array of all units and vehicles
     * * @param {Array} FACTIONS - The layer factions
     * * @param {jQuery} SELECTOR - The jQuery selector to load the units into
     * */
    loadUnits(FACTION, UNITS, FACTIONS, SELECTOR, broadcast = false) {

        // Clear the selector
        SELECTOR.replaceChildren();

        // Load the factions units into the selector
        FACTIONS.forEach((faction) => {
            if (faction.factionID == FACTION) {
                for (const unit of UNITS) {
                    if (unit.unitObjectName === faction.defaultUnit) {
                        SELECTOR.insertAdjacentHTML("beforeend", `<option value="${faction.defaultUnit}" data-type="${unit.type}" data-icon="${unit.unitIcon}" data-name="${unit.displayName}"></option>`);
                        break;
                    }
                }
                for (const type of faction.types) {
                    for (const unit of UNITS) {
                        if (unit.unitObjectName === type.unit) {
                            SELECTOR.insertAdjacentHTML("beforeend", `<option value="${type.unit}" data-type="${unit.type}" data-icon="${unit.unitIcon}" data-name="${unit.displayName}"></option>`);
                            break;
                        }
                    }
                }
            }
        });

        // Set the default value to the first option
        SELECTOR.value = SELECTOR.options[0]?.value ?? "";
        triggerChange(SELECTOR, broadcast);
    }


    /**
     * * * Update the main icon on the map with the given faction
     * * @param {string} teamKey - The team key (team1 or team2)
     * * @param {string} FACTION - The faction name (USA, RGF, etc.)
     * * @param {SquadObjective} MAIN - The main object containing the icon and nameText
     * */
    updateMainIcon(teamKey, FACTION) {

        var mainFlag;
        var html = `
            <span>
                <span data-i18n="common:${teamKey}">
                    ${i18next.t(teamKey, { ns: "common" })}
                </span>
            `;

        this.squadLayer.mains.forEach((main) => {
            if (main.objectName.toLowerCase().includes(teamKey)) {
                mainFlag = main;
                return;
            }
        });



        if (FACTION !== "") html += ` : <span data-i18n="factions:${this._translationId(FACTION)}">${i18next.t(this._translationId(FACTION), { ns: "factions" })}</span>`;

        html  += "</span>";

        // Update the name text icon
        mainFlag?.nameText.setIcon(
            new DivIcon({
                className: "objText main",
                keyboard: false,
                html: html,
                iconSize: [300, 20],
                iconAnchor: App.userSettings.circlesFlags ? [150, 38] : [150, 34],
                //shadowUrl: "../img/icons/markers/weapons/marker_shadow.webp",
                shadowSize: [0, 0],
            })
        );

        mainFlag?.updateMainIcon();
    }


    /**
     * * * Copy the vehicle name to the clipboard
     * * * Add doublequotes to the vehicle name in case there is spaces
     * * * By default squad are created with "1" so they are locked
     * @param {*} event 
     */
    copyVehicleName(event) {
        navigator.clipboard.writeText(`CreateSquad "${event.target.innerText}" 1`);
        animateCSS(event.target, "fadeIn");
        const originalText = event.target.innerText;
        event.target.innerText = i18next.t("tooltips:copied");
        setTimeout(() => {
            animateCSS(event.target, "fadeIn");
            event.target.innerText = originalText;
        }, 2000);
    }

    
    /**
     * Open/Close Vehicle Cards
     * @param {*} event
     */
    openCard(event, card) {
        if (event.target.closest(".vehicle-type") && !isMobile) return;
        if (event.target.closest(".armor-link, .wiki-link")) return;

        card.classList.toggle("selected");
    }

    /**
     * Delegated click handlers for vehicle cards (expand/collapse) and vehicle-type
     * labels (click-to-copy, desktop only) - re-bound on every faction/unit change
     * since cards are regenerated, de-duped the same way the old $(...).off().on() was.
     */
    _bindVehicleCardHandlers() {
        if (SquadFactions._vehicleCardClickHandler) document.removeEventListener("click", SquadFactions._vehicleCardClickHandler);
        SquadFactions._vehicleCardClickHandler = (event) => {
            const card = event.target.closest(".vehicle-card");
            if (!card) return;
            this.openCard(event, card);
        };
        document.addEventListener("click", SquadFactions._vehicleCardClickHandler);

        if (!isMobile) {
            if (SquadFactions._vehicleTypeClickHandler) document.removeEventListener("click", SquadFactions._vehicleTypeClickHandler);
            SquadFactions._vehicleTypeClickHandler = (event) => {
                if (!event.target.closest(".vehicle-type")) return;
                this.copyVehicleName(event);
            };
            document.addEventListener("click", SquadFactions._vehicleTypeClickHandler);
        }
    }

    spawnVehicle(vehicle, spawners, activeFactionMarkers){

        if (vehicle.singleUse) {
            const validSpawners = spawners.vehicles.filter(spawner =>
                spawner.typePriorities.some(p => p.name === vehicle.vehType)
            );

            for (const spawner of validSpawners) {
                if (spawner.maxNum > 0) {
                    const latlng = this.squadLayer.convertToLatLng(spawner.location_x, spawner.location_y);
                    this.squadLayer.mainZones.assets.push(new squadVehicleMarker(latlng, spawner, vehicle, spawners.faction, true, this.squadLayer.modFolder).addTo(activeFactionMarkers));
                    spawners.vehicles = spawners.vehicles.filter(s => s !== spawner);
                    return;
                }
            }
        }

        if (vehicle.spawnerSize === "Helicopter") {
            for (let v = 0; v < vehicle.count; v++) {
                if (spawners.helicopters.length === 0) break;
                // Pick a random Helicopter spawner
                const randIndex = Math.floor(Math.random() * spawners.helicopters.length);
                const spawner = spawners.helicopters[randIndex];
                const latlng = this.squadLayer.convertToLatLng(spawner.location_x, spawner.location_y);
                vehicle.dedicatedSpawn = true;
                this.squadLayer.mainZones.assets.push(new squadVehicleMarker(latlng, spawner, vehicle, spawners.faction, true, this.squadLayer.modFolder).addTo(activeFactionMarkers));
                // remove the used spawner
                spawners.helicopters.splice(randIndex, 1);
            }
            return;
        }

        if (vehicle.spawnerSize === "QuadBike") {
            for (let v = 0; v < vehicle.count; v++) {
                if (spawners.bikes.length === 0) break;
                // Pick first spawner in the list
                const spawner = spawners.bikes[0];
                const latlng = this.squadLayer.convertToLatLng(spawner.location_x, spawner.location_y);
                this.squadLayer.mainZones.assets.push(new squadVehicleMarker(latlng, spawner, vehicle, spawners.faction, true, this.squadLayer.modFolder).addTo(activeFactionMarkers));
                // remove the used spawner
                spawners.bikes.splice(0, 1);
            }
            return;
        }

        if (vehicle.spawnerSize === "Boat") {
            for (let v = 0; v < vehicle.count; v++) {
                if (spawners.boats.length === 0) break;
                // pick random index
                const randIndex = Math.floor(Math.random() * spawners.boats.length);
                const spawner = spawners.boats[randIndex];
                const latlng = this.squadLayer.convertToLatLng(spawner.location_x, spawner.location_y);
                this.squadLayer.mainZones.assets.push(new squadVehicleMarker(latlng, spawner, vehicle, spawners.faction, true, this.squadLayer.modFolder).addTo(activeFactionMarkers));
                // remove the used spawner
                spawners.boats.splice(randIndex, 1);
            }
            return;
        }

        for (let v = 0; v < vehicle.count; v++) {

            let foundDedicated = false;
            const vehType = vehicle.vehType;

            // collect only spawners that allow this vehType
            const validSpawners = spawners.vehicles.filter(spawner =>
                spawner.typePriorities.some(p => p.name === vehType)
            );

            if (validSpawners.length > 0) {
                // pick one random spawner between the valid spawn
                const randIndex = Math.floor(Math.random() * validSpawners.length);
                const spawner = validSpawners[randIndex];
                foundDedicated = true;
                const latlng = this.squadLayer.convertToLatLng(spawner.location_x, spawner.location_y);
                this.squadLayer.mainZones.assets.push(new squadVehicleMarker(latlng, spawner, vehicle, spawners.faction, true, this.squadLayer.modFolder).addTo(activeFactionMarkers));
                // remove the chosen spawner from the main pool
                spawners.vehicles = spawners.vehicles.filter(s => s !== spawner);
            }

            if (!foundDedicated) {

                // filter only spawners with empty typePriorities
                const fallbackSpawners = spawners.vehicles.filter(s => 
                    !s.typePriorities || s.typePriorities.length === 0
                );

                if (fallbackSpawners.length > 0) {
                    const randomIndex = Math.floor(Math.random() * fallbackSpawners.length);
                    const spawner = fallbackSpawners[randomIndex];
                    const latlng = this.squadLayer.convertToLatLng(spawner.location_x, spawner.location_y);
                    this.squadLayer.mainZones.assets.push(new squadVehicleMarker(latlng, spawner, vehicle, spawners.faction, false, this.squadLayer.modFolder).addTo(activeFactionMarkers));
                    const originalIndex = spawners.vehicles.indexOf(spawner);
                    if (originalIndex !== -1) spawners.vehicles.splice(originalIndex, 1);

                } else {
                    console.debug(`[FACTION] NO EMPTY SPAWNERS LEFT! Could not spawn "${vehicle.type}" (vehType: ${vehType})`);
                }
            }
        }
    }


    generateCardHTML(vehicle, DIV, LEFT = false) {

        const typeHTML = `
            <div class="vehicle-type" data-i18n="vehicles:${vehicle.type}" title="${i18next.t("clickToCopy", { ns: "tooltips" })}">
                ${i18next.t(vehicle.type, { ns: "vehicles" })}
            </div>`;

        const metaHTML = `
            <div class="vehicle-meta">
                ${this.getCardTicketHTML(vehicle, LEFT)}
                ${this.getCardRespawnHTML(vehicle, LEFT)}
                ${this.getCardDelayHTML(vehicle, LEFT)}
            </div>`;

        DIV.insertAdjacentHTML("beforeend", `
            <div class="vehicle-card animate__animated animate__fadeIn animate__faster">
                <div class="card-content">
                    <div class="vehicle-icon">
                        <img src="/img/icons/default/vehicles/${vehicle.icon}.svg" alt='${vehicle.type}' loading="lazy" decoding="async" onerror="this.onerror=null; this.src='/img/icons/default/vehicles/map_truck_transport.svg';">
                    </div>
                    <div class="vehicle-icon">
                        <div class="vehicle-count">×${vehicle.count}</div>
                    </div>
                    <div class="vehicle-info">
                        ${LEFT ? metaHTML + typeHTML : typeHTML + metaHTML}
                    </div>
                </div>
                ${this.getCardImgHTML(vehicle, LEFT)}
            </div>
        `);
    }


    /**
     * Wiki + squad-armor.com links for a vehicle (faction dialog cards and vehicle marker dialog)
     * @param {object} vehicle
     * @param {string} faction - faction id, used to detect SuperMod vehicles
     * @returns {string} html
     */
    getVehicleLinksHTML(vehicle, faction) {
        const shortVehName = vehicle.type.split(" ")[0];
        const layerName = App.LAYER_SELECTOR.value;
        const isGCLayer = layerName?.startsWith("GC_");

        const wikiBase = isGCLayer ? "https://galactic-contention.fandom.com" : "https://squad.fandom.com";
        const wikiLink = `
            <a class="tag wiki-link" href="${wikiBase}/wiki/${shortVehName}" target="_blank" title="${isGCLayer ? "galactic-contention.fandom.com" : "squad.fandom.com"}">
                <span>WIKI</span>
            </a>
        `;

        let armorLink = "";
        if (vehicle.rawType && !isGCLayer) {
            const armorSlug = vehicle.rawType.replace(/_C$/, "");
            const modParam = (faction?.startsWith("SU_") || layerName?.startsWith("SU_")) ? "?mods=SuperMod" : "";
            armorLink = `
                <a class="tag armor-link" href="https://squad-armor.com/vehicles/${armorSlug}${modParam}" target="_blank" title="squad-armor.com">
                    <span>SQUAD<br><span class="armor-yellow">ARMOR</span></span>
                </a>
            `;
        }

        return wikiLink + armorLink;
    }


    getCardImgHTML(vehicle, LEFT = false){
        let amphibious = "";
        if (vehicle.isAmphibious) {
            amphibious = `
                <div class="tag">
                    <img src="/img/icons/shared/amphibious.webp" loading="lazy" decoding="async" title="${i18next.t("amphibious", { ns: "common" })}">
                </div>
            `;
        }

        let ATGM = "";
        if (vehicle.ATGM) {
            ATGM = `
                <div class="tag">
                    <img src="/img/icons/shared/ATGM.webp" loading="lazy" decoding="async" title="${i18next.t("atgm", { ns: "common" })}">
                </div>
            `;
        }

        let totalSeats = vehicle.passengerSeats + vehicle.driverSeats;
        let passengersHTML = `
                <div class="tag">
                    <div class="passenger">${totalSeats}</div>
                    <img src="/img/icons/shared/passenger.webp" loading="lazy" decoding="async" title="${i18next.t("passengers", { ns: "common" })}">
                </div>
            `;

        const faction = LEFT ? this.FACTION1_SELECTOR.value : this.FACTION2_SELECTOR.value;

        return `
            <div class="image">
                <div class="tags">${passengersHTML}${amphibious}${ATGM}</div>
                <div class="links">${this.getVehicleLinksHTML(vehicle, faction)}</div>
                <img src="/img/vehicles/${this.squadLayer.modFolder}/${vehicle.type}.webp" loading="lazy" decoding="async" onerror="this.onerror=null; this.src='/img/vehicles/placeholder.webp';" ${LEFT ? "class=\"mirrored\"" : ""}/>
            </div>
        `;
    }



    getCardTicketHTML(vehicle, iconLeft = true) {

        if (!vehicle.ticketValue || vehicle.ticketValue == 0) return "";

        const oneOrMoreTickets = vehicle.ticketValue === 1 ? "ticket" : "tickets";

        const iconHTML = `
            <span class="ticket-icon">
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 640">
                    <path d="M96 128C60.7 128 32 156.7 32 192L32 256C32 264.8 39.4 271.7 47.7 274.6C66.5 281.1 80 299 80 320C80 341 66.5 358.9 47.7 365.4C39.4 368.3 32 375.2 32 384L32 448C32 483.3 60.7 512 96 512L544 512C579.3 512 608 483.3 608 448L608 384C608 375.2 600.6 368.3 592.3 365.4C573.5 358.9 560 341 560 320C560 299 573.5 281.1 592.3 274.6C600.6 271.7 608 264.8 608 256L608 192C608 156.7 579.3 128 544 128L96 128zM448 400L448 240L192 240L192 400L448 400zM144 224C144 206.3 158.3 192 176 192L464 192C481.7 192 496 206.3 496 224L496 416C496 433.7 481.7 448 464 448L176 448C158.3 448 144 433.7 144 416L144 224z"/>
                </svg>
            </span>`;

        const textHTML = `
            <span class="ticket">
                <span class="ticketText">
                    <span data-i18n="common:value">${i18next.t("common:value")}</span>:
                </span>
                ${vehicle.ticketValue}
                <span data-i18n="common:${oneOrMoreTickets}">${i18next.t("common:"+oneOrMoreTickets)}</span>
            </span>`;

        return `
            <span class="ticketHolder">
                ${iconLeft ? iconHTML + textHTML : textHTML + iconHTML}
            </span>`;
    }



    getCardDelayHTML(vehicle, iconLeft = true) {
        if (vehicle.delay == 0 || !vehicle.delay) return "<span class='delayHolder'></span>";

        const iconHTML = `
            <span class="count-delay-icon">
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
                    <path d="M256 0c-17.7 0-32 14.3-32 32l0 64c0 17.7 14.3 32 32 32s32-14.3 32-32l0-29.3C378.8 81.9 448 160.9 448 256c0 106-86 192-192 192S64 362 64 256c0-53.7 22-102.3 57.6-137.1c12.6-12.4 12.8-32.6 .5-45.3S89.5 60.8 76.8 73.1C29.5 119.6 0 184.4 0 256C0 397.4 114.6 512 256 512s256-114.6 256-256S397.4 0 256 0zM193 159c-9.4-9.4-24.6-9.4-33.9 0s-9.4 24.6 0 33.9l80 80c9.4 9.4 24.6 9.4 33.9 0s9.4-24.6 0-33.9l-80-80z"/>
                </svg>
            </span>`;

        const textHTML = `
            <span class="delay">
                <span class="delayText">
                    <span data-i18n="common:delayed">${i18next.t("common:delayed")}</span>:
                </span>
                ${vehicle.delay}
                <span data-i18n="common:min">${i18next.t("common:min")}</span>
            </span>`;

        return `
            <span class="delayHolder">
                <span class="count-delay">
                    ${iconLeft ? iconHTML + textHTML : textHTML + iconHTML}
                </span>
            </span>`;
    }


    getCardRespawnHTML(vehicle, iconLeft = true) {
        const iconHTML = `
            <span class="respawn-icon">
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
                    <path d="M463.5 224l8.5 0c13.3 0 24-10.7 24-24l0-128c0-9.7-5.8-18.5-14.8-22.2s-19.3-1.7-26.2 5.2L413.4 96.6c-87.6-86.5-228.7-86.2-315.8 1c-87.5 87.5-87.5 229.3 0 316.8s229.3 87.5 316.8 0c12.5-12.5 12.5-32.8 0-45.3s-32.8-12.5-45.3 0c-62.5 62.5-163.8 62.5-226.3 0s-62.5-163.8 0-226.3c62.2-62.2 162.7-62.5 225.3-1L327 183c-6.9 6.9-8.9 17.2-5.2 26.2s12.5 14.8 22.2 14.8l119.5 0z"/>
                </svg>
            </span>`;

        let textHTML;

        if (vehicle.singleUse) {
            textHTML = `
                <span class="respawn">-</span>`;
        } else {
            textHTML = `
                <span class="respawn">
                    <span class="respawnText">
                        <span data-i18n="common:respawn">${i18next.t("common:respawn")}</span>:
                    </span>
                    ${vehicle.respawnTime}
                    <span data-i18n="common:min">${i18next.t("common:min")}</span>
                </span>`;
        }

        return `
            <span class="respawnHolder${vehicle.singleUse ? " warning" : ""}">
                ${iconLeft ? iconHTML + textHTML : textHTML + iconHTML}
            </span>`;
    }



    updateFactionBg(team, factionId) {
        const img = document.getElementById(`teamBg${team}`);
        if (!img) return;
        const fallback = team === 1 ? "Team1" : "Team2";
        const name = (factionId || fallback).replace(/[^a-zA-Z0-9_-]/g, "");
        const folder = factionId ? `${this.squadLayer.modFolder}/` : "";
        const newSrc = `/img/spawnGroup/${folder}${name}.webp`;
        img.style.transition = "opacity 0.15s ease";
        img.style.opacity = "0";
        setTimeout(() => {
            img.src = newSrc;
            const show = () => { img.style.opacity = ""; };
            img.addEventListener("load", show, { once: true });
            img.addEventListener("error", show, { once: true });
        }, 150);
    }

    renderFactionBtn(team) {
        const SELECTOR = team === 1 ? this.FACTION1_SELECTOR : this.FACTION2_SELECTOR;
        const btn = document.getElementById(`factionBtn${team}`);
        if (!btn) return;
        const val = SELECTOR.value;
        const img = document.createElement("img");

        const titleEl = document.getElementById(`team${team}FactionName`);
        if (titleEl) titleEl.textContent = val ? i18next.t(this._translationId(val) + "_displayName", { ns: "factions" }) : "";

        // strip anything but alphanumerics/underscore/dash to prevent path traversal via faction value
        const sanitizedVal = val ? this._flagId(val).replace(/[^a-zA-Z0-9_-]/g, "") : val;

        img.src = sanitizedVal ? `/img/flags/${this.squadLayer.modFolder}/${sanitizedVal}.webp` : "/img/flags/unknown.webp";
        img.addEventListener("error", () => { img.src = "/img/flags/unknown.webp"; }, { once: true });
        const teamLabel = document.createElement("span");
        teamLabel.className = "team-label";
        teamLabel.setAttribute("data-i18n", `common:team${team}`);
        teamLabel.textContent = i18next.t(`team${team}`, { ns: "common" });
        btn.replaceChildren(img, teamLabel);

        if (val) {
            const span = document.createElement("span");
            span.className = "picker-label";
            span.innerHTML = "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 512 512\"><path d=\"M362.7 19.3L314.3 67.7 444.3 197.7l48.4-48.4c25-25 25-65.5 0-90.5L453.3 19.3c-25-25-65.5-25-90.5 0zm-71 71L58.6 323.5c-10.4 10.4-18 23.3-22.2 37.4L1 481.2C-1.5 489.7 .8 498.8 7 505s15.3 8.5 23.7 6.1l120.3-35.4c14.1-4.2 27-11.8 37.4-22.2L421.7 220.3 291.7 90.3z\"/></svg>";
            btn.appendChild(span);
        }
    }

    renderUnitBtn(team) {
        const UNIT_SELECTOR = team === 1 ? this.UNIT1_SELECTOR : this.UNIT2_SELECTOR;
        const FACTION_SELECTOR = team === 1 ? this.FACTION1_SELECTOR : this.FACTION2_SELECTOR;
        const btn = document.getElementById(`unitBtn${team}`);
        if (!btn) return;
        const factionVal = FACTION_SELECTOR.value;
        const unitVal = UNIT_SELECTOR.value;
        const icon = UNIT_SELECTOR.selectedOptions[0]?.dataset.icon;

        btn.classList.toggle("ready", !!factionVal);

        const makePencil = () => {
            const span = document.createElement("span");
            span.className = "picker-label";
            span.innerHTML = "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 512 512\"><path d=\"M362.7 19.3L314.3 67.7 444.3 197.7l48.4-48.4c25-25 25-65.5 0-90.5L453.3 19.3c-25-25-65.5-25-90.5 0zm-71 71L58.6 323.5c-10.4 10.4-18 23.3-22.2 37.4L1 481.2C-1.5 489.7 .8 498.8 7 505s15.3 8.5 23.7 6.1l120.3-35.4c14.1-4.2 27-11.8 37.4-22.2L421.7 220.3 291.7 90.3z\"/></svg>";
            return span;
        };
        if (factionVal && unitVal && icon) {
            const img = document.createElement("img");
            img.src = `/img/units/${icon}.webp`;
            img.addEventListener("error", () => { img.src = "/img/units/placeholder.webp"; }, { once: true });
            btn.replaceChildren(img, makePencil());
        } else if (factionVal) {
            const img = document.createElement("img");
            img.src = "/img/units/placeholder.webp";
            btn.replaceChildren(img, makePencil());
        } else {
            btn.replaceChildren();
        }
    }

    openFactionPicker(team) {
        const factionData = this.factionData;
        if (!factionData) return;
        const factions = team === 1
            ? factionData.teamConfigs.factions.team1Units
            : factionData.teamConfigs.factions.team2Units;
        const SELECTOR = team === 1 ? this.FACTION1_SELECTOR : this.FACTION2_SELECTOR;
        const btn = document.getElementById(`factionBtn${team}`);
        if (!btn) return;

        if (btn._tippy) btn._tippy.destroy();

        const currentVal = SELECTOR.value;
        let html = "<div class='faction-grid animate__animated animate__fadeIn animate__faster'>";
        factions.forEach(faction => {
            const selected = currentVal === faction.factionID ? "_selected" : "";
            const translationId = this._translationId(faction.factionID);
            html += `<div class="faction-item ${selected}" data-faction="${faction.factionID}" title="${i18next.t(translationId + "_displayName", { ns: "factions" })}">
                <img src="/img/flags/${this.squadLayer.modFolder}/${faction.shortName || faction.factionID}.webp" onerror="this.onerror=null;this.src='/img/flags/unknown.webp';"/>
                <div class="faction-label">${i18next.t(translationId, { ns: "factions" })}</div>
            </div>`;
        });
        html += "</div>";

        tippy(btn, {
            content: html,
            trigger: "manual",
            interactive: true,
            allowHTML: true,
            placement: "bottom",
            theme: "mapFactionMenu",
            appendTo: document.querySelector("#factionsDialog"),
            onShow: (tip) => {
                tip.popper.addEventListener("contextmenu", e => e.preventDefault());
                tip.popper.querySelectorAll(".faction-item").forEach(item => {
                    item.addEventListener("click", () => {
                        const factionId = item.dataset.faction;
                        tip.hide();
                        SELECTOR.value = factionId;
                        triggerChange(SELECTOR, true);
                    });
                    item.addEventListener("contextmenu", () => {
                        if (item.classList.contains("_selected")) {
                            tip.hide();
                            SELECTOR.value = "";
                            triggerChange(SELECTOR, true);
                        }
                    });
                });
            },
            onHidden: (tip) => tip.destroy(),
        });
        btn._tippy.show();
    }

    openUnitPicker(team) {
        const factionData = this.factionData;
        if (!factionData) return;
        const FACTION_SELECTOR = team === 1 ? this.FACTION1_SELECTOR : this.FACTION2_SELECTOR;
        const UNIT_SELECTOR = team === 1 ? this.UNIT1_SELECTOR : this.UNIT2_SELECTOR;
        const factions = team === 1
            ? factionData.teamConfigs.factions.team1Units
            : factionData.teamConfigs.factions.team2Units;
        const units = team === 1
            ? factionData.units.team1Units
            : factionData.units.team2Units;
        const btn = document.getElementById(`unitBtn${team}`);
        if (!btn) return;

        const selectedFaction = FACTION_SELECTOR.value;
        if (!selectedFaction) return;

        const faction = factions.find(f => f.factionID === selectedFaction);
        if (!faction) return;

        if (btn._tippy) btn._tippy.destroy();

        const currentUnit = UNIT_SELECTOR.value;
        const unitsToShow = [faction.defaultUnit, ...faction.types.map(t => t.unit)];

        let html = `<div class='faction-grid${team === 2 ? " team2" : ""} animate__animated animate__fadeIn animate__faster'>`;
        unitsToShow.forEach(unitId => {
            const unit = units.find(u => u.unitObjectName === unitId);
            if (!unit) return;
            const selected = currentUnit === unitId ? "_selected" : "";
            html += `<div class="faction-item units ${selected}" data-unit="${unitId}" title="${i18next.t(unit.type, { ns: "units" })} - ${i18next.t(unit.displayName, { ns: "units" })}">
                <img src="/img/units/${unit.unitIcon}.webp" onerror="this.onerror=null; this.src='/img/units/placeholder.webp';"/>
                <div class="faction-label">${i18next.t(unit.type, { ns: "units" })}</div>
            </div>`;
        });
        html += "</div>";

        tippy(btn, {
            content: html,
            trigger: "manual",
            interactive: true,
            allowHTML: true,
            placement: "bottom",
            theme: "mapFactionMenu",
            appendTo: document.querySelector("#factionsDialog"),
            onShow: (tip) => {
                tip.popper.addEventListener("contextmenu", e => e.preventDefault());
                tip.popper.querySelectorAll(".faction-item.units").forEach(item => {
                    item.addEventListener("click", () => {
                        const unitId = item.dataset.unit;
                        tip.hide();
                        if (UNIT_SELECTOR.value !== unitId) {
                            UNIT_SELECTOR.value = unitId;
                            triggerChange(UNIT_SELECTOR, true);
                        }
                    });
                    item.addEventListener("contextmenu", () => {
                        if (item.classList.contains("_selected")) {
                            tip.hide();
                            UNIT_SELECTOR.value = "";
                            triggerChange(UNIT_SELECTOR, true);
                        }
                    });
                });
            },
            onHidden: (tip) => tip.destroy(),
        });
        btn._tippy.show();
    }


    /**
     * * Initialize the factions selector and load the factions into it
     * * @param {Object} factionData - The faction data object
     * */
    init(factionData, broadcast2) {

        this.factionData = factionData;
        this.FACTION1_SELECTOR.replaceChildren();
        this.FACTION2_SELECTOR.replaceChildren();
        this.resetFactionsButton();

        factionData.teamConfigs.factions.team1Units.forEach((faction) => {
            this.FACTION1_SELECTOR.insertAdjacentHTML("beforeend", `<option data-i18n=factions:${this._translationId(faction.factionID)} value=${faction.factionID}></option>`);
        });

        factionData.teamConfigs.factions.team2Units.forEach((faction) => {
            this.FACTION2_SELECTOR.insertAdjacentHTML("beforeend", `<option data-i18n=factions:${this._translationId(faction.factionID)} value=${faction.factionID}></option>`);
        });

        if (this.FACTION1_SELECTOR._changeHandler) this.FACTION1_SELECTOR.removeEventListener("change", this.FACTION1_SELECTOR._changeHandler);
        this.FACTION1_SELECTOR._changeHandler = (event) => {
            // Reset UI
            this.setBarFlag("#factionBarFlag1", event.target.value);
            if (document.getElementById("team1PinButton").classList.contains("active")) this.unpinUnit();

            // Broadcast the Unit change to the session if needed
            const broadcast = event.broadcast || broadcast2;

            // Update Unit selector and main icon
            this.loadUnits(event.target.value, factionData.units.team1Units, factionData.teamConfigs.factions.team1Units, this.UNIT1_SELECTOR, broadcast);
            this.updateMainIcon("team1", event.target.value);
            this.renderFactionBtn(1);
            this.renderUnitBtn(1);
            this.updateFactionBg(1, event.target.value);


            if (broadcast && App.session.ws && App.session.ws.readyState === WebSocket.OPEN) {
                App.session.ws.send(
                    JSON.stringify({
                        type: "UPDATE_FACTION",
                        teamIndex: 0,
                        faction: event.target.value,

                    })
                );
            }
        };
        this.FACTION1_SELECTOR.addEventListener("change", this.FACTION1_SELECTOR._changeHandler);

        if (this.FACTION2_SELECTOR._changeHandler) this.FACTION2_SELECTOR.removeEventListener("change", this.FACTION2_SELECTOR._changeHandler);
        this.FACTION2_SELECTOR._changeHandler = (event) => {
            // Reset UI
            document.getElementById("team2Vehicles").replaceChildren();
            this.setBarFlag("#factionBarFlag2", event.target.value);
            if (document.getElementById("team2PinButton").classList.contains("active")) this.unpinUnit();

            // Broadcast the Faction change to the session if needed
            const broadcast = event.broadcast || broadcast2;

            // Update Unit selector and main icon
            this.loadUnits(event.target.value, factionData.units.team2Units, factionData.teamConfigs.factions.team2Units, this.UNIT2_SELECTOR, broadcast);
            this.updateMainIcon("team2", event.target.value);
            this.renderFactionBtn(2);
            this.renderUnitBtn(2);
            this.updateFactionBg(2, event.target.value);


            if (broadcast && App.session.ws && App.session.ws.readyState === WebSocket.OPEN) {
                App.session.ws.send(
                    JSON.stringify({
                        type: "UPDATE_FACTION",
                        teamIndex: 1,
                        faction: event.target.value,

                    })
                );
            }
        };
        this.FACTION2_SELECTOR.addEventListener("change", this.FACTION2_SELECTOR._changeHandler);

        if (this.UNIT1_SELECTOR._changeHandler) this.UNIT1_SELECTOR.removeEventListener("change", this.UNIT1_SELECTOR._changeHandler);
        this.UNIT1_SELECTOR._changeHandler = (event) => {

            // Reset UI
            document.getElementById("team1Vehicles").replaceChildren();
            document.getElementById("team1CommanderAsset").replaceChildren();
            document.getElementById("team1Characteristics").replaceChildren();

            if (document.getElementById("team1PinButton").classList.contains("active")) this.unpinUnit();
            this.setBarUnit("#factionBarUnit1", this.UNIT1_SELECTOR.selectedOptions[0]?.dataset.icon, this.UNIT1_SELECTOR.selectedOptions[0]?.text);

            // Clear spawned vehicles
            this.squadLayer.activeFaction1Markers.clearLayers();

            const selectedUnit = factionData.units.team1Units.find((unit) => unit.unitObjectName === event.target.value);

            if (!selectedUnit) return;

            // Broadcast the map change to the session if needed
            const broadcast = event.broadcast ?? true;

            if (broadcast && App.session.ws && App.session.ws.readyState === WebSocket.OPEN) {
                console.debug("[SESSION] broadcasting unit1 change", event.target.value);
                App.session.ws.send(
                    JSON.stringify({
                        type: "UPDATE_UNIT",
                        teamIndex: 0,
                        unit: event.target.value,
                    })
                );
            }

            // Create a local copy of available spawners
            let spawners = {
                helicopters: [...this.squadLayer.team1VehicleSpawners.helicopters],
                boats: [...this.squadLayer.team1VehicleSpawners.boats],
                vehicles: [...this.squadLayer.team1VehicleSpawners.vehicles],
                bikes: [...this.squadLayer.team1VehicleSpawners.bikes],
                faction: this.FACTION1_SELECTOR.value
            };

            const hasSpawners1 = spawners.helicopters.length + spawners.boats.length + spawners.vehicles.length + spawners.bikes.length > 0;
            document.getElementById("team1PinButton").disabled = !hasSpawners1;
            if (!hasSpawners1) {
                document.getElementById("team1Vehicles").insertAdjacentHTML("beforeend", `<div class="no-vehicle">${i18next.t("noVehicle", { ns: "common" })}</div>`);
            } else {
                this._sortVehicles(selectedUnit.vehicles).forEach((vehicle) => {
                    // Skip boats if the team doesn't have boat spawn available
                    if (vehicle.spawnerSize === "Boat" && !factionData.team1boats) return;
                    this.generateCardHTML(vehicle, document.getElementById("team1Vehicles"), true);
                    this.spawnVehicle(vehicle, spawners, this.squadLayer.activeFaction1Markers);
                });
            }

            // Handle click-to-copy - de-dup across repeated unit changes like the old $(...).off().on()
            this._bindVehicleCardHandlers();
            this.renderUnitBtn(1);

            // Load Commanders Icons & Tooltips
            this.loadCommanderAssets("#team1CommanderAsset", selectedUnit);
            this.loadCharacteristics("#team1Characteristics", selectedUnit);

        };
        this.UNIT1_SELECTOR.addEventListener("change", this.UNIT1_SELECTOR._changeHandler);


        if (this.UNIT2_SELECTOR._changeHandler) this.UNIT2_SELECTOR.removeEventListener("change", this.UNIT2_SELECTOR._changeHandler);
        this.UNIT2_SELECTOR._changeHandler = (event) => {

            // Empty the vehicles container
            document.getElementById("team2Vehicles").replaceChildren();
            document.getElementById("team2CommanderAsset").replaceChildren();
            document.getElementById("team2Characteristics").replaceChildren();

            if (document.getElementById("team2PinButton").classList.contains("active")) this.unpinUnit();
            this.setBarUnit("#factionBarUnit2", this.UNIT2_SELECTOR.selectedOptions[0]?.dataset.icon, this.UNIT2_SELECTOR.selectedOptions[0]?.text);

            // Clear spawned vehicles 
            this.squadLayer.activeFaction2Markers.clearLayers();

            const selectedUnit = factionData.units.team2Units.find((unit) => unit.unitObjectName === event.target.value);
        
            if (!selectedUnit) return;

            // Broadcast the map change to the session if needed
            const broadcast = event.broadcast ?? true;

            if (broadcast && App.session.ws && App.session.ws.readyState === WebSocket.OPEN) {
                console.debug("[SESSION] broadcasting unit2 change", event.target.value);
                App.session.ws.send(
                    JSON.stringify({
                        type: "UPDATE_UNIT",
                        teamIndex: 1,
                        unit: event.target.value,
                    })
                );
            }

            // Create a local copy of available spawners
            let spawners = {
                helicopters: [...this.squadLayer.team2VehicleSpawners.helicopters],
                boats: [...this.squadLayer.team2VehicleSpawners.boats],
                vehicles: [...this.squadLayer.team2VehicleSpawners.vehicles],
                bikes: [...this.squadLayer.team2VehicleSpawners.bikes],
                faction: this.FACTION2_SELECTOR.value
            };

            const hasSpawners2 = spawners.helicopters.length + spawners.boats.length + spawners.vehicles.length + spawners.bikes.length > 0;
            document.getElementById("team2PinButton").disabled = !hasSpawners2;
            if (!hasSpawners2) {
                document.getElementById("team2Vehicles").insertAdjacentHTML("beforeend", `<div class="no-vehicle">${i18next.t("noVehicle", { ns: "common" })}</div>`);
            } else {
                this._sortVehicles(selectedUnit.vehicles).forEach((vehicle) => {
                    // Skip boats if the team doesn't have boat spawn available
                    if (vehicle.spawnerSize === "Boat" && !factionData.team2boats) return;
                    this.generateCardHTML(vehicle, document.getElementById("team2Vehicles"), false);
                    this.spawnVehicle(vehicle, spawners, this.squadLayer.activeFaction2Markers);
                });
            }

            // Load Commanders Icons & Tooltips
            this.loadCommanderAssets("#team2CommanderAsset", selectedUnit);
            this.loadCharacteristics("#team2Characteristics", selectedUnit);

            // Handle click-to-copy - de-dup across repeated unit changes like the old $(...).off().on()
            this._bindVehicleCardHandlers();
            this.renderUnitBtn(2);

        };
        this.UNIT2_SELECTOR.addEventListener("change", this.UNIT2_SELECTOR._changeHandler);

        if (App.userSettings.defaultFactions) {
            const team1DefaultFaction = factionData.teamConfigs.team1.defaultFaction;
            const team2DefaultFaction = factionData.teamConfigs.team2.defaultFaction;

            if (team1DefaultFaction) {
                this.FACTION1_SELECTOR.value = team1DefaultFaction;
                triggerChange(this.FACTION1_SELECTOR, false);
                this._selectPreferredUnit(this.UNIT1_SELECTOR, factionData.teamConfigs.team1.defaultFactionUnit);
            } else {
                console.debug("[FACTIONS] No factions available for team 1, skipping");
            }

            if (team2DefaultFaction) {
                this.FACTION2_SELECTOR.value = team2DefaultFaction;
                triggerChange(this.FACTION2_SELECTOR, false);
                this._selectPreferredUnit(this.UNIT2_SELECTOR, factionData.teamConfigs.team2.defaultFactionUnit);
            } else {
                console.debug("[FACTIONS] No factions available for team 2, skipping");
            }

        } else {
            this.FACTION1_SELECTOR.value = "";
            triggerChange(this.FACTION1_SELECTOR, false);
            this.FACTION2_SELECTOR.value = "";
            triggerChange(this.FACTION2_SELECTOR, false);
        }

        // de-dup across repeated init() calls like the old $(".btn-pin").off().on()
        if (SquadFactions._pinButtonClickHandler) {
            document.querySelectorAll(".btn-pin").forEach((btn) => btn.removeEventListener("click", SquadFactions._pinButtonClickHandler));
        }
        SquadFactions._pinButtonClickHandler = (event) => {

            // Already Pinned, unpin.
            if (event.currentTarget.classList.contains("active")) {
                this.unpinUnit();
                event.currentTarget.classList.remove("active");
                return;
            }

            let country;
            let faction;
            let teamfaction;
            let teamMain;

            if (event.currentTarget.id === "team1PinButton") {
                country = this.FACTION1_SELECTOR.value;
                faction = this.UNIT1_SELECTOR.value;
                teamfaction = factionData.units.team1Units;
                teamMain = "00-Team1 Main";
            } else {
                country = this.FACTION2_SELECTOR.value;
                faction = this.UNIT2_SELECTOR.value;
                teamfaction = factionData.units.team2Units;
                teamMain = "Z-Team2 Main";
            }

            // if country of faction is empty or null, do nothing
            if (country === null || faction === null) return;
            if (country === "" || faction === "") return;

            this.pinUnit(teamfaction, country, faction, teamMain);

        };
        document.querySelectorAll(".btn-pin").forEach((btn) => btn.addEventListener("click", SquadFactions._pinButtonClickHandler));

        this.renderFactionBtn(1);
        this.renderFactionBtn(2);
        this.renderUnitBtn(1);
        this.renderUnitBtn(2);
        this.updateFactionBg(1, this.FACTION1_SELECTOR.value);
        this.updateFactionBg(2, this.FACTION2_SELECTOR.value);

        document.getElementById("factionBtn1").onclick = () => this.openFactionPicker(1);
        document.getElementById("factionBtn2").onclick = () => this.openFactionPicker(2);
        document.getElementById("unitBtn1").onclick = () => this.openUnitPicker(1);
        document.getElementById("unitBtn2").onclick = () => this.openUnitPicker(2);

    }


    loadCharacteristics(DIV, selectedUnit) {
        
        // Load Characteristics
        document.querySelector(DIV).replaceChildren();

        // Clear existing tooltips
        tippy(`${DIV} .unit-characteristic`).forEach(instance => { instance.destroy(); });

        if (selectedUnit.characteristics) {
            Object.entries(selectedUnit.characteristics).forEach(asset => {
                // Ignore some useless characteristics
                if (["NoSpecial", "HeavyGrenadier", "Pathfinder", "M27s", "None", "NoEmplacements", "EnemyIntel"].some(k => asset[1].includes(k))) return;

                document.querySelector(DIV).insertAdjacentHTML("beforeend", `
                    <img src="/img/icons/shared/characteristics/${asset[1]}.webp"
                    loading="lazy" decoding="async"
                    class="unit-characteristic"
                    data-tippy-characteristic="${asset[1]}"
                    />
                `);
            });
        }

        // Initialize tooltips for all images in one go
        tippy(`${DIV} .unit-characteristic`, {
            appendTo: () => document.querySelector("#factionsDialog"),
            delay: 200,
            placement: "bottom",
            allowHTML: true,
            theme: "infTooltips",
            onShow(instance) {
                const el = instance.reference;
                const characteristic = el.getAttribute("data-tippy-characteristic");
                instance.setContent(
                    `<div class="tooltip-content">
                        <strong>${i18next.t(`units:${characteristic}`)}</strong>
                    </div>`
                );
            },
        });
    }


    loadCommanderAssets(DIV, selectedUnit) {

        // Load Commanders Assets
        document.querySelector(DIV).replaceChildren();

        // Clear existing tooltips
        tippy(`${DIV} .commander-asset`).forEach(instance => { instance.destroy(); });

        // If Layer doesn't have commander (Skirmish, Seed, Kokan, ...)
        if (this.squadLayer.layerData.commanderDisabled) {
            document.querySelector(DIV).insertAdjacentHTML("beforeend", `<span data-i18n="common:noCommander">${i18next.t("common:noCommander")}</span>`);
            return;
        }

        Object.values(selectedUnit.commanderAssets).forEach(asset => {
            document.querySelector(DIV).insertAdjacentHTML("beforeend", `
                <img src="/img/commander/${this.squadLayer.modFolder}/${asset.icon}.webp"
                    loading="lazy" decoding="async"
                    onerror="this.onerror=null; this.src='/img/commander/unknown.webp';"
                    class="commander-asset"
                    data-tippy-name="${asset.displayName}"
                    data-tippy-delay="${asset.delay}" />
            `);
        });

        // Initialize tooltips for all images in one go
        tippy(`${DIV} .commander-asset`, {
            appendTo: () => document.querySelector("#factionsDialog"),
            delay: 200,
            placement: "bottom",
            allowHTML: true,
            theme: "infTooltips",
            onShow(instance) {
                const el = instance.reference;
                const name = el.getAttribute("data-tippy-name");
                const delay = el.getAttribute("data-tippy-delay");
                instance.setContent(
                    `<div class="tooltip-content">
                        <strong>${name}</strong><br>
                        <span class="delayText"><span data-i18n="common:delayed">${i18next.t("common:delayed")}</span>
                        : </span>${delay}
                        <span data-i18n="common:min">${i18next.t("common:min")}</span>
                    </div>`
                );
            },
        });

    }


}