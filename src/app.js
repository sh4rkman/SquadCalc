// Node Modules
import "purecss/build/pure-min.css";
import "purecss/build/grids-responsive-min.css";
import "choices.js/public/assets/styles/choices.css";
import "animate.css";
import "leaflet/dist/leaflet.css";

// Local styles
import "./components/header/header.scss";
import "./components/map/map.scss";
import "./components/map/mapFactionCtxMenu.scss";
import "./components/map/mapObjectives.scss";
import "./components/map/mapButtons.scss";
import "./components/map/mapLogo.scss";

import "./components/legacyui/legacyui.scss";

import "./components/dialogs/dialogs.scss";
import "./components/dialogs/factions.scss";
import "./components/dialogs/settings.scss";
import "./components/dialogs/servers.scss";

import "./components/shared/_tooltips.scss";
import "./components/shared/_responsive.scss";
import "./components/shared/snow.scss";

import "./components/contextMenu/contextMenu.scss";
import "./components/search/quickSearch.scss";


// JS
import SquadCalc from "./js/squadCalc.js";


/***************/
// Start the App
/***************/

var options = {
    supportedLanguages: [
        ["en", "EN"],
        ["de", "DE"],
        ["fr", "FR"],
        ["pt", "PT-BR"],
        ["ru", "РУС"],
        ["tr", "TR"],
        ["uk", "UKR"],
        ["zh", "中文"]
    ],
    gravity: 9.78,
    mapSize: 256,
    debug: false,
};

export var App = new SquadCalc(options);
App.init();