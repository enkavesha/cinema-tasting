const CURRENT_EPISODE = "03";

const CONFIG = {

    projectName: "Кинодегустация",

    instagram:
        "https://instagram.com/six_stars_space",

    storagePrefix:
        "cinema-tasting",
		
    api: "https://script.google.com/macros/s/AKfycbxcEW8FUpngJfUtYmhVwajYKbusgQOY0WcLJuGP8bbp7uOnH5VgusXUDN_i12GELmz1ig/exec",

};

const script =
    document.createElement("script");

script.src =
    `episodes/${CURRENT_EPISODE}.js`;

script.onload = () => {

    init();

};

document.head.appendChild(script);