import i18next from "i18next";
import { MAPS } from "../data/maps.js";
import { triggerChange } from "./domUtils.js";

// Display order and max results shown per group
const GROUPS = [
    { type: "map",   limit: 8,  i18nKey: "settings:quickSearchMap" },
    { type: "layer", limit: 15, i18nKey: "settings:quickSearchLayer" },
    { type: "flag",  limit: 10, i18nKey: "settings:quickSearchFlag" },
];

const ICONS = {
    flag: "<path d='M5 21V4'/><path d='M5 4h12l-2.5 4L17 12H5'/>",
    map: "<path d='M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z'/><path d='M9 3v15'/><path d='M15 6v15'/>",
    layer: "<path d='M12 3l9 5-9 5-9-5z'/><path d='M3 13l9 5 9-5'/>",
};

export default class SquadQuickSearch {

    constructor(app) {
        this.app = app;
        this.root = document.getElementById("quickSearch");
        this.input = document.getElementById("quickSearchInput");
        this.list = document.getElementById("quickSearchResults");
        this.empty = this.root.querySelector(".quick-search-empty");
        this.entries = [];
        this.items = [];
        this.results = [];
        this.activeIndex = 0;

        this.input.addEventListener("input", () => this.render());
        this.input.addEventListener("keydown", (event) => this.onKeydown(event));
        this.root.addEventListener("mousedown", (event) => {
            if (event.target === this.root) this.close();
        });
    }

    get isOpen() {
        return !this.root.hidden && !this.root.classList.contains("closing");
    }

    open() {
        this.root.classList.remove("closing");
        this.root.hidden = false;
        this.input.value = "";
        this.entries = this.collectEntries();
        this.render();
        this.input.focus();
    }

    close() {
        this.input.blur();
        this.root.classList.add("closing");
        clearTimeout(this._closeTimer);
        this._closeTimer = setTimeout(() => {
            if (!this.root.classList.contains("closing")) return; // reopened mid-fade
            this.root.classList.remove("closing");
            this.root.hidden = true;
        }, 150);
    }

    collectEntries() {
        const entries = [];
        const modName = (modKey) => i18next.t(`settings:${modKey}`, { defaultValue: modKey });

        const seen = new Set();
        (this.app.minimap?.layer?.flags ?? []).forEach((flag) => {
            const name = flag.flag?.getElement()?.getAttribute("aria-label") || flag.name;
            const key = `${name}|${flag.latlng.lat}|${flag.latlng.lng}`;
            if (!name || seen.has(key)) return;
            seen.add(key);
            entries.push({ type: "flag", name, tag: "", run: () => this.goToFlag(flag) });
        });

        const enabledMods = this.app._getUniqueMods().filter(mod => this.app.userSettings.isModEnabled(mod));
        const modKeys = new Map(enabledMods.map(mod => [mod.toLowerCase(), mod]));
        const enabledMaps = MAPS.map((map, index) => ({ map, index })).filter(({ map }) => !map.mod || modKeys.has(map.mod.toLowerCase()));
        const activeMap = this.app.minimap?.activeMap;
        const currentLayer = this.app.LAYER_SELECTOR.value;

        enabledMaps.forEach(({ map, index }) => {
            if (map === activeMap) return;
            entries.push({ type: "map", name: i18next.t("maps:" + map.name), tag: map.mod ? modName(map.mod) : "", run: () => this.selectMap(index) });
        });

        // Before the bulk layer list lands (or if it failed), only the current map's layers are known
        if (!this.app.allLayers) {
            Array.from(this.app.LAYER_SELECTOR.options).forEach((option) => {
                if (!option.value || option.value === currentLayer) return;
                const mod = option.dataset.mod ?? "";
                entries.push({ type: "layer", source: mod, name: option.textContent.trim(), tag: mod ? modName(mod) : "", run: () => this.selectLayer(option.value) });
            });
            return entries;
        }

        enabledMaps.forEach(({ map, index }) => {
            const mapLabel = i18next.t("maps:" + map.name);
            (this.app.allLayers[map.name.toLowerCase()] ?? []).forEach((layer) => {
                const modKey = layer.mod ? modKeys.get(layer.mod.toLowerCase()) : undefined;
                if (layer.mod && !modKey) return;
                if (map === activeMap && layer.rawName === currentLayer) return;
                const { label } = this.app.buildLayerChoice(layer, map.name, modKey);
                entries.push({ type: "layer", source: modKey ?? "", name: `${mapLabel} ${label}`, tag: modKey ? modName(modKey) : "", run: () => this.goToLayer(index, layer.rawName) });
            });
        });

        return entries;
    }

    render() {
        const words = this.input.value.trim().toLowerCase().split(/\s+/).filter(Boolean);

        const matched = !words.length ? [] : this.entries
            .map((entry) => {
                const text = entry.name.toLowerCase();
                const compact = text.replace(/\s+/g, "");
                const matches = words.every(word => text.includes(word) || compact.includes(word));
                return { entry, rank: !matches ? -1 : text.startsWith(words[0]) ? 0 : 1 };
            })
            .filter(({ rank }) => rank !== -1)
            .sort((a, b) => a.rank - b.rank)
            .map(({ entry }) => entry);

        this.results = [];
        const rows = [];
        const addGroup = (label, group, showTag) => {
            const header = document.createElement("li");
            header.className = "quick-search-group";
            header.setAttribute("role", "presentation");
            header.textContent = label;
            rows.push(header);
            group.forEach((entry) => {
                const index = this.results.push(entry) - 1;
                rows.push(this.renderItem(entry, index, showTag));
            });
        };

        GROUPS.forEach(({ type, limit, i18nKey }) => {
            const group = matched.filter(entry => entry.type === type);
            if (!group.length) return;
            const title = i18next.t(i18nKey);

            // Layers from several sources (vanilla + mods) get one sub-group per source, vanilla first
            const sources = [...new Set(group.map(entry => entry.source ?? ""))].sort((a, b) => (a !== "") - (b !== ""));
            if (type !== "layer" || sources.length < 2) {
                addGroup(title, group.slice(0, limit), true);
                return;
            }
            sources.forEach((source) => {
                const sourceLabel = source ? i18next.t(`settings:${source}`, { defaultValue: source }) : i18next.t("settings:vanilla", { defaultValue: "Vanilla" });
                addGroup(`${title} · ${sourceLabel}`, group.filter(entry => (entry.source ?? "") === source).slice(0, limit), false);
            });
        });

        this.activeIndex = 0;
        this.list.replaceChildren(...rows);
        this.items = Array.from(this.list.querySelectorAll(".quick-search-item"));

        this.empty.hidden = !words.length || this.results.length > 0;
        this.root.firstElementChild.classList.toggle("has-results", words.length > 0);
        this.setActive(0);
    }

    renderItem(entry, index, showTag) {
        const item = document.createElement("li");
        item.className = "quick-search-item";
        item.id = `quickSearchItem${index}`;
        item.setAttribute("role", "option");

        const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        icon.setAttribute("class", `quick-search-type quick-search-type-${entry.type}`);
        icon.setAttribute("viewBox", "0 0 24 24");
        icon.setAttribute("aria-hidden", "true");
        icon.innerHTML = ICONS[entry.type];

        const name = document.createElement("span");
        name.className = "quick-search-name";
        name.textContent = entry.name;

        const tag = document.createElement("span");
        tag.className = "quick-search-tag";
        tag.textContent = showTag ? entry.tag : "";

        item.append(icon, name, tag);
        item.addEventListener("mousemove", () => this.setActive(index));
        item.addEventListener("click", () => this.choose(index));
        return item;
    }

    setActive(index) {
        const items = this.items;
        if (!items.length) {
            this.input.removeAttribute("aria-activedescendant");
            return;
        }
        items[this.activeIndex]?.classList.remove("active");
        this.activeIndex = (index + items.length) % items.length;
        const item = items[this.activeIndex];
        item.classList.add("active");
        item.scrollIntoView({ block: "nearest" });
        this.input.setAttribute("aria-activedescendant", item.id);
    }

    onKeydown(event) {
        if (event.key === "Escape") {
            event.preventDefault();
            this.close();
        } else if (event.key === "ArrowDown") {
            event.preventDefault();
            this.setActive(this.activeIndex + 1);
        } else if (event.key === "ArrowUp") {
            event.preventDefault();
            this.setActive(this.activeIndex - 1);
        } else if (event.key === "Enter") {
            event.preventDefault();
            this.choose(this.activeIndex);
        }
    }

    choose(index) {
        const entry = this.results[index];
        if (!entry) return;
        this.close();
        entry.run();
    }

    goToFlag(flag) {
        const minimap = this.app.minimap;
        minimap.flyTo(flag.latlng, Math.max(minimap.getZoom(), 5), { duration: 0.6 });
        minimap.once("moveend", () => {
            const el = flag.flag?.getElement();
            if (!el) return;
            el.classList.remove("quick-search-hit");
            void el.offsetWidth; // restart the animation if the same flag is picked twice
            el.classList.add("quick-search-hit");
            el.addEventListener("animationend", () => el.classList.remove("quick-search-hit"), { once: true });
        });
    }

    selectLayer(value) {
        this.app.layerSelect.setChoiceByValue(value);
        triggerChange(this.app.LAYER_SELECTOR, true);
    }

    goToLayer(mapIndex, rawName) {
        if (MAPS[mapIndex] === this.app.minimap.activeMap) {
            this.selectLayer(rawName);
            return;
        }
        this.selectMap(mapIndex);
        // loadLayers() resolves async, so this listener is in place before layers:loaded fires
        document.addEventListener("layers:loaded", () => this.selectLayer(rawName), { once: true });
    }

    selectMap(index) {
        this.app.mapSelect.setChoiceByValue(String(index));
        triggerChange(this.app.MAP_SELECTOR, true);
    }
}
